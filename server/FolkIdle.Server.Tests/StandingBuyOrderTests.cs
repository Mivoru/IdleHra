using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Modul: A STANDING BUY ORDER, FROM GOLD TO CHEST (2026-12-22). The older
    /// tests checked the fee and the archive, never that the buyer could use
    /// what they had paid for.
    /// </summary>
    [Collection("Postgres collection")]
    public class StandingBuyOrderTests
    {
        private const string Item = "eq_brawler_coat_chest_armor_slot_base";
        private readonly PostgresTestFixture _fixture;
        private readonly PlayerSessionRegistry _registry = new();

        public StandingBuyOrderTests(PostgresTestFixture fixture) => _fixture = fixture;

        private MarketOrderBookEngine Book => new(_fixture.ServiceProvider, _registry);
        private MarketEscrowEngine Escrow => new(_fixture.ServiceProvider, _registry);

        private async Task SeedAsync(long playerId, long guildId, long gold, bool allBosses = true)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), GuildId = guildId });
            db.CommodityRecords.Add(new CommodityRecord { PlayerId = playerId, ItemId = "gold", Quantity = gold });
            if (allBosses)
            {
                foreach (int boss in RegionBosses)
                    db.MonsterCodexEntries.Add(new MonsterCodexEntry { PlayerId = playerId, MonsterId = boss, KillCount = 1, FirstDrawnRarity = 1 });
            }
            await db.SaveChangesAsync();
        }

        private static readonly int[] RegionBosses = { 95, 100, 105, 110, 115 };

        private async Task<long> PieceAsync(long playerId, int quality)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var piece = new EquipmentInstance { PlayerId = playerId, BaseItemId = Item, QualityTier = quality, AffixPayload = "{\"flat_hp\": 41}", IsAffixLocked = true };
            db.EquipmentInstances.Add(piece);
            await db.SaveChangesAsync();
            return piece.Id;
        }

        private async Task<long> GoldAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.CommodityRecords.AsNoTracking().Where(r => r.PlayerId == playerId && r.ItemId == "gold").Select(r => r.Quantity).SingleAsync();
        }

        private byte? LastResult()
        {
            byte? last = null;
            while (_registry.CommandResultQueue.TryDequeue(out var n)) last = n.ResultCode;
            return last;
        }

        [Fact]
        public async Task AListingFillsARestingAnyQualityOrder_AndThePieceReachesTheChest()
        {
            const long buyer = 957500001L, seller = 957500002L;
            await SeedAsync(buyer, 957590001L, 10_000);
            await SeedAsync(seller, 957590002L, 0);

            await Book.PlaceBuyOrderAsync(buyer, 1_200, Item, 0);
            Assert.Equal((byte)CommandResultCode.Success, LastResult());
            Assert.True(await Escrow.ListItemAsync(seller, await PieceAsync(seller, 3), 1_000, Book));

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var piece = await db.EquipmentInstances.AsNoTracking().SingleAsync(e => e.PlayerId == buyer);
            Assert.Equal((Item, 3, true), (piece.BaseItemId, piece.QualityTier, piece.IsAffixLocked));
            Assert.Contains("41", piece.AffixPayload);
            Assert.False(await db.MarketEquipmentInstances.AsNoTracking().AnyAsync(e => e.PlayerId == buyer || e.PlayerId == seller));
            Assert.False(await db.MarketOrderRecords.AsNoTracking().AnyAsync(o => o.SellerId == buyer || o.SellerId == seller));
            Assert.Equal(9_000, await GoldAsync(buyer));   // paid the listing's price, 200 came back
            Assert.Equal(950, await GoldAsync(seller));    // 5% fee; this guild row has no tax
        }

        [Fact]
        public async Task AnOrderForOneQuality_LeavesAnotherQualityAlone_AndNobodyBuysTheirOwnPiece()
        {
            const long buyer = 957500011L, seller = 957500012L;
            await SeedAsync(buyer, 957590011L, 10_000);
            await SeedAsync(seller, 957590012L, 0);
            await Book.PlaceBuyOrderAsync(buyer, 1_200, Item, 4);

            Assert.True(await Escrow.ListItemAsync(seller, await PieceAsync(seller, 3), 1_000, Book));
            Assert.True(await Escrow.ListItemAsync(buyer, await PieceAsync(buyer, 4), 1_000, Book));

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.Equal(3, await db.MarketOrderRecords.AsNoTracking().CountAsync(o => o.SellerId == buyer || o.SellerId == seller));
            db.MarketOrderRecords.RemoveRange(db.MarketOrderRecords.Where(o => o.SellerId == buyer || o.SellerId == seller));
            await db.SaveChangesAsync();
        }

        [Fact]
        public async Task AListingShowsTheAffixesOfThePieceBehindIt()
        {
            const long seller = 957500032L;
            await SeedAsync(seller, 957590032L, 0);
            Assert.True(await Escrow.ListItemAsync(seller, await PieceAsync(seller, 3), 1_000, Book));

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var listings = await db.MarketOrderRecords.AsNoTracking().Where(o => o.SellerId == seller).ToListAsync();
            var affixes = await MarketOrderBookEngine.LoadAffixesAsync(db, listings);
            Assert.Equal(41, affixes[listings.Single().EquipmentInstanceId!.Value]["flat_hp"]);
            db.MarketOrderRecords.RemoveRange(db.MarketOrderRecords.Where(o => o.SellerId == seller));
            await db.SaveChangesAsync();
        }

        [Fact]
        public async Task AnOrderIsRefusedAndTakesNoGold_WithoutGuildRegionOrMoney()
        {
            const long guildless = 957500021L, newcomer = 957500022L, poor = 957500023L;
            await SeedAsync(guildless, 0, 10_000);
            await SeedAsync(newcomer, 957590022L, 10_000, allBosses: false);
            await SeedAsync(poor, 957590023L, 10);

            await Book.PlaceBuyOrderAsync(guildless, 1_000, Item, 0);
            Assert.Equal((byte)CommandResultCode.NoGuildLicense, LastResult());
            await Book.PlaceBuyOrderAsync(newcomer, 1_000, Item, 0);
            Assert.Equal((byte)CommandResultCode.RegionLocked, LastResult());
            await Book.PlaceBuyOrderAsync(poor, 1_000, Item, 0);
            Assert.Equal((byte)CommandResultCode.InsufficientGold, LastResult());

            Assert.Equal(10_000, await GoldAsync(guildless));
            Assert.Equal(10_000, await GoldAsync(newcomer));
        }
    }
}
