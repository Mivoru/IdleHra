using System;
using System.Collections.Concurrent;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using Xunit;
using Xunit.Abstractions;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Task 78: the hunting advisor against the REAL fight. Each test runs
    /// SimulationEngine.RunCombatTick - the live tick, rolls and all - for an
    /// hour of game time and holds HuntingProjection to what it measured. The
    /// projection replaces every roll with its expectation, so this is the only
    /// thing that notices when the two drift. It is the guard the task asked
    /// for, and the reason the projection calls the tick's own helpers.
    /// </summary>
    [Collection("Static loot queues")]
    public class HuntingProjectionTests
    {
        private readonly ITestOutputHelper _output;

        public HuntingProjectionTests(ITestOutputHelper output)
        {
            _output = output;
            ContentRegistry.Initialize();
        }

        private static TickStatePayload Character(int level, int str, int dex, int con, int monsterId, int food)
        {
            var payload = new TickStatePayload
            {
                PlayerId = 978_001L,
                CurrentLevel = level,
                STR = str,
                DEX = dex,
                CON = con,
                LCK = 25,
                ActiveActivityId = monsterId,
                AutoEatThreshold = 50,
                Food1_ItemId = FoodRegistry.FirstRawFishOfTier(ContentRegistry.GetMonsterRegionTier(monsterId)),
                Food1_Count = food,
                CachedCodexDamageMultiplier = 1f,
            };
            var stats = SimulationEngine.LiveCombatStats(in payload);
            payload.PlayerHp = (int)SimulationEngine.EffectiveMaxMilliHpFor(in payload, in stats);
            return payload;
        }

        /// <summary>The live tick for up to an hour: kills, and whether it died.</summary>
        private static (int Kills, bool Died, int FoodEaten) RunLive(TickStatePayload payload)
        {
            var guildWar = new ConcurrentQueue<GuildWarPointEvent>();
            var sessions = new ConcurrentDictionary<long, LiveSessionContext>();
            int kills = 0;
            int foodBefore = payload.Food1_Count;
            try
            {
                for (int tick = 0; tick < HuntingProjection.HorizonTicks; tick++)
                {
                    int monsterBefore = payload.CurrentMonsterId;
                    long hpBefore = payload.CurrentMonsterHp;
                    SimulationEngine.RunCombatTick(ref payload, 100, 100, guildWar, sessions);
                    if (payload.ActiveActivityId == 0)
                    {
                        return (kills, true, foodBefore - payload.Food1_Count);
                    }
                    // A kill respawns the monster at full health in the same tick.
                    if (monsterBefore != 0 && payload.CurrentMonsterHp > hpBefore) kills++;
                }
                return (kills, false, foodBefore - payload.Food1_Count);
            }
            finally
            {
                // The live kill enqueues loot on a STATIC queue - leave nothing
                // behind for another test's worker (server/CLAUDE.md).
                while (CombatLootEngine.DropRequestQueue.TryDequeue(out _)) { }
            }
        }

        [Theory]
        [InlineData(20, 40, 40, 40, 91)]    // an early character on the first monster
        [InlineData(20, 40, 40, 40, 94)]    // the same character a rung up
        [InlineData(45, 120, 90, 90, 97)]   // mid-game, region 2
        public void KillsPerHour_MatchTheLiveTick_WithinTenPercent(int level, int str, int dex, int con, int monsterId)
        {
            var payload = Character(level, str, dex, con, monsterId, food: 5000);
            var estimate = HuntingProjection.Project(in payload, monsterId, globalXpMultiplier: 100, activeGlobalEventId: 0);
            var live = RunLive(payload);

            double projectedKills = 3600.0 / estimate.SecondsPerKill;
            _output.WriteLine(
                $"monster {monsterId}: projected {projectedKills:F0} kills/h ({estimate.SecondsPerKillLow}-{estimate.SecondsPerKillHigh}s, mean {estimate.SecondsPerKill:F2}s), "
                + $"live {live.Kills} (died {live.Died}); food projected {estimate.FoodPerHour:F0}, live {live.FoodEaten}");

            Assert.True(estimate.CanDamage);
            Assert.Equal(!live.Died, estimate.SurvivesWithFood);
            if (!live.Died)
            {
                // Measured 2026-09-29: within 3-5% on all three rows. Ten leaves
                // room for the rolls without letting a real drift through.
                Assert.InRange(projectedKills, live.Kills * 0.90, live.Kills * 1.10);
                // Food is the larder's cost - measured within 10%.
                Assert.InRange(estimate.FoodPerHour, live.FoodEaten * 0.75 - 5, live.FoodEaten * 1.25 + 5);
            }
        }

        /// <summary>
        /// The new account: level 1, bare hands, the starter fish. The estimate has to
        /// name the moment the live tick runs out of food, and say whether the
        /// starting order then sends the character fishing instead of to its death.
        /// </summary>
        [Theory]
        [InlineData(true)]
        [InlineData(false)]
        public void AStarterLarder_SaysWhenItRunsOut_AndWhatHappensThen(bool withOrder)
        {
            var payload = Character(1, 0, 0, 0, 91, food: StarterEquipmentGrant.StarterFishCount);
            payload.AutoEatThreshold = 30;
            payload.HighestLocationReached = 1;
            if (withOrder)
            {
                payload.AutomationRules = AutomationRules.Pack(new[]
                {
                    new AutomationRules.Rule { Type = AutomationRules.FishWhenLarderDry, Param = 1 },
                });
            }

            var estimate = HuntingProjection.Project(in payload, 91, 100, 0);
            var live = RunLive(payload);
            _output.WriteLine($"order {withOrder}: food lasts {estimate.FoodLastsSeconds}s, fishes {estimate.FishesWhenFoodRunsOut}; live ate {live.FoodEaten}, died {live.Died}");

            Assert.False(estimate.SurvivesWithFood);
            Assert.InRange(estimate.FoodLastsSeconds, 60, 900);
            Assert.Equal(withOrder, estimate.FishesWhenFoodRunsOut);
            Assert.Equal(StarterEquipmentGrant.StarterFishCount, live.FoodEaten);
            Assert.Equal(!withOrder, live.Died);

            // Plenty of food: nothing runs out inside the hour.
            payload.Food1_Count = 50_000;
            Assert.Equal(0, HuntingProjection.Project(in payload, 91, 100, 0).FoodLastsSeconds);
        }

        [Fact]
        public void AnUnderpoweredCharacter_IsToldItDies()
        {
            // Level 5 in region 3: nothing about this fight is close, so the
            // live tick's rolls cannot flip the verdict.
            var payload = Character(5, 10, 10, 10, 101, food: 0);
            var estimate = HuntingProjection.Project(in payload, 101, 100, 0);
            var live = RunLive(payload);

            Assert.True(live.Died);
            Assert.False(estimate.SurvivesWithoutFood);
            Assert.False(estimate.SurvivesWithFood);
        }

        /// <summary>
        /// The crit rule (2026-11-25): a character resting just above the
        /// auto-eat line dies to one crit the mean never shows. The sweep finds
        /// fights whose verdict hangs on the line alone, and the live tick has
        /// to agree with the refusal at 30%.
        /// </summary>
        [Fact]
        public void AFightWhoseCritBeatsTheAutoEatLine_IsNotSaidToHold()
        {
            int found = 0, deadly = 0;
            for (int con = 40; con <= 400 && found < 6; con += 20)
            {
                foreach (int monsterId in new[] { 97, 98, 101, 102, 103, 106, 107 })
                {
                    var at30 = Character(45, 200, 90, con, monsterId, food: 20000);
                    at30.AutoEatThreshold = 30;
                    var at50 = at30;
                    at50.AutoEatThreshold = 50;
                    var verdict30 = HuntingProjection.Project(in at30, monsterId, 100, 0);
                    var verdict50 = HuntingProjection.Project(in at50, monsterId, 100, 0);
                    if (verdict30.SurvivesWithFood || !verdict50.SurvivesWithFood) continue;
                    found++;
                    int deaths = 0;
                    for (int i = 0; i < 5; i++) if (RunLive(at30).Died) deaths++;
                    if (deaths > 0) deadly++;
                    _output.WriteLine($"con {con} monster {monsterId}: live deaths at 30% {deaths}/5");
                }
            }
            Assert.True(found > 0, "the sweep found no fight that hangs on the auto-eat line");
            Assert.True(deadly * 2 > found, $"only {deadly} of {found} refused fights kill on the live tick");
        }

        /// <summary>
        /// The first win is a promise about ONE fight, so it is held against
        /// that fight on the live tick, rolls and all, over a grid of
        /// characters around the edge of winning it.
        /// </summary>
        [Fact]
        public void TheFirstWinOutlook_HoldsOnTheLiveTick()
        {
            const int seeds = 20;
            int likely = 0, likelyWins = 0, worst = seeds, starved = 0, starvedWins = 0, unlikely = 0, unlikelyWins = 0, hourSaidNo = 0;
            foreach (int bossId in new[] { 95, 100, 105 })
                foreach (int stat in new[] { 20, 30, 40, 60, 80, 110, 150, 200, 280, 400, 600 })
                    foreach (int food in new[] { 0, 3, 10, 40, 5000 })
                    {
                        var p = Character(10 + stat / 5, stat, stat / 2, stat, bossId, food);
                        // Every earlier boss has fallen; this one has not.
                        for (int earlier = 95; earlier < bossId; earlier += 5)
                            p.DefeatedRegionBossMask = BossFirstClearRules.MarkDefeated(p.DefeatedRegionBossMask, earlier);
                        var e = HuntingProjection.Project(in p, bossId, 100, 0);
                        if (e.FirstWin == FirstWinOutlook.None) { Assert.False(e.CanDamage); continue; }

                        int wins = 0;
                        for (int seed = 0; seed < seeds; seed++) if (WinsFirstClear(p, bossId, seed)) wins++;
                        switch (e.FirstWin)
                        {
                            case FirstWinOutlook.Likely:
                                likely++; likelyWins += wins; worst = Math.Min(worst, wins);
                                if (!e.SurvivesWithFood) hourSaidNo++;
                                break;
                            case FirstWinOutlook.FoodRunsOut: starved++; starvedWins += wins; break;
                            default: unlikely++; unlikelyWins += wins; break;
                        }
                        _output.WriteLine($"boss {bossId} stat {stat} food {food}: {e.FirstWin} ({e.FirstWinSeconds} s), hour holds {e.SurvivesWithFood}, live {wins}/{seeds}");
                    }
            _output.WriteLine($"likely {likely} ({likelyWins}/{likely * seeds}, worst {worst}); starved {starved} ({starvedWins}/{starved * seeds}); unlikely {unlikely} ({unlikelyWins}/{unlikely * seeds}); likely although the hour is lost: {hourSaidNo}");

            Assert.True(likely > 0 && unlikely > 0, "the grid no longer straddles the edge");
            Assert.True(worst >= seeds * 0.85, $"a promised first win was won only {worst} of {seeds} times");
            Assert.True(likelyWins >= likely * seeds * 0.97);
        }

        private static bool WinsFirstClear(TickStatePayload p, int bossId, int seed)
        {
            var rng = new Random(seed);
            var war = new ConcurrentQueue<GuildWarPointEvent>();
            var sessions = new ConcurrentDictionary<long, LiveSessionContext>();
            byte deaths = p.LastDeathTick;
            try
            {
                for (int tick = 0; tick < HuntingProjection.HorizonTicks; tick++)
                {
                    SimulationEngine.RunCombatTick(ref p, 100, 100, war, sessions, rng);
                    if (BossFirstClearRules.IsDefeated(p.DefeatedRegionBossMask, bossId)) return true;
                    if (p.LastDeathTick != deaths || p.ActiveActivityId == 0) return false;
                }
                return false;
            }
            finally
            {
                while (CombatLootEngine.DropRequestQueue.TryDequeue(out _)) { }
            }
        }

        [Fact]
        public void AnEmptyLarder_IsToldFoodIsMissing_NotStrength()
        {
            var stocked = Character(26, 80, 40, 80, 95, food: 5000);
            Assert.Equal(FirstWinOutlook.Likely, HuntingProjection.Project(in stocked, 95, 100, 0).FirstWin);
            var empty = stocked;
            empty.Food1_ItemId = 0;
            empty.Food1_Count = 0;
            Assert.Equal(FirstWinOutlook.FoodRunsOut, HuntingProjection.Project(in empty, 95, 100, 0).FirstWin);
        }

        [Fact]
        public void AnOrdinaryMonsterAndABeatenBoss_HaveNoFirstWin()
        {
            var p = Character(30, 80, 40, 80, 95, food: 100);
            Assert.Equal(FirstWinOutlook.None, HuntingProjection.Project(in p, 94, 100, 0).FirstWin);
            p.DefeatedRegionBossMask = BossFirstClearRules.MarkDefeated(0, 95);
            Assert.Equal(FirstWinOutlook.None, HuntingProjection.Project(in p, 95, 100, 0).FirstWin);
        }

        [Fact]
        public void XpAndGold_AreTheKillRatesTimesTheLivePerKillFigures()
        {
            var payload = Character(20, 40, 40, 40, 91, food: 5000);
            var estimate = HuntingProjection.Project(in payload, 91, 100, 0);
            var monster = ContentRegistry.Monsters[90];
            double killsPerHour = 3600.0 / estimate.SecondsPerKill;

            long xpPerKill = (long)monster.BaseXpReward * SimulationEngine.LiveKillXpMultiplierPct(in payload, 100) / 100;
            Assert.Equal((long)(killsPerHour * xpPerKill), estimate.XpPerHour);
            Assert.True(estimate.GoldPerHour > 0);
            Assert.True(estimate.SecondsPerKillLow <= estimate.SecondsPerKill);
            Assert.True(estimate.SecondsPerKillHigh >= estimate.SecondsPerKill);
        }
    }
}
