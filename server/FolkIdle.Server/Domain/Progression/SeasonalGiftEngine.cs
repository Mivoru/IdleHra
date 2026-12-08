using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>Event currency from a present, credited to the live payload by the tick.</summary>
    /// <param name="CurrencyStamp">SeasonalEventDefinition.CurrencyStamp the present was opened under.</param>
    public readonly record struct SeasonalGiftCurrency(long PlayerId, int CurrencyStamp, int Amount);

    /// <summary>
    /// Opens a seasonal event's present (Yule's Christmas Eve gift, owner
    /// 2026-12-08, plan docs/superpowers/plans/2026-12-08-yule-event.md).
    /// </summary>
    /// <remarks>
    /// Modul: THE AVATAR ROW IS THE CLAIM. A present always holds one of the
    /// event's gift avatars, which are bound and sold nowhere, so "owns any of
    /// them" means "opened it". No claim column and no migration - and the
    /// check, the avatar and every database-side reward share ONE transaction
    /// under the PlayerRecords row lock (owner's condition, D9), so a double
    /// tap or a second device finds the present already opened and gets
    /// nothing twice.
    ///
    /// Modul: THE EMBERS ARE THE ONE EXCEPTION, AND MUST BE. The event balance
    /// lives in the live payload and only the checkpoint writes it; a database
    /// write here would be overwritten by the next flush. So the currency goes
    /// through <see cref="Currency"/> after the commit and the tick credits it,
    /// the same road as a shop refund. The handler refuses an opening without a
    /// live session for exactly this reason.
    /// </remarks>
    public static class SeasonalGiftEngine
    {
        public static readonly ConcurrentQueue<SeasonalGiftCurrency> Currency = new();

        public enum GiftOutcome { Ok, Closed, AlreadyOpened, PlayerNotFound }

        public sealed record GiftResult(
            GiftOutcome Outcome,
            string AvatarId = "",
            string AvatarName = "",
            string AvatarArt = "",
            int Diamonds = 0,
            int DiamondBalance = 0,
            long LootChestId = 0,
            string LootChest = "",
            long WardrobeChestId = 0,
            string WardrobeChest = "",
            int Currency = 0,
            int TicketsGranted = 0);

        /// <summary>
        /// The present open right now, or null. Inside the event's live phase
        /// and the gift window - or any time a dev box forces the event live,
        /// so exercise.mjs can open it out of season.
        /// </summary>
        public static (SeasonalEventDefinition Event, SeasonalGiftDefinition Gift)? OpenGift(DateTimeOffset now)
        {
            var (current, phase) = SeasonalEventRegistry.Current(now.ToUnixTimeSeconds());
            if (current?.Gift is not { } gift || phase != SeasonalEventPhase.Live) return null;
            bool forced = SeasonalEventRegistry.ForceLive == current.Id;
            if (!forced && (now < gift.Opens || now >= gift.Closes)) return null;
            return (current, gift);
        }

        /// <summary>Whether the player has opened this present (owns one of its avatars).</summary>
        public static Task<bool> OpenedAsync(FolkIdleDbContext db, long playerId, SeasonalGiftDefinition gift)
        {
            var ids = gift.Avatars.Select(a => a.Id).ToList();
            return db.CosmeticItems.AsNoTracking().AnyAsync(c => c.PlayerId == playerId && ids.Contains(c.DefinitionId));
        }

        /// <summary>
        /// Opens the present. Diamonds, chests and tickets move in the
        /// database; the caller tells the live session (BillingSync for the
        /// diamonds) and the tick credits <see cref="GiftResult.Currency"/>.
        /// </summary>
        public static async Task<GiftResult> OpenAsync(FolkIdleDbContext db, long playerId, DateTimeOffset now, Random random)
        {
            if (OpenGift(now) is not var (ev, gift)) return new GiftResult(GiftOutcome.Closed);
            DateTime utcNow = now.UtcDateTime;

            // Read before the lock, like the login week: slow-moving, not written here.
            int region = await DailyLoginRewardEngine.ChestRegionAsync(db, playerId);

            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted);
            var player = await db.PlayerRecords
                .FromSqlRaw("SELECT * FROM \"PlayerRecords\" WHERE \"Id\" = {0} FOR UPDATE", playerId)
                .SingleOrDefaultAsync();
            if (player == null) return new GiftResult(GiftOutcome.PlayerNotFound);
            if (await OpenedAsync(db, playerId, gift))
            {
                await tx.SafeRollbackAsync();
                return new GiftResult(GiftOutcome.AlreadyOpened, DiamondBalance: player.PremiumDiamonds);
            }

            var avatar = gift.Avatars[random.Next(gift.Avatars.Count)];
            var def = CosmeticRegistry.Find(avatar.Id)!;
            db.CosmeticItems.Add(new CosmeticItem
            {
                PlayerId = playerId,
                Kind = (byte)def.Kind,
                DefinitionId = def.Id,
                Rarity = (byte)def.Rarity,
                Source = (byte)CosmeticSource.SeasonalGift,
                AcquiredAtUtc = DateTime.SpecifyKind(utcNow, DateTimeKind.Utc),
            });

            await DiamondLedger.LabelAsync(db, DiamondLedger.SeasonalGift);
            player.PremiumDiamonds += gift.Diamonds;

            int tickets = 0;
            if (gift.TicketsPerGate > 0)
            {
                var gates = await DungeonEngine.LoadAsync(db, playerId, utcNow);
                foreach (var row in gates.Values)
                {
                    for (int i = 0; i < gift.TicketsPerGate; i++)
                    {
                        if (DungeonEngine.AddBonusTicket(row)) tickets++;
                    }
                }
            }
            await db.SaveChangesAsync();

            long lootChestId = await LootChestEngine.GrantAsync(db, playerId, gift.LootChest, region, LootChestSource.SeasonalGift, utcNow);
            long wardrobeChestId = gift.WardrobeChestRarity > 0
                ? (await CosmeticEngine.InsertChestsAsync(db, playerId, new[] { gift.WardrobeChestRarity }, CosmeticSource.SeasonalGift, utcNow)).Single()
                : 0;

            await db.SaveChangesAsync();
            await tx.CommitAsync();

            if (gift.Currency > 0) Currency.Enqueue(new SeasonalGiftCurrency(playerId, ev.CurrencyStamp, gift.Currency));

            return new GiftResult(
                GiftOutcome.Ok,
                AvatarId: def.Id,
                AvatarName: def.Name,
                AvatarArt: def.Art ?? string.Empty,
                Diamonds: gift.Diamonds,
                DiamondBalance: player.PremiumDiamonds,
                LootChestId: lootChestId,
                LootChest: gift.LootChest.ToString(),
                WardrobeChestId: wardrobeChestId,
                WardrobeChest: gift.WardrobeChestRarity > 0 ? CosmeticRegistry.RarityNames[gift.WardrobeChestRarity] : string.Empty,
                Currency: gift.Currency,
                TicketsGranted: tickets);
        }
    }
}
