using System;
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

        private async Task<(Guid Character, long Worn, long Better)> SeedAsync(long playerId)
        {
            var id = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = id, AuthenticatorToken = Guid.NewGuid(), CurrentLevel = 40 });
            var worn = new EquipmentInstance { PlayerId = playerId, BaseItemId = Hood, QualityTier = 1, AffixPayload = "{}" };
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
