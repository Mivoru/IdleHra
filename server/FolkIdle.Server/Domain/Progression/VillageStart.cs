using System;
using System.Collections.Generic;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>
    /// The first building of an empty village, the Warehouse that has to follow
    /// it, and what this character needs for either. Advice only: it charges, starts and refuses nothing.
    /// </summary>
    /// <remarks>
    /// Modul: SEVEN BUILDINGS AT THE SAME PRICE AND NO WORD ON WHICH
    /// (2026-12-24). At level 0 every open building asks 100 birch and 100
    /// copper, so the price cannot guide a new player. The Lumberjack is first
    /// because it is the only one that pays at once AND into everything after
    /// it: logs are in every price, and one in ten of its logs is the golden
    /// birch the Workshop asks for. The Mine is the same idea without that
    /// second half. The Forge fuses nothing before level 2, the Warehouse
    /// stores what no building makes yet, the Inn's first newcomer is two days
    /// off, and the Town Hall lifts a ceiling nobody has reached.
    /// VillageStartTests holds the parts of this that are rules.
    ///
    /// Modul: THE SECOND BUILDING IS NOT A MATTER OF TASTE (2026-12-25). At
    /// Warehouse level 0 the store for what is made while the player is away
    /// holds nothing, so a Lumberjack or a Mine alone works only while the game
    /// is open. That stays true however many other buildings stand, so the
    /// advice does not count them: it lasts until a Warehouse is started.
    /// </remarks>
    public static class VillageStart
    {
        public const int FirstBuildingId = VillageManagementEngine.LumberjackBuildingId;

        /// <summary>
        /// The building to name, or 0 for none. <paramref name="started"/> says
        /// whether a building stands or is being built.
        /// </summary>
        public static int NextBuilding(IReadOnlySet<int> started)
        {
            if (started.Count == 0) return FirstBuildingId;
            bool produces = started.Contains(VillageManagementEngine.LumberjackBuildingId)
                || started.Contains(VillageManagementEngine.MineBuildingId);
            return produces && !started.Contains(VillageManagementEngine.WarehouseBuildingId)
                ? VillageManagementEngine.WarehouseBuildingId
                : 0;
        }

        /// <summary>What the first building makes in an hour at level 1, split as the tick splits it.</summary>
        public static (string Item, long PerHour, string RareItem, long RarePerHour) FirstOutput()
        {
            var mats = VillageManagementEngine.GetTierMaterials(1);
            long all = VillageManagementEngine.ProductionRatePerHour(1);
            long rare = VillageManagementEngine.RareShareOf(0L, all);
            return (mats.Log, all - rare, mats.RareLog, rare);
        }

        /// <summary>
        /// Seconds this character gathers for <paramref name="units"/> of an
        /// item on average, at the first node that gives it. 0 when nothing is
        /// asked or no node gives it (gold).
        /// </summary>
        /// <remarks>
        /// Modul: MASTERY RISES ON THE WAY, so this walks the harvests as the
        /// offline projection does. A first hundred logs takes a beginner past
        /// several woodcutting levels, and the pace of the first log would
        /// promise far too long a wait. The payload is a copy; the caller's
        /// character learns nothing from being asked.
        /// </remarks>
        internal static long SecondsToGather(TickStatePayload payload, string itemId, long units)
        {
            if (units <= 0) return 0L;
            foreach (var node in ContentRegistry.GatheringNodes)
            {
                double perHarvest = UnitsPerHarvest(ref payload, in node, itemId);
                if (perHarvest <= 0) continue;

                double scholar = (1000 + ScholarRate.BonusPermille(in payload)) / 1000.0;
                long harvests = (long)Math.Ceiling(units / (perHarvest * scholar));
                long xp = (long)Math.Round(node.BaseMasteryXpReward * scholar);
                long ticks = 0;
                while (harvests > 0)
                {
                    long toNext = xp > 0 ? (SimulationEngine.MasteryXpToNextLevel(ref payload, node.ProfessionType) + xp - 1) / xp : harvests;
                    long step = Math.Clamp(toNext, 1L, harvests);
                    ticks += step * SimulationEngine.RequiredGatherTicks(ref payload, in node);
                    SimulationEngine.ApplyBulkMasteryXp(ref payload, node.ProfessionType, step * xp);
                    harvests -= step;
                }
                return ticks * SimulationEngine.TickDurationMs / 1000L;
            }
            return 0L;
        }

        /// <summary>The item's average count in one harvest: the tick's rolls times its share of the loot table.</summary>
        private static double UnitsPerHarvest(ref TickStatePayload payload, in GatheringNodeDefinition node, string itemId)
        {
            var yield = SimulationEngine.GatheringYieldFor(ref payload, in node, GlobalEngineState.GlobalDropMultiplier);
            double total = 0, wanted = 0;
            foreach (var entry in ContentRegistry.GetLootTable(node.ActivityId))
            {
                int weight = entry.Weight + yield.LuckWeightBonus;
                total += weight;
                if (ContentRegistry.GetItemBaseId(entry.ItemId) == itemId) wanted += weight * AverageQuantity(in entry);
            }
            return total > 0 ? wanted / total * yield.MultiplierPct / 100.0 : 0;
        }

        // RollGatherQuantity's mean.
        private static double AverageQuantity(in LootTableEntry entry)
            => entry.MaxQuantity > entry.MinQuantity
                ? (Math.Max(1, entry.MinQuantity) + entry.MaxQuantity) / 2.0
                : 1;
    }
}
