using System;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The gear picker's "what would this change" must be what wearing the
    /// piece then does, and asking must change nothing.
    /// </summary>
    [Collection("Postgres collection")]
    public class GearPreviewTests
    {
        private const string Hood = "eq_linen_hood_helmet_armor_slot_base";

        private readonly PostgresTestFixture _fixture;

        public GearPreviewTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        private async Task<(Guid Character, long Worn, long Better)> SeedAsync(long playerId, long wornId = 0)
        {
            var id = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = id, AuthenticatorToken = Guid.NewGuid(), CurrentLevel = 40 });
            var worn = new EquipmentInstance { Id = wornId, PlayerId = playerId, BaseItemId = Hood, QualityTier = 1, AffixPayload = "{}" };
            var better = new EquipmentInstance { PlayerId = playerId, BaseItemId = Hood, QualityTier = 9, AffixPayload = "{\"max_hp_pct\":10}" };
            db.EquipmentInstances.AddRange(worn, better);
            await db.SaveChangesAsync();
            db.CharacterRecords.Add(new CharacterRecord { Id = id, PlayerId = playerId, AgePhase = 1, SlotIndex = 0, EquippedHelmetId = worn.Id });
            await db.SaveChangesAsync();
            return (id, worn.Id, better.Id);
        }

        // Every field, whatever is added to the totals later.
        private static string Text<T>(T value) => JsonSerializer.Serialize(value, new JsonSerializerOptions { IncludeFields = true });

        [Fact]
        public async Task APreview_IsWhatTheEquipThenGives_AndLeavesTheWearerAlone()
        {
            const long PlayerId = 970_023_001L;
            var (characterId, worn, better) = await SeedAsync(PlayerId);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var character = await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == characterId);
            var before = await EquipmentSlotEngine.ComputeEquippedTotalsAsync(db, character);

            var preview = await GearPreview.WearAsync(db, character, PlayerId, new[] { better });

            Assert.NotEqual(Text(before.Totals), Text(preview.Totals));
            Assert.Equal(worn, character.EquippedHelmetId);
            Assert.Equal(worn, (await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == characterId)).EquippedHelmetId);

            var registry = new PlayerSessionRegistry();
            await new EquipmentSlotEngine(_fixture.ServiceProvider, registry).EquipItemAsync(PlayerId, better, characterId);
            Assert.True(registry.EquipmentSlotUpdateQueue.TryDequeue(out var update));
            Assert.Equal(Text(update.AffixTotals), Text(preview.Totals));
            Assert.Equal(Text(update.SetIds), Text(preview.SetIds));
        }

        // The listed piece has the worn hood's id on purpose: the two tables
        // number their rows apart, and a match by id would dress the wrong slot.
        // It is far above the sequences, which other tests in this database draw on.
        [Theory]
        [InlineData(0, "SELL", false, true)]
        [InlineData(1, "SELL", false, false)]
        [InlineData(0, "SELL", true, false)]
        public async Task AnOpenListing_IsWhatOwningThePieceWouldGive(int status, string type, bool quarantined, bool answered)
        {
            long playerId = 970_023_010L + status + (quarantined ? 5 : 0);
            var (characterId, worn, better) = await SeedAsync(playerId, playerId);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var character = await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == characterId);
            var piece = new MarketEquipmentInstance { Id = worn, PlayerId = 970_023_003L, BaseItemId = Hood, QualityTier = 9, AffixPayload = "{\"max_hp_pct\":10}" };
            db.MarketEquipmentInstances.Add(piece);
            var order = new MarketOrderRecord { OrderType = type, Status = status, IsQuarantined = quarantined, BaseItemId = Hood, QualityTier = 9, Price = 10, EquipmentInstanceId = worn };
            db.MarketOrderRecords.Add(order);
            await db.SaveChangesAsync();

            var listed = await GearPreview.WearListedAsync(db, character, order.Id, quarantined: false);
            db.MarketOrderRecords.Remove(order);
            db.MarketEquipmentInstances.Remove(piece);
            await db.SaveChangesAsync();

            Assert.Equal(answered, listed.HasValue);
            if (listed is not { } preview) return;
            var owned = await GearPreview.WearAsync(db, character, playerId, new[] { better });
            Assert.Equal(Text(owned.Totals), Text(preview.Totals));
            Assert.Equal(Text(owned.SetIds), Text(preview.SetIds));
        }

        [Fact]
        public async Task TheBrowser_ListsOnlyTheItemsAskedFor()
        {
            string[] ids = { "eq_test_a_helmet", "eq_test_b_helmet", "eq_test_ab_helmet" };
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            foreach (string id in ids)
                db.MarketOrderRecords.Add(new MarketOrderRecord { OrderType = "SELL", BaseItemId = id, QualityTier = 3, Price = 10 });
            await db.SaveChangesAsync();

            var query = new MarketOrderBookEngine.MarketBrowseQuery { BaseItemIds = { ids[0], ids[1] } };
            var page = await MarketOrderBookEngine.BrowseActiveListingsAsync(db, query);
            await db.MarketOrderRecords.Where(o => ids.Contains(o.BaseItemId)).ExecuteDeleteAsync();

            Assert.Equal(new[] { ids[0], ids[1] }, page.Listings.Select(l => l.BaseItemId).Order());
        }

        [Fact]
        public async Task APieceOfSomebodyElse_ChangesNothing()
        {
            const long PlayerId = 970_023_002L;
            var (characterId, _, _) = await SeedAsync(PlayerId);
            var (_, _, foreign) = await SeedAsync(970_023_003L);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var character = await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == characterId);

            var before = await EquipmentSlotEngine.ComputeEquippedTotalsAsync(db, character);
            var preview = await GearPreview.WearAsync(db, character, PlayerId, new[] { foreign });

            Assert.Equal(Text(before.Totals), Text(preview.Totals));
        }
    }
}
