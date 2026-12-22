using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// F6 (release sprint 2026-12-10): an erasure request erases every table
    /// that names the player, except the ones the plan keeps on purpose.
    /// </summary>
    /// <remarks>
    /// Modul: THE SCHEMA IS THE CHECKLIST, NOT A LIST SOMEONE REMEMBERED. The
    /// old purge named 13 tables and was right about each of them; it was
    /// wrong about the 59 nobody listed. The guard below reads the live
    /// schema for every column that names a player, a character or an
    /// account, so a table added next month fails here until someone decides
    /// what an erasure does to it.
    /// </remarks>
    [Collection("Postgres collection")]
    public class AccountErasureTests
    {
        // Columns that name a person (or a person's character) in this schema.
        private static readonly string[] PersonColumns =
        {
            "PlayerId", "CharacterId", "AccountId", "SellerId", "BuyerId",
            "SenderPlayerId", "RecipientPlayerId", "TargetPlayerId",
            "LowPlayerId", "HighPlayerId", "ParentMaternalId", "ParentPaternalId",
        };

        private readonly PostgresTestFixture _fixture;

        public AccountErasureTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public async Task EveryTableThatNamesAPlayer_HasAnAnswerInTheErasurePlan()
        {
            var planned = new HashSet<string>(AccountErasurePlan.DeletedByPlayerId, StringComparer.Ordinal);
            planned.UnionWith(AccountErasurePlan.HandledSeparately.Keys);
            planned.UnionWith(AccountErasurePlan.KeptWithoutThePlayer.Keys);

            int sections = AccountErasurePlan.DeletedByPlayerId.Length + AccountErasurePlan.HandledSeparately.Count + AccountErasurePlan.KeptWithoutThePlayer.Count;
            Assert.True(planned.Count == sections, "A table is listed in two sections of AccountErasurePlan.");

            var personTables = await QueryStringsAsync(
                "SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = ANY(@p0)",
                PersonColumns);

            var unplanned = personTables.Where(t => !planned.Contains(t)).OrderBy(t => t).ToArray();
            Assert.True(unplanned.Length == 0,
                "These tables name a player but AccountErasurePlan says nothing about them - decide whether an erasure deletes, anonymises or keeps them: "
                + string.Join(", ", unplanned));

            var allTables = await QueryStringsAsync(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> ALL(@p0)",
                Array.Empty<string>());
            var missing = planned.Where(t => !allTables.Contains(t)).OrderBy(t => t).ToArray();
            Assert.True(missing.Length == 0, "AccountErasurePlan names tables the schema does not have: " + string.Join(", ", missing));

            var byPlayerIdWithoutTheColumn = (await QueryStringsAsync(
                    "SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'PlayerId' AND table_name = ANY(@p0)",
                    AccountErasurePlan.DeletedByPlayerId));
            var lacking = AccountErasurePlan.DeletedByPlayerId.Where(t => !byPlayerIdWithoutTheColumn.Contains(t)).ToArray();
            Assert.True(lacking.Length == 0, "Deleted by PlayerId, but has no PlayerId column: " + string.Join(", ", lacking));

            var keptWithTheColumn = await QueryStringsAsync(
                "SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'PlayerId' AND table_name = ANY(@p0)",
                AccountErasurePlan.KeptWithoutThePlayer.Keys.ToArray());
            Assert.Equal(AccountErasurePlan.KeptWithoutThePlayer.Count, keptWithTheColumn.Count);
        }

        [Fact]
        public async Task APurgeEmptiesEveryPlannedTable_KeepsTheAllowList_AndSparesOtherPlayers()
        {
            long playerId = 9_500_000 + Random.Shared.Next(1, 99_999);
            long otherId = playerId + 100_000;
            Guid accountId = Guid.NewGuid();
            Guid characterId = Guid.NewGuid();

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = accountId, AuthenticatorToken = Guid.NewGuid() });
                db.PlayerRecords.Add(new PlayerRecord { Id = otherId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
                await db.SaveChangesAsync();
            }

            long keptBefore0 = 0;
            foreach (string table in AccountErasurePlan.KeptWithoutThePlayer.Keys)
            {
                keptBefore0 += await CountAsync(table, "PlayerId", 0L);
            }

            // One row of the player's in every table the plan deletes, and in
            // every table it keeps - and one of another player's beside it.
            foreach (string table in AccountErasurePlan.DeletedByPlayerId.Concat(AccountErasurePlan.KeptWithoutThePlayer.Keys))
            {
                if (table == "masterwork_offers") continue;
                await InsertRowAsync(table, new Dictionary<string, object> { ["PlayerId"] = playerId });
                await InsertRowAsync(table, new Dictionary<string, object> { ["PlayerId"] = otherId });
            }

            // One offer per piece: its key IS the piece, so each player's offer
            // stands on that player's own.
            await ExecAsync("INSERT INTO masterwork_offers (\"EquipmentInstanceId\", \"PlayerId\", \"OptionsJson\") " +
                "SELECT \"Id\", \"PlayerId\", '{}' FROM \"EquipmentInstances\" WHERE \"PlayerId\" IN (@p0, @p1)", playerId, otherId);

            await ExecAsync("UPDATE characters SET \"Id\" = @p0 WHERE \"PlayerId\" = @p1", characterId, playerId);
            await InsertRowAsync("character_lineage_registry", new Dictionary<string, object> { ["CharacterId"] = characterId });
            await InsertRowAsync("PlayerRelationships", new Dictionary<string, object> { ["PlayerId"] = otherId, ["TargetPlayerId"] = playerId });
            await InsertRowAsync("conversation_messages", new Dictionary<string, object>
            {
                ["LowPlayerId"] = playerId, ["HighPlayerId"] = otherId, ["SenderPlayerId"] = otherId, ["RecipientPlayerId"] = playerId,
            });
            await InsertRowAsync("chat_channel_messages", new Dictionary<string, object> { ["SenderPlayerId"] = playerId });
            await InsertRowAsync("cosmetic_market_listings", new Dictionary<string, object> { ["SellerId"] = playerId });
            // R3: one trade where the erased player sold, one where they bought.
            const long SoldAt = 1_700_000_123_456L;
            const long DayStart = SoldAt - (SoldAt % 86_400_000L);
            long sellOrder = playerId * 10 + 1, buyFromOrder = playerId * 10 + 2;
            await InsertRowAsync("historical_market_archives", new Dictionary<string, object>
            {
                ["BuyerId"] = otherId, ["SellerId"] = playerId, ["OriginalOrderId"] = sellOrder,
                ["EquipmentInstanceId"] = 77L, ["CommodityId"] = 78L, ["ExecutionTimestampEpoch"] = SoldAt, ["ExecutionPrice"] = 1234L,
            });
            await InsertRowAsync("historical_market_archives", new Dictionary<string, object>
            {
                ["BuyerId"] = playerId, ["SellerId"] = otherId, ["OriginalOrderId"] = buyFromOrder,
                ["EquipmentInstanceId"] = 79L, ["ExecutionTimestampEpoch"] = SoldAt, ["ExecutionPrice"] = 4321L,
            });
            await InsertRowAsync("AccountAnalyticsLogs", new Dictionary<string, object> { ["AccountId"] = accountId });
            await InsertRowAsync("AccountSecurityQuotas", new Dictionary<string, object> { ["AccountId"] = accountId });

            var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null);
            Assert.True(await engine.ExecuteGdprPurgeAsync(playerId), "the purge reported failure - see the console line it printed");

            foreach (string table in AccountErasurePlan.DeletedByPlayerId)
            {
                Assert.True(await CountAsync(table, "PlayerId", playerId) == 0, $"{table} kept the erased player's row");
                Assert.True(await CountAsync(table, "PlayerId", otherId) == 1, $"{table} lost another player's row");
            }

            long keptAfter0 = 0;
            foreach (string table in AccountErasurePlan.KeptWithoutThePlayer.Keys)
            {
                Assert.True(await CountAsync(table, "PlayerId", playerId) == 0, $"{table} still names the erased player");
                Assert.True(await CountAsync(table, "PlayerId", otherId) == 1, $"{table} lost another player's row");
                keptAfter0 += await CountAsync(table, "PlayerId", 0L);
            }

            // R1: the payment rows are still there, now without the player.
            Assert.Equal(keptBefore0 + AccountErasurePlan.KeptWithoutThePlayer.Count, keptAfter0);

            Assert.Equal(0, await CountAsync("PlayerRecords", "Id", playerId));
            Assert.Equal(1, await CountAsync("PlayerRecords", "Id", otherId));
            Assert.Equal(0, await CountAsync("character_lineage_registry", "CharacterId", characterId));
            Assert.Equal(0, await CountAsync("PlayerRelationships", "TargetPlayerId", playerId));
            Assert.Equal(0, await CountAsync("conversation_messages", "LowPlayerId", playerId));
            Assert.Equal(0, await CountAsync("chat_channel_messages", "SenderPlayerId", playerId));
            Assert.Equal(0, await CountAsync("cosmetic_market_listings", "SellerId", playerId));
            Assert.Equal(0, await CountAsync("historical_market_archives", "SellerId", playerId));
            Assert.Equal(0, await CountAsync("historical_market_archives", "BuyerId", playerId));

            // R3: the trade they sold - no order id, no row ids, the day only,
            // the price as it was, the buyer's side intact.
            Assert.Equal("0|0|||" + DayStart + "|1234", await ArchiveRowAsync("\"BuyerId\" = " + otherId + " AND \"ExecutionPrice\" = 1234"));
            // The trade they bought: the seller's order id stays, the seller's
            // "sold" check reads it.
            Assert.Equal(buyFromOrder + "|" + otherId + "|||" + DayStart + "|4321", await ArchiveRowAsync("\"SellerId\" = " + otherId + " AND \"ExecutionPrice\" = 4321"));
            Assert.Equal(0, await CountAsync("AccountAnalyticsLogs", "AccountId", accountId));
            Assert.Equal(0, await CountAsync("AccountSecurityQuotas", "AccountId", accountId));
        }

        [Fact]
        public async Task AnErasedGuildLeader_HandsTheGuildOn()
        {
            long leaderId = 9_600_000 + Random.Shared.Next(1, 99_999);
            long memberId = leaderId + 100_000;
            long guildId;

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var guild = new GuildRecord { Name = "Erasure " + leaderId, ActiveMembers = 2, MaxMembers = 20 };
                db.GuildRecords.Add(guild);
                await db.SaveChangesAsync();
                guildId = guild.Id;

                db.PlayerRecords.Add(new PlayerRecord { Id = leaderId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), GuildId = guildId });
                db.PlayerRecords.Add(new PlayerRecord { Id = memberId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), GuildId = guildId });
                db.GuildMembers.Add(new GuildMember { GuildId = guildId, PlayerId = leaderId, Role = GuildManagementEngine.RoleChieftain });
                db.GuildMembers.Add(new GuildMember { GuildId = guildId, PlayerId = memberId, Role = 0 });
                await db.SaveChangesAsync();
            }

            var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null);
            Assert.True(await engine.PurgeWithRetryAsync(leaderId));

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.False(await verify.GuildMembers.AnyAsync(m => m.PlayerId == leaderId));
            var successor = await verify.GuildMembers.SingleAsync(m => m.PlayerId == memberId);
            Assert.Equal(GuildManagementEngine.RoleChieftain, successor.Role);
            Assert.Equal(1, (await verify.GuildRecords.SingleAsync(g => g.Id == guildId)).ActiveMembers);
        }

        // Owner blocker 1 (2026-12-10): LeaveAsync logs its own failure and
        // reports "not left", the same as for a player in no guild. The purge
        // used to delete the membership row anyway, leaving a guild whose
        // leader no longer existed. Now it refuses and erases nothing.
        [Fact]
        public async Task AFailedGuildLeave_StopsTheErasure_AndKeepsEverything()
        {
            var (leaderId, memberId, guildId) = await SeedGuildAsync(9_700_000);
            await InsertRowAsync("characters", new Dictionary<string, object> { ["PlayerId"] = leaderId });

            var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null)
            {
                LeaveGuildForTests = _ => Task.CompletedTask,
            };
            Assert.False(await engine.PurgeWithRetryAsync(leaderId));

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.True(await verify.PlayerRecords.AnyAsync(p => p.Id == leaderId));
            Assert.Equal(1, await CountAsync("characters", "PlayerId", leaderId));
            Assert.Equal(GuildManagementEngine.RoleChieftain, (await verify.GuildMembers.SingleAsync(m => m.PlayerId == leaderId)).Role);
            Assert.Equal(0, (await verify.GuildMembers.SingleAsync(m => m.PlayerId == memberId)).Role);
            Assert.Equal(2, (await verify.GuildRecords.SingleAsync(g => g.Id == guildId)).ActiveMembers);
        }

        // Owner blocker 2 (2026-12-10): no guild member may hear about a
        // change the database does not hold, and a retried purge must not
        // tell them twice. The leave commits on its own, so its one notice is
        // true even when every erasure attempt after it rolls back.
        [Fact]
        public async Task ARolledBackErasure_SendsOnlyTheNoticeOfTheCommittedLeave_AndARetryAddsNone()
        {
            var (leaderId, memberId, guildId) = await SeedGuildAsync(9_800_000);
            await InsertRowAsync("characters", new Dictionary<string, object> { ["PlayerId"] = leaderId });

            var registry = new PlayerSessionRegistry();
            var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null, checkpointManager: null, playerRegistry: registry)
            {
                BeforeCommitForTests = _ => throw new InvalidOperationException("injected failure before the commit"),
            };
            Assert.False(await engine.PurgeWithRetryAsync(leaderId));

            await using (var verify = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                // Every attempt rolled back: the account and its rows are there.
                Assert.True(await verify.PlayerRecords.AnyAsync(p => p.Id == leaderId));
                Assert.Equal(1, await CountAsync("characters", "PlayerId", leaderId));
                // The leave committed, and it is exactly what the notice says.
                Assert.False(await verify.GuildMembers.AnyAsync(m => m.PlayerId == leaderId));
                Assert.Equal(GuildManagementEngine.RoleChieftain, (await verify.GuildMembers.SingleAsync(m => m.PlayerId == memberId)).Role);
            }

            var notices = registry.GuildMembershipChangeQueue.ToArray();
            var notice = Assert.Single(notices);
            Assert.Equal(leaderId, notice.PlayerId);
            Assert.Equal(guildId, notice.OldGuildId);
            Assert.Equal(0, notice.NewGuildId);

            engine.BeforeCommitForTests = null;
            Assert.True(await engine.PurgeWithRetryAsync(leaderId));
            Assert.Single(registry.GuildMembershipChangeQueue.ToArray());
            Assert.Equal(0, await CountAsync("characters", "PlayerId", leaderId));
        }

        // Owner blocker 3 (2026-12-10): one key of every category in
        // AccountErasurePlan.RedisKeys, for the erased player and for another.
        [Fact]
        public async Task TheErasureClearsEveryRedisKeyOfThePlayer_SparesOthers_AndCanRunAgain()
        {
            var redis = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();
            var rdb = redis.GetDatabase();
            long playerId = 9_900_000 + Random.Shared.Next(1, 99_999);
            long otherId = playerId * 10 + 3; // shares the erased id as a prefix
            RedisKey bossKey = WorldBossEngine.ContributionKey((uint)(4_000_000_000L + Random.Shared.Next(1, 1_000_000)));

            async Task SeedAsync(long id)
            {
                await rdb.HashSetAsync(RedisSessionCache.SessionStateKey(id), "x", 1);
                await rdb.HashSetAsync(RedisSessionCache.GoldBufferKey(id), "delta", 1);
                await rdb.HashSetAsync(RedisSessionCache.WoodBufferKey(id), "delta", 1);
                await rdb.HashSetAsync(RedisSessionCache.StoneBufferKey(id), "delta", 1);
                await rdb.HashSetAsync(RedisSessionCache.IronOreBufferKey(id), "delta", 1);
                await rdb.HashSetAsync(PushNotificationTriggerEngine.PushTokenCacheKey(id), "t", 1);
                await rdb.StringSetAsync(RedisPlayerSessionLock.LockKey(id), "token");
                await rdb.StringIncrementAsync(RedisPlayerSessionLock.GenerationKey(id));
                await rdb.HashSetAsync(TelemetryStreamer.LastEventKey(id), "event_type", 7);
                await rdb.HashIncrementAsync(TelemetryStreamer.HotCountsKey, $"{id}:7", 1);
                await rdb.HashIncrementAsync(TelemetryStreamer.HotCountsKey, $"{id}:5", 1);
                await rdb.SetAddAsync(RedisSessionCache.DirtyPlayersSetKey, id);
                await rdb.SortedSetAddAsync(PushNotificationTriggerEngine.DelayedTriggerZSetKey, $"{id}|1|0", 1);
                await rdb.SortedSetAddAsync(LeaderboardCronEngine.MasteryBoardKey, id, 1);
                await rdb.HashIncrementAsync(bossKey, id, 10);
            }

            async Task<string[]> LeftAsync(long id)
            {
                var left = new List<string>();
                foreach (var key in new[]
                {
                    RedisSessionCache.SessionStateKey(id), RedisSessionCache.GoldBufferKey(id), RedisSessionCache.WoodBufferKey(id),
                    RedisSessionCache.StoneBufferKey(id), RedisSessionCache.IronOreBufferKey(id), PushNotificationTriggerEngine.PushTokenCacheKey(id),
                    RedisPlayerSessionLock.LockKey(id), RedisPlayerSessionLock.GenerationKey(id), TelemetryStreamer.LastEventKey(id),
                })
                {
                    if (await rdb.KeyExistsAsync(key)) left.Add(key.ToString());
                }

                if (await rdb.HashExistsAsync(TelemetryStreamer.HotCountsKey, $"{id}:7")) left.Add("hot_counts 7");
                if (await rdb.HashExistsAsync(TelemetryStreamer.HotCountsKey, $"{id}:5")) left.Add("hot_counts 5");
                if (await rdb.SetContainsAsync(RedisSessionCache.DirtyPlayersSetKey, id)) left.Add("dirty set");
                if (await rdb.SortedSetScoreAsync(PushNotificationTriggerEngine.DelayedTriggerZSetKey, $"{id}|1|0") != null) left.Add("delayed trigger");
                if (await rdb.SortedSetScoreAsync(LeaderboardCronEngine.MasteryBoardKey, id) != null) left.Add("mastery board");
                if (await rdb.HashExistsAsync(bossKey, id)) left.Add("boss contribution");
                return left.ToArray();
            }

            try
            {
                await SeedAsync(playerId);
                await SeedAsync(otherId);
                await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                {
                    db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
                    await db.SaveChangesAsync();
                }

                // Through the purge, the way an erasure request runs it.
                var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis);
                Assert.True(await engine.ExecuteGdprPurgeAsync(playerId));
                Assert.Empty(await LeftAsync(playerId));
                Assert.Equal(15, (await LeftAsync(otherId)).Length);

                // Again, after nothing is left: no error, nothing else touched.
                await CompliancePurgeEngine.EraseRedisAsync(redis, playerId);
                Assert.Empty(await LeftAsync(playerId));
                Assert.Equal(15, (await LeftAsync(otherId)).Length);
            }
            finally
            {
                await CompliancePurgeEngine.EraseRedisAsync(redis, otherId);
                await rdb.KeyDeleteAsync(bossKey);
            }
        }

        // R8 (owner, 2026-12-10): the journal is written BEFORE the erasure,
        // so an erasure that rolled back is still owed, and the sweep pays it.
        [Fact]
        public async Task TheJournalIsWrittenFirst_SoAFailedErasureIsFinishedByTheSweep()
        {
            string journalPath = TempJournalPath();
            try
            {
                long playerId = 9_910_000 + Random.Shared.Next(1, 9_999);
                await AddPlayerWithACharacterAsync(playerId);

                var journal = new ErasureJournal(journalPath);
                var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null, journal: journal)
                {
                    BeforeCommitForTests = _ => throw new InvalidOperationException("injected failure before the commit"),
                };
                Assert.False(await engine.PurgeWithRetryAsync(playerId));
                Assert.Equal(1, await CountAsync("PlayerRecords", "Id", playerId));
                Assert.Contains(playerId, (await journal.ReadAsync()).Select(e => e.PlayerId));

                engine.BeforeCommitForTests = null;
                var result = await new ErasureJournalSweeper(_fixture.ServiceProvider, null, engine, journal).RunOnceAsync(DateTimeOffset.UtcNow);
                Assert.Equal(1, result.Reerased);
                Assert.Equal(0, await CountAsync("PlayerRecords", "Id", playerId));
                Assert.Equal(0, await CountAsync("characters", "PlayerId", playerId));
            }
            finally
            {
                File.Delete(journalPath);
            }
        }

        // R8 (owner, 2026-12-10): "restore a backup made before the erasure,
        // start the app the way the restore procedure does, and check that
        // neither the account nor its data comes back". With the real tools:
        // pg_dump before the erasure, pg_restore --clean after it (the
        // runbook's command), then the start-up pass.
        [Fact]
        public async Task ARestoredBackupFromBeforeTheErasure_DoesNotBringTheAccountBack()
        {
            string dbName = "erasure_restore_" + Guid.NewGuid().ToString("N").Substring(0, 8);
            string dump = "/tmp/" + dbName + ".dump";
            string journalPath = TempJournalPath();
            string connection = new Npgsql.NpgsqlConnectionStringBuilder(_fixture.ConnectionString) { Database = dbName }.ConnectionString;
            await ExecAsync("CREATE DATABASE " + dbName);
            try
            {
                var services = new ServiceCollection();
                services.AddDbContext<FolkIdleDbContext>(o => o.UseNpgsql(connection));
                services.AddSingleton(new RetryingDbContextOptions(new DbContextOptionsBuilder<FolkIdleDbContext>().UseNpgsql(connection).Options));
                using var provider = services.BuildServiceProvider();
                long playerId = 9_920_000 + Random.Shared.Next(1, 9_999);
                long otherId = playerId + 100_000;

                using (var scope = provider.CreateScope())
                {
                    var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                    await db.Database.MigrateAsync();
                    db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
                    db.PlayerRecords.Add(new PlayerRecord { Id = otherId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
                    await db.SaveChangesAsync();
                }

                _connectionOverride = connection;
                await InsertRowAsync("characters", new Dictionary<string, object> { ["PlayerId"] = playerId });
                await InsertRowAsync("characters", new Dictionary<string, object> { ["PlayerId"] = otherId });
                _connectionOverride = null;

                var backup = await _fixture.ExecInPostgresAsync("pg_dump", "-U", "postgres", "-Fc", "-d", dbName, "-f", dump);
                Assert.True(backup.ExitCode == 0, backup.Stderr);

                var journal = new ErasureJournal(journalPath);
                var engine = new CompliancePurgeEngine(provider, redis: null, journal: journal);
                Assert.True(await engine.PurgeWithRetryAsync(playerId));
                Assert.Equal(0L, await CountInAsync(connection, "characters", playerId));

                Npgsql.NpgsqlConnection.ClearAllPools();
                var restore = await _fixture.ExecInPostgresAsync("pg_restore", "-U", "postgres", "-d", dbName, "--clean", "--if-exists", "--no-owner", dump);
                Assert.True(restore.ExitCode == 0, restore.Stderr);
                // The restore really brought the account back...
                Assert.Equal(1L, await CountInAsync(connection, "characters", playerId));

                // ...and the start-up pass takes it away again.
                var result = await new ErasureJournalSweeper(provider, null, engine, journal).RunOnceAsync(DateTimeOffset.UtcNow);
                Assert.Equal(1, result.Reerased);
                Assert.Equal(0L, await CountInAsync(connection, "characters", playerId));
                Assert.Equal(0L, await CountInAsync(connection, "PlayerRecords", playerId, "Id"));
                Assert.Equal(1L, await CountInAsync(connection, "characters", otherId));
                Assert.Equal(1L, await CountInAsync(connection, "PlayerRecords", otherId, "Id"));
            }
            finally
            {
                _connectionOverride = null;
                Npgsql.NpgsqlConnection.ClearAllPools();
                await _fixture.ExecInPostgresAsync("rm", "-f", dump);
                await ExecAsync("DROP DATABASE IF EXISTS " + dbName + " WITH (FORCE)");
                File.Delete(journalPath);
            }
        }

        // Owner, 2026-12-10: a write that lands after the erasure. A token
        // issued before it could still reach the server for up to 24 hours,
        // and a request already past its auth check can write a moment later.
        // The hourly pass removes both what it wrote to Postgres and to Redis.
        [Fact]
        public async Task LateWritesAfterTheErasure_AreRemovedByTheNextPass_AndOthersAreUntouched()
        {
            string journalPath = TempJournalPath();
            var redis = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();
            var rdb = redis.GetDatabase();
            long playerId = 9_930_000 + Random.Shared.Next(1, 9_999);
            long otherId = playerId + 100_000;
            try
            {
                await AddPlayerWithACharacterAsync(playerId);
                await AddPlayerWithACharacterAsync(otherId);

                var journal = new ErasureJournal(journalPath);
                var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis, journal: journal);
                Assert.True(await engine.PurgeWithRetryAsync(playerId));

                // The late writes: a row through a REST route, the keys a
                // WebSocket handshake writes before it loads the player.
                await InsertRowAsync("characters", new Dictionary<string, object> { ["PlayerId"] = playerId });
                await InsertRowAsync("player_titles", new Dictionary<string, object> { ["PlayerId"] = playerId });
                await rdb.StringIncrementAsync(RedisPlayerSessionLock.GenerationKey(playerId));
                await rdb.StringSetAsync(RedisPlayerSessionLock.LockKey(playerId), "late");

                var result = await new ErasureJournalSweeper(_fixture.ServiceProvider, redis, engine, journal).RunOnceAsync(DateTimeOffset.UtcNow);
                Assert.Equal(0, result.Reerased);
                Assert.True(result.LateRows >= 2, $"late rows removed: {result.LateRows}");
                Assert.Equal(0, await CountAsync("characters", "PlayerId", playerId));
                Assert.Equal(0, await CountAsync("player_titles", "PlayerId", playerId));
                Assert.False(await rdb.KeyExistsAsync(RedisPlayerSessionLock.GenerationKey(playerId)));
                Assert.False(await rdb.KeyExistsAsync(RedisPlayerSessionLock.LockKey(playerId)));
                Assert.Equal(1, await CountAsync("characters", "PlayerId", otherId));
                Assert.Equal(1, await CountAsync("PlayerRecords", "Id", otherId));
            }
            finally
            {
                File.Delete(journalPath);
            }
        }

        // The network layer's auth caches are emptied through this event, so
        // it must fire once per committed erasure, with the account id, and
        // never for one that rolled back.
        [Fact]
        public async Task AccountErased_FiresAfterTheCommit_Only()
        {
            long playerId = 9_940_000 + Random.Shared.Next(1, 9_999);
            Guid accountId = await AddPlayerWithACharacterAsync(playerId);
            var fired = new List<(long, Guid)>();
            var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null)
            {
                BeforeCommitForTests = _ => throw new InvalidOperationException("injected"),
            };
            engine.AccountErased += (p, a) => fired.Add((p, a));

            Assert.False(await engine.ExecuteGdprPurgeAsync(playerId));
            Assert.Empty(fired);

            engine.BeforeCommitForTests = null;
            Assert.True(await engine.ExecuteGdprPurgeAsync(playerId));
            Assert.Equal(new[] { (playerId, accountId) }, fired);
        }

        // ---------- helpers ----------

        // The helpers below write to the fixture's database, or to another
        // one while a test sets this (the restore test's own database).
        private string? _connectionOverride;

        private async Task<Npgsql.NpgsqlConnection> OpenConnectionAsync()
        {
            var connection = new Npgsql.NpgsqlConnection(_connectionOverride ?? _fixture.ConnectionString);
            await connection.OpenAsync();
            return connection;
        }

        private static string TempJournalPath() =>
            System.IO.Path.Combine(System.IO.Path.GetTempPath(), "folkidle-journal-" + Guid.NewGuid().ToString("N") + ".log");

        private async Task<Guid> AddPlayerWithACharacterAsync(long playerId)
        {
            Guid accountId = Guid.NewGuid();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = accountId, AuthenticatorToken = Guid.NewGuid() });
                await db.SaveChangesAsync();
            }

            await InsertRowAsync("characters", new Dictionary<string, object> { ["PlayerId"] = playerId });
            return accountId;
        }

        private static async Task<long> CountInAsync(string connectionString, string table, long playerId, string column = "PlayerId")
        {
            await using var connection = new Npgsql.NpgsqlConnection(connectionString);
            await connection.OpenAsync();
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT count(*) FROM \"" + table + "\" WHERE \"" + column + "\" = @v";
            command.Parameters.AddWithValue("v", playerId);
            return Convert.ToInt64(await command.ExecuteScalarAsync());
        }

        private async Task<(long LeaderId, long MemberId, long GuildId)> SeedGuildAsync(long baseId)
        {
            long leaderId = baseId + Random.Shared.Next(1, 99_999);
            long memberId = leaderId + 100_000;
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var guild = new GuildRecord { Name = "Erasure " + leaderId, ActiveMembers = 2, MaxMembers = 20 };
            db.GuildRecords.Add(guild);
            await db.SaveChangesAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = leaderId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), GuildId = guild.Id });
            db.PlayerRecords.Add(new PlayerRecord { Id = memberId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), GuildId = guild.Id });
            db.GuildMembers.Add(new GuildMember { GuildId = guild.Id, PlayerId = leaderId, Role = GuildManagementEngine.RoleChieftain });
            db.GuildMembers.Add(new GuildMember { GuildId = guild.Id, PlayerId = memberId, Role = 0 });
            await db.SaveChangesAsync();
            return (leaderId, memberId, guild.Id);
        }

        // "OriginalOrderId|SellerId|EquipmentInstanceId|CommodityId|ExecutionTimestampEpoch|ExecutionPrice"
        private async Task<string> ArchiveRowAsync(string where)
        {
            await using var connection = await OpenConnectionAsync();
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT concat_ws('|', \"OriginalOrderId\", \"SellerId\", coalesce(\"EquipmentInstanceId\"::text, ''), coalesce(\"CommodityId\"::text, ''), \"ExecutionTimestampEpoch\", \"ExecutionPrice\") FROM historical_market_archives WHERE " + where;
            return (string)(await command.ExecuteScalarAsync())!;
        }

        // Inserts one row, filling every NOT NULL column without a default
        // with a throwaway value of its type, so the test does not have to
        // know the 60 entity shapes - only the column that names the player.
        private async Task InsertRowAsync(string table, Dictionary<string, object> values)
        {
            var columns = new List<(string Name, string Type, bool Required)>();
            await using (var connection = await OpenConnectionAsync())
            {
                await using var command = connection.CreateCommand();
                command.CommandText = "SELECT column_name, data_type, is_nullable = 'NO' AND column_default IS NULL FROM information_schema.columns WHERE table_schema = 'public' AND table_name = @t";
                AddParameter(command, "t", table);
                await using var reader = await command.ExecuteReaderAsync();
                while (await reader.ReadAsync())
                {
                    columns.Add((reader.GetString(0), reader.GetString(1), reader.GetBoolean(2)));
                }
            }

            Assert.True(columns.Count > 0, $"No such table: {table}");

            // A required foreign key points at a row that must exist: the
            // first one of the referenced table, made if there is none.
            var foreignKeys = new Dictionary<string, (string Table, string Column)>(StringComparer.Ordinal);
            await using (var connection = await OpenConnectionAsync())
            {
                await using var command = connection.CreateCommand();
                command.CommandText =
                    "SELECT kcu.column_name, ccu.table_name, ccu.column_name FROM information_schema.table_constraints tc " +
                    "JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema " +
                    "JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema " +
                    "WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public' AND tc.table_name = @t";
                AddParameter(command, "t", table);
                await using var reader = await command.ExecuteReaderAsync();
                while (await reader.ReadAsync())
                {
                    foreignKeys[reader.GetString(0)] = (reader.GetString(1), reader.GetString(2));
                }
            }

            foreach (var column in columns.Where(c => c.Required && !values.ContainsKey(c.Name) && foreignKeys.ContainsKey(c.Name)))
            {
                var target = foreignKeys[column.Name];
                if (await CountAllAsync(target.Table) == 0)
                {
                    await InsertRowAsync(target.Table, new Dictionary<string, object>());
                }
            }

            var names = new List<string>();
            var expressions = new List<string>();
            var parameters = new List<object>();
            foreach (var column in columns)
            {
                if (values.TryGetValue(column.Name, out var value))
                {
                    names.Add(column.Name);
                    expressions.Add("@p" + parameters.Count);
                    parameters.Add(value);
                }
                else if (column.Required && foreignKeys.TryGetValue(column.Name, out var target))
                {
                    names.Add(column.Name);
                    expressions.Add("(SELECT \"" + target.Column + "\" FROM \"" + target.Table + "\" LIMIT 1)");
                }
                else if (column.Required)
                {
                    names.Add(column.Name);
                    expressions.Add(DummyFor(column.Type));
                }
            }

            string sql = "INSERT INTO \"" + table + "\" (" + string.Join(", ", names.Select(n => "\"" + n + "\"")) + ") VALUES (" + string.Join(", ", expressions) + ")";
            await ExecAsync(sql, parameters.ToArray());
        }

        private static string DummyFor(string type) => type switch
        {
            "bigint" or "integer" or "smallint" => (Random.Shared.Next(1, int.MaxValue) % (type == "smallint" ? 30000 : int.MaxValue)).ToString(),
            "numeric" or "double precision" or "real" => "0",
            "boolean" => "false",
            "text" or "character varying" or "character" => "'x" + Guid.NewGuid().ToString("N").Substring(0, 8) + "'",
            "uuid" => "gen_random_uuid()",
            "timestamp with time zone" or "timestamp without time zone" => "now()",
            "date" => "current_date",
            "json" or "jsonb" => "'{}'",
            "bytea" => "'\\x00'::bytea",
            "ARRAY" => "'{}'",
            _ => throw new InvalidOperationException("No throwaway value for column type " + type),
        };

        private async Task<long> CountAllAsync(string table)
        {
            await using var connection = await OpenConnectionAsync();
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT count(*) FROM \"" + table + "\"";
            return Convert.ToInt64(await command.ExecuteScalarAsync());
        }

        private async Task<long> CountAsync(string table, string column, object value)
        {
            await using var connection = await OpenConnectionAsync();
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT count(*) FROM \"" + table + "\" WHERE \"" + column + "\" = @v";
            AddParameter(command, "v", value);
            return Convert.ToInt64(await command.ExecuteScalarAsync());
        }

        private async Task<HashSet<string>> QueryStringsAsync(string sql, string[] arrayParameter)
        {
            await using var connection = await OpenConnectionAsync();
            await using var command = connection.CreateCommand();
            command.CommandText = sql;
            AddParameter(command, "p0", arrayParameter);
            var result = new HashSet<string>(StringComparer.Ordinal);
            await using var reader = await command.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                result.Add(reader.GetString(0));
            }

            return result;
        }

        private async Task ExecAsync(string sql, params object[] parameters)
        {
            await using var connection = await OpenConnectionAsync();
            await using var command = connection.CreateCommand();
            command.CommandText = sql;
            for (int i = 0; i < parameters.Length; i++)
            {
                AddParameter(command, "p" + i, parameters[i]);
            }

            await command.ExecuteNonQueryAsync();
        }

        private static void AddParameter(DbCommand command, string name, object value)
        {
            var parameter = command.CreateParameter();
            parameter.ParameterName = name;
            parameter.Value = value;
            command.Parameters.Add(parameter);
        }
    }
}
