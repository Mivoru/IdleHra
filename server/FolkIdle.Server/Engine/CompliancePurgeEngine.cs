using System;
using System.Collections.Generic;
using System.Data;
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
    public sealed class CompliancePurgeEngine
    {
        private readonly IServiceProvider _serviceProvider;
        private readonly IConnectionMultiplexer? _redis;
        private readonly StateCheckpointManager? _checkpointManager;
        private readonly PlayerSessionRegistry _playerRegistry;

        internal const int PurgeAttempts = 3;

        // Test seams. LeaveGuildForTests replaces the guild leave (a test can
        // make it do nothing, as LeaveAsync does when it fails);
        // BeforeCommitForTests runs inside the purge transaction just before
        // the commit (a test can make it throw).
        internal Func<long, Task>? LeaveGuildForTests { get; set; }
        internal Func<FolkIdleDbContext, Task>? BeforeCommitForTests { get; set; }

        private readonly ErasureJournal? _journal;

        /// <summary>
        /// Raised after an erasure commits, with the player id and account id.
        /// Program.cs uses it to drop the account from the network layer's
        /// auth caches, so a token issued before the erasure stops resolving
        /// to the erased player at once rather than after its 24 hours.
        /// </summary>
        public event Action<long, Guid>? AccountErased;

        public CompliancePurgeEngine(IServiceProvider serviceProvider, IConnectionMultiplexer? redis, StateCheckpointManager? checkpointManager = null, PlayerSessionRegistry? playerRegistry = null, ErasureJournal? journal = null)
        {
            _journal = journal;
            _serviceProvider = serviceProvider;
            _redis = redis;
            _checkpointManager = checkpointManager;
            _playerRegistry = playerRegistry ?? new PlayerSessionRegistry();
        }

        public void QueueGdprPurge(long playerId)
        {
            if (playerId <= 0)
            {
                return;
            }

            _ = Task.Run(() => PurgeWithRetryAsync(playerId));
        }

        /// <summary>
        /// Runs the purge until the account is gone, a bounded number of times.
        ///
        /// Modul: AN ERASURE REQUEST IS NOT BEST-EFFORT (audit 2026-11-02). The
        /// purge locks the PlayerRecords row FOR UPDATE inside a Serializable
        /// transaction, and the request arrives from a live session - whose
        /// last checkpoint may still be on the CheckpointWriter, writing that
        /// same row. A lost race (40001) rolled the purge back with one console
        /// line and nothing ever asked again, while the session had already
        /// been closed as if the account were gone. Now: the session's queued
        /// flushes finish first, a failed attempt is retried, and an account
        /// that survives every attempt is logged as needing erasure by hand.
        /// </summary>
        internal async Task<bool> PurgeWithRetryAsync(long playerId)
        {
            try
            {
                // R8: write-ahead. On the journal before anything is erased, so
                // an erasure that fails or is cut short is finished by the next
                // sweep, and a restored backup cannot bring it back. A journal
                // that cannot be written does not stop the erasure the player
                // asked for; it is reported, because that one id is then
                // unprotected against a restore.
                if (_journal != null)
                {
                    try
                    {
                        await _journal.RecordAsync(playerId, DateTimeOffset.UtcNow);
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"ERASURE JOURNAL WRITE FAILED for player {playerId} ({ex.Message}). The erasure goes ahead; add the id to {_journal.FilePath} by hand.");
                    }
                }

                if (_checkpointManager != null)
                {
                    await _checkpointManager.WaitForPendingFlushesAsync(playerId);
                }

                for (int attempt = 1; attempt <= PurgeAttempts; attempt++)
                {
                    // Every attempt leaves first: a player who left on an
                    // earlier attempt is no member now, so this does nothing
                    // and sends no second notice.
                    await LeaveGuildBeforeErasureAsync(playerId);
                    if (await ExecuteGdprPurgeAsync(playerId)) return true;
                    if (!await PlayerExistsAsync(playerId)) return true;
                    if (attempt < PurgeAttempts) await Task.Delay(200 * attempt);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"GDPR purge for player {playerId} threw: {ex.Message}");
            }

            Console.WriteLine($"GDPR PURGE FAILED for player {playerId} after {PurgeAttempts} attempts - the account still exists and must be erased by hand.");
            return false;
        }

        // Modul: F6. A member's row cannot simply be deleted: a leader who
        // vanished would leave a guild nobody leads, and a last member a guild
        // nobody is in. Leaving through the guild engine hands the guild on
        // or closes it, the same as the Leave button.
        //
        // Modul: THE ERASURE IS TWO COMMITTED STEPS, AND EACH IS A STATE THE
        // GAME ALREADY KNOWS (owner blockers 1 and 2, 2026-12-10).
        //   1. Leave the guild: its own transaction, and its notice to the
        //      other members is queued only after that commit (LeaveAsync).
        //   2. Erase: one Serializable transaction, which first checks that
        //      no membership row is left and refuses otherwise.
        // So a leave that failed - LeaveAsync logs the exception and returns
        // "not left", the same as for a player who was in no guild - can no
        // longer be followed by a purge that deletes the membership row
        // anyway and leaves a guild with no leader. And an erasure that rolls
        // back after step 1 leaves a player who has left their guild: true,
        // consistent, and what the notice said. A retry leaves again, finds
        // no membership and sends nothing.
        private async Task LeaveGuildBeforeErasureAsync(long playerId)
        {
            if (LeaveGuildForTests != null)
            {
                await LeaveGuildForTests(playerId);
                return;
            }

            var retrying = _serviceProvider.GetService<RetryingDbContextOptions>();
            if (retrying == null)
            {
                return;
            }

            await new GuildManagementEngine(retrying, _playerRegistry).LeaveAsync(playerId);
        }

        private async Task<bool> PlayerExistsAsync(long playerId)
        {
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            return await db.PlayerRecords.AsNoTracking().AnyAsync(p => p.Id == playerId);
        }

        private async Task EraseRedisWithRetryAsync(long playerId)
        {
            if (_redis == null)
            {
                return;
            }

            for (int attempt = 1; attempt <= PurgeAttempts; attempt++)
            {
                try
                {
                    await EraseRedisAsync(_redis, playerId);
                    return;
                }
                catch (Exception ex) when (ex is RedisException || ex is TimeoutException)
                {
                    if (attempt == PurgeAttempts)
                    {
                        Console.WriteLine($"GDPR PURGE: Redis erasure for player {playerId} failed ({ex.Message}). The database is erased; run CompliancePurgeEngine.EraseRedisAsync for this player again.");
                        return;
                    }

                    await Task.Delay(200 * attempt);
                }
            }
        }

        /// <summary>
        /// Removes everything Redis holds about one player
        /// (AccountErasurePlan.RedisKeys). Safe to run again.
        /// </summary>
        internal static async Task EraseRedisAsync(IConnectionMultiplexer redis, long playerId)
        {
            var redisDb = redis.GetDatabase();
            await redisDb.KeyDeleteAsync(new RedisKey[]
            {
                RedisSessionCache.SessionStateKey(playerId),
                RedisSessionCache.GoldBufferKey(playerId),
                RedisSessionCache.WoodBufferKey(playerId),
                RedisSessionCache.StoneBufferKey(playerId),
                RedisSessionCache.IronOreBufferKey(playerId),
                PushNotificationTriggerEngine.PushTokenCacheKey(playerId),
                RedisPlayerSessionLock.LockKey(playerId),
                RedisPlayerSessionLock.GenerationKey(playerId),
                TelemetryStreamer.LastEventKey(playerId),
            });
            await redisDb.SetRemoveAsync(RedisSessionCache.DirtyPlayersSetKey, playerId);
            await redisDb.SortedSetRemoveAsync(LeaderboardCronEngine.MasteryBoardKey, playerId);

            // Fields and members that start with the id. The separator in the
            // pattern keeps player 12 from matching player 123.
            var hotCounts = new List<RedisValue>();
            await foreach (var entry in redisDb.HashScanAsync(TelemetryStreamer.HotCountsKey, $"{playerId}:*"))
            {
                hotCounts.Add(entry.Name);
            }

            if (hotCounts.Count > 0)
            {
                await redisDb.HashDeleteAsync(TelemetryStreamer.HotCountsKey, hotCounts.ToArray());
            }

            var triggers = new List<RedisValue>();
            await foreach (var entry in redisDb.SortedSetScanAsync(PushNotificationTriggerEngine.DelayedTriggerZSetKey, $"{playerId}|*"))
            {
                triggers.Add(entry.Element);
            }

            if (triggers.Count > 0)
            {
                await redisDb.SortedSetRemoveAsync(PushNotificationTriggerEngine.DelayedTriggerZSetKey, triggers.ToArray());
            }

            // World boss contributions: one hash per boss instance, a field per
            // player. The live instance id is not the purge's to know, and the
            // keys are few, so they are found by pattern on the primary.
            foreach (var endpoint in redis.GetEndPoints())
            {
                var server = redis.GetServer(endpoint);
                if (!server.IsConnected || server.IsReplica)
                {
                    continue;
                }

                await foreach (var key in server.KeysAsync(redisDb.Database, "boss:*:contributions"))
                {
                    await redisDb.HashDeleteAsync(key, playerId);
                }
            }
        }

        /// <summary>
        /// Deletes or rewrites every row that names the player, by player id:
        /// everything in AccountErasurePlan except the account row, the
        /// AccountId tables and guild membership. Shared by the purge and by
        /// the journal sweep's late-row pass.
        /// </summary>
        private static async Task<int> EraseRowsAsync(FolkIdleDbContext db, long playerId, CancellationToken ct)
        {
            int rows = 0;
            // Modul: F6. Rows found through the player's other rows go
            // first, while the rows that find them still exist.
            rows += await db.Database.ExecuteSqlRawAsync(
                "DELETE FROM character_lineage_registry WHERE \"CharacterId\" IN (SELECT \"Id\" FROM characters WHERE \"PlayerId\" = {0})",
                new object[] { playerId }, ct);
            rows += await db.Database.ExecuteSqlRawAsync(
                "DELETE FROM \"GuildTradeListings\" WHERE \"MarketOrderRecordId\" IN (SELECT \"Id\" FROM \"MarketOrderRecords\" WHERE \"SellerId\" = {0}) " +
                "OR \"MarketEquipmentInstanceId\" IN (SELECT \"Id\" FROM \"MarketEquipmentInstances\" WHERE \"PlayerId\" = {0})",
                new object[] { playerId }, ct);
            rows += await db.Database.ExecuteSqlRawAsync("DELETE FROM \"MarketOrderRecords\" WHERE \"SellerId\" = {0}", new object[] { playerId }, ct);

            // Every table whose rows are the player's own. The table names
            // come from AccountErasurePlan, a constant list, never from
            // input; the player id is a parameter.
            foreach (string table in AccountErasurePlan.DeletedByPlayerId)
            {
                string deleteSql = "DELETE FROM \"" + table + "\" WHERE \"PlayerId\" = {0}";
                rows += await db.Database.ExecuteSqlRawAsync(deleteSql, new object[] { playerId }, ct);
            }

            // R1: payment records stay, without the player.
            foreach (string table in AccountErasurePlan.KeptWithoutThePlayer.Keys)
            {
                string dissociateSql = "UPDATE \"" + table + "\" SET \"PlayerId\" = 0 WHERE \"PlayerId\" = {0}";
                rows += await db.Database.ExecuteSqlRawAsync(dissociateSql, new object[] { playerId }, ct);
            }

            // Rows that name the player beside someone else.
            rows += await db.Database.ExecuteSqlRawAsync("DELETE FROM \"PlayerRelationships\" WHERE \"PlayerId\" = {0} OR \"TargetPlayerId\" = {0}", new object[] { playerId }, ct);
            rows += await db.Database.ExecuteSqlRawAsync("DELETE FROM cosmetic_market_listings WHERE \"SellerId\" = {0}", new object[] { playerId }, ct);
            rows += await db.Database.ExecuteSqlRawAsync("DELETE FROM chat_channel_messages WHERE \"SenderPlayerId\" = {0}", new object[] { playerId }, ct);
            rows += await db.Database.ExecuteSqlRawAsync("DELETE FROM conversation_messages WHERE \"LowPlayerId\" = {0} OR \"HighPlayerId\" = {0}", new object[] { playerId }, ct);
            // Modul: R3 (owner, 2026-12-10): ids set to 0 are not
            // anonymisation on their own. The order id leads back to the
            // seller, the item and commodity row ids to whoever holds
            // them, and a millisecond timestamp can match a chat line or
            // a mail. What stays - item, quality, price and the day - is
            // what the public price chart already shows for every trade.
            // The order id stays when the erased player only bought: it is
            // the other player's sell order, and their "sold" check reads
            // it. Prices are untouched, so price history and the rolling
            // average move by at most a day's placement of these trades.
            rows += await db.Database.ExecuteSqlRawAsync(
                "UPDATE historical_market_archives SET " +
                "\"OriginalOrderId\" = CASE WHEN \"SellerId\" = {0} THEN 0 ELSE \"OriginalOrderId\" END, " +
                "\"SellerId\" = CASE WHEN \"SellerId\" = {0} THEN 0 ELSE \"SellerId\" END, " +
                "\"BuyerId\" = CASE WHEN \"BuyerId\" = {0} THEN 0 ELSE \"BuyerId\" END, " +
                "\"EquipmentInstanceId\" = NULL, \"CommodityId\" = NULL, " +
                "\"ExecutionTimestampEpoch\" = \"ExecutionTimestampEpoch\" - (\"ExecutionTimestampEpoch\" % 86400000) " +
                "WHERE \"SellerId\" = {0} OR \"BuyerId\" = {0}",
                new object[] { playerId }, ct);
            return rows;
        }

        /// <summary>
        /// For a journaled player whose account row is already gone: removes
        /// rows a late request wrote after the erasure. Returns how many.
        /// </summary>
        /// <remarks>
        /// Modul: owner 2026-12-10, "late writes". A request that resolved the
        /// player before the erasure committed can still write a row after it
        /// - the window is milliseconds since AccountErased clears the auth
        /// caches, but it is not zero. Guild membership is left to the full
        /// purge's rules: a membership row here is only deleted when it is not
        /// a leader's, and a leader's is reported for a hand fix, as the
        /// one-time cleanup script does.
        /// </remarks>
        internal async Task<int> EraseLateRowsAsync(long playerId)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, timeout.Token);
            try
            {
                if (await db.PlayerRecords.AnyAsync(p => p.Id == playerId, timeout.Token))
                {
                    await transaction.SafeRollbackAsync(timeout.Token);
                    return 0;
                }

                int rows = await EraseRowsAsync(db, playerId, timeout.Token);
                rows += await db.Database.ExecuteSqlRawAsync(
                    "DELETE FROM \"GuildMembers\" WHERE \"PlayerId\" = {0} AND \"Role\" <> {1}",
                    new object[] { playerId, GuildManagementEngine.RoleChieftain }, timeout.Token);
                if (await db.GuildMembers.AnyAsync(m => m.PlayerId == playerId, timeout.Token))
                {
                    Console.WriteLine($"ERASURE JOURNAL: erased player {playerId} leads a guild again; promote a successor by hand.");
                }

                await transaction.CommitAsync(timeout.Token);
                return rows;
            }
            catch (Exception ex)
            {
                await transaction.SafeRollbackAsync(CancellationToken.None);
                Console.WriteLine($"ERASURE JOURNAL: late-row pass for player {playerId} failed: {ex.Message}");
                return 0;
            }
        }

        /// <summary>Runs one purge now. True when the account is gone.</summary>
        internal async Task<bool> ExecuteGdprPurgeAsync(long playerId)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, timeout.Token);

            try
            {
                var player = await db.PlayerRecords
                    .FromSqlRaw("SELECT * FROM \"PlayerRecords\" WHERE \"Id\" = {0} FOR UPDATE", playerId)
                    .SingleOrDefaultAsync(timeout.Token);

                if (player == null)
                {
                    await transaction.SafeRollbackAsync(timeout.Token);
                    return false;
                }

                // Owner blocker 1: never erase a guild member. See
                // LeaveGuildBeforeErasureAsync.
                if (await db.GuildMembers.AnyAsync(m => m.PlayerId == playerId, timeout.Token))
                {
                    await transaction.SafeRollbackAsync(timeout.Token);
                    Console.WriteLine($"GDPR purge for player {playerId} refused: still a guild member, the guild leave did not happen. Nothing was erased.");
                    return false;
                }

                await EraseRowsAsync(db, playerId, timeout.Token);

                await db.Database.ExecuteSqlRawAsync("DELETE FROM \"AccountAnalyticsLogs\" WHERE \"AccountId\" = {0}", new object[] { player.PlayerGuid }, timeout.Token);
                await db.Database.ExecuteSqlRawAsync("DELETE FROM \"AccountSecurityQuotas\" WHERE \"AccountId\" = {0}", new object[] { player.PlayerGuid }, timeout.Token);

                // Modul: A PURGED ACCOUNT MUST NOT LEAVE A WORKING CREDENTIAL
                // BEHIND, and a refresh token is one.
                //
                // Keyed on AccountId, not PlayerId - these are issued by the
                // auth routes, which run before anything has resolved a
                // PlayerRecord. RedeemRefreshTokenAsync does not check that the
                // account still exists (it has no reason to; the row IS the
                // authority), so a surviving row would go on minting valid JWTs
                // for an account that had been erased. That is both a live
                // session after a deletion request and, under GDPR, personal
                // data that was supposed to be gone.
                await db.Database.ExecuteSqlRawAsync("DELETE FROM \"PlayerRefreshTokens\" WHERE \"AccountId\" = {0}", new object[] { player.PlayerGuid }, timeout.Token);

                // Short-lived and useless once PlayerRecords is gone -
                // CompleteResetAsync cannot find the player and refuses - but
                // there is no reason to leave an hour of somebody's email
                // address's shadow lying in a table after they asked for it to
                // be erased.
                //
                // Modul: THROUGH THE MODEL, NOT A HAND-WRITTEN TABLE NAME
                // (2026-11-01). This was raw SQL against "PasswordResetTokens",
                // but the table is password_reset_tokens ([Table] on the
                // entity). Every purge threw on that line, the catch below
                // rolled the whole transaction back and printed one console
                // line - so no erasure request had ever completed. Found when
                // the same sequence was run by hand to delete the smoke-test
                // guests. ExecuteDeleteAsync asks EF for the table name.
                // F6: now one of AccountErasurePlan.DeletedByPlayerId, by the
                // name the guard test checks against the live schema.

                await db.Database.ExecuteSqlRawAsync("DELETE FROM \"PlayerRecords\" WHERE \"Id\" = {0}", new object[] { playerId }, timeout.Token);

                if (BeforeCommitForTests != null)
                {
                    await BeforeCommitForTests(db);
                }

                await transaction.CommitAsync(timeout.Token);

                try
                {
                    AccountErased?.Invoke(playerId, player.PlayerGuid);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"GDPR purge for player {playerId}: an AccountErased handler failed: {ex.Message}");
                }

                await EraseRedisWithRetryAsync(playerId);

                // Modul: no player id on this event. The streamer writes
                // telemetry:last_event:{id} and a hot_counts field for the id
                // it is given - after the Redis erasure above, which would put
                // the erased player back into Redis.
                TelemetryStreamer.TryWrite(new TelemetryEvent
                {
                    PlayerId = 0,
                    EventType = 7,
                    Value1 = 57,
                    Value2 = 1,
                    Timestamp = Environment.TickCount64
                });
                return true;
            }
            catch (Exception ex)
            {
                await transaction.SafeRollbackAsync(CancellationToken.None);
                Console.WriteLine($"GDPR purge failed for player {playerId}: {ex.Message}");
                return false;
            }
        }
    }
}
