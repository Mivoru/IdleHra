using System;
using System.Collections.Generic;
using System.Data;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;

namespace FolkIdle.Server.Engine
{
    public sealed class RedisWriteBehindEngine
    {
        private static readonly TimeSpan FlushInterval = TimeSpan.FromMinutes(5);

        // Modul: ONE AMOUNT, TWO STORES, NO SHARED TRANSACTION (2026-12-23). A
        // flush used to add the buffer to Postgres, commit, and then subtract it
        // from Redis. If Redis failed in between, the amount was still in the
        // buffer and the next flush paid it again.
        //
        // Now the flush first CLAIMS the amount: it moves from "delta" to "claim"
        // under this flush's id, in one Redis step. The same id is written as a
        // receipt (ProcessedTransactions) in the transaction that pays. A claim
        // the next flush finds is therefore never a guess: its receipt exists, so
        // it was paid and is dropped, or it does not, and it is paid now. The
        // claim lives in the buffer's own key, so whatever deletes a buffer (a
        // rebirth, an account erasure) deletes the claim with it.
        private const string ReceiptPrefix = "write-behind:";
        private const string ReceiptProduct = "write_behind_flush";

        //
        // Modul: ONE CLAIMANT AT A TIME (2026-12-23). A player's gold is also
        // banked on demand (BankPlayerGoldAsync), and a claim taken over from a
        // flush that is still running would be paid twice. _gate keeps the two
        // apart; static, because every instance claims from the same buffers.
        private static readonly SemaphoreSlim _gate = new(1, 1);

        // KEYS[1] buffer, ARGV[1] this flush's id. Answers { claim id, amount, handed };
        // the id is an older flush's when that one never finished, and empty when
        // nothing is owed. "handed" is GoldHandedField at this very moment.
        private const string ClaimScript = @"
local handed = redis.call('HGET', KEYS[1], 'handed') or ''
local id = redis.call('HGET', KEYS[1], 'claim_id')
if id then return { id, redis.call('HGET', KEYS[1], 'claim'), handed } end
local delta = redis.call('HGET', KEYS[1], 'delta')
if not delta or delta == '0' then return { '', '0', handed } end
redis.call('HSET', KEYS[1], 'claim_id', ARGV[1], 'claim', delta, 'delta', '0')
return { ARGV[1], delta, handed }";

        // KEYS[1] buffer, ARGV[1] the id it is held under, ARGV[2] this flush's id.
        // Adds what came in since, and answers { the whole amount, handed }.
        private const string TakeOverScript = @"
local handed = redis.call('HGET', KEYS[1], 'handed') or ''
if redis.call('HGET', KEYS[1], 'claim_id') ~= ARGV[1] then return { '0', handed } end
redis.call('HINCRBY', KEYS[1], 'claim', redis.call('HGET', KEYS[1], 'delta') or '0')
redis.call('HSET', KEYS[1], 'claim_id', ARGV[2], 'delta', '0')
return { redis.call('HGET', KEYS[1], 'claim'), handed }";

        // KEYS[1] buffer, ARGV[1] the id that was paid.
        private const string SettleScript = @"
if redis.call('HGET', KEYS[1], 'claim_id') ~= ARGV[1] then return 0 end
return redis.call('HDEL', KEYS[1], 'claim_id', 'claim')";

        private readonly IServiceProvider _serviceProvider;
        private readonly IConnectionMultiplexer _redis;
        private CancellationTokenSource _cts = new();
        private Task? _workerTask;

        public RedisWriteBehindEngine(IServiceProvider serviceProvider, IConnectionMultiplexer redis)
        {
            _serviceProvider = serviceProvider;
            _redis = redis;
        }

        public void StartCron()
        {
            _cts = new CancellationTokenSource();
            _workerTask = Task.Run(() => ExecuteAsync(_cts.Token));
        }

        public async Task StopAndFlushAsync()
        {
            _cts.Cancel();
            if (_workerTask != null)
            {
                try
                {
                    await _workerTask;
                }
                catch (OperationCanceledException)
                {
                }
            }

            await FlushNowAsync(CancellationToken.None);
        }

        public async Task FlushNowAsync(CancellationToken cancellationToken)
        {
            if (!_redis.IsConnected)
            {
                return;
            }

            await _gate.WaitAsync(cancellationToken);
            try
            {
                await FlushAllAsync(cancellationToken);
            }
            finally
            {
                _gate.Release();
            }
        }

        private async Task FlushAllAsync(CancellationToken cancellationToken)
        {
            var redisDb = _redis.GetDatabase();
            RedisValue[] dirtyPlayers;
            try
            {
                dirtyPlayers = await redisDb.SetMembersAsync(RedisSessionCache.DirtyPlayersSetKey);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Redis write-behind dirty set read failed: {ex.Message}");
                return;
            }

            if (dirtyPlayers.Length == 0)
            {
                return;
            }

            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);
            var syncedPlayers = new List<long>(dirtyPlayers.Length);
            string flushId = ReceiptPrefix + Guid.NewGuid().ToString("N");
            var claimedBuffers = new List<RedisKey>(dirtyPlayers.Length * 4);

            try
            {
                for (int i = 0; i < dirtyPlayers.Length; i++)
                {
                    if (!TryReadLong(dirtyPlayers[i], out long playerId) || playerId <= 0)
                    {
                        continue;
                    }

                    HashEntry[] sessionEntries = await redisDb.HashGetAllAsync(RedisSessionCache.SessionStateKey(playerId));
                    if (sessionEntries.Length == 0)
                    {
                        syncedPlayers.Add(playerId);
                        continue;
                    }

                    await UpsertPlayerRecordAsync(db, playerId, sessionEntries, cancellationToken);
                    await ApplyGoldDeltaAsync(db, redisDb, playerId, flushId, claimedBuffers, cancellationToken);
                    await ApplyCommodityDeltaAsync(db, redisDb, playerId, RedisSessionCache.WoodBufferKey(playerId), VillageManagementEngine.WoodCommodityId, flushId, claimedBuffers, cancellationToken);
                    await ApplyCommodityDeltaAsync(db, redisDb, playerId, RedisSessionCache.StoneBufferKey(playerId), VillageManagementEngine.StoneCommodityId, flushId, claimedBuffers, cancellationToken);
                    await ApplyCommodityDeltaAsync(db, redisDb, playerId, RedisSessionCache.IronOreBufferKey(playerId), VillageManagementEngine.IronOreCommodityId, flushId, claimedBuffers, cancellationToken);

                    syncedPlayers.Add(playerId);
                }

                if (claimedBuffers.Count > 0)
                {
                    db.ProcessedTransactions.Add(new ProcessedTransaction
                    {
                        TransactionId = flushId,
                        ProductId = ReceiptProduct,
                        ProcessedAtEpoch = GameClock.UtcNowOffset.ToUnixTimeSeconds()
                    });
                }

                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);

                for (int i = 0; i < claimedBuffers.Count; i++)
                {
                    await SettleAsync(redisDb, claimedBuffers[i], flushId);
                }

                for (int i = 0; i < syncedPlayers.Count; i++)
                {
                    await redisDb.SetRemoveAsync(RedisSessionCache.DirtyPlayersSetKey, syncedPlayers[i]);
                }

                // Every claim is settled, so nobody will ask for this receipt. One
                // is left behind only by a flush that was cut short.
                if (claimedBuffers.Count > 0)
                {
                    await db.ProcessedTransactions.Where(t => t.TransactionId == flushId).ExecuteDeleteAsync(cancellationToken);
                }
            }
            catch (Exception ex)
            {
                await transaction.SafeRollbackAsync(cancellationToken);
                Console.WriteLine($"Redis write-behind flush failed: {ex.Message}");
            }
        }

        /// <summary>
        /// Banks one player's buffered gold now, so that whatever reads the row next
        /// reads all of it. Does nothing, and waits for nobody, when none is buffered.
        /// </summary>
        /// <remarks>
        /// Modul: THE HEADER SHOWED GOLD THE SHOP DID NOT SEE. Every kill's gold waits
        /// here for up to five minutes, while every price is checked against the row.
        /// </remarks>
        public async Task<bool> BankPlayerGoldAsync(long playerId, CancellationToken cancellationToken = default)
        {
            if (!_redis.IsConnected) return false;
            try
            {
                RedisValue[] waiting = await _redis.GetDatabase().HashGetAsync(RedisSessionCache.GoldBufferKey(playerId), new RedisValue[] { "delta", "claim_id" });
                if (waiting[1].IsNull && (!TryReadLong(waiting[0], out long delta) || delta == 0L)) return true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Gold bank: the buffer of player {playerId} could not be read: {ex.Message}");
                return false;
            }

            return (await BankAndReadGoldAsync(playerId, cancellationToken)).Banked;
        }

        /// <summary>
        /// Banks one player's buffered gold and reads the balance with nothing in
        /// between: Gold holds every coin up to Handed (RedisSessionCache.GoldHandedField).
        /// Handed is null when the buffer cannot say.
        /// </summary>
        internal async Task<(bool Banked, long Gold, long? Handed)> BankAndReadGoldAsync(long playerId, CancellationToken cancellationToken = default)
        {
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            await _gate.WaitAsync(cancellationToken);
            try
            {
                bool banked = false;
                long? handed = null;
                if (_redis.IsConnected)
                {
                    try
                    {
                        handed = await BankOneAsync(db, playerId, cancellationToken);
                        banked = true;
                    }
                    catch (Exception ex)
                    {
                        // Nothing is lost: the claim stays, and the next flush finishes it.
                        Console.WriteLine($"Gold bank failed for player {playerId}: {ex.Message}");
                    }
                }

                long gold = await db.CommodityRecords.AsNoTracking()
                    .Where(c => c.PlayerId == playerId && c.ItemId == "gold")
                    .Select(c => c.Quantity)
                    .FirstOrDefaultAsync(cancellationToken);
                return (banked, gold, handed);
            }
            finally
            {
                _gate.Release();
            }
        }

        // One player's share of FlushAllAsync, with a receipt of its own.
        private async Task<long?> BankOneAsync(FolkIdleDbContext db, long playerId, CancellationToken cancellationToken)
        {
            var redisDb = _redis.GetDatabase();
            RedisKey bufferKey = RedisSessionCache.GoldBufferKey(playerId);
            string bankId = ReceiptPrefix + Guid.NewGuid().ToString("N");

            var (amount, handed) = await ClaimAsync(db, redisDb, bufferKey, bankId, cancellationToken);
            if (amount == 0L) return handed;

            await using (var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken))
            {
                // GoldLedger: banks the buffer; its income was tallied where it was earned.
                await CommodityLedger.AddAsync(db, playerId, "gold", amount);
                db.ProcessedTransactions.Add(new ProcessedTransaction
                {
                    TransactionId = bankId,
                    ProductId = ReceiptProduct,
                    ProcessedAtEpoch = GameClock.UtcNowOffset.ToUnixTimeSeconds()
                });
                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }

            try
            {
                await SettleAsync(redisDb, bufferKey, bankId);
                await db.ProcessedTransactions.Where(t => t.TransactionId == bankId).ExecuteDeleteAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                // Paid. The receipt stays, so the next flush drops the claim.
                Console.WriteLine($"Gold bank: the claim of player {playerId} is paid but not settled: {ex.Message}");
            }
            return handed;
        }

        private async Task ExecuteAsync(CancellationToken cancellationToken)
        {
            while (!cancellationToken.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(FlushInterval, cancellationToken);
                    await FlushNowAsync(cancellationToken);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"Redis write-behind loop failed: {ex.Message}");
                }
            }
        }

        internal static async Task UpsertPlayerRecordAsync(FolkIdleDbContext db, long playerId, HashEntry[] entries, CancellationToken cancellationToken)
        {
            var player = await db.PlayerRecords
                .FromSqlRaw("SELECT * FROM \"PlayerRecords\" WHERE \"Id\" = {0} FOR UPDATE", playerId)
                .FirstOrDefaultAsync(cancellationToken);

            if (player == null)
            {
                player = new PlayerRecord { Id = playerId };
                db.PlayerRecords.Add(player);
            }

            player.CurrentLevel = ReadInt(entries, "current_level", player.CurrentLevel);
            player.CurrentXp = ReadLong(entries, "current_xp", player.CurrentXp);
            player.SelectedLineageId = ReadInt(entries, "selected_lineage_id", player.SelectedLineageId);
            // Forward only: at shutdown this runs after the final flush, and the
            // frame is older than what that flush wrote.
            player.LastLogoutTimestamp = Math.Max(player.LastLogoutTimestamp, ReadLong(entries, "last_logout_ts", player.LastLogoutTimestamp));
            player.LogicEpochCounter = Math.Max(player.LogicEpochCounter, ReadLong(entries, "logic_epoch_counter", player.LogicEpochCounter));
            // Modul: NOT THE QUARANTINE FLAG (2026-12-22). The frame is up to five
            // minutes old, so copying it back undid a ban or an unban. The row is
            // written where the decision is made: the anti-cheat, the billing
            // check and the two admin routes.
        }

        /// <summary>
        /// The amount this flush has to pay from a buffer, held under
        /// <paramref name="flushId"/> until it is settled; 0 when there is none.
        /// </summary>
        private static async Task<(long Amount, long? Handed)> ClaimAsync(FolkIdleDbContext db, IDatabase redisDb, RedisKey bufferKey, string flushId, CancellationToken cancellationToken)
        {
            var (claimId, amount, handed) = await ReadClaimAsync(redisDb, bufferKey, flushId);
            if (claimId != null && claimId != flushId)
            {
                if (await db.ProcessedTransactions.AsNoTracking().AnyAsync(t => t.TransactionId == claimId, cancellationToken))
                {
                    // Paid by a flush that could not tell Redis so. Only what
                    // came in since is still owed.
                    await SettleAsync(redisDb, bufferKey, claimId);
                    (claimId, amount, handed) = await ReadClaimAsync(redisDb, bufferKey, flushId);
                }
                else
                {
                    var whole = (RedisValue[])(await redisDb.ScriptEvaluateAsync(TakeOverScript, new[] { bufferKey }, new RedisValue[] { claimId, flushId }))!;
                    return (TryReadLong(whole[0], out amount) ? amount : 0L, ReadHanded(whole[1]));
                }
            }
            return (claimId == null ? 0L : amount, handed);
        }

        private static long? ReadHanded(RedisValue value) => TryReadLong(value, out long handed) ? handed : null;

        private static async Task<(string? Id, long Amount, long? Handed)> ReadClaimAsync(IDatabase redisDb, RedisKey bufferKey, string flushId)
        {
            var parts = (RedisValue[])(await redisDb.ScriptEvaluateAsync(ClaimScript, new[] { bufferKey }, new RedisValue[] { flushId }))!;
            long? handed = ReadHanded(parts[2]);
            return parts[0].HasValue && parts[0].ToString().Length > 0 && TryReadLong(parts[1], out long amount) ? (parts[0].ToString(), amount, handed) : (null, 0L, handed);
        }

        private static Task SettleAsync(IDatabase redisDb, RedisKey bufferKey, string claimId)
            => redisDb.ScriptEvaluateAsync(SettleScript, new[] { bufferKey }, new RedisValue[] { claimId });

        private static async Task ApplyGoldDeltaAsync(FolkIdleDbContext db, IDatabase redisDb, long playerId, string flushId, List<RedisKey> claimedBuffers, CancellationToken cancellationToken)
        {
            RedisKey bufferKey = RedisSessionCache.GoldBufferKey(playerId);
            var (delta, _) = await ClaimAsync(db, redisDb, bufferKey, flushId, cancellationToken);
            if (delta == 0L)
            {
                return;
            }

            // Modul: an upsert (CommodityLedger), task 44. Same increment, same
            // transaction; only the row creation is race-free now.
            // GoldLedger: banks the delta; its income was tallied where it was
            // earned and is written by the checkpoint, not here.
            await CommodityLedger.AddAsync(db, playerId, "gold", delta);
            claimedBuffers.Add(bufferKey);
        }

        // Modul 16: applies a buffered wood/stone/iron_ore delta to CommodityRecords,
        // mirroring ApplyGoldDeltaAsync. Records the buffer so the caller can settle
        // its claim once the surrounding transaction commits.
        private static async Task ApplyCommodityDeltaAsync(FolkIdleDbContext db, IDatabase redisDb, long playerId, RedisKey bufferKey, string itemId, string flushId, List<RedisKey> claimedBuffers, CancellationToken cancellationToken)
        {
            var (delta, _) = await ClaimAsync(db, redisDb, bufferKey, flushId, cancellationToken);
            if (delta == 0L)
            {
                return;
            }

            await CommodityLedger.AddAsync(db, playerId, itemId, delta);
            // Task 79: live village production is gathered material, recorded
            // where it is banked - the claim is settled only after this
            // transaction commits, so the row follows the stack exactly.
            await MaterialLedger.RecordAsync(db, playerId, MaterialFlowDirection.Gathered, itemId, delta);
            claimedBuffers.Add(bufferKey);
        }

        private static int ReadInt(HashEntry[] entries, string field, int fallback)
        {
            long value = ReadLong(entries, field, fallback);
            if (value > int.MaxValue) return int.MaxValue;
            if (value < int.MinValue) return int.MinValue;
            return (int)value;
        }

        private static long ReadLong(HashEntry[] entries, string field, long fallback)
        {
            for (int i = 0; i < entries.Length; i++)
            {
                if (entries[i].Name == field && TryReadLong(entries[i].Value, out long value))
                {
                    return value;
                }
            }

            return fallback;
        }

        private static double ReadDouble(HashEntry[] entries, string field, double fallback)
        {
            for (int i = 0; i < entries.Length; i++)
            {
                if (entries[i].Name == field && double.TryParse(entries[i].Value.ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out double value))
                {
                    return value;
                }
            }

            return fallback;
        }

        private static bool TryReadLong(RedisValue value, out long result)
        {
            if (value.IsNull)
            {
                result = 0L;
                return false;
            }

            return long.TryParse(value.ToString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out result);
        }
    }
}
