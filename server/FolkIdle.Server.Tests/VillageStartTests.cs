using System.Collections.Generic;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The advice an empty village gives. The choice of building is a judgement;
    /// what it rests on, and the gathering time beside it, are rules.
    /// </summary>
    [Collection("Static loot queues")]
    public class VillageStartTests
    {
        private static readonly int[] OpenAtOnce =
        {
            VillageManagementEngine.ForgeBuildingId, VillageManagementEngine.InnBuildingId,
            VillageManagementEngine.BreedingGroundsBuildingId, VillageManagementEngine.LumberjackBuildingId,
            VillageManagementEngine.MineBuildingId, VillageManagementEngine.WarehouseBuildingId,
            VillageManagementEngine.TownHallBuildingId, VillageManagementEngine.CraftingWorkshopBuildingId,
        };

        public VillageStartTests() => ContentRegistry.Initialize();

        private static TickStatePayload Newcomer() => OfflineCombatParityTests.Character(1, false, ContentRegistry.FirstCanonicalMonsterId, 0);

        [Fact]
        public void WhatTheFirstBuildingMakesIsInEveryFirstPrice()
        {
            var output = VillageStart.FirstOutput();
            foreach (int id in OpenAtOnce)
                Assert.Contains(VillageManagementEngine.QuoteUpgrade(id, 0), l => l.ItemId == output.Item);
            Assert.Contains(VillageManagementEngine.QuoteUpgrade(VillageManagementEngine.CraftingWorkshopBuildingId, 0), l => l.ItemId == output.RareItem);
            Assert.Equal(VillageManagementEngine.ProductionRatePerHour(1), output.PerHour + output.RarePerHour);
            Assert.True(output.RarePerHour > 0);
        }

        [Fact]
        public void TheWarehouseFollowsAProducer_AndNothingFollowsTheWarehouse()
        {
            const int Lumberjack = VillageManagementEngine.LumberjackBuildingId, Mine = VillageManagementEngine.MineBuildingId,
                Warehouse = VillageManagementEngine.WarehouseBuildingId, Forge = VillageManagementEngine.ForgeBuildingId;
            static int Next(params int[] started) => VillageStart.NextBuilding(new HashSet<int>(started));

            Assert.Equal(VillageStart.FirstBuildingId, Next());
            Assert.Equal(Warehouse, Next(Lumberjack));
            Assert.Equal(Warehouse, Next(Mine));
            Assert.Equal(Warehouse, Next(Lumberjack, Mine, Forge)); // still nothing kept while away
            Assert.Equal(0, Next(Forge)); // nothing is made, so nothing is lost
            Assert.Equal(0, Next(Lumberjack, Warehouse));

            // What the advice rests on: no store at level 0, one at level 1.
            Assert.Equal(0, VillageManagementEngine.CalculateWarehouseMaxStorage(0));
            Assert.True(VillageManagementEngine.CalculateWarehouseMaxStorage(1) >= VillageManagementEngine.ProductionRatePerHour(1));
        }

        [Fact]
        public void EveryMaterialOfThePriceHasATime_AndGoldHasNone()
        {
            var payload = Newcomer();
            foreach (var line in VillageManagementEngine.QuoteUpgrade(VillageStart.FirstBuildingId, 0))
            {
                long seconds = VillageStart.SecondsToGather(payload, line.ItemId, line.Quantity);
                if (line.ItemId == VillageManagementEngine.GoldItemId) Assert.Equal(0, seconds);
                else Assert.InRange(seconds, 1, 3600);
            }
            Assert.Equal(0, VillageStart.SecondsToGather(payload, "birch_log", 0));
            Assert.Equal(0, payload.WoodcuttingMasteryXp);
        }

        /// <summary>The time is a promise, so it is held to the offline projection: that long at the node brings that many.</summary>
        [Theory]
        [InlineData("birch_log", 1001, 100)]
        [InlineData("copper_ore", 2001, 100)]
        [InlineData("birch_log", 1001, 1000)]
        public void GatheringForThatLongBringsThatMuch(string item, int nodeId, int units)
        {
            var payload = Newcomer();
            long seconds = VillageStart.SecondsToGather(payload, item, units);
            Assert.True(ContentRegistry.TryGetGatheringNode(nodeId, out var node));

            double got = 0;
            const int Runs = 200;
            for (int seed = 0; seed < Runs; seed++)
            {
                var copy = payload;
                got += OfflineSimulationEngine.CalculateGatheringProjection(ref copy, node, seconds, new System.Random(seed))
                    .MaterialDeltas.GetValueOrDefault(item);
            }
            Assert.InRange(got / Runs, units * 0.96, units * 1.04);
        }

        [Fact]
        public void AFasterCharacterIsPromisedAShorterTime()
        {
            var slow = Newcomer();
            var quick = Newcomer();
            quick.WoodcuttingMasteryLevel = 9;
            Assert.True(VillageStart.SecondsToGather(quick, "birch_log", 100) < VillageStart.SecondsToGather(slow, "birch_log", 100));
            Assert.Equal(VillageStart.SecondsToGather(slow, "copper_ore", 100), VillageStart.SecondsToGather(quick, "copper_ore", 100));
        }
    }
}
