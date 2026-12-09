using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>One kind of decoration the village shop sells.</summary>
    /// <param name="Id">Stable key, stored on every owned piece. Never rename one that has shipped.</param>
    /// <param name="Size">Side of the square footprint in tiles: 1 or 2.</param>
    /// <param name="TownHall">The Town Hall level that unlocks buying it.</param>
    /// <param name="Gold">Price of one piece.</param>
    /// <param name="Limit">Most pieces of this kind one player may own, placed and stored together.</param>
    /// <param name="Path">A path tile: drawn by dragging, joins its neighbours (package 3).</param>
    /// <param name="Event">Set on an event decoration: earned or bought with event currency, never with gold.</param>
    public sealed record DecorationKind(string Id, string Name, int Size, int TownHall, long Gold, int Limit, bool Path = false, EventDecoration? Event = null);

    public enum EventDecorationSource : byte
    {
        /// <summary>Sold in the event's own shop for its currency.</summary>
        Shop = 1,
        /// <summary>Earned by an event milestone (the seasonal boss's first clear of a tier).</summary>
        Milestone = 2,
    }

    /// <param name="Collection">Collection key (samhain, winter, spring, kupala).</param>
    /// <param name="EventId">SeasonalEventRegistry id the collection belongs to; 0 = no such event exists yet.</param>
    /// <param name="Price">Event currency, for Source = Shop.</param>
    /// <param name="MilestoneTier">Seasonal boss tier whose first clear earns it, for Source = Milestone.</param>
    /// <param name="Enabled">False for a collection whose art, prices or event is not ready: it is never sold, claimable or shown unless owned.</param>
    public sealed record EventDecoration(string Collection, int EventId, EventDecorationSource Source, int Price, int MilestoneTier, bool Enabled);

    /// <summary>
    /// Village decorations (village customisation package 2, 2026-12-08).
    /// </summary>
    /// <remarks>
    /// Modul: COSMETIC ONLY, PRICED FROM MEASURED INCOME (owner, 2026-12-08).
    /// A decoration gives nothing - no bonus, no adjacency, nothing the
    /// simulation reads - so the shop is a small gold sink and nothing else.
    /// The price of a one-tile piece is about ten minutes of the lowest gold
    /// income measured at its Town Hall level (bot run va, 2026-12-07, one
    /// builder and no queue, i.e. the game as it is): the optimal persona,
    /// which spends as it earns, banked 15k/h at TH1, 32k at TH2, 110k at TH3,
    /// 183k at TH4 and 513k at TH5. Nobody reached TH6, so TH6 and up are an
    /// extrapolation and should be re-measured when a run gets there. A 2x2
    /// piece costs four times its tier's price, a path tile a tenth.
    ///
    /// The catalog lives in code rather than server/GameData because every
    /// entry needs painted art under client_web/public/village/decor with the
    /// same id; VillageDecorationsTests checks the ids, the prices against
    /// <see cref="TierPrice"/>, and the client's art list against it.
    ///
    /// Pieces share the building grid of <see cref="VillageLayout"/> and are
    /// checked by the same rules: inside the map, no footprint over a building
    /// or another placed piece. Every write takes the same per-player lock as a
    /// layout save, so a building moved and a piece placed at the same moment
    /// cannot both land on one tile.
    /// </remarks>
    public static class VillageDecorations
    {
        /// <summary>A one-tile piece's price at each Town Hall level (index = level; 0 unused).</summary>
        public static readonly long[] TierPrice = { 0, 2_500, 5_000, 18_000, 30_000, 85_000, 150_000, 250_000, 400_000 };

        private static long Price(int townHall, int size, bool path = false) =>
            path ? TierPrice[townHall] / 10 : TierPrice[townHall] * size * size;

        private static DecorationKind Piece(string id, string name, int townHall, int limit, int size = 1) =>
            new(id, name, size, townHall, Price(townHall, size), limit);

        // Modul: EVENT DECORATIONS (package 4, owner spec 2026-12-08). Three per
        // seasonal collection: one earned by the event's milestone, two sold in
        // the event's existing shop for its existing currency. Owned forever,
        // one of each per account, no bonus of any kind. Only a collection whose
        // event really exists and is ready is Enabled; the rest are data that
        // waits for its event, so nothing pretends a future event is running.
        //
        // Prices (spec: small 20% and large 45% of B, B = what an ordinary
        // active player earns from one event's free progression). B is measured,
        // not guessed: for Samhain the owner's target, checked on production
        // (Tomda, 2026-10-10, SeasonalEventRegistry), is ~10,400 pumpkins -
        // ~8,900 from drops plus 1,500 from The Cailleach's winters I-III. 20% =
        // 2,080 and 45% = 4,680 - together 65% of B, so two looks would have
        // pushed out about two pets. Owner, 2026-12-08: 1,000 and 2,000 (29%
        // of B), so a cosmetic sits beside the pets and avatars, not instead.
        public const int SamhainB = 10_400;
        public const int SamhainSmallPrice = 1_000;
        public const int SamhainLargePrice = 2_000;
        // The milestone: The Cailleach's winter III, the deepest tier the
        // ordinary player of that measurement reached.
        public const int SamhainMilestoneTier = 3;
        // Yule (owner-approved 2026-12-09): the Samhain prices and milestone tier.
        public const int YuleSmallPrice = 1_000;
        public const int YuleLargePrice = 2_000;
        public const int YuleMilestoneTier = 3;

        private static DecorationKind EventPiece(string id, string name, int size, string collection, int eventId,
            EventDecorationSource source, int price, int tier, bool enabled) =>
            new(id, name, size, 1, 0, 1, Event: new EventDecoration(collection, eventId, source, price, tier, enabled));

        private static DecorationKind PathTile(string id, string name, int townHall, int limit) =>
            new(id, name, 1, townHall, Price(townHall, 1, path: true), limit, Path: true);

        // Modul: the set and its Town Hall order are the approved table in
        // docs/design/VILLAGE_CUSTOMISATION_PLAN.md. Append only: an id that
        // shipped is stored on players' pieces.
        public static readonly IReadOnlyList<DecorationKind> Catalog = new[]
        {
            Piece("birch", "Birch", 1, 20),
            Piece("spruce", "Spruce", 1, 20),
            Piece("bush", "Bush", 1, 20),
            Piece("flower_bed", "Flower bed", 1, 12),
            Piece("stone", "Mossy stone", 1, 12),
            PathTile("dirt_path", "Dirt path", 1, 80),
            Piece("wattle_fence", "Wattle fence", 2, 40),
            Piece("bench", "Wooden bench", 2, 6),
            Piece("hay_bales", "Hay bales", 2, 8),
            Piece("log_pile", "Log pile", 2, 8),
            Piece("cottage", "Cottage", 3, 6, size: 2),
            Piece("well", "Well", 3, 2),
            Piece("vegetable_patch", "Vegetable patch", 3, 4, size: 2),
            PathTile("stone_path", "Stone path", 3, 80),
            Piece("carved_idol", "Carved idol", 4, 2),
            Piece("beehives", "Beehives", 4, 4),
            Piece("cart", "Cart", 4, 2),
            Piece("pond", "Pond", 5, 2, size: 2),
            Piece("footbridge", "Wooden footbridge", 5, 4),
            Piece("palisade", "Palisade", 5, 40),
            Piece("wayside_shrine", "Wayside shrine", 6, 2),
            Piece("market_stall", "Market stall", 6, 3),
            Piece("stone_wall", "Stone wall", 7, 40),
            Piece("watchtower", "Watchtower", 7, 2, size: 2),
            Piece("founder_statue", "Founder's statue", 8, 1),
            Piece("fountain", "Fountain", 8, 1, size: 2),

            // Samhain - event 1, the one seasonal event this game has run.
            EventPiece("harvest_lantern", "Carved harvest lantern", 1, "samhain", SeasonalEventRegistry.SamhainId, EventDecorationSource.Shop, SamhainSmallPrice, 0, true),
            EventPiece("straw_guardian", "Straw harvest guardian", 2, "samhain", SeasonalEventRegistry.SamhainId, EventDecorationSource.Shop, SamhainLargePrice, 0, true),
            EventPiece("harvest_bonfire", "Harvest celebration bonfire", 2, "samhain", SeasonalEventRegistry.SamhainId, EventDecorationSource.Milestone, 0, SamhainMilestoneTier, true),
            // Yule - event 2. Its rates are Samhain's and it runs 25 days to
            // Samhain's 21, so its B is ~12,400 embers; the Samhain prices
            // (owner, 2026-12-08) carry over and are a slightly smaller share.
            EventPiece("snow_lantern", "Snow lantern", 1, "winter", SeasonalEventRegistry.YuleId, EventDecorationSource.Shop, YuleSmallPrice, 0, true),
            EventPiece("winter_feast_table", "Winter feast table", 2, "winter", SeasonalEventRegistry.YuleId, EventDecorationSource.Shop, YuleLargePrice, 0, true),
            EventPiece("decorated_spruce", "Decorated village spruce", 2, "winter", SeasonalEventRegistry.YuleId, EventDecorationSource.Milestone, 0, YuleMilestoneTier, true),
            // Future collections: defined, not enabled (their events do not exist yet).
            EventPiece("egg_basket", "Painted egg basket", 1, "spring", 0, EventDecorationSource.Shop, 0, 0, false),
            EventPiece("flower_arch", "Flower arch", 2, "spring", 0, EventDecorationSource.Shop, 0, 0, false),
            EventPiece("willow_garland", "Woven willow celebration", 2, "spring", 0, EventDecorationSource.Milestone, 0, 3, false),
            EventPiece("wreath_stand", "Flower wreath stand", 1, "kupala", 0, EventDecorationSource.Shop, 0, 0, false),
            EventPiece("ribbon_maypole", "Ribbon maypole", 2, "kupala", 0, EventDecorationSource.Shop, 0, 0, false),
            EventPiece("kupala_bonfire", "Kupala lakeside bonfire", 2, "kupala", 0, EventDecorationSource.Milestone, 0, 3, false),
        };

        /// <summary>
        /// The decorations an event's shop sells, appended after its avatars and
        /// pets. Appended, never inserted: the client buys by position in the
        /// list it was served.
        /// </summary>
        public static IEnumerable<EventShopItem> EventShopItems(int eventId) =>
            Catalog.Where(k => k.Event is { Enabled: true, Source: EventDecorationSource.Shop } e && e.EventId == eventId)
                .Select(k => new EventShopItem(k.Id, EventShopKind.Decoration, k.Name, k.Event!.Price, "village/decor/" + k.Id + ".webp"));

        /// <summary>True while the decoration's event is live or in its grace (its shop is open).</summary>
        public static bool EventOpen(DecorationKind kind, long nowEpoch)
        {
            if (kind.Event is not { Enabled: true } e || e.EventId == 0) return false;
            var (current, phase) = SeasonalEventRegistry.Current(nowEpoch);
            return current?.Id == e.EventId && phase != SeasonalEventPhase.None;
        }

        /// <summary>
        /// Puts one event decoration into storage unless the account owns one
        /// already. Runs inside the caller's transaction (the event shop's, which
        /// already holds the PlayerRecords lock); takes the layout lock too, so a
        /// claim and a purchase of one account cannot both insert.
        /// </summary>
        internal static async Task<bool> GrantEventAsync(FolkIdleDbContext db, long playerId, DecorationKind kind, long nowEpoch)
        {
            await LockAsync(db, playerId);
            if (await db.VillageDecorations.AnyAsync(d => d.PlayerId == playerId && d.Kind == kind.Id)) return false;
            db.VillageDecorations.Add(new VillageDecoration { PlayerId = playerId, Kind = kind.Id, BoughtAtEpoch = nowEpoch });
            return true;
        }

        /// <summary>Has the player earned this milestone decoration (first-cleared its boss tier)?</summary>
        public static Task<bool> MilestoneEarnedAsync(FolkIdleDbContext db, long playerId, DecorationKind kind) =>
            kind.Event is { Enabled: true, Source: EventDecorationSource.Milestone } e && e.EventId != 0
                ? db.SeasonalBossClears.AnyAsync(c => c.PlayerId == playerId && c.EventId == e.EventId && c.Tier == e.MilestoneTier)
                : Task.FromResult(false);

        /// <summary>
        /// Delivers an earned milestone decoration into storage. Refusals:
        /// unknown_kind, not_milestone, not_earned, owned. The clear itself is
        /// the proof (seasonal_boss_clears, one row per tier ever), so it can
        /// be claimed after the event ended - the player earned it while it ran -
        /// and only once, because a second claim finds the piece.
        /// </summary>
        public static async Task<string?> ClaimMilestoneAsync(FolkIdleDbContext db, long playerId, string kindId, long nowEpoch)
        {
            var kind = KindOf(kindId);
            if (kind == null) return "unknown_kind";
            if (kind.Event is not { Enabled: true, Source: EventDecorationSource.Milestone }) return "not_milestone";
            await using var tx = await db.Database.BeginTransactionAsync();
            if (!await MilestoneEarnedAsync(db, playerId, kind)) return "not_earned";
            if (!await GrantEventAsync(db, playerId, kind, nowEpoch)) return "owned";
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return null;
        }

        public static DecorationKind? KindOf(string id) => Catalog.FirstOrDefault(k => k.Id == id);

        private static bool Overlaps(int ax, int ay, int asz, int bx, int by, int bsz) =>
            ax < bx + bsz && bx < ax + asz && ay < by + bsz && by < ay + asz;

        /// <summary>
        /// Null when a piece of <paramref name="kind"/> may stand at x,y among
        /// these buildings and other placed pieces; otherwise out_of_bounds,
        /// on_building or overlap.
        /// </summary>
        public static string? CheckSpot(
            DecorationKind kind, int x, int y,
            IReadOnlyDictionary<int, (int X, int Y)> buildings,
            IEnumerable<(int X, int Y, int Size)> others)
        {
            if (x < 0 || y < 0 || x + kind.Size > VillageLayout.GridSize || y + kind.Size > VillageLayout.GridSize) return "out_of_bounds";
            foreach (var (id, (bx, by)) in buildings)
                if (Overlaps(x, y, kind.Size, bx, by, VillageLayout.FootprintOf(id))) return "on_building";
            foreach (var (ox, oy, osz) in others)
                if (Overlaps(x, y, kind.Size, ox, oy, osz)) return "overlap";
            return null;
        }

        /// <summary>
        /// The pieces that stand legally now. A placed piece the layout has
        /// since covered (a stored map that fell back to the defaults) reads
        /// as stored until the player places it again, so the map never
        /// draws a piece inside a building.
        /// </summary>
        public static List<VillageDecoration> Settle(IReadOnlyDictionary<int, (int X, int Y)> buildings, List<VillageDecoration> pieces)
        {
            var standing = new List<(int X, int Y, int Size)>();
            foreach (var piece in pieces.OrderBy(p => p.Id))
            {
                var kind = KindOf(piece.Kind);
                if (kind == null || piece.X is not int x || piece.Y is not int y) continue;
                if (CheckSpot(kind, x, y, buildings, standing) == null) standing.Add((x, y, kind.Size));
                else { piece.X = null; piece.Y = null; }
            }
            return pieces;
        }

        private static Task LockAsync(FolkIdleDbContext db, long playerId) =>
            // The layout's own lock key: a building save and a piece placement
            // for one player run one after the other.
            db.Database.ExecuteSqlRawAsync(
                "SELECT pg_advisory_xact_lock(hashtextextended('village-layout:' || {0}::text, 0))", playerId);

        private static async Task<int> TownHallLevelAsync(FolkIdleDbContext db, long playerId) =>
            await db.VillageInfrastructures.AsNoTracking()
                .Where(v => v.PlayerId == playerId && v.BuildingId == VillageManagementEngine.TownHallBuildingId)
                .Select(v => (int?)v.CurrentLevel).FirstOrDefaultAsync() ?? 0;

        public sealed record BuyResult(string? Refusal, long GoldSpent, long PieceId);

        /// <summary>
        /// Buys one piece into storage. Refusals: unknown_kind, locked (Town
        /// Hall too low), limit, gold. The gold row is debited here; the caller
        /// tells the live session (InfrastructureUpdateNotification.GoldSpent).
        /// </summary>
        public static async Task<BuyResult> BuyAsync(FolkIdleDbContext db, long playerId, string kindId, long nowEpoch)
        {
            var kind = KindOf(kindId);
            if (kind == null) return new BuyResult("unknown_kind", 0, 0);
            if (kind.Event != null) return new BuyResult("event", 0, 0); // never for gold

            await using var tx = await db.Database.BeginTransactionAsync();
            await LockAsync(db, playerId);
            if (await TownHallLevelAsync(db, playerId) < kind.TownHall) return new BuyResult("locked", 0, 0);
            if (await db.VillageDecorations.CountAsync(d => d.PlayerId == playerId && d.Kind == kind.Id) >= kind.Limit)
                return new BuyResult("limit", 0, 0);

            var gold = await db.CommodityRecords
                .FromSqlRaw("SELECT * FROM \"CommodityRecords\" WHERE \"PlayerId\" = {0} AND \"ItemId\" = 'gold' FOR UPDATE", playerId)
                .SingleOrDefaultAsync();
            if (gold == null || gold.Quantity < kind.Gold) return new BuyResult("gold", 0, 0);
            gold.Quantity -= kind.Gold;
            await GoldLedger.RecordSpendAsync(db, playerId, GoldSpendCategory.Decoration, kind.Gold);

            var piece = new VillageDecoration { PlayerId = playerId, Kind = kind.Id, BoughtAtEpoch = nowEpoch };
            db.VillageDecorations.Add(piece);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return new BuyResult(null, kind.Gold, piece.Id);
        }

        /// <summary>
        /// Puts a piece on the map at x,y turned <paramref name="rotation"/>
        /// quarter turns - from storage, or moved from where it stood. Free.
        /// Refusals: not_found, out_of_bounds, on_building, overlap.
        /// </summary>
        public static async Task<string?> PlaceAsync(FolkIdleDbContext db, long playerId, long pieceId, int x, int y, int rotation)
        {
            await using var tx = await db.Database.BeginTransactionAsync();
            await LockAsync(db, playerId);
            var pieces = await db.VillageDecorations.Where(d => d.PlayerId == playerId).ToListAsync();
            var piece = pieces.FirstOrDefault(d => d.Id == pieceId);
            var kind = piece == null ? null : KindOf(piece.Kind);
            if (piece == null || kind == null) return "not_found";

            var buildings = await VillageLayout.LoadAsync(db, playerId);
            var others = pieces
                .Where(d => d.Id != pieceId && d.X.HasValue && d.Y.HasValue && KindOf(d.Kind) != null)
                .Select(d => (d.X!.Value, d.Y!.Value, KindOf(d.Kind)!.Size));
            string? refusal = CheckSpot(kind, x, y, buildings, others);
            if (refusal != null) return refusal;

            piece.X = x;
            piece.Y = y;
            piece.Rotation = (short)(((rotation % 4) + 4) % 4);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return null;
        }

        /// <summary>The most tiles one drawn stroke may lay or lift.</summary>
        public const int MaxStrokeTiles = 120;

        public sealed record PathResult(string? Refusal, long GoldSpent, int Laid);

        /// <summary>
        /// Lays a drawn path (package 3): one tile of <paramref name="kindId"/>
        /// on each of <paramref name="tiles"/>. Stored tiles of that kind are
        /// used first and the rest are bought; the stroke lands whole or not at
        /// all. Tiles that already hold this kind are skipped, so redrawing over
        /// a path costs nothing. Refusals: unknown_kind, not_path, empty,
        /// too_long, locked, limit, gold, out_of_bounds, on_building, overlap.
        /// </summary>
        public static async Task<PathResult> LayPathAsync(FolkIdleDbContext db, long playerId, string kindId, IReadOnlyList<(int X, int Y)> tiles, long nowEpoch)
        {
            var kind = KindOf(kindId);
            if (kind == null) return new PathResult("unknown_kind", 0, 0);
            if (!kind.Path) return new PathResult("not_path", 0, 0);
            var wanted = tiles.Distinct().ToList();
            if (wanted.Count == 0) return new PathResult("empty", 0, 0);
            if (wanted.Count > MaxStrokeTiles) return new PathResult("too_long", 0, 0);

            await using var tx = await db.Database.BeginTransactionAsync();
            await LockAsync(db, playerId);
            if (await TownHallLevelAsync(db, playerId) < kind.TownHall) return new PathResult("locked", 0, 0);

            var pieces = await db.VillageDecorations.Where(d => d.PlayerId == playerId).ToListAsync();
            var buildings = await VillageLayout.LoadAsync(db, playerId);
            var standing = pieces.Where(d => d.X.HasValue && d.Y.HasValue && KindOf(d.Kind) != null).ToList();
            // Already this kind: nothing to do there.
            wanted = wanted.Where(t => !standing.Any(d => d.Kind == kind.Id && d.X == t.X && d.Y == t.Y)).ToList();
            if (wanted.Count == 0) return new PathResult(null, 0, 0);

            var others = standing.Select(d => (d.X!.Value, d.Y!.Value, KindOf(d.Kind)!.Size)).ToList();
            foreach (var (x, y) in wanted)
            {
                string? refusal = CheckSpot(kind, x, y, buildings, others);
                if (refusal != null) return new PathResult(refusal, 0, 0);
            }

            var stored = pieces.Where(d => d.Kind == kind.Id && d.X == null).OrderBy(d => d.Id).ToList();
            int toBuy = Math.Max(0, wanted.Count - stored.Count);
            int owned = pieces.Count(d => d.Kind == kind.Id);
            if (owned + toBuy > kind.Limit) return new PathResult("limit", 0, 0);
            long cost = kind.Gold * toBuy;
            if (cost > 0)
            {
                var gold = await db.CommodityRecords
                    .FromSqlRaw("SELECT * FROM \"CommodityRecords\" WHERE \"PlayerId\" = {0} AND \"ItemId\" = 'gold' FOR UPDATE", playerId)
                    .SingleOrDefaultAsync();
                if (gold == null || gold.Quantity < cost) return new PathResult("gold", 0, 0);
                gold.Quantity -= cost;
                await GoldLedger.RecordSpendAsync(db, playerId, GoldSpendCategory.Decoration, cost);
            }

            for (int i = 0; i < wanted.Count; i++)
            {
                var (x, y) = wanted[i];
                VillageDecoration piece;
                if (i < stored.Count) piece = stored[i];
                else
                {
                    piece = new VillageDecoration { PlayerId = playerId, Kind = kind.Id, BoughtAtEpoch = nowEpoch };
                    db.VillageDecorations.Add(piece);
                }
                piece.X = x;
                piece.Y = y;
                piece.Rotation = 0;
            }
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return new PathResult(null, cost, wanted.Count);
        }

        /// <summary>
        /// The eraser: every path tile on <paramref name="tiles"/> goes back to
        /// storage (free, kept for the next stroke). Returns how many moved.
        /// </summary>
        public static async Task<int> LiftPathAsync(FolkIdleDbContext db, long playerId, IReadOnlyList<(int X, int Y)> tiles)
        {
            var set = tiles.Take(MaxStrokeTiles).ToHashSet();
            var placed = await db.VillageDecorations.Where(d => d.PlayerId == playerId && d.X != null).ToListAsync();
            int lifted = 0;
            foreach (var piece in placed)
            {
                if (KindOf(piece.Kind)?.Path != true || !set.Contains((piece.X!.Value, piece.Y!.Value))) continue;
                piece.X = null;
                piece.Y = null;
                lifted++;
            }
            await db.SaveChangesAsync();
            return lifted;
        }

        /// <summary>Takes a piece off the map into storage. Free; refusal not_found.</summary>
        public static async Task<string?> StoreAsync(FolkIdleDbContext db, long playerId, long pieceId)
        {
            var piece = await db.VillageDecorations.FirstOrDefaultAsync(d => d.PlayerId == playerId && d.Id == pieceId);
            if (piece == null) return "not_found";
            piece.X = null;
            piece.Y = null;
            await db.SaveChangesAsync();
            return null;
        }

        /// <summary>
        /// After the buildings were rearranged: every piece a building now
        /// stands on goes back to storage, inside the caller's transaction and
        /// lock. Returns how many moved.
        /// </summary>
        internal static async Task<int> StoreCoveredAsync(FolkIdleDbContext db, long playerId, IReadOnlyDictionary<int, (int X, int Y)> buildings)
        {
            var placed = await db.VillageDecorations.Where(d => d.PlayerId == playerId && d.X != null).ToListAsync();
            int moved = 0;
            foreach (var piece in placed)
            {
                var kind = KindOf(piece.Kind);
                if (kind == null) continue;
                if (CheckSpot(kind, piece.X!.Value, piece.Y!.Value, buildings, Array.Empty<(int, int, int)>()) == null) continue;
                piece.X = null;
                piece.Y = null;
                moved++;
            }
            return moved;
        }
    }
}
