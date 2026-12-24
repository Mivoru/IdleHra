using System;
using System.Collections.Generic;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Network;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>
    /// The tick's half of the seasonal event shop: the BuyEventShopItem
    /// command takes the price off the live balance and hands the save to
    /// EventShopEngine; refunds come back through <see cref="DrainRefunds"/>.
    ///
    /// Modul: EVERY REFUSAL IS ANSWERED, NONE DISCONNECTS. A stale screen (the
    /// event rolled over, the item moved) is a state race, not a tampered
    /// client - server/CLAUDE.md.
    /// </summary>
    internal static class EventShopTickCoordinator
    {
        internal static void HandleBuy(
            ref TickStatePayload currentPayload,
            ref ClientCommandPacket cmd,
            in CommandCoordinatorContext ctx)
        {
            long pId = currentPayload.PlayerId;
            long now = GameClock.UtcNowOffset.ToUnixTimeSeconds();
            var (current, phase) = SeasonalEventRegistry.Current(now);

            if (current == null || phase == SeasonalEventPhase.None)
            {
                ctx.PlayerRegistry.EnqueueCommandResult(pId, (byte)CommandResultCode.EventShopClosed);
                return;
            }
            if (cmd.SecondaryId != current.Id || cmd.TargetId < 0 || cmd.TargetId >= current.Shop.Count)
            {
                ctx.PlayerRegistry.EnqueueCommandResult(pId, (byte)CommandResultCode.GenericValidationFailure);
                return;
            }

            var item = current.Shop[(int)cmd.TargetId];
            if (!SeasonalEventEarning.TrySpend(ref currentPayload, item.Price, now))
            {
                ctx.PlayerRegistry.EnqueueCommandResult(pId, (byte)CommandResultCode.EventShopInsufficient);
                return;
            }

            // In the checkpoint queue, not beside it: see EventShopEngine.
            var after = EventBalance.Of(in currentPayload);
            var factory = ctx.ContextFactory;
            var registry = ctx.PlayerRegistry;
            if (!ctx.CheckpointManager.RequestOrderedWrite(pId, () => EventShopEngine.BuyAsync(factory, registry, pId, after, item)))
            {
                // The server is stopping and nothing was saved.
                SeasonalEventEarning.Refund(ref currentPayload, after.EventId, item.Price);
                registry.EnqueueCommandResult(pId, (byte)CommandResultCode.CheckpointFailed);
            }
        }

        /// <summary>Hands rare pets found this tick to PetEngine, off the tick.</summary>
        internal static void DrainPetDrops(
            PlayerSessionRegistry registry,
            Action<string, long, Func<System.Threading.Tasks.Task>> safeDispatch,
            Microsoft.EntityFrameworkCore.IDbContextFactory<FolkIdle.Server.Models.FolkIdleDbContext> contextFactory)
        {
            while (PetEngine.Drops.TryDequeue(out var note))
            {
                var captured = note;
                safeDispatch("Pets.Drop", captured.PlayerId, () => PetEngine.SaveDropAsync(contextFactory, registry, captured));
            }
        }

        /// <summary>
        /// Refunds and a present's embers (SeasonalGiftEngine) go to the live
        /// payload, which owns the balance.
        /// </summary>
        /// <remarks>
        /// Modul: A PLAYER WHO HAS LEFT IS PAID ON THE ROW (2026-12-23); both used
        /// to be dropped. The credit queues behind the logout's own checkpoint, so
        /// that one cannot overwrite it, and the next login waits for the queue. A
        /// player who is signing in right now may have read the row already, so
        /// theirs waits here for the payload - except at shutdown, the last chance.
        /// </remarks>
        internal static void DrainRefunds(
            Dictionary<long, TickStatePayload> activePlayers,
            PlayerSessionRegistry registry,
            StateCheckpointManager checkpoints,
            Microsoft.EntityFrameworkCore.IDbContextFactory<FolkIdle.Server.Models.FolkIdleDbContext> contextFactory,
            bool shuttingDown = false)
        {
            for (int i = EventShopEngine.Refunds.Count; i > 0 && EventShopEngine.Refunds.TryDequeue(out var refund); i--)
            {
                if (!TryCredit(refund.PlayerId, refund.EventId, refund.Amount)) EventShopEngine.Refunds.Enqueue(refund);
            }
            for (int i = SeasonalGiftEngine.Currency.Count; i > 0 && SeasonalGiftEngine.Currency.TryDequeue(out var gift); i--)
            {
                if (!TryCredit(gift.PlayerId, gift.CurrencyStamp, gift.Amount)) SeasonalGiftEngine.Currency.Enqueue(gift);
            }

            bool TryCredit(long playerId, int currencyStamp, int amount)
            {
                ref var payload = ref System.Runtime.InteropServices.CollectionsMarshal.GetValueRefOrNullRef(activePlayers, playerId);
                if (!System.Runtime.CompilerServices.Unsafe.IsNullRef(ref payload))
                {
                    // Normalised first so a balance that has never been stamped
                    // (a session older than a dev-forced event) takes the grant.
                    SeasonalEventEarning.Normalise(ref payload, GameClock.UtcNowOffset.ToUnixTimeSeconds());
                    SeasonalEventEarning.Refund(ref payload, currencyStamp, amount);
                    return true;
                }
                if (!shuttingDown && registry.IsPlayerOnline(playerId)) return false;
                if (!checkpoints.RequestOrderedWrite(playerId, () => EventShopEngine.CreditRowAsync(contextFactory, playerId, currencyStamp, amount)))
                {
                    // The queue is drained and closed, so nothing can overtake this.
                    EventShopEngine.CreditRowAsync(contextFactory, playerId, currencyStamp, amount).GetAwaiter().GetResult();
                }
                return true;
            }
        }
    }
}
