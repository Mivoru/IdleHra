using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Social;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>The bots are seen on the board and in News, and take nothing from a player.</summary>
    [Collection("Postgres collection")]
    public class PlaytestBotsTests
    {
        private readonly PostgresTestFixture _fixture;
        public PlaytestBotsTests(PostgresTestFixture fixture) => _fixture = fixture;

        private async Task SeedAsync(long id, int level, bool isTest, string? username, bool quarantined = false)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            await db.Database.ExecuteSqlRawAsync("DELETE FROM \"PlayerRecords\" WHERE \"Id\" = {0}", id);
            db.PlayerRecords.Add(new PlayerRecord
            {
                Id = id, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(),
                Username = username, CurrentLevel = level, IsTest = isTest, IsQuarantined = quarantined,
            });
            await db.SaveChangesAsync();
        }

        [Fact]
        public async Task OnlyNamelessTestAccountsAboveTheBarAreListed()
        {
            await SeedAsync(985000001L, 90, isTest: true, username: null);
            await SeedAsync(985000002L, 91, isTest: true, username: null);
            await SeedAsync(985000003L, 95, isTest: false, username: null);        // a guest who plays
            await SeedAsync(985000004L, 95, isTest: true, username: "bots985dev"); // the dev fixture's kind
            await SeedAsync(985000005L, 1, isTest: true, username: null);          // the smoke-test guest
            await SeedAsync(985000006L, 95, isTest: true, username: null, quarantined: true);

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var rows = await PlaytestBots.TopAsync(db);
            Assert.Equal(new[] { 985000002L, 985000001L }, rows.Where(r => r.PlayerId is > 985000000L and < 985000010L).Select(r => r.PlayerId));
            Assert.All(rows, r => Assert.StartsWith("Bot ", r.Name));
        }

        [Fact]
        public void ABotIsNamedAsOne_AndAPlayerNever()
        {
            PlayerNameResolver.Remember(985000101L, null, isTest: true);
            PlayerNameResolver.Remember(985000102L, null);
            PlayerNameResolver.Remember(985000103L, "bots985name", isTest: true);
            Assert.StartsWith("Bot ", PlayerNameResolver.GetCachedOrFallback(985000101L));
            Assert.Equal("Player #985000102", PlayerNameResolver.GetCachedOrFallback(985000102L));
            Assert.Equal("bots985name", PlayerNameResolver.GetCachedOrFallback(985000103L));
            Assert.True(PlayerNameResolver.IsKnownBot(985000101L));
            Assert.False(PlayerNameResolver.IsKnownBot(985000102L));
            Assert.False(PlayerNameResolver.IsKnownBot(985000103L));
        }

        [Fact]
        public void NeighbouringBotsHaveDifferentNames()
            => Assert.Equal(24, Enumerable.Range(40, 24).Select(i => PlaytestBots.NameFor(i)).Distinct().Count());

        [Fact]
        public void ABotsDropsReachNewsRarely()
        {
            var now = new DateTime(2026, 12, 23, 8, 0, 0, DateTimeKind.Utc);
            Assert.False(PlaytestBots.ClaimDropNews(985000201L, RarityTier.UltraRare, now));
            Assert.True(PlaytestBots.ClaimDropNews(985000201L, RarityTier.Epic, now));
            Assert.False(PlaytestBots.ClaimDropNews(985000201L, RarityTier.Legendary, now.AddHours(3)));
            Assert.True(PlaytestBots.ClaimDropNews(985000202L, RarityTier.Epic, now.AddHours(3)));
            Assert.True(PlaytestBots.ClaimDropNews(985000201L, RarityTier.Epic, now.AddHours(4)));
        }
    }
}
