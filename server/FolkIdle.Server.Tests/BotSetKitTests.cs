using System.Collections.Generic;
using System.Linq;
using FolkIdle.Bots;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// A bot weighs a whole armour set at once. Piece by piece it can never
    /// leave a full set, because the first swap always costs a set bonus.
    /// </summary>
    public class BotSetKitTests
    {
        public BotSetKitTests() => ContentRegistry.Initialize();

        private static List<string> SetPieces(int regionTier)
        {
            string family = ArmourSetRegistry.FamiliesAt(regionTier)[0];
            var ids = new List<string>();
            foreach (var item in ContentRegistry.ItemDefinitions)
            {
                string baseId = ContentRegistry.GetItemBaseId(item.Id);
                if (item.RegionTier == regionTier && ArmourSetRegistry.FamilyOf(baseId) == family) ids.Add(baseId);
            }
            return ids;
        }

        private static IEnumerable<(long, string, double)> Owned(IEnumerable<string> ids, long firstId = 1, double score = 10)
            => ids.Select((id, i) => (firstId + i, id, score));

        [Fact]
        public void AnotherFullSetIsOfferedAsOneSwap()
        {
            var next = SetPieces(3);
            var kits = BotRules.SetKits(Owned(next), SetPieces(2));
            Assert.Equal(next.Count, Assert.Single(kits).Count);
            Assert.True(next.Count >= 5);
        }

        [Fact]
        public void ThePiecesAlreadyWornAreLeftOut()
        {
            var set = SetPieces(3);
            var worn = set.Take(2).Concat(SetPieces(2).Where(b => set.Take(2).All(w =>
                EquipmentSlotEngine.ResolveSlotIndex(w) != EquipmentSlotEngine.ResolveSlotIndex(b))));
            Assert.Equal(set.Count - 2, Assert.Single(BotRules.SetKits(Owned(set), worn)).Count);
        }

        [Fact]
        public void TheBestCopyOfEachPieceIsChosen()
        {
            var set = SetPieces(3);
            var kit = Assert.Single(BotRules.SetKits(Owned(set).Concat(Owned(set, 100, 20)), SetPieces(2)));
            Assert.All(kit, id => Assert.True(id >= 100));
        }

        [Fact]
        public void OnePieceIsNotAKit()
            => Assert.Empty(BotRules.SetKits(Owned(SetPieces(3).Take(1)), SetPieces(2)));
    }
}
