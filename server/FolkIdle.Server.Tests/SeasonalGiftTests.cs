using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Yule's Christmas Eve present (owner, 2026-12-08, D9-D11). Every reward
    /// is read back from the database, and the owner's two conditions are
    /// asserted directly: the avatar can never leave the account, and a
    /// present is paid once however many times it is opened.
    /// </summary>
    public class SeasonalGiftRulesTests
    {
        private static SeasonalGiftDefinition YuleGift => SeasonalEventRegistry.All.Single(e => e.Id == SeasonalEventRegistry.YuleId).Gift!;

        [Fact]
        public void The_yule_gift_is_d9_inside_d11s_window()
        {
            var gift = YuleGift;
            Assert.Equal(new DateTimeOffset(2026, 12, 24, 0, 0, 0, TimeSpan.Zero), gift.Opens);
            Assert.Equal(new DateTimeOffset(2026, 12, 27, 0, 0, 0, TimeSpan.Zero), gift.Closes);
            Assert.Equal(100, gift.Diamonds);
            Assert.Equal(LootChestTier.Ancient, gift.LootChest);
            Assert.Equal(CosmeticRegistry.Epic, gift.WardrobeChestRarity);
            Assert.Equal(1000, gift.Currency);
            Assert.Equal(1, gift.TicketsPerGate);
            Assert.Equal(
                new[] { "avatar_yule_gift_badnjak_bearer", "avatar_yule_gift_star_singer", "avatar_yule_gift_lucia", "avatar_yule_gift_oak_king" },
                gift.Avatars.Select(a => a.Id));
        }

        /// <summary>
        /// Owner's condition: a gift avatar is never deleted, sold, listed,
        /// salvaged or turned into threads. Bound is the one flag every one of
        /// those paths reads (market, chest pool, thread price, unravel).
        /// </summary>
        [Fact]
        public void A_gift_avatar_is_legendary_bound_and_sold_nowhere()
        {
            var shopIds = SeasonalEventRegistry.All.SelectMany(e => e.Shop).Select(i => i.Id).ToHashSet();
            foreach (var avatar in YuleGift.Avatars)
            {
                var def = CosmeticRegistry.Find(avatar.Id);
                Assert.NotNull(def);
                Assert.Equal(CosmeticKind.Avatar, def!.Kind);
                Assert.Equal(CosmeticRegistry.Legendary, def.Rarity);
                Assert.True(def.Bound, $"{avatar.Id} must be bound");
                Assert.DoesNotContain(def, CosmeticRegistry.ChestPool(def.Rarity));
                Assert.Equal(0, WardrobeThreads.PriceOf(def.Id));
                Assert.DoesNotContain(avatar.Id, shopIds);
                Assert.Equal(0, avatar.Price);
            }
        }

        [Fact]
        public void Every_gift_avatar_has_art_on_disk()
        {
            string dir = AppContext.BaseDirectory;
            while (!System.IO.Directory.Exists(System.IO.Path.Combine(dir, "client"))) dir = System.IO.Path.GetDirectoryName(dir)!;
            string spriteRoot = System.IO.Path.Combine(dir, "client", "Assets", "Images", "SpritesWeb");
            foreach (var avatar in SeasonalEventRegistry.All.Where(e => e.Gift != null).SelectMany(e => e.Gift!.Avatars))
            {
                Assert.True(System.IO.File.Exists(System.IO.Path.Combine(spriteRoot, avatar.Art)), $"no art at {avatar.Art}");
            }
        }

        [Fact]
        public void The_present_opens_only_inside_its_window()
        {
            if (SeasonalEventRegistry.ForceLive != 0) return; // a dev override opens it anywhere, by design
            Assert.Null(SeasonalGiftEngine.OpenGift(new DateTimeOffset(2026, 12, 23, 23, 59, 59, TimeSpan.Zero)));
            Assert.NotNull(SeasonalGiftEngine.OpenGift(new DateTimeOffset(2026, 12, 24, 0, 0, 0, TimeSpan.Zero)));
            Assert.NotNull(SeasonalGiftEngine.OpenGift(new DateTimeOffset(2026, 12, 26, 23, 59, 59, TimeSpan.Zero)));
            Assert.Null(SeasonalGiftEngine.OpenGift(new DateTimeOffset(2026, 12, 27, 0, 0, 0, TimeSpan.Zero)));
            Assert.All(SeasonalEventRegistry.All.Where(e => e.Gift != null), e =>
            {
                Assert.True(e.Gift!.Opens >= e.Start && e.Gift.Closes <= e.End, $"{e.Key}'s present must open and close while the event is live");
            });
        }
    }

    [Collection("Postgres collection")]
    public class SeasonalGiftPostgresTests
    {
        private static readonly DateTimeOffset ChristmasEve = new(2026, 12, 24, 18, 0, 0, TimeSpan.Zero);
        private readonly PostgresTestFixture _fixture;

        public SeasonalGiftPostgresTests(PostgresTestFixture fixture) => _fixture = fixture;

        private async Task<long> SeedAsync()
        {
            string tag = Guid.NewGuid().ToString("N");
            var player = new PlayerRecord
            {
                PlayerGuid = Guid.NewGuid(),
                AuthenticatorToken = Guid.NewGuid(),
                Email = $"gift_{tag}@example.com",
                Username = "Gift" + tag[..8],
                DeviceId = "gift-device-" + tag,
                PremiumDiamonds = 7,
            };
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(player);
            await db.SaveChangesAsync();
            return player.Id;
        }

        private async Task<SeasonalGiftEngine.GiftResult> OpenAsync(long playerId, DateTimeOffset at)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await SeasonalGiftEngine.OpenAsync(db, playerId, at, new Random());
        }

        private static List<SeasonalGiftCurrency> DrainFor(long playerId)
        {
            var mine = new List<SeasonalGiftCurrency>();
            var others = new List<SeasonalGiftCurrency>();
            while (SeasonalGiftEngine.Currency.TryDequeue(out var g)) (g.PlayerId == playerId ? mine : others).Add(g);
            foreach (var g in others) SeasonalGiftEngine.Currency.Enqueue(g);
            return mine;
        }

        [Fact]
        public async Task Opening_pays_everything_once_and_a_second_open_pays_nothing()
        {
            if (SeasonalEventRegistry.ForceLive != 0) return;
            long playerId = await SeedAsync();

            var first = await OpenAsync(playerId, ChristmasEve);
            Assert.Equal(SeasonalGiftEngine.GiftOutcome.Ok, first.Outcome);
            var again = await OpenAsync(playerId, ChristmasEve.AddHours(1));
            Assert.Equal(SeasonalGiftEngine.GiftOutcome.AlreadyOpened, again.Outcome);

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == playerId);
            Assert.Equal(107, player.PremiumDiamonds);

            var cosmetics = await db.CosmeticItems.AsNoTracking().Where(c => c.PlayerId == playerId).ToListAsync();
            var avatar = Assert.Single(cosmetics, c => c.Kind == (byte)CosmeticKind.Avatar);
            Assert.Equal(first.AvatarId, avatar.DefinitionId);
            Assert.StartsWith("avatar_yule_gift_", avatar.DefinitionId);
            Assert.Equal((byte)CosmeticSource.SeasonalGift, avatar.Source);
            var chest = Assert.Single(cosmetics, c => c.Kind == (byte)CosmeticKind.Chest);
            Assert.Equal(CosmeticRegistry.Epic, chest.Rarity);

            var loot = Assert.Single(await db.LootChests.AsNoTracking().Where(c => c.PlayerId == playerId).ToListAsync());
            Assert.Equal((byte)LootChestTier.Ancient, (byte)loot.Tier);

            var gates = await db.DungeonProgress.AsNoTracking().Where(d => d.PlayerId == playerId).ToListAsync();
            Assert.NotEmpty(gates);
            Assert.Equal(first.TicketsGranted, gates.Count);

            var embers = Assert.Single(DrainFor(playerId));
            Assert.Equal(1000, embers.Amount);
            Assert.Equal(SeasonalEventRegistry.All.Single(e => e.Id == SeasonalEventRegistry.YuleId).CurrencyStamp, embers.CurrencyStamp);
        }

        [Fact]
        public async Task Two_devices_opening_at_once_get_one_present()
        {
            if (SeasonalEventRegistry.ForceLive != 0) return;
            long playerId = await SeedAsync();

            var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => OpenAsync(playerId, ChristmasEve)));
            Assert.Single(results, r => r.Outcome == SeasonalGiftEngine.GiftOutcome.Ok);
            Assert.Equal(3, results.Count(r => r.Outcome == SeasonalGiftEngine.GiftOutcome.AlreadyOpened));

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.Equal(107, (await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == playerId)).PremiumDiamonds);
            Assert.Single(await db.CosmeticItems.AsNoTracking().Where(c => c.PlayerId == playerId && c.Kind == (byte)CosmeticKind.Avatar).ToListAsync());
            Assert.Single(DrainFor(playerId));
        }

        [Fact]
        public async Task Outside_the_window_nothing_is_written()
        {
            if (SeasonalEventRegistry.ForceLive != 0) return;
            long playerId = await SeedAsync();
            var early = await OpenAsync(playerId, new DateTimeOffset(2026, 12, 20, 12, 0, 0, TimeSpan.Zero));
            Assert.Equal(SeasonalGiftEngine.GiftOutcome.Closed, early.Outcome);

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.Empty(await db.CosmeticItems.AsNoTracking().Where(c => c.PlayerId == playerId).ToListAsync());
            Assert.Equal(7, (await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == playerId)).PremiumDiamonds);
            Assert.Empty(DrainFor(playerId));
        }
    }
}
