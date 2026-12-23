using System;
using System.Collections.Concurrent;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Xunit;
using Xunit.Abstractions;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Modul: THE LOGISTICS ACHIEVEMENT PROMISED UP TO +15% GATHERING SPEED AND
    /// PAID NOTHING. The bonus was awarded, stored and loaded onto the payload,
    /// and no code read it. These hold the whole path: the tick, the offline
    /// projection, the stat sheet the Gathering screen reads, and the login.
    /// </summary>
    [Collection("Postgres collection")]
    public class LogisticsGatheringSpeedTests
    {
        // Harvest counts that sit on each tier: none, I, II, III, IV.
        private static readonly long[] TierHarvests = { 0L, 10_000L, 100_000L, 1_000_000L, 10_000_000L };
        private static readonly int[] TierPct = { 0, 1, 3, 7, 15 };

        private readonly PostgresTestFixture _fixture;
        private readonly ITestOutputHelper _out;

        public LogisticsGatheringSpeedTests(PostgresTestFixture fixture, ITestOutputHelper output)
        {
            _fixture = fixture;
            _out = output;
            ContentRegistry.Initialize();
        }

        private static GatheringNodeDefinition Node(int region)
        {
            Assert.True(ContentRegistry.TryGetGatheringNode(ActivityIdBands.WoodcuttingBand + region, out GatheringNodeDefinition node));
            return node;
        }

        private static TickStatePayload Gatherer(long playerId, GatheringNodeDefinition node, int bonusPct, int mastery = 0, int tool = 0, int village = 0) => new()
        {
            PlayerId = playerId,
            ActiveActivityId = node.ActivityId,
            WoodcuttingMasteryLevel = mastery,
            AxeToolTier = (byte)tool,
            LumberjackLevel = (byte)village,
            CachedCodexYieldMultiplier = 1f,
            InventorySpaceRemaining = int.MaxValue,
            CachedLogisticsGatheringSpeedBonusPct = bonusPct,
        };

        [Fact]
        public void The_measured_table_of_harvests_an_hour_at_each_tier()
        {
            var profiles = new (string Name, int Region, int Mastery, int Tool, int Village)[]
            {
                ("region 1, no tool", 1, 0, 0, 0),
                ("region 1, first axe", 1, 5, 1, 1),
                ("region 3, keeping up", 3, 40, 5, 5),
                ("region 5, geared", 5, 80, 7, 8),
                ("region 5, maxed", 5, 100, 10, 12),
                ("region 1, maxed (floor)", 1, 100, 10, 12),
            };
            // 0, then a tool affix of 19 and the Hearth's 16: how the bonus stacks on extras already there.
            int[] otherExtras = { 0, 35 };

            var t = new StringBuilder();
            t.AppendLine("profile | node ticks | other extras | harvests/h (ticks) at +0 | +1 | +3 | +7 | +15 | gain at +15 | unrounded: added to extras | unrounded: own multiplier");
            foreach (var p in profiles)
            {
                var node = Node(p.Region);
                foreach (int extra in otherExtras)
                {
                    int[] ticks = TierPct.Select(b => GatheringToolEngine.ComputeRequiredTicks(node.BaseTickThreshold, p.Mastery, p.Tool, p.Village, extra + b)).ToArray();
                    string cells = string.Join(" | ", ticks.Select(x => FormattableString.Invariant($"{36_000.0 / x:0} ({x})")));
                    double added = (100.0 + extra + 15) / (100 + extra) - 1;
                    t.AppendLine(FormattableString.Invariant(
                        $"{p.Name} | {node.BaseTickThreshold} | +{extra}% | {cells} | {(double)ticks[0] / ticks[^1] - 1:+0.0%;-0.0%;0%} | {added:+0.0%} | +15.0%"));
                    Assert.True(ticks[^1] <= ticks[0]);
                    Assert.True(ticks[^1] >= GatheringToolEngine.MinRequiredTicks);
                }
            }
            _out.WriteLine(t.ToString());
        }

        [Fact]
        public void The_bonus_is_one_more_extra_and_zero_when_not_earned()
        {
            var node = Node(5);
            for (int tier = 0; tier < TierHarvests.Length; tier++)
            {
                Assert.Equal(TierPct[tier], AchievementMilestones.LogisticsSpeedBonusPct(TierHarvests[tier]));
            }

            var bare = Gatherer(1, node, 0);
            var earned = Gatherer(1, node, 15);
            for (int profession = 0; profession <= 3; profession++)
            {
                Assert.Equal(0, SimulationEngine.GatherSpeedTermsFor(ref bare, profession).ExtraPct);
                Assert.Equal(15, SimulationEngine.GatherSpeedTermsFor(ref earned, profession).ExtraPct);
            }
            Assert.Equal(node.BaseTickThreshold, SimulationEngine.RequiredGatherTicks(ref bare, in node));
            Assert.Equal(node.BaseTickThreshold * 100 / 115, SimulationEngine.RequiredGatherTicks(ref earned, in node));
        }

        [Fact]
        public void The_sheet_the_client_reads_shows_the_rate_the_tick_uses()
        {
            for (int region = 1; region <= 5; region++)
            foreach (int bonus in TierPct)
            foreach (int tool in new[] { 0, 1, 3, 5, 8, 10 })
            foreach (int mastery in new[] { 0, 1, 17, 40, 100 })
            {
                var node = Node(region);
                var payload = Gatherer(1, node, bonus, mastery, tool, village: 5);
                var row = CharacterStatSheet.Build(payload, 0).Sections.SelectMany(s => s.Rows).Single(r => r.Key == "gather_speed_0");

                // harvestTicks in client_web/src/lib/ui/gatherTicks.ts, on that row.
                int shown = Math.Max(GatheringToolEngine.MinRequiredTicks, (int)Math.Floor(node.BaseTickThreshold * 100 / (100 + row.Value) + 1e-9));
                Assert.Equal(SimulationEngine.RequiredGatherTicks(ref payload, in node), shown);
                if (bonus > 0) Assert.Contains("Logistics", row.Note);
            }
        }

        /// <summary>Live and offline complete the same harvests, with the bonus, without it, and across a tier.</summary>
        [Theory]
        [InlineData(0L, 0)]
        [InlineData(10_000_000L, 15)]
        [InlineData(9_999_900L, 7)] // the last tier is crossed inside the window
        public void Live_and_offline_agree(long harvestsAtStart, int bonusAtStart)
        {
            const long seconds = 2 * 3600L;
            var node = Node(1);

            TickStatePayload Build(long id)
            {
                // Tool 1 keeps the node off the 0.2 s floor.
                var p = Gatherer(id, node, bonusAtStart, mastery: 3, tool: 1);
                p.LifetimeHarvests = harvestsAtStart;
                return p;
            }

            var live = Build(-9_575_001L);
            var warQueue = new ConcurrentQueue<GuildWarPointEvent>();
            var contexts = new ConcurrentDictionary<long, LiveSessionContext>();
            for (long tick = 0; tick < seconds * 10L; tick++)
            {
                SimulationEngine.ProcessSubTick(ref live, 100, 100, warQueue, contexts);
            }

            // The grant queue is static: take this test's harvests out again.
            for (int left = CombatLootEngine.GatheringGrantQueue.Count; left > 0; left--)
            {
                if (CombatLootEngine.GatheringGrantQueue.TryDequeue(out var grant) && grant.PlayerId != live.PlayerId)
                {
                    CombatLootEngine.GatheringGrantQueue.Enqueue(grant);
                }
            }

            var offline = Build(-9_575_002L);
            var projection = OfflineSimulationEngine.CalculateGatheringProjection(ref offline, node, seconds, new Random(575));

            long liveHarvests = live.LifetimeHarvests - harvestsAtStart;
            _out.WriteLine($"start {harvestsAtStart}: live {liveHarvests}, offline {projection.Actions}, bonus live {live.CachedLogisticsGatheringSpeedBonusPct}, offline {offline.CachedLogisticsGatheringSpeedBonusPct}");
            Assert.Equal(live.WoodcuttingMasteryLevel, offline.WoodcuttingMasteryLevel);
            Assert.InRange(projection.Actions, liveHarvests - 1, liveHarvests + 1);
            Assert.Equal(harvestsAtStart + projection.Actions, offline.LifetimeHarvests);

            int expected = harvestsAtStart == 0 ? 0 : 15;
            Assert.Equal(expected, live.CachedLogisticsGatheringSpeedBonusPct);
            Assert.Equal(expected, offline.CachedLogisticsGatheringSpeedBonusPct);
        }

        [Fact]
        public void Counting_a_harvest_never_lowers_what_was_awarded()
        {
            var payload = Gatherer(1, Node(1), 7);
            SimulationEngine.CountHarvests(ref payload, 1);
            Assert.Equal(1L, payload.LifetimeHarvests);
            Assert.Equal(7, payload.CachedLogisticsGatheringSpeedBonusPct);
        }

        [Fact]
        public async Task A_login_loads_the_earned_bonus_and_nothing_when_unearned()
        {
            const long playerId = 957_500_101L;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), CurrentLevel = 10 });
                await db.SaveChangesAsync();
            }
            var checkpoints = new StateCheckpointManager(_fixture.ServiceProvider);
            var node = Node(5);

            var first = await checkpoints.LoadPlayerState(playerId);
            Assert.Equal(0, first.CachedLogisticsGatheringSpeedBonusPct);
            int before = SimulationEngine.GatherSpeedTermsFor(ref first, node.ProfessionType).ExtraPct;

            // Tiers I and II in one checkpoint: +1 and +2.
            SimulationEngine.CountHarvests(ref first, 100_000);
            Assert.Equal(3, first.CachedLogisticsGatheringSpeedBonusPct);
            first.IsDirty = true;
            Assert.True(await checkpoints.FlushState(first));

            var second = await checkpoints.LoadPlayerState(playerId);
            Assert.Equal(3, second.CachedLogisticsGatheringSpeedBonusPct);
            Assert.Equal(before + 3, SimulationEngine.GatherSpeedTermsFor(ref second, node.ProfessionType).ExtraPct);

            // A second checkpoint does not pay the same tiers again.
            second.IsDirty = true;
            Assert.True(await checkpoints.FlushState(second));
            Assert.Equal(3, (await checkpoints.LoadPlayerState(playerId)).CachedLogisticsGatheringSpeedBonusPct);
        }
    }
}
