using System;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Domain.Economy
{
    /// <summary>Where a loot chest came from (CHESTS_DUNGEONS_DIAMONDS.md section 1.3).</summary>
    public enum LootChestSource : byte
    {
        Dev = 0,
        DeepFloor = 1,
        BossFirstClear = 2,
        AscensionStep = 3,
        // The equipment dungeon (2026-10-31): a won stage, or a lost run's consolation.
        Dungeon = 4,
        // Expeditions (2026-11-13): an ancestor's haul (ExpeditionEngine).
        Expedition = 5,
        // The login week (2026-11-15): day four and day seven.
        LoginReward = 6,
        // The Chronicle pass (2026-11-15): track chests and the overflow chest.
        Chronicle = 7,
        // The Descent into Nav (2026-11-19): a Circle's first-time depth milestones.
        Nav = 8,
        // The Delve (2026-11-20): the day's first walk to the bottom.
        DelveBottom = 9,
        // A seasonal event's present (Yule, 2026-12-08).
        SeasonalGift = 10,
    }

    /// <summary>
    /// Granting and opening loot chests. The rules are LootChestRules; this
    /// writes them, on the REST path like the Delve.
    /// </summary>
    /// <remarks>
    /// Modul: ONE TRANSACTION PER OPENING, AND THE ROW IS THE TICKET. The
    /// chest row is locked and deleted in the transaction that writes its
    /// contents, so a double tap, a retried request or two devices find no
    /// row the second time and grant nothing (section 1.4).
    ///
    /// Modul: GOLD GOES TO THE "gold" COMMODITY ROW, as the Delve's does - the
    /// row is the wallet's authority and the tick only adds its pending
    /// deltas to it - and to the income ledger as LootChest, so a chest's
    /// gold shows up in the gold report beside every other tap.
    ///
    /// Modul: CHEST EQUIPMENT IS NEVER AUTO-SALVAGED. A player who opens a
    /// chest sees what was in it (section 1.4); the piece goes straight into
    /// the chest, whatever the salvage rule says.
    /// </remarks>
    public static class LootChestEngine
    {
        /// <summary>The chests' own weekly diamond ceiling (build plan, section 1.4a).</summary>
        public const int MaxDiamondsPerWeek = 15;

        /// <summary>
        /// Gold per minute below which a chest's gold is never priced: a new
        /// account has almost no income history, and a chest of nothing teaches
        /// the wrong thing. A first cut by region, to re-measure.
        /// </summary>
        private static readonly double[] GoldPerMinuteFloorByRegion = { 100, 300, 900, 2700, 8000 };

        /// <param name="Upgraded">The Loot luck 10 inheritance milestone opened this chest one tier higher; Tier is the tier it paid as.</param>
        public sealed record Opened(long ChestId, LootChestTier Tier, int Region, LootChestRoll Roll, OpenedPiece? Piece, string DungeonTicket = "", bool Upgraded = false);

        public sealed record OpenedPiece(long InstanceId, string BaseItemId, int QualityTier, string RarityName);

        public static async Task<long> GrantAsync(FolkIdleDbContext db, long playerId, LootChestTier tier, int region, LootChestSource source, DateTime utcNow)
        {
            var row = new LootChest
            {
                PlayerId = playerId,
                Tier = (byte)Math.Clamp((int)tier, 1, 4),
                Region = (byte)Math.Clamp(region, 1, 5),
                Source = (byte)source,
                GrantedAtUtc = utcNow,
            };
            db.LootChests.Add(row);
            await db.SaveChangesAsync();
            return row.Id;
        }

        /// <summary>
        /// Adds a chest to a transaction the caller already holds and saves -
        /// for a grant that must commit together with the record that earned it
        /// (a first clear, a Deep record), never as a best-effort side write.
        /// </summary>
        public static void Stage(FolkIdleDbContext db, long playerId, LootChestTier tier, int region, LootChestSource source, DateTime utcNow)
            => db.LootChests.Add(new LootChest
            {
                PlayerId = playerId,
                Tier = (byte)Math.Clamp((int)tier, 1, 4),
                Region = (byte)Math.Clamp(region, 1, 5),
                Source = (byte)source,
                GrantedAtUtc = utcNow,
            });

        /// <summary>The chest a new weekly-deepest Deep floor pays: none below 10, Bronze 10-12, Silver 13-16, Gold from 17.</summary>
        public static LootChestTier? DeepFloorChest(int floor)
            => floor < 10 ? null : floor <= 12 ? LootChestTier.Bronze : floor <= 16 ? LootChestTier.Silver : LootChestTier.Gold;

        /// <summary>The chest a regional boss's first clear pays: Silver, Gold for the last region.</summary>
        public static LootChestTier BossFirstClearChest(int region)
            => region >= 5 ? LootChestTier.Gold : LootChestTier.Silver;

        /// <summary>
        /// An Ascension step's chest, by the step's band (A2, owner 2026-10-30;
        /// the same table AscensionResetSql.PayChests pays the conversion at):
        ///   1-3  Bronze 50 / Silver 30 / Gold 15 / Ancient 5
        ///   4-6  Bronze 45 / Silver 35 / Gold 15 / Ancient 5  (+5% Silver-or-better)
        ///   7-9  Bronze 40 / Silver 30 / Gold 25 / Ancient 5  (+10% Gold-or-better)
        ///   10   Gold 75 / Ancient 25                        (Gold-or-better guaranteed)
        /// </summary>
        public static LootChestTier RollAscensionChest(Random rng, int step)
        {
            int r = rng.Next(100);
            if (step >= 10) return r < 75 ? LootChestTier.Gold : LootChestTier.Ancient;
            int bronze = step >= 7 ? 40 : step >= 4 ? 45 : 50;
            int silver = step >= 7 ? 70 : 80;
            return r < bronze ? LootChestTier.Bronze : r < silver ? LootChestTier.Silver : r < 95 ? LootChestTier.Gold : LootChestTier.Ancient;
        }

        /// <summary>Unopened chests by tier, for the shelf.</summary>
        public static async Task<Dictionary<LootChestTier, int>> CountsAsync(FolkIdleDbContext db, long playerId)
        {
            var rows = await db.LootChests.AsNoTracking()
                .Where(c => c.PlayerId == playerId)
                .GroupBy(c => c.Tier)
                .Select(g => new { g.Key, Count = g.Count() })
                .ToListAsync();
            return rows.ToDictionary(r => (LootChestTier)r.Key, r => r.Count);
        }

        /// <summary>
        /// Opens up to <paramref name="count"/> chests of one tier, oldest first.
        /// Answers what came out of each; an empty list means there was none.
        /// </summary>
        public static async Task<List<Opened>> OpenAsync(
            FolkIdleDbContext db, long playerId, LootChestTier tier, int count, DateTime utcNow, Random rng, bool dungeonTickets = false)
        {
            var opened = new List<Opened>();
            var pieces = new List<(LootChest Chest, LootChestTier PaidAs, LootChestRoll Roll, EquipmentInstance? Piece, string Ticket)>();
            Dictionary<Domain.Combat.DungeonKind, DungeonProgress>? gates = null;
            count = Math.Clamp(count, 1, 10);

            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted);
            var chests = await db.LootChests
                .FromSqlRaw(
                    "SELECT * FROM \"LootChests\" WHERE \"PlayerId\" = {0} AND \"Tier\" = {1} ORDER BY \"Id\" LIMIT {2} FOR UPDATE SKIP LOCKED",
                    playerId, (short)tier, count)
                .ToListAsync();
            if (chests.Count == 0)
            {
                await tx.SafeRollbackAsync();
                return opened;
            }

            int highest = await HighestRegionAsync(db, playerId);
            double perMinute = await GoldPerMinuteAsync(db, playerId, highest, utcNow);
            var week = await LockWeekAsync(db, playerId, utcNow);
            int lootLuckLevel = await db.PlayerInheritanceStats.AsNoTracking()
                .Where(r => r.PlayerId == playerId && r.StatId == InheritanceRegistry.StatLootLuck)
                .Select(r => r.Level)
                .FirstOrDefaultAsync();

            long goldTotal = 0;
            foreach (var chest in chests)
            {
                int room = Math.Max(0, MaxDiamondsPerWeek - week.DiamondsThisWeek);
                // Modul: A CHEST HOLDS ITS OWN TIER'S LOOT (owner, 2026-10-30). A first
                // clear or an Ascension step pays the region it fell in - no
                // materials from further ahead; a Deep chest was granted at the
                // player's highest region already, so it pays that.
                int top = (LootChestSource)chest.Source == LootChestSource.DeepFloor ? highest : chest.Region;
                // The Loot luck 10 inheritance milestone: a chance the chest pays
                // as the tier above (Ancient stays Ancient).
                var paidAs = (LootChestTier)chest.Tier;
                if (paidAs < LootChestTier.Ancient && InheritanceMilestones.UpgradesChest(lootLuckLevel, rng)) paidAs++;
                var roll = LootChestRules.Roll(paidAs, chest.Region, top, perMinute, room, rng, dungeonTickets);
                string ticket = string.Empty;
                if (roll.DungeonTickets > 0)
                {
                    gates ??= await DungeonEngine.LoadAsync(db, playerId, utcNow);
                    var kind = Domain.Combat.DungeonBoss.All[rng.Next(Domain.Combat.DungeonBoss.All.Count)];
                    if (DungeonEngine.AddBonusTicket(gates[kind])) ticket = Domain.Combat.DungeonBoss.For(kind).DungeonName;
                }

                foreach (var (item, quantity) in roll.Materials)
                {
                    await CommodityLedger.AddAsync(db, playerId, item, quantity);
                }

                goldTotal += roll.Gold + roll.GoldInsteadOfDiamonds;
                if (roll.Diamonds > 0)
                {
                    week.DiamondsThisWeek += roll.Diamonds;
                    await Engine.DiamondLedger.LabelAsync(db, Engine.DiamondLedger.LootChest);
                    await db.PlayerRecords.Where(p => p.Id == playerId)
                        .ExecuteUpdateAsync(s => s.SetProperty(p => p.PremiumDiamonds, p => p.PremiumDiamonds + roll.Diamonds));
                }

                // The piece comes from the player's highest region (2026-11-07):
                // a chest earned in region 2 by a region-4 player would
                // otherwise pay a piece two region steps behind.
                EquipmentInstance? piece = roll.Equipment
                    ? AddPieceOfTier(db, playerId, Math.Max(chest.Region, highest), roll.EquipmentTier, rng)
                    : null;
                if (piece != null)
                {
                    // The drop record counts every piece that enters the game (task 26).
                    await DropRecord.RecordOneAsync(db, playerId, DropSource.LootChest, chest.Region,
                        piece, piece.BaseItemId, piece.QualityTier, piece.QualityTier);
                }

                db.LootChests.Remove(chest);
                pieces.Add((chest, paidAs, roll, piece, ticket));
            }

            if (goldTotal > 0)
            {
                await CommodityLedger.AddAsync(db, playerId, "gold", goldTotal);
                await GoldLedger.RecordIncomeAsync(db, playerId, GoldIncomeSource.LootChest, goldTotal);
            }

            await db.SaveChangesAsync();
            await tx.CommitAsync();

            // Built after the save, because a piece's id exists only then.
            foreach (var (chest, paidAs, roll, piece, ticket) in pieces)
            {
                opened.Add(new Opened(chest.Id, paidAs, chest.Region, roll,
                    piece == null ? null : new OpenedPiece(piece.Id, piece.BaseItemId, piece.QualityTier, RarityTier.GetName(piece.QualityTier)), ticket,
                    Upgraded: paidAs != (LootChestTier)chest.Tier));
            }
            return opened;
        }

        internal static EquipmentInstance? AddPiece(FolkIdleDbContext db, long playerId, int region, int rarityFloor, Random rng)
            => AddPieceOfTier(db, playerId, region, rarityFloor, rng, resolveFromFloor: true);

        /// <summary>A random commissionable piece of the region at exactly this quality tier.</summary>
        internal static EquipmentInstance? AddPieceOfTier(FolkIdleDbContext db, long playerId, int region, int qualityTier, Random rng,
            bool resolveFromFloor = false)
        {
            var pool = WorkshopCommissionRules.CommissionableItemIds()
                .Where(id => ContentRegistry.ItemDefinitions[id - 1].RegionTier == region)
                .ToList();
            if (pool.Count == 0) return null;

            string baseItemId = ContentRegistry.GetItemBaseId(pool[rng.Next(pool.Count)]);
            int tier = resolveFromFloor
                ? WorkshopCommissionRules.ResolveTier(qualityTier, rng)
                : Math.Clamp(qualityTier, RarityTier.Normal, RarityTier.Transcendent);
            var affixes = new Dictionary<string, int>();
            AffixRegistry.RollAffixes(baseItemId, region, tier, RarityTier.GetAffixCount(tier), affixes);

            var instance = new EquipmentInstance
            {
                BaseItemId = baseItemId,
                PlayerId = playerId,
                QualityTier = tier,
                AffixPayload = JsonSerializer.Serialize(affixes),
                IsAffixLocked = false,
            };
            db.EquipmentInstances.Add(instance);
            return instance;
        }

        private static async Task<LootChestWeek> LockWeekAsync(FolkIdleDbContext db, long playerId, DateTime utcNow)
        {
            int weekKey = DelveEngine.CurrentWeekKey(utcNow);
            var week = await db.LootChestWeeks
                .FromSqlRaw("SELECT * FROM \"LootChestWeeks\" WHERE \"PlayerId\" = {0} FOR UPDATE", playerId)
                .SingleOrDefaultAsync();
            if (week == null)
            {
                week = new LootChestWeek { PlayerId = playerId, WeekKey = weekKey };
                db.LootChestWeeks.Add(week);
            }
            else if (week.WeekKey != weekKey)
            {
                week.WeekKey = weekKey;
                week.DiamondsThisWeek = 0;
            }
            return week;
        }

        private static async Task<int> HighestRegionAsync(FolkIdleDbContext db, long playerId)
        {
            var defeated = await RegionUnlockGate.LoadDefeatedBossesAsync(db, playerId);
            return Math.Clamp(RegionUnlockGate.HighestUnlockedRegion(defeated), 1, 5);
        }

        /// <summary>
        /// The player's own EARNED gold per minute over the last seven days of
        /// the income ledger, never below the region's floor.
        /// </summary>
        /// <remarks>
        /// Modul: ONE DEFINITION OF EARNED (2026-11-14). This summed every
        /// source except the chests themselves, so Market sales, mail (where
        /// scaled rewards land), the guild payout, the Delve, the quest line and
        /// the Gold dungeon all raised the base that chest gold
        /// and the expedition slot and provision prices are priced from - a
        /// second definition beside GoldRewardScale.EarnedSources, whose own
        /// note says a reward must never raise its own base. Measured on
        /// production 2026-11-14: +39% / +7% / +14% on the three accounts.
        /// </remarks>
        internal static async Task<double> GoldPerMinuteAsync(FolkIdleDbContext db, long playerId, int highestRegion, DateTime utcNow)
        {
            // Modul: GoldRewardScale's window and divisor, not a copy of them
            // (audit 2026-12-09): this divided 168 + h hours of rows by a flat
            // 168, the same overstatement the reward scale had.
            var since = GoldRewardScale.WindowStart(utcNow);
            var earnedSources = GoldRewardScale.EarnedSources.Select(s => (short)s).ToArray();
            long earned = await db.GoldIncomeDaily.AsNoTracking()
                .Where(g => g.PlayerId == playerId && g.Day >= since && earnedSources.Contains(g.Source))
                .SumAsync(g => (long?)g.Amount) ?? 0L;
            double measured = Math.Max(0L, earned) / (GoldRewardScale.WindowHours(utcNow) * 60.0);
            return Math.Max(measured, GoldPerMinuteFloorByRegion[highestRegion - 1]);
        }
    }
}
