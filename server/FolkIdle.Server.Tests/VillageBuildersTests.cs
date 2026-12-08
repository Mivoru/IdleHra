using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    // Modul: BUILDERS AND THE BUILD QUEUE (2026-12-07). The owner asked for the
    // server logic to be proven before any long bot benchmark: the builder
    // limit, nothing charged while queued, a freed builder handed on at the
    // moment it was freed (the player may be away), simultaneous completions
    // charging exactly once, a waiting entry not blocking the queue, the Town
    // Hall 6 builder, and the login catch-up. The rules are process-wide, so
    // every test sets them and the class puts the defaults (the game as it
    // was) back - and it lives in the Postgres collection, which runs alone.
    [Collection("Postgres collection")]
    public class VillageBuildersTests : IDisposable
    {
        private readonly PostgresTestFixture _fixture;
        private const long Plenty = 10_000_000L;

        private const int Forge = VillageManagementEngine.ForgeBuildingId;
        private const int Mine = VillageManagementEngine.MineBuildingId;
        private const int Lumberjack = VillageManagementEngine.LumberjackBuildingId;
        private const int Warehouse = VillageManagementEngine.WarehouseBuildingId;
        private const int TownHall = VillageManagementEngine.TownHallBuildingId;

        public VillageBuildersTests(PostgresTestFixture fixture) => _fixture = fixture;

        public void Dispose()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: false);
            VillageManagementEngine.AfterQueueStartForTests = null;
        }

        private static long Now => GameClock.UtcNowOffset.ToUnixTimeSeconds();

        private static long Duration(int buildingId, int fromLevel)
            => VillageManagementEngine.CalculateUpgradeDurationSeconds(VillageManagementEngine.DurationLevelFor(buildingId, fromLevel));

        private static HashSet<string> EveryVillageMaterial()
        {
            var watched = new HashSet<string> { VillageManagementEngine.GoldItemId };
            for (int level = 0; level <= 20; level++)
            {
                var mats = VillageManagementEngine.GetTierMaterials(level);
                watched.Add(mats.Log);
                watched.Add(mats.Ore);
                watched.Add(mats.RareLog);
                watched.Add(mats.RareOre);
            }
            return watched;
        }

        /// <summary>A player with a Town Hall, the given rows and queue, and (unless told otherwise) plenty of everything.</summary>
        private async Task SeedAsync(long playerId, int townHall, IEnumerable<VillageInfrastructure> rows,
            IEnumerable<(int Building, long QueuedAt)>? queue = null, long stock = Plenty)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
            db.VillageInfrastructures.Add(new VillageInfrastructure { PlayerId = playerId, BuildingId = TownHall, CurrentLevel = townHall });
            foreach (var row in rows)
            {
                row.PlayerId = playerId;
                db.VillageInfrastructures.Add(row);
            }
            foreach (var (building, queuedAt) in queue ?? Array.Empty<(int, long)>())
            {
                db.VillageBuildQueue.Add(new VillageBuildQueueEntry { PlayerId = playerId, BuildingId = building, QueuedAtEpoch = queuedAt });
            }
            if (stock > 0)
            {
                foreach (string item in EveryVillageMaterial())
                {
                    db.CommodityRecords.Add(new CommodityRecord { PlayerId = playerId, ItemId = item, Quantity = stock });
                }
            }
            await db.SaveChangesAsync();
        }

        private async Task<Dictionary<int, VillageInfrastructure>> RowsAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.VillageInfrastructures.AsNoTracking().Where(v => v.PlayerId == playerId).ToDictionaryAsync(v => v.BuildingId);
        }

        private async Task<List<int>> QueueAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.VillageBuildQueue.AsNoTracking().Where(q => q.PlayerId == playerId)
                .OrderBy(q => q.QueuedAtEpoch).ThenBy(q => q.Id).Select(q => q.BuildingId).ToListAsync();
        }

        private async Task<Dictionary<string, long>> StockAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.CommodityRecords.AsNoTracking().Where(c => c.PlayerId == playerId).ToDictionaryAsync(c => c.ItemId, c => c.Quantity);
        }

        /// <summary>What the given (building, from level) starts cost in total, per item.</summary>
        private static Dictionary<string, long> CostOf(params (int Building, int FromLevel)[] starts)
        {
            var total = new Dictionary<string, long>();
            foreach (var (building, level) in starts)
            {
                foreach (var line in VillageManagementEngine.QuoteUpgrade(building, level))
                {
                    total[line.ItemId] = total.GetValueOrDefault(line.ItemId) + line.Quantity;
                }
            }
            return total;
        }

        private static void AssertCharged(Dictionary<string, long> before, Dictionary<string, long> after, Dictionary<string, long> expected)
        {
            foreach (var item in before.Keys)
            {
                long spent = before[item] - after.GetValueOrDefault(item);
                Assert.True(expected.GetValueOrDefault(item) == spent, $"{item}: spent {spent}, expected {expected.GetValueOrDefault(item)}");
            }
        }

        /// <summary>One locked pass at an explicit time, as the worker would run it.</summary>
        private async Task<VillageManagementEngine.BuildPassResult> PassAsync(long playerId, long nowEpoch)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable);
            await VillageManagementEngine.LockVillageAsync(db, playerId);
            var result = await VillageManagementEngine.ProcessBuildsAsync(db, playerId, nowEpoch);
            await tx.CommitAsync();
            return result;
        }

        private VillageManagementEngine Engine() => new(_fixture.ServiceProvider, _fixture.PlayerRegistry);

        // ------------------------------------------------------------------
        // The rules
        // ------------------------------------------------------------------

        [Theory]
        [InlineData(null, 1, 1, 0)]
        [InlineData("", 1, 1, 0)]
        [InlineData("2", 2, 2, 0)]
        [InlineData("3", 3, 3, 0)]
        [InlineData("2,3@6", 2, 3, 6)]
        [InlineData(" 2 , 3 @ 6 ", 2, 3, 6)]
        [InlineData("0", 1, 1, 0)]
        [InlineData("9", 1, 1, 0)]
        [InlineData("2,1@6", 1, 1, 0)]
        [InlineData("2,3@11", 1, 1, 0)]
        [InlineData("two", 1, 1, 0)]
        public void TheBuilderFlagParses_AndAnythingUnreadableIsOneBuilder(string? flag, int baseCount, int unlocked, int at)
        {
            Assert.Equal((baseCount, unlocked, at), VillageBuilders.ParseBuilders(flag));
        }

        [Fact]
        public void TheThirdBuilderComesAtTownHallSix()
        {
            VillageBuilders.SetForTests(2, 3, 6, queueEnabled: true);
            Assert.Equal(2, VillageBuilders.BuildersFor(5));
            Assert.Equal(3, VillageBuilders.BuildersFor(6));
            Assert.Equal(3, VillageBuilders.BuildersFor(10));
            Assert.Equal(6, VillageBuilders.NextUnlockFor(5));
            Assert.Equal(0, VillageBuilders.NextUnlockFor(6));
        }

        [Theory]
        [InlineData("on", true)]
        [InlineData("1", true)]
        [InlineData("off", false)]
        [InlineData(null, false)]
        public void TheQueueFlagParses(string? flag, bool expected) => Assert.Equal(expected, VillageBuilders.ParseQueue(flag));

        // ------------------------------------------------------------------
        // The builder limit
        // ------------------------------------------------------------------

        [Fact]
        public async Task DefaultRules_ASecondUpgradeIsRefusedWhileOneRuns_AsBefore()
        {
            const long p = 953_100_001L;
            await SeedAsync(p, 5, new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = Now + 3600 } });
            var before = await StockAsync(p);

            await Engine().ExecuteUpgradeBuildingAsync(p, Mine);

            var rows = await RowsAsync(p);
            Assert.False(rows.ContainsKey(Mine) && rows[Mine].UpgradeTargetLevel > 0);
            Assert.Empty(await QueueAsync(p));
            AssertCharged(before, await StockAsync(p), new Dictionary<string, long>());
        }

        [Fact]
        public async Task TwoBuilders_TwoUpgradesRunTogether_AndAThirdIsRefusedWithoutAQueue()
        {
            VillageBuilders.SetForTests(2, 2, 0, queueEnabled: false);
            const long p = 953_100_002L;
            await SeedAsync(p, 5, Array.Empty<VillageInfrastructure>());
            var before = await StockAsync(p);

            await Engine().ExecuteUpgradeBuildingAsync(p, Forge);
            await Engine().ExecuteUpgradeBuildingAsync(p, Mine);
            await Engine().ExecuteUpgradeBuildingAsync(p, Lumberjack);

            var rows = await RowsAsync(p);
            Assert.Equal(1, rows[Forge].UpgradeTargetLevel);
            Assert.Equal(1, rows[Mine].UpgradeTargetLevel);
            Assert.False(rows.ContainsKey(Lumberjack) && rows[Lumberjack].UpgradeTargetLevel > 0);
            AssertCharged(before, await StockAsync(p), CostOf((Forge, 0), (Mine, 0)));
        }

        [Fact]
        public async Task ABuildingAlreadyUpgradingIsRefused_EvenWithAFreeBuilder()
        {
            VillageBuilders.SetForTests(3, 3, 0, queueEnabled: true);
            const long p = 953_100_003L;
            await SeedAsync(p, 5, new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = Now + 3600 } });
            var before = await StockAsync(p);

            await Engine().ExecuteUpgradeBuildingAsync(p, Forge);

            Assert.Equal(3, (await RowsAsync(p))[Forge].UpgradeTargetLevel);
            Assert.Empty(await QueueAsync(p));
            AssertCharged(before, await StockAsync(p), new Dictionary<string, long>());
        }

        // ------------------------------------------------------------------
        // The queue
        // ------------------------------------------------------------------

        [Fact]
        public async Task WithEveryBuilderBusy_APressIsQueued_AndNothingIsCharged()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_010L;
            await SeedAsync(p, 5, new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = Now + 3600 } });
            var before = await StockAsync(p);

            await Engine().ExecuteUpgradeBuildingAsync(p, Mine);
            await Engine().ExecuteUpgradeBuildingAsync(p, Mine); // the same press twice queues once

            Assert.Equal(new[] { Mine }, await QueueAsync(p));
            AssertCharged(before, await StockAsync(p), new Dictionary<string, long>());
        }

        [Fact]
        public async Task TheQueueHoldsAtMostItsCapacity()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_011L;
            await SeedAsync(p, 10, new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = Now + 3600 } });

            int[] candidates =
            {
                VillageManagementEngine.InnBuildingId, VillageManagementEngine.BreedingGroundsBuildingId, Lumberjack, Mine,
                Warehouse, VillageManagementEngine.CraftingWorkshopBuildingId,
            };
            foreach (int b in candidates) await Engine().ExecuteUpgradeBuildingAsync(p, (uint)b);

            Assert.Equal(VillageBuilders.QueueCapacity, (await QueueAsync(p)).Count);
        }

        [Fact]
        public async Task AFreedBuilderStartsTheNextEntryAtTheMomentItWasFreed_NotWhenThePassRuns()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_012L;
            long now = Now;
            long freedAt = now - 1000;
            await SeedAsync(p, 5,
                new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = freedAt } },
                new[] { (Warehouse, now - 5000) });
            var before = await StockAsync(p);

            var pass = await PassAsync(p, now);

            var rows = await RowsAsync(p);
            Assert.Equal(3, rows[Forge].CurrentLevel);
            Assert.Equal(0, rows[Forge].UpgradeTargetLevel);
            // Warehouse 0 -> 1 takes 45 s, so started at freedAt it finished long ago and was completed in the same pass.
            Assert.Equal(1, rows[Warehouse].CurrentLevel);
            var started = Assert.Single(pass.Started);
            Assert.Equal(freedAt, started.StartEpoch);
            Assert.Equal(freedAt + Duration(Warehouse, 0), started.CompletesAtEpoch);
            Assert.Empty(await QueueAsync(p));
            AssertCharged(before, await StockAsync(p), CostOf((Warehouse, 0)));
        }

        [Fact]
        public async Task AChainThatFinishedWhileNobodyLookedIsReplayedInOrder()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_013L;
            long now = Now;
            long freedAt = now - 10_000;
            await SeedAsync(p, 5,
                new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = freedAt } },
                new[] { (Mine, now - 20_000), (Lumberjack, now - 19_000), (Warehouse, now - 18_000) });

            var pass = await PassAsync(p, now);

            Assert.Equal(new[] { Mine, Lumberjack, Warehouse }, pass.Started.Select(s => s.BuildingId));
            long t = freedAt;
            foreach (var s in pass.Started)
            {
                Assert.Equal(t, s.StartEpoch);
                t = s.CompletesAtEpoch;
            }
            var rows = await RowsAsync(p);
            Assert.Equal(1, rows[Mine].CurrentLevel);
            Assert.Equal(1, rows[Lumberjack].CurrentLevel);
            Assert.Equal(1, rows[Warehouse].CurrentLevel);
        }

        [Fact]
        public async Task TwoBuildersFreedAtOnce_StartTwoEntries_ChargeEachOnce_AndASecondPassChangesNothing()
        {
            VillageBuilders.SetForTests(2, 2, 0, queueEnabled: true);
            const long p = 953_100_014L;
            long now = Now;
            long freedAt = now - 30;
            await SeedAsync(p, 10,
                new[]
                {
                    new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 4, UpgradeTargetLevel = 5, UpgradeCompletesAtEpoch = freedAt },
                    new VillageInfrastructure { BuildingId = Mine, CurrentLevel = 6, UpgradeTargetLevel = 7, UpgradeCompletesAtEpoch = freedAt },
                    new VillageInfrastructure { BuildingId = Lumberjack, CurrentLevel = 6 },
                    new VillageInfrastructure { BuildingId = Warehouse, CurrentLevel = 6 },
                },
                new[] { (Lumberjack, now - 100), (Warehouse, now - 90), (VillageManagementEngine.InnBuildingId, now - 80) });
            var before = await StockAsync(p);

            var first = await PassAsync(p, now);
            var second = await PassAsync(p, now);

            Assert.Equal(new[] { Lumberjack, Warehouse }, first.Started.Select(s => s.BuildingId));
            Assert.All(first.Started, s => Assert.Equal(freedAt, s.StartEpoch));
            Assert.False(second.Changed);
            Assert.Empty(second.Started);
            Assert.Equal(new[] { VillageManagementEngine.InnBuildingId }, await QueueAsync(p));
            AssertCharged(before, await StockAsync(p), CostOf((Lumberjack, 6), (Warehouse, 6)));
        }

        [Fact]
        public async Task ConcurrentPassesAndAPress_StartEachEntryOnce()
        {
            VillageBuilders.SetForTests(2, 2, 0, queueEnabled: true);
            const long p = 953_100_015L;
            long now = Now;
            await SeedAsync(p, 10,
                new[]
                {
                    new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 4, UpgradeTargetLevel = 5, UpgradeCompletesAtEpoch = now - 5 },
                    new VillageInfrastructure { BuildingId = Mine, CurrentLevel = 6, UpgradeTargetLevel = 7, UpgradeCompletesAtEpoch = now - 5 },
                    new VillageInfrastructure { BuildingId = Lumberjack, CurrentLevel = 6 },
                    new VillageInfrastructure { BuildingId = Warehouse, CurrentLevel = 6 },
                },
                new[] { (Lumberjack, now - 100), (Warehouse, now - 90) });
            var before = await StockAsync(p);

            var engine = Engine();
            var tasks = new List<Task>();
            for (int i = 0; i < 4; i++) tasks.Add(engine.RunBuildPassAsync(p));
            tasks.Add(engine.ExecuteUpgradeBuildingAsync(p, VillageManagementEngine.InnBuildingId));
            await Task.WhenAll(tasks);

            var rows = await RowsAsync(p);
            Assert.Equal(7, rows[Lumberjack].UpgradeTargetLevel);
            Assert.Equal(7, rows[Warehouse].UpgradeTargetLevel);
            Assert.Equal(5, rows[Forge].CurrentLevel);
            Assert.Equal(7, rows[Mine].CurrentLevel);
            // Two builders, both taken by the queue: the press was queued, not started or charged.
            Assert.Equal(new[] { VillageManagementEngine.InnBuildingId }, await QueueAsync(p));
            AssertCharged(before, await StockAsync(p), CostOf((Lumberjack, 6), (Warehouse, 6)));
        }

        [Fact]
        public async Task AnEntryThePlayerCannotAfford_Waits_WithoutBlockingTheOneBehindIt()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_016L;
            long now = Now;
            await SeedAsync(p, 10,
                new[] { new VillageInfrastructure { BuildingId = Mine, CurrentLevel = 9 } },
                new[] { (Mine, now - 100), (Forge, now - 90) }, stock: 0);

            // Exactly what Forge 0 -> 1 costs, nothing for Mine 9 -> 10.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                foreach (var line in VillageManagementEngine.QuoteUpgrade(Forge, 0))
                {
                    db.CommodityRecords.Add(new CommodityRecord { PlayerId = p, ItemId = line.ItemId, Quantity = line.Quantity });
                }
                await db.SaveChangesAsync();
            }
            var before = await StockAsync(p);

            var pass = await PassAsync(p, now);

            Assert.Equal(new[] { Forge }, pass.Started.Select(s => s.BuildingId));
            Assert.Equal(new[] { Mine }, await QueueAsync(p));
            var rows = await RowsAsync(p);
            Assert.Equal(0, rows[Mine].UpgradeTargetLevel);
            AssertCharged(before, await StockAsync(p), CostOf((Forge, 0)));

            // Once Forge is done and the materials are in, Mine starts.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                foreach (var line in VillageManagementEngine.QuoteUpgrade(Mine, 9))
                {
                    var row = await db.CommodityRecords.FirstOrDefaultAsync(c => c.PlayerId == p && c.ItemId == line.ItemId);
                    if (row == null) db.CommodityRecords.Add(new CommodityRecord { PlayerId = p, ItemId = line.ItemId, Quantity = line.Quantity });
                    else row.Quantity += line.Quantity;
                }
                await db.SaveChangesAsync();
            }
            var later = await PassAsync(p, now + Duration(Forge, 0) + 1);
            Assert.Equal(new[] { Mine }, later.Started.Select(s => s.BuildingId));
            Assert.Empty(await QueueAsync(p));
        }

        [Fact]
        public async Task TownHallSixAddsTheThirdBuilder_InTheSamePass()
        {
            VillageBuilders.SetForTests(2, 3, 6, queueEnabled: true);
            const long p = 953_100_017L;
            long now = Now;
            long freedAt = now - 60;
            await SeedAsync(p, 5,
                new[]
                {
                    new VillageInfrastructure { BuildingId = TownHall + 0, CurrentLevel = 5, UpgradeTargetLevel = 6, UpgradeCompletesAtEpoch = freedAt },
                    new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 4, UpgradeTargetLevel = 5, UpgradeCompletesAtEpoch = now + 3600 },
                    new VillageInfrastructure { BuildingId = Mine, CurrentLevel = 6 },
                    new VillageInfrastructure { BuildingId = Lumberjack, CurrentLevel = 6 },
                }.Where(r => r.BuildingId != TownHall).ToArray(),
                new[] { (Mine, now - 100), (Lumberjack, now - 90) });
            // SeedAsync wrote the Town Hall at 5 with no timer; give it the one that matures.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var th = await db.VillageInfrastructures.SingleAsync(v => v.PlayerId == p && v.BuildingId == TownHall);
                th.UpgradeTargetLevel = 6;
                th.UpgradeCompletesAtEpoch = freedAt;
                await db.SaveChangesAsync();
            }

            var pass = await PassAsync(p, now);

            // Before: Town Hall + Forge = 2 of 2 builders. Town Hall 6 frees one AND adds one.
            Assert.Equal(new[] { Mine, Lumberjack }, pass.Started.Select(s => s.BuildingId));
            Assert.Equal(6, (await RowsAsync(p))[TownHall].CurrentLevel);
        }

        [Fact]
        public async Task AMaxedEntryIsDropped_NotHeldForEver()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_018L;
            long now = Now;
            int maxed = VillageManagementEngine.AbsoluteMaxLevelFor(Mine);
            await SeedAsync(p, 10,
                new[] { new VillageInfrastructure { BuildingId = Mine, CurrentLevel = maxed } },
                new[] { (Mine, now - 100) });

            var pass = await PassAsync(p, now);

            Assert.True(pass.Changed);
            Assert.Empty(pass.Started);
            Assert.Empty(await QueueAsync(p));
        }

        // ------------------------------------------------------------------
        // Away and back
        // ------------------------------------------------------------------

        [Fact]
        public async Task TheWorkerRunsTheQueueForAPlayerWhoIsNotOnline()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_020L;
            long now = Now;
            await SeedAsync(p, 5,
                new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = now - 10 } },
                new[] { (Mine, now - 100) });

            await new VillageBuildQueueWorker(_fixture.ServiceProvider, Engine()).RunCycleAsync();

            var rows = await RowsAsync(p);
            Assert.Equal(3, rows[Forge].CurrentLevel);
            Assert.Equal(1, rows[Mine].UpgradeTargetLevel);
            Assert.Equal(now - 10 + Duration(Mine, 0), rows[Mine].UpgradeCompletesAtEpoch);
        }

        [Fact]
        public async Task Login_SettlesTheQueueAndChargesItBeforeThePayloadReadsTheGold()
        {
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_021L;
            long now = Now;
            await SeedAsync(p, 5,
                new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = now - 4000 } },
                new[] { (Warehouse, now - 9000), (Mine, now - 8000) });
            var before = await StockAsync(p);

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await VillageManagementEngine.SettleVillageOnLoadAsync(db, p, now);
            }

            var rows = await RowsAsync(p);
            Assert.Equal(3, rows[Forge].CurrentLevel);
            Assert.Equal(1, rows[Warehouse].CurrentLevel);
            Assert.Equal(1, rows[Mine].CurrentLevel);
            Assert.Empty(await QueueAsync(p));
            AssertCharged(before, await StockAsync(p), CostOf((Warehouse, 0), (Mine, 0)));
        }

        [Fact]
        public async Task Login_SettlesOnTheRetryingContextTheServerReallyUses()
        {
            // Modul: the login path hands SettleVillageOnLoadAsync a context built
            // with EnableRetryOnFailure. The tests above used the plain factory,
            // so a transaction opened outside the execution strategy passed here
            // and threw on every real login (2026-12-08).
            VillageBuilders.SetForTests(1, 1, 0, queueEnabled: true);
            const long p = 953_100_023L;
            long now = Now;
            await SeedAsync(p, 5,
                new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = now - 4000 } },
                new[] { (Mine, now - 8000) });

            await using (var db = new FolkIdleDbContext(_fixture.RetryingOptions.Options))
            {
                await VillageManagementEngine.SettleVillageOnLoadAsync(db, p, now);
            }

            var rows = await RowsAsync(p);
            Assert.Equal(3, rows[Forge].CurrentLevel);
            Assert.Equal(1, rows[Mine].CurrentLevel);
            Assert.Empty(await QueueAsync(p));
        }

        [Fact]
        public async Task AFailureAfterAQueuedStartWasCharged_RollsBackGoldMaterialsQueueAndBuildings()
        {
            // Two builders, two entries: the first start is charged and saved,
            // then the pass fails before the second. Nothing of it may stay.
            VillageBuilders.SetForTests(2, 2, 0, queueEnabled: true);
            const long p = 953_100_024L;
            long now = Now;
            await SeedAsync(p, 5, Array.Empty<VillageInfrastructure>(), new[] { (Warehouse, now - 200), (Mine, now - 100) });
            var stockBefore = await StockAsync(p);
            var rowsBefore = await RowsAsync(p);

            VillageManagementEngine.AfterQueueStartForTests = _ => throw new InvalidOperationException("injected after the charge");
            await Assert.ThrowsAsync<InvalidOperationException>(() => Engine().RunBuildPassAsync(p));

            Assert.Equal(stockBefore, await StockAsync(p));
            Assert.Equal(new[] { Warehouse, Mine }, await QueueAsync(p));
            var rowsAfter = await RowsAsync(p);
            Assert.Equal(rowsBefore.Keys.OrderBy(k => k), rowsAfter.Keys.OrderBy(k => k));
            foreach (var (id, row) in rowsAfter)
            {
                Assert.Equal(rowsBefore[id].CurrentLevel, row.CurrentLevel);
                Assert.Equal(0, row.UpgradeTargetLevel);
            }

            // The same failure on the login path is swallowed - and still leaves nothing behind.
            await using (var db = new FolkIdleDbContext(_fixture.RetryingOptions.Options))
            {
                await VillageManagementEngine.SettleVillageOnLoadAsync(db, p, now);
            }
            Assert.Equal(stockBefore, await StockAsync(p));
            Assert.Equal(new[] { Warehouse, Mine }, await QueueAsync(p));

            // With the fault gone the same pass starts both and charges each once.
            VillageManagementEngine.AfterQueueStartForTests = null;
            await Engine().RunBuildPassAsync(p);
            Assert.Empty(await QueueAsync(p));
            AssertCharged(stockBefore, await StockAsync(p), CostOf((Warehouse, 0), (Mine, 0)));
        }

        [Fact]
        public async Task WithTheQueueOff_LoginStillFinishesMaturedUpgradesTheOldWay()
        {
            const long p = 953_100_022L;
            await SeedAsync(p, 5, new[] { new VillageInfrastructure { BuildingId = Forge, CurrentLevel = 2, UpgradeTargetLevel = 3, UpgradeCompletesAtEpoch = Now - 10 } });

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await VillageManagementEngine.SettleVillageOnLoadAsync(db, p, Now);
            }

            Assert.Equal(3, (await RowsAsync(p))[Forge].CurrentLevel);
        }
    }
}
