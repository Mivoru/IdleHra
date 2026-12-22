using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The Hearth half (roadmap 7.3, step 4.3): its shape, its caps (the old
    /// Insight limb's size, not bigger), and that each wired node moves the
    /// number the simulation uses.
    /// </summary>
    public class HearthTreeRegistryTests
    {
        public HearthTreeRegistryTests()
        {
            ContentRegistry.Initialize();
        }

        [Fact]
        public void ThirtyTwoNodesAtIds56To87_InsideTheBuffer_ApartFromWar()
        {
            // The Craft affinity (phase 5.1) sits apart at CraftAffinity, after
            // the War family nodes; the column nodes keep 56-87.
            var nodes = HearthTreeRegistry.All().Where(n => n.Id != HearthTreeRegistry.CraftAffinity).ToList();
            Assert.Equal(HearthTreeRegistry.Count, nodes.Count);
            Assert.NotNull(HearthTreeRegistry.Get(HearthTreeRegistry.CraftAffinity));
            Assert.Null(WarTreeRegistry.Get(HearthTreeRegistry.CraftAffinity));
            Assert.All(nodes, n => Assert.InRange(n.Id, HearthTreeRegistry.FirstId, HearthTreeRegistry.FirstId + HearthTreeRegistry.Count - 1));
            Assert.All(nodes, n => Assert.True(n.Id < SkillRankBuffer.Length));
            Assert.All(nodes, n => Assert.Null(WarTreeRegistry.Get(n.Id)));
        }

        [Fact]
        public void EveryRowGate_HasNodes_AndIsReachableFromTheRowsBelow()
        {
            // 2026-11-21: the Hearth shared War's eight gates after skill tree v3,
            // so every column ended in three empty tiers locked at 34/44/56 that
            // no column could ever fill (owner: "there are only locks").
            Assert.Equal(HearthTreeRegistry.RowCount, HearthTreeRegistry.RowGates.Length);
            for (int column = 0; column < HearthTreeRegistry.ColumnCount; column++)
            {
                var col = HearthTreeRegistry.All().Where(n => n.Column == column).ToList();
                for (int row = 0; row < HearthTreeRegistry.RowGates.Length; row++)
                {
                    Assert.Contains(col, n => n.Row == row);
                    // The most a column can hold from the rows below, one fork side only.
                    int below = col.Where(n => n.Row < row && !(n.Kind == "Fork" && n.Fork < n.Id))
                        .Sum(n => n.MaxLevel * n.CostPerRank);
                    Assert.True(below >= HearthTreeRegistry.RowGates[row],
                        $"{HearthTreeRegistry.ColumnNames[column]} row {row}: gate {HearthTreeRegistry.RowGates[row]}, at most {below} below");
                }
            }
        }

        [Fact]
        public void EveryColumnHasTheWarShape_And37PointsWithOneForkSide()
        {
            for (int column = 0; column < HearthTreeRegistry.ColumnCount; column++)
            {
                var col = HearthTreeRegistry.All().Where(n => n.Column == column && n.Kind != "Affinity").ToList();
                Assert.Equal(8, col.Count);
                Assert.Equal(3, col.Count(n => n.Kind == "Minor"));
                Assert.Equal(2, col.Count(n => n.Kind == "Notable"));
                Assert.Equal(2, col.Count(n => n.Kind == "Fork"));
                Assert.Single(col, n => n.Kind == "Keystone");

                var forks = col.Where(n => n.Kind == "Fork").ToList();
                Assert.Equal(forks[0].Id, forks[1].Fork);
                Assert.Equal(forks[1].Id, forks[0].Fork);

                int oneSide = col.Where(n => n.Kind != "Fork").Sum(n => n.MaxLevel * n.CostPerRank)
                    + forks[0].MaxLevel * forks[0].CostPerRank;
                Assert.Equal(37, oneSide);
            }
        }

        private static TickStatePayload Maxed(params int[] ids)
        {
            var p = new TickStatePayload();
            foreach (int id in ids) p.SkillRanks[id] = (byte)HearthTreeRegistry.Get(id)!.MaxLevel;
            return p;
        }

        [Fact]
        public void SpeedTopsOutAtTheOldHarvestsSixteenPercent_PerProfession()
        {
            var wood = Maxed(HearthTreeRegistry.SharpAxe, HearthTreeRegistry.SteadySwing);
            var herb = Maxed(HearthTreeRegistry.GreenThumb, HearthTreeRegistry.StillWater);
            Assert.Equal(160, HearthTreeRegistry.Resolve(in wood).SpeedTenthsPctFor(0));
            Assert.Equal(60, HearthTreeRegistry.Resolve(in wood).SpeedTenthsPctFor(1)); // Steady Swing only
            Assert.Equal(0, HearthTreeRegistry.Resolve(in wood).SpeedTenthsPctFor(2));
            Assert.Equal(160, HearthTreeRegistry.Resolve(in herb).SpeedTenthsPctFor(3));
        }

        [Fact]
        public void TheRewardRateIsTheOldScholarsTwentyFivePercent_AndThriftyTheOldCraftsTen()
        {
            Assert.Equal(250, ScholarRate.MaxPermille);
            Assert.Equal(1.25, ScholarRate.MaxMultiplier, 6);
            var kin = Maxed(HearthTreeRegistry.Homebody, HearthTreeRegistry.LongAbsence);
            Assert.Equal(250, ScholarRate.BonusPermille(in kin));
            Assert.Equal(100, HearthTreeRegistry.KeepMaterialsTenthsPct(5));
            Assert.Equal(100, HearthTreeRegistry.KeepMaterialsTenthsPct(99));
        }

        [Fact]
        public void OnlyTheNodesWithAReaderAreBuyable()
        {
            int[] wired =
            {
                HearthTreeRegistry.SharpAxe, HearthTreeRegistry.HardPick, HearthTreeRegistry.SeamSense, HearthTreeRegistry.SteadySwing,
                HearthTreeRegistry.Clearcut, HearthTreeRegistry.Prospector, HearthTreeRegistry.DoubleHaul,
                HearthTreeRegistry.PatientLine, HearthTreeRegistry.GreenThumb, HearthTreeRegistry.GoodWaters, HearthTreeRegistry.StillWater,
                HearthTreeRegistry.KeenAngler, HearthTreeRegistry.Netmaker, HearthTreeRegistry.FullNet,
                HearthTreeRegistry.Thrifty, HearthTreeRegistry.Studious, HearthTreeRegistry.Homebody, HearthTreeRegistry.LongAbsence,
                HearthTreeRegistry.DeepVein, HearthTreeRegistry.MoonlitCatch,
                HearthTreeRegistry.QuickHands, HearthTreeRegistry.BatchWork, HearthTreeRegistry.Salvager,
                HearthTreeRegistry.Matchmaker, HearthTreeRegistry.StrongBlood, HearthTreeRegistry.Patron, HearthTreeRegistry.Nursery,
                HearthTreeRegistry.Mentor, HearthTreeRegistry.BloodlineMemory, HearthTreeRegistry.Ledger,
                HearthTreeRegistry.CraftAffinity, HearthTreeRegistry.FineWork, HearthTreeRegistry.Masterwork,
            };
            Assert.Equal(HearthTreeRegistry.All().Count(), wired.Length); // nothing says "coming soon" any more
            foreach (var n in HearthTreeRegistry.All())
                Assert.Equal(!wired.Contains(n.Id), HearthTreeRegistry.IsPending(n.Id));
        }

        [Fact]
        public void TheGatheringFormulasReadTheHearthNodes_LiveAndOfflineShareThem()
        {
            Assert.True(ContentRegistry.TryGetGatheringNode(ActivityIdBands.WoodcuttingBand + 1, out GatheringNodeDefinition node));
            var bare = new TickStatePayload { WoodcuttingMasteryLevel = 10, CachedCodexYieldMultiplier = 1f };
            var built = bare;
            foreach (int id in new[] { HearthTreeRegistry.SharpAxe, HearthTreeRegistry.SteadySwing, HearthTreeRegistry.SeamSense, HearthTreeRegistry.DoubleHaul, HearthTreeRegistry.Prospector })
                built.SkillRanks[id] = (byte)HearthTreeRegistry.Get(id)!.MaxLevel;

            // Speed: RequiredGatherTicks and the offline projection both read GatherSpeedTermsFor.
            Assert.Equal(16, SimulationEngine.GatherSpeedTermsFor(ref built, 0).ExtraPct - SimulationEngine.GatherSpeedTermsFor(ref bare, 0).ExtraPct);

            // Yield and rare find: GatheringYieldFor is the one composition both paths call.
            var yBare = SimulationEngine.GatheringYieldFor(ref bare, in node, 100);
            var yBuilt = SimulationEngine.GatheringYieldFor(ref built, in node, 100);
            Assert.Equal(6 + 9, yBuilt.MultiplierPct - yBare.MultiplierPct);
            Assert.True(yBuilt.LuckWeightBonus > yBare.LuckWeightBonus);
        }

        [Fact]
        public void TheKeystonesCountEveryTwentiethHarvest_AndRollTheRarestEntry()
        {
            Assert.Equal(1, SimulationEngine.RareKeystoneRolls(19, 20));
            Assert.Equal(0, SimulationEngine.RareKeystoneRolls(20, 39));
            Assert.Equal(5, SimulationEngine.RareKeystoneRolls(0, 100));
            Assert.Equal(5, SimulationEngine.RareKeystoneRolls(7, 107));

            Assert.True(ContentRegistry.TryGetGatheringNode(ActivityIdBands.WoodcuttingBand + 1, out GatheringNodeDefinition node));
            var table = ContentRegistry.GetLootTable(node.ActivityId);
            int rarest = SimulationEngine.RarestEntryIndex(table);
            Assert.True(rarest >= 0);
            for (int i = 0; i < table.Length; i++)
                if (table[i].Weight > 0) Assert.True(table[rarest].Weight <= table[i].Weight);

            var vein = Maxed(HearthTreeRegistry.DeepVein);
            Assert.True(HearthTreeRegistry.Resolve(in vein).RareRollFor(0));
            Assert.True(HearthTreeRegistry.Resolve(in vein).RareRollFor(1));
            Assert.False(HearthTreeRegistry.Resolve(in vein).RareRollFor(2));
            var moon = Maxed(HearthTreeRegistry.MoonlitCatch);
            Assert.True(HearthTreeRegistry.Resolve(in moon).RareRollFor(2));
            Assert.False(HearthTreeRegistry.Resolve(in moon).RareRollFor(0));
        }

        [Fact]
        public void QuickHandsAndBatchWorkCutCraftTimeBySixteenPercent_OnTheOneFormulaBothPathsAsk()
        {
            var recipe = ContentRegistry.Recipes.ToArray().OrderByDescending(r => r.CraftingTimeMs).First();
            var bare = new TickStatePayload();
            var built = Maxed(HearthTreeRegistry.QuickHands, HearthTreeRegistry.BatchWork);
            Assert.Equal(160, HearthTreeRegistry.Resolve(in built).CraftTimeTenthsPct);
            int before = SimulationEngine.CraftTicksFor(in bare, in recipe);
            int after = SimulationEngine.CraftTicksFor(in built, in recipe);
            Assert.Equal(SimulationEngine.CraftTicksFor(in recipe), before);
            Assert.Equal((int)((long)before * 840 / 1000), after);
        }

        [Fact]
        public void SalvagerRidesTheDropRequest_SoLiveAndOfflineKillsPayIt()
        {
            var built = Maxed(HearthTreeRegistry.Salvager);
            var stats = SimulationEngine.LiveCombatStats(in built);
            var request = CombatLootDropRequest.Build(in built, in stats, ContentRegistry.FirstCanonicalMonsterId, kills: 1, bonusRarityTiers: 0, skipMaterialRoll: false);
            Assert.Equal(150, request.SalvageGoldTenthsPct);
            var bare = new TickStatePayload();
            var bareStats = SimulationEngine.LiveCombatStats(in bare);
            Assert.Equal(0, CombatLootDropRequest.Build(in bare, in bareStats, ContentRegistry.FirstCanonicalMonsterId, 1, 0, false).SalvageGoldTenthsPct);
        }

        [Fact]
        public void MatchmakerDiscountsBreeding_AndStrongBloodRaisesTheUpChance()
        {
            int full = HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.Matchmaker, 5);
            Assert.Equal(250, full);
            long price = BreedingEngine.CostFor(3);
            Assert.Equal(price * 750 / 1000, BreedingEngine.CostFor(3, full));
            Assert.Equal(price, BreedingEngine.CostFor(3, 0));

            // A +100 point bonus makes the up mutation certain on an unrelated pair,
            // and - as the Grounds do - certain DOWN on an inbred one.
            var rng = new Random(1);
            Assert.Equal(11, BreedingAptitudes.Mutate(10, isInbred: false, rng, groundsLevel: 0, upBonusPercent: 100));
            Assert.Equal(10 - 1, BreedingAptitudes.Mutate(10, isInbred: true, rng, groundsLevel: 0, upBonusPercent: 100));
            Assert.Equal(10, HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.StrongBlood, 5) / 10);
        }

        [Fact]
        public void PatronStretchesEveryMaterial_AndNeverTakesMoreThanTheStageNeeds()
        {
            long rate = 1000 + HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.Patron, 3);
            Assert.Equal(1150, rate);
            Assert.Equal(1150, FolkIdle.Server.Domain.Progression.GreatWorksPatron.ProgressFor(1000, rate));
            Assert.Equal(870, FolkIdle.Server.Domain.Progression.GreatWorksPatron.MaterialsToFinish(1000, rate));
            Assert.True(FolkIdle.Server.Domain.Progression.GreatWorksPatron.ProgressFor(870, rate) >= 1000);
            Assert.True(FolkIdle.Server.Domain.Progression.GreatWorksPatron.ProgressFor(869, rate) < 1000);
            Assert.Equal(1000, FolkIdle.Server.Domain.Progression.GreatWorksPatron.MaterialsToFinish(1000, 1000));
        }

        [Fact]
        public void NurseryCutsTheBreedingCooldownByAQuarter()
        {
            int full = HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.Nursery, 5);
            Assert.Equal(250, full);
            Assert.Equal(3600, BreedingEngine.CooldownSecondsFor(0));
            Assert.Equal(2700, BreedingEngine.CooldownSecondsFor(full));
        }

        [Fact]
        public void MentorPaysOnlyWhileAChildWorksInASlot()
        {
            var adult = Maxed(HearthTreeRegistry.Mentor);
            adult.Slot1_CharacterId = Guid.NewGuid();
            adult.Slot1_AgePhase = AgePhaseCurve.Adult;
            var withChild = adult;
            withChild.Slot2_CharacterId = Guid.NewGuid();
            withChild.Slot2_AgePhase = AgePhaseCurve.Child;
            int without = SimulationEngine.LiveKillXpMultiplierPct(in adult, 100);
            int with = SimulationEngine.LiveKillXpMultiplierPct(in withChild, 100);
            Assert.Equal(15, with - without);
        }

        [Fact]
        public void BloodlineMemoryAddsAQuarterChanceOfPlusOneToEveryAptitude()
        {
            var rng = new Random(7);
            long plain = 0, memory = 0;
            const int N = 20000;
            for (int i = 0; i < N; i++)
            {
                var p = new[] { 20, 20, 20, 20 };
                plain += BreedingAptitudes.Breed(p, p, false, false, 0, 0, new Random(i), 50, 0, false).Sum();
                memory += BreedingAptitudes.Breed(p, p, false, false, 0, 0, new Random(i), 50, 0, true).Sum();
            }
            double perAptitude = (memory - plain) / (double)N / 4;
            Assert.InRange(perAptitude, 0.22, 0.28);
        }

        [Fact]
        public void StudiousRaisesTheXpMultiplier()
        {
            var bare = new TickStatePayload();
            var built = Maxed(HearthTreeRegistry.Studious);
            Assert.Equal(50, HearthTreeRegistry.Resolve(in built).XpTenthsPct);
            Assert.Equal(0, HearthTreeRegistry.Resolve(in bare).XpTenthsPct);
        }
    }

    /// <summary>The War half's respec and commit never touch a Hearth row.</summary>
    [Collection("Postgres collection")]
    public class HearthRowsSurviveWarTests
    {
        private readonly PostgresTestFixture _fixture;

        public HearthRowsSurviveWarTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public async Task AWarRespecAndAWarCommitLeaveTheHearthRows()
        {
            long playerId;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var player = new PlayerRecord
                {
                    PlayerGuid = Guid.NewGuid(),
                    AuthenticatorToken = Guid.NewGuid(),
                    Username = $"hearth_{Guid.NewGuid():N}".Substring(0, 20),
                    SelectedLineageId = 1,
                    AvailableSkillPoints = 10,
                    CurrentLevel = 40,
                };
                db.PlayerRecords.Add(player);
                await db.SaveChangesAsync();
                playerId = player.Id;
                db.PlayerSkillTreeNodes.Add(new PlayerSkillTreeNode { PlayerId = playerId, BranchId = HearthTreeRegistry.Thrifty, Level = 3 });
                await db.SaveChangesAsync();
            }

            var engine = new SkillTreeEngine(_fixture.ServiceProvider);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var target = await SkillTreeEngine.LoadRanksAsync(db, playerId);
                Assert.Equal(3, target[HearthTreeRegistry.Thrifty]);
                target[WarTreeRegistry.Edge] = 2;
                var commit = await engine.CommitAsync(playerId, target);
                Assert.Null(commit.Reason);
            }

            var respec = await engine.RespecAsync(playerId);
            Assert.Null(respec.Reason);
            Assert.Equal(2, respec.Refunded);

            await using var check = await _fixture.DbContextFactory.CreateDbContextAsync();
            var rows = await check.PlayerSkillTreeNodes.AsNoTracking().Where(n => n.PlayerId == playerId).ToListAsync();
            var thrifty = Assert.Single(rows);
            Assert.Equal(HearthTreeRegistry.Thrifty, thrifty.BranchId);
            Assert.Equal(3, thrifty.Level);
            Assert.Equal(10, (await check.PlayerRecords.SingleAsync(p => p.Id == playerId)).AvailableSkillPoints);
        }
    }
}
