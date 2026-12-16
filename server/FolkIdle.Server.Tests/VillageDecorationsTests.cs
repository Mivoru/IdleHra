using FolkIdle.Server.Network;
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
            foreach (var k in VillageDecorations.Catalog.Where(k => k.Event == null))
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
        public void EventCollections_AreThreePieces_OneEarned_TwoSold_AndOnlySamhainAndWinterAreOn()
        {
            var events = VillageDecorations.Catalog.Where(k => k.Event != null).ToList();
            Assert.Equal(12, events.Count);
            foreach (var group in events.GroupBy(k => k.Event!.Collection))
            {
                Assert.Equal(3, group.Count());
                Assert.Single(group, k => k.Event!.Source == EventDecorationSource.Milestone);
                Assert.Single(group, k => k.Size == 1);
                Assert.All(group, k => Assert.Equal((0L, 1, false), (k.Gold, k.Limit, k.Path)));
                Assert.All(group, k => Assert.Equal(group.Key is "samhain" or "winter", k.Event!.Enabled));
            }
            // Owner, 2026-12-08: 1,000 and 2,000 - both together under a third of
            // B, so the looks never push out the pets and avatars B was sized for.
            Assert.Equal((1_000, 2_000), (VillageDecorations.SamhainSmallPrice, VillageDecorations.SamhainLargePrice));
            Assert.True(VillageDecorations.SamhainSmallPrice + VillageDecorations.SamhainLargePrice <= VillageDecorations.SamhainB / 3);
        }

        [Fact]
        public void EachEventShop_EndsWithItsTwoDecorations()
        {
            // Appended, so the avatars and pets keep the positions clients buy by.
            var samhain = SeasonalEventRegistry.Find(SeasonalEventRegistry.SamhainId)!.Shop;
            Assert.Equal(new[] { "harvest_lantern", "straw_guardian" }, samhain.TakeLast(2).Select(i => i.Id));
            Assert.Equal(new[] { 1_000, 2_000 }, samhain.TakeLast(2).Select(i => i.Price));
            var yule = SeasonalEventRegistry.Find(SeasonalEventRegistry.YuleId)!.Shop;
            Assert.Equal(new[] { "snow_lantern", "winter_feast_table" }, yule.TakeLast(2).Select(i => i.Id));
            Assert.Equal(new[] { 1_000, 2_000 }, yule.TakeLast(2).Select(i => i.Price));
            Assert.All(SeasonalEventRegistry.All, e => Assert.Equal(e.Id is SeasonalEventRegistry.SamhainId or SeasonalEventRegistry.YuleId ? 2 : 0,
                e.Shop.Count(i => i.Kind == EventShopKind.Decoration)));
        }

        [Fact]
        public void AnEventDecoration_IsOpenOnlyWhileItsEventShopIs()
        {
            var lantern = VillageDecorations.KindOf("harvest_lantern")!;
            var snow = VillageDecorations.KindOf("snow_lantern")!;
            var wreath = VillageDecorations.KindOf("wreath_stand")!;
            long duringYule = new DateTimeOffset(2026, 12, 20, 0, 0, 0, TimeSpan.Zero).ToUnixTimeSeconds();
            long afterSamhain = new DateTimeOffset(2026, 12, 8, 0, 0, 0, TimeSpan.Zero).ToUnixTimeSeconds();
            long duringSamhain = new DateTimeOffset(2026, 10, 20, 0, 0, 0, TimeSpan.Zero).ToUnixTimeSeconds();
            Assert.False(VillageDecorations.EventOpen(lantern, afterSamhain));
            Assert.True(VillageDecorations.EventOpen(lantern, duringSamhain));
            Assert.False(VillageDecorations.EventOpen(snow, duringSamhain)); // another event's shop
            Assert.True(VillageDecorations.EventOpen(snow, duringYule));
            Assert.False(VillageDecorations.EventOpen(lantern, duringYule));
            Assert.False(VillageDecorations.EventOpen(wreath, duringYule)); // a disabled collection never opens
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

        /// <summary>
        /// Release hardening 2026-12-10: concurrent gold purchases. The gold row
        /// is read FOR UPDATE under the per-player layout lock, so four buys
        /// racing for gold that pays for one must charge exactly once and leave
        /// no partial state (no piece without a charge, no charge without a
        /// piece, one spend-ledger entry).
        /// </summary>
        [Fact]
        public async Task ConcurrentGoldPurchases_ChargeOnlyWhatTheGoldCovers()
        {
            const long player = 953_300_021;
            var birch = VillageDecorations.KindOf("birch")!;
            long start = birch.Gold * 2 - 1; // enough for one, not two
            await SeedAsync(player, townHall: 1, gold: start);

            var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => BuyAsync(player, "birch")));

            Assert.Single(results, r => r.Refusal == null);
            Assert.All(results.Where(r => r.Refusal != null), r => Assert.Equal("gold", r.Refusal));
            Assert.Equal(start - birch.Gold, await GoldAsync(player));
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.Equal(1, await db.VillageDecorations.CountAsync(d => d.PlayerId == player && d.Kind == "birch"));
            Assert.Equal(birch.Gold, await db.GoldSpendDaily
                .Where(g => g.PlayerId == player && g.Category == (short)GoldSpendCategory.Decoration)
                .SumAsync(g => g.Amount));
        }

        /// <summary>
        /// The per-kind limit under a race: more concurrent buys than the limit
        /// allows, with gold for all of them, end at exactly the limit and are
        /// charged exactly that many times.
        /// </summary>
        [Fact]
        public async Task ConcurrentPurchases_StopExactlyAtTheKindLimit()
        {
            const long player = 953_300_022;
            var kind = VillageDecorations.Catalog
                .Where(k => k.Event == null && !k.Path && k.TownHall <= 1)
                .OrderBy(k => k.Limit).First();
            long start = kind.Gold * (kind.Limit + 3);
            await SeedAsync(player, townHall: 1, gold: start);

            var results = await Task.WhenAll(Enumerable.Range(0, kind.Limit + 3).Select(_ => BuyAsync(player, kind.Id)));

            Assert.Equal(kind.Limit, results.Count(r => r.Refusal == null));
            Assert.All(results.Where(r => r.Refusal != null), r => Assert.Equal("limit", r.Refusal));
            Assert.Equal(start - kind.Gold * kind.Limit, await GoldAsync(player));
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.Equal(kind.Limit, await db.VillageDecorations.CountAsync(d => d.PlayerId == player && d.Kind == kind.Id));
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

        private async Task<VillageDecorations.PathResult> LayAsync(long playerId, string kind, params (int X, int Y)[] tiles)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await VillageDecorations.LayPathAsync(db, playerId, kind, tiles, Now);
        }

        private async Task<List<VillageDecoration>> PiecesAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.VillageDecorations.AsNoTracking().Where(d => d.PlayerId == playerId).ToListAsync();
        }

        [Fact]
        public async Task APathStroke_UsesStoredTilesFirst_BuysTheRest_AndSkipsWhatIsLaid()
        {
            const long player = 953_300_006;
            var dirt = VillageDecorations.KindOf("dirt_path")!;
            await SeedAsync(player, townHall: 1, gold: 1_000_000);
            long stored = (await BuyAsync(player, "dirt_path")).PieceId;
            long goldBefore = await GoldAsync(player);

            var laid = await LayAsync(player, "dirt_path", (0, 0), (1, 0), (2, 0));
            Assert.Null(laid.Refusal);
            Assert.Equal(3, laid.Laid);
            Assert.Equal(dirt.Gold * 2, laid.GoldSpent); // one came from storage
            Assert.Equal(goldBefore - dirt.Gold * 2, await GoldAsync(player));
            Assert.Equal(0, (await PieceAsync(stored)).X);

            var again = await LayAsync(player, "dirt_path", (1, 0), (2, 0), (3, 0));
            Assert.Equal((1, dirt.Gold), (again.Laid, again.GoldSpent)); // only the new tile is paid for
            Assert.Equal(4, (await PiecesAsync(player)).Count(p => p.X != null));
        }

        [Fact]
        public async Task APathStroke_LandsWholeOrNotAtAll()
        {
            const long player = 953_300_007;
            await SeedAsync(player, townHall: 3, gold: 1_000_000);
            var (hx, hy) = VillageLayout.DefaultOf(VillageManagementEngine.TownHallBuildingId);
            long gold = await GoldAsync(player);

            Assert.Equal("on_building", (await LayAsync(player, "dirt_path", (0, 1), (hx, hy))).Refusal);
            Assert.Equal("not_path", (await LayAsync(player, "birch", (0, 1))).Refusal);
            Assert.Equal("empty", (await LayAsync(player, "dirt_path")).Refusal);
            var tooLong = Enumerable.Range(0, VillageDecorations.MaxStrokeTiles + 1).Select(i => (i % 24, i / 24)).ToArray();
            Assert.Equal("too_long", (await LayAsync(player, "dirt_path", tooLong)).Refusal);
            Assert.Empty(await PiecesAsync(player));
            Assert.Equal(gold, await GoldAsync(player));

            // A stone tile cannot go where a dirt tile lies; the eraser lifts it into storage first.
            Assert.Null((await LayAsync(player, "dirt_path", (0, 1))).Refusal);
            Assert.Equal("overlap", (await LayAsync(player, "stone_path", (0, 1))).Refusal);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                Assert.Equal(1, await VillageDecorations.LiftPathAsync(db, player, new[] { (0, 1), (5, 5) }));
            Assert.Null((await LayAsync(player, "stone_path", (0, 1))).Refusal);
            Assert.Contains(await PiecesAsync(player), p => p.Kind == "dirt_path" && p.X == null);
        }

        /// <summary>
        /// Release hardening 2026-12-10: a stroke the purse covers only in part
        /// is refused whole. Gold for two tiles of a three-tile drag must not
        /// lay two and charge for two - nothing is laid and nothing is charged.
        /// Two such strokes racing for the gold of one also charge exactly once.
        /// </summary>
        [Fact]
        public async Task APathStroke_TheGoldCoversOnlyInPart_IsRefusedWhole_AndRacesChargeOnce()
        {
            const long player = 953_300_023;
            var dirt = VillageDecorations.KindOf("dirt_path")!;
            await SeedAsync(player, townHall: 1, gold: dirt.Gold * 2);

            var refused = await LayAsync(player, "dirt_path", (0, 0), (1, 0), (2, 0));
            Assert.Equal(("gold", 0L, 0), (refused.Refusal, refused.GoldSpent, refused.Laid));
            Assert.Empty(await PiecesAsync(player));
            Assert.Equal(dirt.Gold * 2, await GoldAsync(player));

            var raced = await Task.WhenAll(
                LayAsync(player, "dirt_path", (0, 2), (1, 2)),
                LayAsync(player, "dirt_path", (0, 4), (1, 4)));
            Assert.Single(raced, r => r.Refusal == null);
            Assert.Single(raced, r => r.Refusal == "gold");
            Assert.Equal(0L, await GoldAsync(player));
            Assert.Equal(2, (await PiecesAsync(player)).Count(p => p.X != null));
        }

        private async Task ClearTierAsync(long playerId, int eventId, int tier)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.SeasonalBossClears.Add(new SeasonalBossClear { PlayerId = playerId, EventId = eventId, Tier = tier, ClearedAtUtc = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }

        private async Task<string?> ClaimAsync(long playerId, string kind)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await VillageDecorations.ClaimMilestoneAsync(db, playerId, kind, Now);
        }

        private static EventShopItem SamhainItem(string id) =>
            SeasonalEventRegistry.Find(SeasonalEventRegistry.SamhainId)!.Shop.Single(i => i.Id == id);

        [Fact]
        public async Task TheMilestoneBonfire_NeedsWinterThree_AndIsClaimedOnce()
        {
            const long player = 953_300_010;
            await SeedAsync(player, townHall: 1, gold: 0);
            Assert.Equal("not_earned", await ClaimAsync(player, "harvest_bonfire"));
            await ClearTierAsync(player, SeasonalEventRegistry.SamhainId, 2);
            Assert.Equal("not_earned", await ClaimAsync(player, "harvest_bonfire"));
            await ClearTierAsync(player, SeasonalEventRegistry.SamhainId, 3);

            // Long after Samhain ended (Now is 2027): earned while it ran, so it is delivered.
            var answers = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => ClaimAsync(player, "harvest_bonfire")));
            Assert.Single(answers, a => a == null);
            Assert.All(answers.Where(a => a != null), a => Assert.Equal("owned", a));
            var pieces = await PiecesAsync(player);
            Assert.Single(pieces, p => p.Kind == "harvest_bonfire" && p.X == null);

            Assert.Equal("not_milestone", await ClaimAsync(player, "harvest_lantern"));
            Assert.Equal("not_earned", await ClaimAsync(player, "decorated_spruce")); // Yule tier 3 not cleared
            Assert.Equal("not_milestone", await ClaimAsync(player, "kupala_bonfire")); // future collection: off
            Assert.Equal("event", (await BuyAsync(player, "harvest_lantern")).Refusal); // never for gold
        }

        [Fact]
        public async Task AShopDecoration_IsSavedOnce_EvenWhenTwoPurchasesRace()
        {
            const long player = 953_300_011;
            await SeedAsync(player, townHall: 1, gold: 0);
            var item = SamhainItem("straw_guardian");
            var results = await Task.WhenAll(Enumerable.Range(0, 3).Select(async _ =>
            {
                await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
                return await EventShopEngine.BuyCoreAsync(db, player, item, DateTime.UtcNow);
            }));
            // The tick took the price for each; every refusal is refunded by BuyAsync.
            Assert.Single(results, r => r == CommandResultCode.EventShopBought);
            Assert.All(results.Where(r => r != CommandResultCode.EventShopBought), r => Assert.Equal(CommandResultCode.EventShopAlreadyOwned, r));
            Assert.Single(await PiecesAsync(player), p => p.Kind == "straw_guardian");
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                Assert.Contains("straw_guardian", await EventShopEngine.OwnedAsync(db, player, new[] { "straw_guardian", "harvest_lantern" }));
        }

        [Fact]
        public async Task AnEventDecoration_PlacesTurnsAndStoresLikeAnyOther()
        {
            const long player = 953_300_012;
            await SeedAsync(player, townHall: 1, gold: 0);
            await ClearTierAsync(player, SeasonalEventRegistry.SamhainId, 3);
            Assert.Null(await ClaimAsync(player, "harvest_bonfire"));
            long id = (await PiecesAsync(player)).Single().Id;

            var (hx, hy) = VillageLayout.DefaultOf(VillageManagementEngine.TownHallBuildingId);
            Assert.Equal("on_building", await PlaceAsync(player, id, hx, hy));
            Assert.Equal("out_of_bounds", await PlaceAsync(player, id, VillageLayout.GridSize - 1, 0)); // 2x2 over the edge
            Assert.Null(await PlaceAsync(player, id, 0, 0, rotation: 3));
            Assert.Equal((0, 0, (short)3), ((await PieceAsync(id)).X ?? -1, (await PieceAsync(id)).Y ?? -1, (await PieceAsync(id)).Rotation));
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                Assert.Null(await VillageDecorations.StoreAsync(db, player, id));
            Assert.Null((await PieceAsync(id)).X);
        }

        [Fact]
        public async Task AccountDeletion_RemovesEventDecorations()
        {
            const long player = 953_300_013;
            await SeedAsync(player, townHall: 1, gold: 0);
            await ClearTierAsync(player, SeasonalEventRegistry.SamhainId, 3);
            Assert.Null(await ClaimAsync(player, "harvest_bonfire"));
            var engine = new CompliancePurgeEngine(_fixture.ServiceProvider, redis: null);
            Assert.True(await engine.ExecuteGdprPurgeAsync(player));
            Assert.Empty(await PiecesAsync(player));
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
