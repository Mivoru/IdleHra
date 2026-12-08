using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    // Modul: VILLAGE DECORATIONS (2026-12-08). Cosmetic pieces bought for gold
    // and placed on the building grid. The catalog is a price list the owner
    // approved by rule, so the rule is checked here rather than trusted; the
    // store is game state the server must refuse to corrupt.
    public class VillageDecorationsCatalogTests
    {
        [Fact]
        public void Ids_AreUnique_AndShortEnoughForTheColumn()
        {
            var ids = VillageDecorations.Catalog.Select(k => k.Id).ToList();
            Assert.Equal(ids.Count, ids.Distinct().Count());
            Assert.All(ids, id => Assert.Matches("^[a-z_]{1,32}$", id));
        }

        [Fact]
        public void Prices_FollowTheApprovedRule()
        {
            foreach (var k in VillageDecorations.Catalog)
            {
                Assert.InRange(k.TownHall, 1, VillageDecorations.TierPrice.Length - 1);
                Assert.Contains(k.Size, new[] { 1, 2 });
                Assert.True(k.Limit > 0, k.Id);
                long tier = VillageDecorations.TierPrice[k.TownHall];
                Assert.Equal(k.Path ? tier / 10 : tier * k.Size * k.Size, k.Gold);
                if (k.Path) Assert.Equal(1, k.Size);
            }
        }

        [Fact]
        public void EveryTownHallLevelUnlocksSomething()
        {
            for (int th = 1; th < VillageDecorations.TierPrice.Length; th++)
                Assert.Contains(VillageDecorations.Catalog, k => k.TownHall == th);
        }
    }

    [Collection("Postgres collection")]
    public class VillageDecorationsStoreTests
    {
        private readonly PostgresTestFixture _fixture;
        public VillageDecorationsStoreTests(PostgresTestFixture fixture) => _fixture = fixture;

        private const long Now = 1_800_000_000;

        private async Task SeedAsync(long playerId, int townHall, long gold)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
            db.VillageInfrastructures.Add(new VillageInfrastructure
            {
                PlayerId = playerId, BuildingId = VillageManagementEngine.TownHallBuildingId, CurrentLevel = townHall,
            });
            db.CommodityRecords.Add(new CommodityRecord { PlayerId = playerId, ItemId = "gold", Quantity = gold });
            await db.SaveChangesAsync();
        }

        private async Task<long> GoldAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.CommodityRecords.Where(c => c.PlayerId == playerId && c.ItemId == "gold").Select(c => c.Quantity).SingleAsync();
        }

        private async Task<VillageDecorations.BuyResult> BuyAsync(long playerId, string kind)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await VillageDecorations.BuyAsync(db, playerId, kind, Now);
        }

        private async Task<string?> PlaceAsync(long playerId, long pieceId, int x, int y, int rotation = 0)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await VillageDecorations.PlaceAsync(db, playerId, pieceId, x, y, rotation);
        }

        private async Task<VillageDecoration> PieceAsync(long pieceId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.VillageDecorations.AsNoTracking().SingleAsync(d => d.Id == pieceId);
        }

        [Fact]
        public async Task Buy_ChargesOnce_IntoStorage_AndRecordsTheSpend()
        {
            const long player = 953_300_001;
            var birch = VillageDecorations.KindOf("birch")!;
            await SeedAsync(player, townHall: 1, gold: birch.Gold * 3);

            var bought = await BuyAsync(player, "birch");
            Assert.Null(bought.Refusal);
            Assert.Equal(birch.Gold, bought.GoldSpent);
            Assert.Equal(birch.Gold * 2, await GoldAsync(player));

            var piece = await PieceAsync(bought.PieceId);
            Assert.Equal("birch", piece.Kind);
            Assert.Null(piece.X);
            Assert.Null(piece.Y);

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            long recorded = await db.GoldSpendDaily
                .Where(g => g.PlayerId == player && g.Category == (short)GoldSpendCategory.Decoration)
                .SumAsync(g => g.Amount);
            Assert.Equal(birch.Gold, recorded);
        }

        [Fact]
        public async Task Buy_RefusesLockedShortAndOverLimit_WithoutCharging()
        {
            const long player = 953_300_002;
            var fountain = VillageDecorations.KindOf("fountain")!;
            var statue = VillageDecorations.KindOf("founder_statue")!; // limit 1
            await SeedAsync(player, townHall: 8, gold: statue.Gold + statue.Gold / 2);

            Assert.Equal("unknown_kind", (await BuyAsync(player, "dragon")).Refusal);
            Assert.Equal("gold", (await BuyAsync(player, fountain.Id)).Refusal);
            Assert.Null((await BuyAsync(player, statue.Id)).Refusal);
            Assert.Equal("limit", (await BuyAsync(player, statue.Id)).Refusal);
            Assert.Equal(statue.Gold / 2, await GoldAsync(player));

            const long low = 953_300_003;
            await SeedAsync(low, townHall: 2, gold: 10_000_000);
            Assert.Equal("locked", (await BuyAsync(low, "cottage")).Refusal);
            Assert.Equal(10_000_000, await GoldAsync(low));
        }

        [Fact]
        public async Task Place_RefusesBuildingsOtherPiecesAndTheEdge_AndStoreIsFree()
        {
            const long player = 953_300_004;
            await SeedAsync(player, townHall: 3, gold: 10_000_000);
            long cottage = (await BuyAsync(player, "cottage")).PieceId; // 2x2
            long birch = (await BuyAsync(player, "birch")).PieceId;
            long gold = await GoldAsync(player);

            var (hx, hy) = VillageLayout.DefaultOf(VillageManagementEngine.TownHallBuildingId);
            Assert.Equal("on_building", await PlaceAsync(player, birch, hx + 1, hy + 1));
            Assert.Equal("out_of_bounds", await PlaceAsync(player, cottage, VillageLayout.GridSize - 1, 0));
            Assert.Equal("out_of_bounds", await PlaceAsync(player, birch, -1, 0));
            Assert.Equal("not_found", await PlaceAsync(player, 999_999_999, 0, 0));

            Assert.Null(await PlaceAsync(player, cottage, 0, 0, rotation: 5));
            var placed = await PieceAsync(cottage);
            Assert.Equal((0, 0, (short)1), (placed.X, placed.Y, placed.Rotation));
            Assert.Equal("overlap", await PlaceAsync(player, birch, 1, 1));
            Assert.Null(await PlaceAsync(player, birch, 2, 0)); // touching is fine

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                Assert.Null(await VillageDecorations.StoreAsync(db, player, cottage));
            Assert.Null((await PieceAsync(cottage)).X);
            Assert.Null(await PlaceAsync(player, birch, 1, 1)); // the cottage's tiles are free again
            Assert.Equal(gold, await GoldAsync(player)); // placing, moving and storing cost nothing
        }

        [Fact]
        public async Task ABuildingMovedOntoAPiece_SendsThePieceToStorage()
        {
            const long player = 953_300_005;
            await SeedAsync(player, townHall: 1, gold: 1_000_000);
            long bush = (await BuyAsync(player, "bush")).PieceId;
            long stone = (await BuyAsync(player, "stone")).PieceId;
            Assert.Null(await PlaceAsync(player, bush, 0, 0));
            Assert.Null(await PlaceAsync(player, stone, 20, 0));

            var moved = new Dictionary<int, (int X, int Y)>(VillageLayout.DefaultLayout())
            {
                [VillageManagementEngine.ShrineBuildingId] = (0, 0),
            };
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                Assert.Null(await VillageLayout.SaveAsync(db, player, moved));

            Assert.Null((await PieceAsync(bush)).X);
            Assert.Equal(20, (await PieceAsync(stone)).X);
        }

        [Fact]
        public async Task Settle_ReadsAPieceInsideABuildingAsStored()
        {
            var buildings = VillageLayout.DefaultLayout();
            var (hx, hy) = VillageLayout.DefaultOf(VillageManagementEngine.TownHallBuildingId);
            var pieces = new List<VillageDecoration>
            {
                new() { Id = 1, Kind = "birch", X = hx, Y = hy },
                new() { Id = 2, Kind = "birch", X = 0, Y = 0 },
                new() { Id = 3, Kind = "birch", X = 0, Y = 0 }, // on top of piece 2: the older one stays
            };
            VillageDecorations.Settle(buildings, pieces);
            Assert.Null(pieces[0].X);
            Assert.Equal(0, pieces[1].X);
            Assert.Null(pieces[2].X);
            await Task.CompletedTask;
        }
    }
}
