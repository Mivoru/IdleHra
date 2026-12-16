using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Masterplan P0-3, the first screen is a fight: a new account's forty
    /// starter fish are in larder slot 1 and its founder is already fighting
    /// the first monster - on the email route as on the guest route (the
    /// guest route is asserted in HardenedEngineIntegrationTests).
    /// </summary>
    [Collection("Postgres collection")]
    public class FirstMinuteTests
    {
        private readonly PostgresTestFixture _fixture;

        public FirstMinuteTests(PostgresTestFixture fixture) => _fixture = fixture;

        [Fact]
        public async Task EmailRegistration_StartsWithFishInTheLarderAndTheFounderFighting()
        {
            string s = Guid.NewGuid().ToString("N")[..10];
            var reg = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, $"first_minute_{s}@example.com", $"First{s}", "a long enough password", null);
            Assert.Equal(EmailRegisterOutcome.Success, reg.Outcome);

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == reg.PlayerId);
            Assert.Equal(FoodRegistry.FirstRawFishOfTier(1), player.LarderSlot1ItemId);
            Assert.Equal(StarterEquipmentGrant.StarterFishCount, player.LarderSlot1Count);

            // No fish in the chest as well - the larder holds the forty.
            var fishBaseId = ContentRegistry.GetItemBaseId(FoodRegistry.FirstRawFishOfTier(1));
            Assert.False(await db.CommodityRecords.AsNoTracking().AnyAsync(c => c.PlayerId == reg.PlayerId && c.ItemId == fishBaseId));

            var founder = await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == reg.AccountId);
            Assert.Equal(ContentRegistry.FirstCanonicalMonsterId, founder.ActiveActivityId);

            // The claymore is still in the chest, not worn: wearing it is the
            // guided first step (see StarterEquipmentGrant.StartInTheFight).
            Assert.Equal(0L, founder.EquippedWeaponId ?? 0L);
            Assert.True(await db.EquipmentInstances.AsNoTracking().AnyAsync(e => e.PlayerId == reg.PlayerId && e.BaseItemId == StarterEquipmentGrant.StarterWeaponBaseId));
        }
    }
}
