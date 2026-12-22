using System.Collections.Generic;
using System.Linq;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using Xunit;
using Xunit.Abstractions;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// SetSourceCatalog is EquipmentDropTable read the other way round. These
    /// pin it to the table in both directions, so the Character screen's "drops
    /// from" line cannot name a monster that does not drop the piece, or miss
    /// one that does.
    /// </summary>
    public class SetSourceCatalogTests
    {
        private readonly ITestOutputHelper _output;

        public SetSourceCatalogTests(ITestOutputHelper output)
        {
            _output = output;
            ContentRegistry.Initialize();
        }

        [Fact]
        public void EverySetIsListed_InOrder_WithItsRegionAndFamily()
        {
            var all = SetSourceCatalog.All;
            Assert.Equal(Enumerable.Range(1, ArmourSetRegistry.SetsPerTier * 5), all.Select(s => s.SetId));
            foreach (var s in all)
            {
                Assert.Equal((s.SetId - 1) / 2 + 1, s.Region);
                Assert.Equal(ArmourSetRegistry.FamilyOfSetId(s.SetId), s.Family);
                Assert.Equal(ArmourSetRegistry.IsOffensiveFamily(s.Family), s.Offensive);
                Assert.NotEmpty(s.Pieces);
                Assert.All(s.Pieces, p => Assert.Equal(s.SetId, ArmourSetRegistry.SetIdOf(p.BaseItemId)));
                _output.WriteLine($"set {s.SetId} {s.Family} r{s.Region}: " +
                    string.Join(", ", s.Pieces.Select(p => $"{p.BaseItemId}@{p.Slot}<-[{string.Join(",", p.MonsterIds)}]")));
            }
        }

        [Fact]
        public void EverySet_CarriesTheEnginesBonusSteps_WithinItsPieces()
        {
            // The set planner reads these instead of mirroring SetBonusEngine.
            foreach (var s in SetSourceCatalog.All)
            {
                Assert.Equal(new[] { FolkIdle.Server.Domain.Combat.SetBonusEngine.TierOnePieces,
                    FolkIdle.Server.Domain.Combat.SetBonusEngine.TierTwoPieces,
                    FolkIdle.Server.Domain.Combat.SetBonusEngine.TierThreePieces }, s.TierPieces);
                Assert.True(s.TierPieces.Zip(s.TierPieces.Skip(1), (a, b) => a < b).All(x => x), "ascending");
                Assert.True(s.TierPieces[^1] <= s.Pieces.Length, $"set {s.SetId}: the top step needs more pieces than the set has");
            }
        }

        [Fact]
        public void TheItemListNamesEveryDropOfEveryMonster_AndNothingElse()
        {
            // The Wiki's item database reads this one: weapons and jewellery too.
            var expected = new HashSet<(string, int)>();
            foreach (var monster in ContentRegistry.Monsters.ToArray())
                foreach (int itemId in EquipmentDropTable.GetDrops(monster.Id).ToArray())
                    expected.Add((ContentRegistry.GetItemBaseId(itemId), monster.Id));

            var listed = SetSourceCatalog.MonstersByBaseId.SelectMany(p => p.Value.Select(m => (p.Key, m))).ToHashSet();
            Assert.NotEmpty(expected);
            Assert.True(expected.SetEquals(listed));
            Assert.Contains(listed, x => ArmourSetRegistry.SetIdOf(x.Key) == 0);
        }

        [Fact]
        public void EveryStepSaysWhatTheEnginePays_AndEachStepPaysMore()
        {
            foreach (var s in SetSourceCatalog.All)
            {
                Assert.Equal(s.TierPieces.Length, s.StepBonuses.Length);
                for (int i = 0; i < s.StepBonuses.Length; i++)
                {
                    // Combat's own route: worn pieces of this set at the reference rarity.
                    var worn = Enumerable.Repeat(EquippedSetIds.Pack(s.SetId, SetBonusEngine.ReferenceQualityTier), s.TierPieces[i]).ToArray();
                    var paid = SetBonusEngine.Evaluate(worn);
                    var told = s.StepBonuses[i];
                    Assert.Equal((paid.FireDamageMultiplierPct, paid.TotalArmorMultiplierPct), (told.DamagePct, told.ArmourPct));
                    Assert.Equal((paid.BurnApplicationActive, paid.ThornsReflectionActive, paid.DamageCapActive), (told.Burn, told.Thorns, told.Bulwark));
                    if (i > 0) Assert.True(told.DamagePct + told.ArmourPct > s.StepBonuses[i - 1].DamagePct + s.StepBonuses[i - 1].ArmourPct);
                }
            }
        }

        [Fact]
        public void EveryListedMonster_ReallyDropsThePiece()
        {
            foreach (var s in SetSourceCatalog.All)
            {
                foreach (var p in s.Pieces)
                {
                    foreach (int monsterId in p.MonsterIds)
                    {
                        var drops = EquipmentDropTable.GetDrops(monsterId).ToArray()
                            .Select(ContentRegistry.GetItemBaseId);
                        Assert.Contains(p.BaseItemId, drops);
                    }
                }
            }
        }

        [Fact]
        public void EveryArmourDrop_IsListedUnderItsMonster()
        {
            var listed = new HashSet<(string, int)>();
            foreach (var s in SetSourceCatalog.All)
            {
                foreach (var p in s.Pieces)
                {
                    foreach (int m in p.MonsterIds) listed.Add((p.BaseItemId, m));
                }
            }

            int armourDrops = 0;
            foreach (var monster in ContentRegistry.Monsters.ToArray())
            {
                foreach (int itemId in EquipmentDropTable.GetDrops(monster.Id).ToArray())
                {
                    string baseId = ContentRegistry.GetItemBaseId(itemId);
                    if (ArmourSetRegistry.SetIdOf(baseId) == 0) continue;
                    armourDrops++;
                    Assert.Contains((baseId, monster.Id), listed);
                }
            }
            // Guards the guard: a catalogue that found no drop at all would
            // pass both directions vacuously.
            Assert.True(armourDrops > 0, "no armour drop found in any table");
            Assert.Equal(armourDrops, listed.Count);
        }

        [Fact]
        public void EveryAuthoredSetPiece_DropsSomewhere()
        {
            // Today every authored armour piece is dealt to at least one
            // monster of its region. If a piece ever is not, the screen still
            // lists it (with no monster), and this fails so it is a decision.
            var orphans = SetSourceCatalog.All.SelectMany(s => s.Pieces).Where(p => p.MonsterIds.Length == 0).Select(p => p.BaseItemId).ToList();
            Assert.True(orphans.Count == 0, "pieces no monster drops: " + string.Join(", ", orphans));
        }
    }
}
