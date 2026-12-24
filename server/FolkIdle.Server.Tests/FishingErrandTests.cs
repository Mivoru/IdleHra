using System;
using System.Linq;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Network;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// "Fish when the larder runs dry" brings the character back: to the
    /// monster it left when that is safe, to an easier one when it is not, and
    /// to none at all when none is. AutomationRuleParityTests holds the live
    /// tick and the offline window to each other; this is what each step decides.
    /// </summary>
    [Collection("Static loot queues")]
    public class FishingErrandTests
    {
        private const int Spot = 3001;
        private const int Stint = AutomationRules.FishingStintTicks;
        private static readonly int First = ContentRegistry.FirstCanonicalMonsterId;

        public FishingErrandTests() => ContentRegistry.Initialize();

        private static long FishRule => AutomationRules.Pack(new[]
        {
            new AutomationRules.Rule { Type = AutomationRules.FishWhenLarderDry, Param = Spot - (int)ActivityIdBands.FishingBand },
        });

        /// <summary>A geared region-1 character whose order has just sent it from <paramref name="monster"/> to the water.</summary>
        private static TickStatePayload AtTheWater(int monster, bool geared = true)
        {
            var payload = OfflineCombatParityTests.Character(1, geared, First, 0);
            payload.ActiveActivityId = monster;
            payload.HighestLocationReached = 5;
            payload.HighestUnlockedRegion = 5;
            payload.DefeatedRegionBossMask = 0x1F;
            payload.AutomationRules = FishRule;
            Assert.True(AutomationRules.TryGoFishing(ref payload));
            Assert.Equal(monster, payload.OrderReturnMonsterId);
            return payload;
        }

        private static void Stock(ref TickStatePayload payload, int fish) =>
            Assert.Equal(0, AutomationRules.StockCatch(ref payload, FoodRegistry.FirstRawFishOfTier(1), fish));

        [Fact]
        public void AStintLater_ItIsBackAtTheMonsterItLeft()
        {
            var payload = AtTheWater(First);
            Stock(ref payload, 2000);

            Assert.False(AutomationRules.AdvanceFishingErrand(ref payload, Stint - 1));
            Assert.Equal(Spot, payload.ActiveActivityId);
            Assert.Equal(ActivityHaltReason.AutomationFishing, payload.ActivityHaltReason);

            Assert.True(AutomationRules.AdvanceFishingErrand(ref payload, 1));
            Assert.Equal(First, payload.ActiveActivityId);
            Assert.Equal(ActivityHaltReason.None, payload.ActivityHaltReason);
            Assert.Equal(0, payload.OrderReturnMonsterId);
        }

        [Fact]
        public void NeverBackToAFightThatKills_AndTheChosenMonsterIsRemembered()
        {
            // Region 5's strongest regular would flatten a region-1 character.
            int deadly = ContentRegistry.LastCanonicalMonsterId - 1;
            var payload = AtTheWater(deadly);
            Stock(ref payload, 2000);
            Assert.False(HuntingProjection.HoldsWhileFed(in payload, deadly, AutomationRules.WorthReturningTicks));

            Assert.True(AutomationRules.AdvanceFishingErrand(ref payload, Stint));
            Assert.InRange(payload.ActiveActivityId, First, deadly - 1);
            Assert.True(HuntingProjection.HoldsWhileFed(in payload, (int)payload.ActiveActivityId, AutomationRules.WorthReturningTicks));
            Assert.Equal(ActivityHaltReason.AutomationReturnedEasier, payload.ActivityHaltReason);

            // The stand-in runs dry too: it still means to go back to the first choice.
            Assert.True(AutomationRules.TryGoFishing(ref payload));
            Assert.Equal(deadly, payload.OrderReturnMonsterId);
        }

        [Fact]
        public void WithNothingCaught_ItFishesOnAndSaysSo()
        {
            var payload = AtTheWater(First + 3, geared: false);
            payload.AutoEatThreshold = 90;
            Assert.False(AutomationRules.AdvanceFishingErrand(ref payload, Stint));
            Assert.Equal(Spot, payload.ActiveActivityId);
            Assert.Equal(ActivityHaltReason.AutomationStaysFishing, payload.ActivityHaltReason);
            Assert.Equal(First + 3, payload.OrderReturnMonsterId);
            Assert.Equal(0, payload.OrderFishingTicks); // a whole new stint, not a check every tick
        }

        [Fact]
        public void ARegionThatClosedAgain_IsNotReturnedTo()
        {
            var payload = AtTheWater(First + 5); // region 2
            Stock(ref payload, 2000);
            payload.HighestUnlockedRegion = 1;
            AutomationRules.AdvanceFishingErrand(ref payload, Stint);
            Assert.True(payload.ActiveActivityId == Spot
                || ContentRegistry.GetCanonicalLocation((int)payload.ActiveActivityId) == 1, $"ended on {payload.ActiveActivityId}");
        }

        [Fact]
        public void WhatThePlayerIsTold_IsWhatTheOrderDoes()
        {
            // Nothing caught, a few minutes' worth, plenty: the monster named in
            // advance is the one the order goes to when the stint is over.
            foreach (int fish in new[] { 0, 5, 20, 60, 150, 2000 })
            {
                var payload = AtTheWater(First + 2, geared: false);
                payload.AutoEatThreshold = 50;
                if (fish > 0) Stock(ref payload, fish);
                payload.OrderFishingTicks = Stint - 1;
                var told = AutomationRules.DescribeErrand(in payload);
                Assert.Equal(First + 2, told.ReturnTo);
                Assert.Equal(1, told.SecondsLeft);

                bool went = AutomationRules.AdvanceFishingErrand(ref payload, 1);
                Assert.Equal(went ? payload.ActiveActivityId : 0, told.WouldFight);
            }
        }

        [Fact]
        public void TheTripIsDescribedWithItsTimeAndItsFood()
        {
            var payload = AtTheWater(First);
            var empty = AutomationRules.DescribeErrand(in payload);
            Assert.Equal(1800, empty.SecondsLeft);

            payload.OrderFishingTicks = 1200;
            Stock(ref payload, 2000);
            var stocked = AutomationRules.DescribeErrand(in payload);
            Assert.Equal(1680, stocked.SecondsLeft);
            Assert.Equal(First, stocked.WouldFight);
            Assert.True(stocked.FoodSeconds >= empty.FoodSeconds && stocked.FoodSeconds >= 300, $"{empty.FoodSeconds} -> {stocked.FoodSeconds}");

            // Fishing the player chose is not a trip by order.
            SimulationEngine.ApplyActivityChangeToPayload(ref payload, Spot);
            Assert.Equal(default, AutomationRules.DescribeErrand(in payload));
        }

        [Fact]
        public void ThePlayersOwnChoiceEndsTheErrand()
        {
            var payload = AtTheWater(First);
            SimulationEngine.ApplyActivityChangeToPayload(ref payload, Spot); // the player picks the same water
            Assert.Equal(0, payload.OrderReturnMonsterId);
            Assert.False(AutomationRules.AdvanceFishingErrand(ref payload, Stint * 3));
            Assert.Equal(Spot, payload.ActiveActivityId);

            // And its catch is the player's: to the chest, not the larder.
            Assert.Equal(7, AutomationRules.StockCatch(ref payload, FoodRegistry.FirstRawFishOfTier(1), 7));
            Assert.Equal(0, payload.Food1_Count + payload.Food2_Count + payload.Food3_Count);
        }

        [Fact]
        public void TakingTheOrderAway_LeavesItFishing()
        {
            var payload = AtTheWater(First);
            Stock(ref payload, 2000);
            payload.AutomationRules = 0;
            Assert.False(AutomationRules.AdvanceFishingErrand(ref payload, Stint));
            Assert.Equal(Spot, payload.ActiveActivityId);
            Assert.Equal(0, payload.OrderReturnMonsterId);
            Assert.Equal(ActivityHaltReason.None, payload.ActivityHaltReason);
        }

        [Fact]
        public void EveryFishIsInTheLarderOrTheChest_NeverBothNeverNeither()
        {
            var payload = AtTheWater(First);
            int fish = FoodRegistry.FirstRawFishOfTier(1);
            payload.Food1_ItemId = fish; payload.Food1_Count = LarderLimits.SlotCapacity - 10;
            Assert.Equal(15, AutomationRules.StockCatch(ref payload, fish, 25));
            Assert.Equal(LarderLimits.SlotCapacity, payload.Food1_Count);
            Assert.Equal(25, AutomationRules.StockCatch(ref payload, fish, 25)); // one kind, one slot

            int otherFood = Enumerable.Range(fish + 1, 200).First(FoodRegistry.IsFood);
            Assert.Equal(0, AutomationRules.StockCatch(ref payload, otherFood, 25));
            Assert.Equal((otherFood, 25), (payload.Food2_ItemId, payload.Food2_Count));

            int notFood = Enumerable.Range(1, 5000).First(id => !FoodRegistry.IsFood(id));
            Assert.Equal(25, AutomationRules.StockCatch(ref payload, notFood, 25));
        }

        [Fact]
        public void AWindowAwayThatStartsAtTheWater_EndsTheStintAndFights()
        {
            var payload = AtTheWater(First);
            payload.OrderFishingTicks = Stint / 2;
            var legs = OfflineSimulationEngine.ProjectCombatLegs(ref payload, 8 * 3600, new Random(5));
            Assert.True(legs[0].IsGathering);
            Assert.Equal(Stint / 20, legs[0].Seconds); // half a stint was already done
            Assert.Contains(legs, l => !l.IsGathering);
            Assert.Equal(8 * 3600, legs.Sum(l => l.Seconds));
            while (CombatLootEngine.DropRequestQueue.TryDequeue(out _)) { }
        }

        [Fact]
        public void TheErrandTravelsWithTheCharacterAndSurvivesAReload()
        {
            var payload = AtTheWater(First);
            payload.OrderFishingTicks = 40;
            payload.Slot1_CharacterId = Guid.NewGuid();
            payload.Slot2_CharacterId = Guid.NewGuid();
            SimulationEngine.SwapSlotIntoActiveRegister(ref payload, 1);
            Assert.Equal((0, 0), (payload.OrderReturnMonsterId, payload.OrderFishingTicks));
            Assert.Equal((First, 40), (payload.Slot2Activity.OrderReturnMonsterId, payload.Slot2Activity.OrderFishingTicks));

            var reloaded = new TickStatePayload { Slot2_CharacterId = payload.Slot2_CharacterId, Slot1_CharacterId = payload.Slot1_CharacterId };
            StateReloadMerge.CarryLiveOnlyFields(in payload, ref reloaded);
            Assert.Equal((First, 40), (reloaded.Slot2Activity.OrderReturnMonsterId, reloaded.Slot2Activity.OrderFishingTicks));
        }
    }
}
