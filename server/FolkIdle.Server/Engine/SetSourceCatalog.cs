using System;
using System.Collections.Generic;
using FolkIdle.Server.Domain.Combat;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// Modul: WHERE EACH ARMOUR SET'S PIECES DROP (Variant A "set panel",
    /// 2026-12-15).
    ///
    /// A player with three pieces of a set could not find out which monster
    /// carries the other two: the Wiki lists a monster's MATERIAL table
    /// (/api/v1/monsters/loot reads LootTableId), never its equipment, and the
    /// equipment deal lives only in EquipmentDropTable. This is that deal read
    /// the other way round - set, then piece, then the monsters that drop it.
    ///
    /// Read-only and derived: nothing here decides a drop. It reads
    /// EquipmentDropTable.GetDrops and ArmourSetRegistry, so it cannot drift
    /// from what combat actually pays (SetSourceCatalogTests checks every
    /// listed monster against GetDrops, and every armour drop against the
    /// list).
    /// </summary>
    public static class SetSourceCatalog
    {
        public sealed class PieceSource
        {
            public string BaseItemId { get; init; } = string.Empty;
            public int Slot { get; init; }
            public int[] MonsterIds { get; init; } = Array.Empty<int>();
        }

        /// <summary>One bonus step of a set, as the engine pays it at Rare quality.</summary>
        public sealed class StepBonus
        {
            public float DamagePct { get; init; }
            public float ArmourPct { get; init; }
            public bool Burn { get; init; }
            public bool Thorns { get; init; }
            /// <summary>No single hit takes more than a share of the wearer's health.</summary>
            public bool Bulwark { get; init; }
        }

        private static StepBonus StepBonusAt(int setId, int pieces)
        {
            var bonus = SetBonusEngine.AtReferenceQuality(setId, pieces);
            return new StepBonus
            {
                DamagePct = bonus.FireDamageMultiplierPct,
                ArmourPct = bonus.TotalArmorMultiplierPct,
                Burn = bonus.BurnApplicationActive,
                Thorns = bonus.ThornsReflectionActive,
                Bulwark = bonus.DamageCapActive,
            };
        }

        public sealed class SetSources
        {
            public int SetId { get; init; }
            public string Family { get; init; } = string.Empty;
            public int Region { get; init; }
            public bool Offensive { get; init; }
            public PieceSource[] Pieces { get; init; } = Array.Empty<PieceSource>();

            /// <summary>
            /// Modul: THE PIECE COUNTS AT WHICH THE BONUS STEPS UP (set planner,
            /// 2026-12-16): SetBonusEngine's TierOne/Two/ThreePieces, ascending.
            /// Sent rather than mirrored, so the planner's "2 for the first
            /// bonus" cannot drift from the engine that pays it.
            /// </summary>
            public int[] TierPieces { get; init; } = Array.Empty<int>();

            /// <summary>What each of those steps pays with Rare pieces, in the same order (SetBonusEngine.AtReferenceQuality).</summary>
            public StepBonus[] StepBonuses { get; init; } = Array.Empty<StepBonus>();
        }

        private static readonly Lazy<SetSources[]> _all =
            new(Build, System.Threading.LazyThreadSafetyMode.ExecutionAndPublication);

        /// <summary>Every set, ordered by SetId; each piece ordered by slot.</summary>
        public static IReadOnlyList<SetSources> All => _all.Value;

        private static readonly Lazy<Dictionary<string, int[]>> _monstersByBaseId =
            new(BuildMonstersByBaseId, System.Threading.LazyThreadSafetyMode.ExecutionAndPublication);

        /// <summary>
        /// Every droppable piece of equipment - weapons and jewellery too - with
        /// the monsters that drop it, ascending. The Wiki's item database shows
        /// it; the set lists below are built from it.
        /// </summary>
        public static IReadOnlyDictionary<string, int[]> MonstersByBaseId => _monstersByBaseId.Value;

        private static Dictionary<string, int[]> BuildMonstersByBaseId()
        {
            var found = new Dictionary<string, SortedSet<int>>(StringComparer.Ordinal);
            ReadOnlySpan<MonsterDefinition> monsters = ContentRegistry.Monsters;
            for (int i = 0; i < monsters.Length; i++)
            {
                foreach (int itemId in EquipmentDropTable.GetDrops(monsters[i].Id))
                {
                    string baseId = ContentRegistry.GetItemBaseId(itemId);
                    if (!found.TryGetValue(baseId, out var set)) found[baseId] = set = new SortedSet<int>();
                    set.Add(monsters[i].Id);
                }
            }

            var result = new Dictionary<string, int[]>(found.Count, StringComparer.Ordinal);
            foreach (var (baseId, set) in found) result[baseId] = new List<int>(set).ToArray();
            return result;
        }

        private static SetSources[] Build()
        {
            var monstersByBaseId = MonstersByBaseId;

            // Every authored armour piece, grouped by set - including a piece
            // no monster drops, which is listed with no monsters rather than
            // hidden (a set the player cannot finish is worth showing).
            var piecesBySet = new SortedDictionary<int, List<PieceSource>>();
            var seen = new HashSet<string>(StringComparer.Ordinal);
            ReadOnlySpan<ItemDefinition> items = ContentRegistry.ItemDefinitions;
            for (int i = 0; i < items.Length; i++)
            {
                string baseId = ContentRegistry.GetItemBaseId(items[i].Id);
                int setId = ArmourSetRegistry.SetIdOf(baseId);
                if (setId == 0 || !seen.Add(baseId)) continue;
                if (!piecesBySet.TryGetValue(setId, out var list))
                {
                    list = new List<PieceSource>();
                    piecesBySet[setId] = list;
                }
                list.Add(new PieceSource
                {
                    BaseItemId = baseId,
                    Slot = EquipmentSlotEngine.ResolveSlotIndex(baseId),
                    MonsterIds = monstersByBaseId.TryGetValue(baseId, out var ids) ? ids : Array.Empty<int>(),
                });
            }

            var result = new List<SetSources>(piecesBySet.Count);
            foreach (var (setId, pieces) in piecesBySet)
            {
                pieces.Sort((a, b) => a.Slot != b.Slot ? a.Slot.CompareTo(b.Slot) : string.CompareOrdinal(a.BaseItemId, b.BaseItemId));
                string family = ArmourSetRegistry.FamilyOfSetId(setId);
                result.Add(new SetSources
                {
                    SetId = setId,
                    Family = family,
                    // SetIdOf numbers two sets per region tier: (tier - 1) * 2 + 1 or 2.
                    Region = (setId - 1) / ArmourSetRegistry.SetsPerTier + 1,
                    Offensive = ArmourSetRegistry.IsOffensiveFamily(family),
                    Pieces = pieces.ToArray(),
                    TierPieces = new[] { SetBonusEngine.TierOnePieces, SetBonusEngine.TierTwoPieces, SetBonusEngine.TierThreePieces },
                    StepBonuses = new[]
                    {
                        StepBonusAt(setId, SetBonusEngine.TierOnePieces),
                        StepBonusAt(setId, SetBonusEngine.TierTwoPieces),
                        StepBonusAt(setId, SetBonusEngine.TierThreePieces),
                    },
                });
            }
            return result.ToArray();
        }
    }
}
