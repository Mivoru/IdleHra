using System;
using FolkIdle.Bots;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The two ways the val-x20 reference run of night 2026-11-04 lost bots:
    /// a refused fight that stayed refused for the rest of the run, and a
    /// throttled first login that ended the bot.
    /// </summary>
    public class BotRecoveryTests
    {
        private static readonly RefusalConditions Level3 = new(Level: 3, Location: 1, Region: 1, Deaths: 0);

        [Fact]
        public void AChoresWaitsVary_AndKeepTheirAverage()
        {
            var rng = new Random(7);
            var waits = System.Linq.Enumerable.ToArray(System.Linq.Enumerable.Select(System.Linq.Enumerable.Range(0, 2000), _ => BotRules.Varied(3.0, rng)));
            double mean = System.Linq.Enumerable.Average(waits);
            double spread = Math.Sqrt(System.Linq.Enumerable.Average(waits, w => (w - mean) * (w - mean))) / mean;

            Assert.All(waits, w => Assert.InRange(w, 1.8, 4.2));
            Assert.InRange(mean, 2.9, 3.1);
            Assert.InRange(spread, 0.2, 0.26);
        }

        [Fact]
        public void ARefusalIsACooldown_NotABanUntilTheNextLevel()
        {
            var memory = new RefusalMemory();
            double? cooldown = memory.Mark(91, Level3, nowHours: 0.41);

            Assert.Equal(1.0 / 60, cooldown!.Value, 6);
            Assert.True(memory.IsRefused(91, Level3, 0.41 + 0.5 / 60));
            // eagerkit11 stayed at level 3 for 71 game hours on this refusal.
            Assert.False(memory.IsRefused(91, Level3, 0.41 + 1.01 / 60));
        }

        [Theory]
        // x20: 8 game seconds is 0.4 wall seconds - no answer can have arrived.
        [InlineData(false, 9.0, 0.45, 0, false)]
        [InlineData(false, 40.0, 2.0, 1, false)]
        [InlineData(false, 40.0, 2.0, 2, true)]
        [InlineData(false, 200.0, 10.0, 0, true)]
        // x1: game and wall seconds are the same, and frames arrive.
        [InlineData(false, 9.0, 9.0, 9, true)]
        [InlineData(false, 7.9, 7.9, 9, false)]
        // Lockstep keeps the game-time rule.
        [InlineData(true, 9.0, 0.01, 0, true)]
        [InlineData(true, 7.0, 0.01, 0, false)]
        public void AFightIsRefusedOnlyAfterTheServerCouldHaveAnswered(bool lockstep, double gameSeconds, double wallSeconds, long frames, bool over)
            => Assert.Equal(over, BotRules.ConfirmationWindowOver(lockstep, gameSeconds, wallSeconds, frames));

        [Theory]
        // val-x20 optimal1 at 12 h: larder 2, a food fight worth more than the safe one.
        [InlineData(2, 900, 600, 760, true)]
        [InlineData(500, 900, 600, 760, false)]
        // The safe fight is as good: no reason to fish.
        [InlineData(2, 600, 600, 760, false)]
        [InlineData(0, 900, 600, 0, false)]
        public void TheLarderIsToppedUpBeforeItIsEmpty(int held, double foodXp, double safeXp, double perHour, bool fish)
            => Assert.Equal(fish, BotRules.NeedsFoodTopUp(held, foodXp, safeXp, perHour));

        [Theory]
        [InlineData(true, 0, 38, 791, 463, BotRules.BossPlan.Attempt)]
        // Lost to an empty larder, but long after the first kill.
        [InlineData(false, 900, 38, 149, 463, BotRules.BossPlan.Attempt)]
        [InlineData(false, 100, 38, 20, 463, BotRules.BossPlan.FishFirst)]
        // An hour of food is held and it still starves: gear, not fish.
        [InlineData(false, 100, 38, 600, 463, BotRules.BossPlan.Wait)]
        // Dies with food left: more food changes nothing.
        [InlineData(false, 0, 38, 20, 463, BotRules.BossPlan.Wait)]
        public void ASmallLarderIsNotAReasonToSkipTheBoss(bool holds, double lasts, double secondsPerKill, int held, double perHour, BotRules.BossPlan plan)
            => Assert.Equal(plan, BotRules.PlanBoss(holds, lasts, secondsPerKill, 3, held, perHour));

        [Theory]
        [InlineData(true, false, 0, false, true)]
        [InlineData(false, true, 0, true, true)]
        // optimal1: 977 fish at 1,800 an hour is half an hour of hunting left.
        [InlineData(false, false, 1950, true, true)]
        [InlineData(false, false, 600, true, false)]
        // Dies with food left.
        [InlineData(false, false, 0, true, false)]
        [InlineData(false, true, 0, false, false)]
        public void AGearHuntGoesOnWhileTheLarderLasts(bool safe, bool fed, double lasts, bool hasFood, bool holds)
            => Assert.Equal(holds, BotRules.HuntHolds(safe, fed, lasts, hasFood));

        [Theory]
        [InlineData(false, 1800, 800, true)]
        [InlineData(false, 1800, 977, false)]
        [InlineData(true, 1800, 0, false)]
        public void AGearHuntFishesAtHalfAnHourOfFood(bool safe, double perHour, int held, bool fish)
            => Assert.Equal(fish, BotRules.NeedsHuntFood(safe, perHour, held));

        [Theory]
        // Region 2 pays about 0.147/0.200 of region 1's XP: still worth its gear.
        [InlineData(2, true, 70, 100, true)]
        [InlineData(2, false, 70, 100, false)]
        [InlineData(1, true, 100, 100, false)]
        [InlineData(3, true, 10, 100, false)]
        [InlineData(2, true, 0, 0, false)]
        public void AWaitingBossSendsTheBotAfterItsRegionsGear(int region, bool bossWaits, double regionXp, double bestXp, bool hunt)
            => Assert.Equal(hunt, BotRules.HuntForGear(region, bossWaits, regionXp, bestXp));

        [Theory]
        [InlineData(2, true, 2)]
        [InlineData(2, false, 1)]
        [InlineData(1, true, 1)]
        [InlineData(1, false, 1)]
        public void TheForgeWorksForTheWaitingBoss(int region, bool bossWaits, int oldest)
            => Assert.Equal(oldest, BotRules.OldestRegionToFuse(region, bossWaits));

        [Fact]
        public void APileTheServerLeftAlone_IsPassedOver_UntilSomethingChanges()
        {
            Assert.True(BotRules.PileWorthFusing(null, 3, 100));
            Assert.False(BotRules.PileWorthFusing((3, 100), 3, 150));
            Assert.True(BotRules.PileWorthFusing((3, 100), 4, 100));
            Assert.True(BotRules.PileWorthFusing((3, 100), 3, 200));
        }

        [Theory]
        [InlineData(1, 1)]
        [InlineData(9, 1)]
        [InlineData(10, 3)]
        public void ANewCharacterStocksOneHourOfFood(int level, double hours)
            => Assert.Equal(hours, BotRules.FishingHours(level));

        [Fact]
        public void ARepeatedRefusalWaitsLongerEachTime_UpToTwoGameHours()
        {
            Assert.Equal(1.0 / 60, RefusalMemory.CooldownHours(1), 6);
            Assert.Equal(2.0 / 60, RefusalMemory.CooldownHours(2), 6);
            Assert.Equal(16.0 / 60, RefusalMemory.CooldownHours(5), 6);
            Assert.Equal(2.0, RefusalMemory.CooldownHours(50), 6);
        }

        [Fact]
        public void AfterMaxStrikesTheBotStopsRetrying_UntilSomethingChanges()
        {
            var memory = new RefusalMemory();
            double now = 0;
            for (int strike = 1; strike < RefusalMemory.MaxStrikes; strike++)
            {
                Assert.NotNull(memory.Mark(91, Level3, now));
                now += 3; // past any cooldown
                Assert.False(memory.IsRefused(91, Level3, now));
            }

            Assert.Null(memory.Mark(91, Level3, now));
            Assert.True(memory.IsRefused(91, Level3, now + 1000));

            // A level, a location, a region or a death forgets it.
            Assert.False(memory.IsRefused(91, Level3 with { Deaths = 1 }, now + 1000));
            Assert.Equal(0, memory.Strikes(91));
        }

        [Theory]
        [InlineData(4, 1, 1, 0)]
        [InlineData(3, 2, 1, 0)]
        [InlineData(3, 1, 2, 0)]
        [InlineData(3, 1, 1, 1)]
        public void AnyChangedConditionForgetsTheRefusalAndItsStrikes(int level, int location, int region, int deaths)
        {
            var memory = new RefusalMemory();
            memory.Mark(91, Level3, 0);
            memory.Mark(91, Level3, 0);
            Assert.Equal(2, memory.Strikes(91));

            var changed = new RefusalConditions(level, location, region, deaths);
            Assert.False(memory.IsRefused(91, changed, 0));
            Assert.Equal(1.0 / 60, memory.Mark(91, changed, 0)!.Value, 6);
        }

        [Fact]
        public void TheVillageNeverWaitsForAMaterialBehindALockedRegion()
        {
            // optimal1, 2026-12-22: Town Hall 5 asks for region 3's log, the Forge stood at 7.
            var options = new[] { (Id: 9, Rank: 4, Reachable: false), (Id: 1, Rank: 7, Reachable: true), (Id: 5, Rank: 8, Reachable: true) };
            Assert.Equal(1, BotRules.BuildingToWorkTowards(options));
            Assert.Equal(9, BotRules.BuildingToWorkTowards(options.Select(o => (o.Id, o.Rank, true))));
            Assert.Equal(0, BotRules.BuildingToWorkTowards(options.Select(o => (o.Id, o.Rank, false))));
        }

        [Fact]
        public void APieceTheBossAsksForIsWorthALittleXp()
        {
            Assert.True(BotRules.BossGearFactor(true, 3) * 97 > BotRules.BossGearFactor(true, 2) * 100);
            Assert.True(BotRules.BossGearFactor(true, 3) * 80 < BotRules.BossGearFactor(true, 2) * 100);
            Assert.Equal(1, BotRules.BossGearFactor(false, 8));
        }

        [Theory]
        [InlineData(7, true, 8, true)]
        [InlineData(8, true, 8, false)]
        [InlineData(7, false, 8, false)]
        public void TheForgeComesFirstWhileItCannotMakeTheBossesRarity(int forge, bool bossWaits, int required, bool first)
            => Assert.Equal(first, BotRules.ForgeHoldsBossBack(forge, bossWaits, required));

        [Fact]
        public void AThrottledLoginHonoursRetryAfter()
        {
            // AuthThrottle answers Retry-After: 60.
            Assert.Equal(60, BotClient.LoginBackoff(1, TimeSpan.FromSeconds(60), 0).TotalSeconds, 3);
            Assert.Equal(75, BotClient.LoginBackoff(1, TimeSpan.FromSeconds(60), 1).TotalSeconds, 3);
        }

        [Fact]
        public void WithoutRetryAfterTheLoginBacksOffExponentially_Capped()
        {
            Assert.Equal(1, BotClient.LoginBackoff(1, null, 0).TotalSeconds, 3);
            Assert.Equal(8, BotClient.LoginBackoff(4, null, 0).TotalSeconds, 3);
            Assert.Equal(120, BotClient.LoginBackoff(20, null, 0).TotalSeconds, 3);
        }
    }
}
