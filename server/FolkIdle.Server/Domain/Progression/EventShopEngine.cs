using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>Currency handed back to the live payload after a purchase did not land.</summary>
    /// <param name="EventId">The CurrencyStamp of the balance to refund into.</param>
    public readonly record struct EventShopRefund(long PlayerId, int EventId, int Amount);

    /// <summary>The event balance as the tick left it: what a checkpoint would write.</summary>
    public readonly record struct EventBalance(int Currency, int EventId, int DayKey, int EarnedToday)
    {
        public static EventBalance Of(in TickStatePayload payload)
            => new(payload.EventCurrency, payload.EventCurrencyEventId, payload.EventCurrencyDayKey, payload.EventCurrencyEarnedToday);
    }

    /// <summary>
    /// The database half of a seasonal event purchase. The tick has already
    /// taken the price off the live payload (it owns the balance); this saves
    /// what was bought, or hands the price back through <see cref="Refunds"/>.
    ///
    /// Modul: SPEND FIRST, REFUND ON FAILURE. The other order - save, then
    /// deduct - would need the database to know the balance, and the balance
    /// lives on the payload between checkpoints. Taking it on the tick means a
    /// double tap is refused by the balance itself, and every path that does
    /// not end in a saved row ends in a refund.
    ///
    /// Modul: THE PRICE IS SAVED WITH THE ITEM (2026-12-23). The item was saved
    /// here and the balance by some later checkpoint, so a restart between the
    /// two either gave the item for nothing or took the price for nothing. The
    /// purchase now writes the balance the tick left, in the item's transaction,
    /// from the player's checkpoint queue (RequestOrderedWrite): no checkpoint
    /// that already holds the spend can commit before it.
    /// </summary>
    public static class EventShopEngine
    {
        public static readonly ConcurrentQueue<EventShopRefund> Refunds = new();

        public static async Task BuyAsync(
            IDbContextFactory<FolkIdleDbContext> factory, PlayerSessionRegistry registry,
            long playerId, EventBalance after, EventShopItem item)
        {
            CommandResultCode result;
            try
            {
                await using var db = await factory.CreateDbContextAsync();
                result = await BuyCoreAsync(db, playerId, item, GameClock.UtcNow, after);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Event shop purchase failed for player {playerId} ({item.Id}): {ex.Message}");
                result = CommandResultCode.CheckpointFailed;
            }

            if (result != CommandResultCode.EventShopBought)
            {
                Refunds.Enqueue(new EventShopRefund(playerId, after.EventId, item.Price));
            }
            registry.EnqueueCommandResult(playerId, (byte)result);
        }

        /// <summary>
        /// Saves the item unless it is already owned, with the balance left after
        /// paying for it (<paramref name="after"/>; null writes no balance). The PlayerRecords row
        /// lock serialises two purchases of one account, so a double tap that
        /// the balance did not stop (enough for both) still saves one row.
        /// </summary>
        internal static async Task<CommandResultCode> BuyCoreAsync(FolkIdleDbContext db, long playerId, EventShopItem item, DateTime utcNow, EventBalance? after = null)
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted);
            await db.Database.ExecuteSqlRawAsync(
                "SELECT 1 FROM \"PlayerRecords\" WHERE \"Id\" = {0} FOR UPDATE", playerId);

            switch (item.Kind)
            {
                case EventShopKind.Avatar:
                {
                    bool owned = await db.CosmeticItems.AnyAsync(c => c.PlayerId == playerId && c.DefinitionId == item.Id);
                    if (owned)
                    {
                        await tx.SafeRollbackAsync();
                        return CommandResultCode.EventShopAlreadyOwned;
                    }
                    var def = CosmeticRegistry.Find(item.Id);
                    db.CosmeticItems.Add(new CosmeticItem
                    {
                        PlayerId = playerId,
                        Kind = (byte)CosmeticKind.Avatar,
                        DefinitionId = item.Id,
                        Rarity = (byte)(def?.Rarity ?? CosmeticRegistry.Epic),
                        Source = (byte)CosmeticSource.Event,
                        AcquiredAtUtc = DateTime.SpecifyKind(utcNow, DateTimeKind.Utc),
                        IsListed = false,
                    });
                    break;
                }
                case EventShopKind.Pet:
                {
                    // Bought, so no "a pet found you" window: the player chose it.
                    if (!await PetEngine.GrantAsync(db, playerId, item.Id, utcNow, announce: false))
                    {
                        await tx.SafeRollbackAsync();
                        return CommandResultCode.EventShopAlreadyOwned;
                    }
                    break;
                }
                case EventShopKind.Decoration:
                {
                    var kind = VillageDecorations.KindOf(item.Id);
                    if (kind?.Event == null)
                    {
                        await tx.SafeRollbackAsync();
                        return CommandResultCode.GenericValidationFailure;
                    }
                    if (!await VillageDecorations.GrantEventAsync(db, playerId, kind, new DateTimeOffset(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc)).ToUnixTimeSeconds()))
                    {
                        await tx.SafeRollbackAsync();
                        return CommandResultCode.EventShopAlreadyOwned;
                    }
                    break;
                }
                default:
                    await tx.SafeRollbackAsync();
                    return CommandResultCode.GenericValidationFailure;
            }

            if (after is { } left)
            {
                await db.PlayerRecords.Where(p => p.Id == playerId).ExecuteUpdateAsync(u => u
                    .SetProperty(p => p.EventCurrency, left.Currency)
                    .SetProperty(p => p.EventCurrencyEventId, left.EventId)
                    .SetProperty(p => p.EventCurrencyDayKey, left.DayKey)
                    .SetProperty(p => p.EventCurrencyEarnedToday, left.EarnedToday));
            }
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return CommandResultCode.EventShopBought;
        }

        /// <summary>
        /// Currency owed to a player with no live session, added to the row. Only
        /// while the row still holds that event's balance, as on the payload.
        /// </summary>
        public static async Task CreditRowAsync(IDbContextFactory<FolkIdleDbContext> factory, long playerId, int eventId, int amount)
        {
            try
            {
                await using var db = await factory.CreateDbContextAsync();
                await db.PlayerRecords.Where(p => p.Id == playerId && p.EventCurrencyEventId == eventId)
                    .ExecuteUpdateAsync(u => u.SetProperty(p => p.EventCurrency, p => p.EventCurrency + amount));
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Event currency credit failed for player {playerId} (event {eventId}, amount {amount}): {ex.Message}");
            }
        }

        /// <summary>The shop item ids this player owns, for the shop screen.</summary>
        public static async Task<HashSet<string>> OwnedAsync(FolkIdleDbContext db, long playerId, IEnumerable<string> ids)
        {
            var wanted = ids.ToList();
            var owned = await db.CosmeticItems
                .Where(c => c.PlayerId == playerId && wanted.Contains(c.DefinitionId))
                .Select(c => c.DefinitionId)
                .ToListAsync();
            var pets = await db.PlayerPets
                .Where(p => p.PlayerId == playerId && wanted.Contains(p.PetId))
                .Select(p => p.PetId)
                .ToListAsync();
            var decorations = await db.VillageDecorations
                .Where(d => d.PlayerId == playerId && wanted.Contains(d.Kind))
                .Select(d => d.Kind)
                .ToListAsync();
            return new HashSet<string>(owned.Concat(pets).Concat(decorations), StringComparer.Ordinal);
        }
    }
}
