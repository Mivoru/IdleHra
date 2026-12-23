using System;
using System.Collections.Generic;
using FolkIdle.Server.Engine;

namespace FolkIdle.Server.Domain.Shared
{
    /// <summary>
    /// The database moved this player's gold or diamonds. The amounts are what a
    /// reward paid (or, for gold, what a fee took); zero asks for a re-read only.
    /// </summary>
    /// <remarks>
    /// Post it AFTER the commit. The amounts are never added to the balance: the
    /// balance is read back from the row. They are what the header shows as "+1 250".
    /// </remarks>
    public struct WalletSyncNotification
    {
        public long PlayerId;
        public long GoldChange;
        public int DiamondsGained;
    }

    /// <summary>
    /// One read of a player's rows, and how much of the session's own earnings it
    /// already contains (the marks on TickStatePayload: GoldHandedToRedis and co).
    /// </summary>
    public struct WalletRead
    {
        public long PlayerId;
        public long OwnerSessionId;
        public long Sequence;
        /// <summary>False when the rows, or Redis's buffer, could not be read.</summary>
        public bool Exact;
        public long Gold;
        public long GoldHandedToRedis;
        public long GoldHandedToWriter;
        public int Diamonds;
        public long DiamondsHandedToWriter;
        public long GoldChange;
        public int DiamondsGained;
    }

    /// <summary>
    /// Brings the live balance level with the database, and the header with it,
    /// within two or three ticks of any reward.
    /// </summary>
    /// <remarks>
    /// Modul: ONE ANSWER TO "THE GOLD TOOK AGES" (owner, 2026-12-23). A reward's gold
    /// goes into the row from off the tick, and every source told the live session
    /// in its own way: a full reload, an amount to add, or nothing at all - an opened
    /// chest and a single sale stayed invisible until something unrelated reloaded
    /// the player. Now each posts a WalletSyncNotification. The read runs in the
    /// player's checkpoint queue, so no checkpoint of theirs is half done beside it,
    /// and the next tick sends the snapshot at once instead of at the full second.
    ///
    /// Modul: THE BALANCE IS SET, NEVER ADDED TO. Adding a reward's amount is right
    /// only if no reload read the row in between; two paths racing showed it twice.
    /// Reading the row is right whenever it lands.
    /// </remarks>
    internal static class WalletTickCoordinator
    {
        internal static void RequestReads(
            PlayerSessionRegistry registry,
            Dictionary<long, TickStatePayload> activePlayers,
            StateCheckpointManager checkpointManager)
        {
            int budget = registry.WalletSyncQueue.Count;
            for (int i = 0; i < budget && registry.WalletSyncQueue.TryDequeue(out var sync); i++)
            {
                ref var payload = ref System.Runtime.InteropServices.CollectionsMarshal.GetValueRefOrNullRef(activePlayers, sync.PlayerId);
                // Offline: the row is right, and the next login reads it.
                if (System.Runtime.CompilerServices.Unsafe.IsNullRef(ref payload)) continue;
                checkpointManager.RequestWalletRead(ref payload, in sync, registry.WalletReadQueue);
            }
        }

        /// <summary>True when somebody's snapshot should go out this tick.</summary>
        internal static bool ApplyReads(PlayerSessionRegistry registry, Dictionary<long, TickStatePayload> activePlayers)
        {
            bool any = false;
            int budget = registry.WalletReadQueue.Count;
            for (int i = 0; i < budget && registry.WalletReadQueue.TryDequeue(out var read); i++)
            {
                ref var payload = ref System.Runtime.InteropServices.CollectionsMarshal.GetValueRefOrNullRef(activePlayers, read.PlayerId);
                if (System.Runtime.CompilerServices.Unsafe.IsNullRef(ref payload)) continue;
                any |= Apply(ref payload, in read);
            }
            return any;
        }

        internal static bool Apply(ref TickStatePayload payload, in WalletRead read)
        {
            // Another connection's marks mean nothing here, and a rebirth's reset
            // is about to zero what this read.
            if (payload.OwnerSessionId != read.OwnerSessionId || payload.RebirthPending) return false;

            payload.WalletGainGold += Math.Max(0L, read.GoldChange);
            payload.WalletGainDiamonds += Math.Max(0, read.DiamondsGained);

            if (!read.Exact)
            {
                // GoldLedger: display only - whoever posted the change recorded it.
                payload.AddGold(Math.Max(-payload.CurrentGold, read.GoldChange));
            }
            else if (read.Sequence > payload.WalletReadSequence)
            {
                payload.WalletReadSequence = read.Sequence;
                long gold = read.Gold + payload.RedisPendingGoldDelta
                    + NotInTheRow(in payload, read.GoldHandedToRedis, read.GoldHandedToWriter);
                // GoldLedger: display only - the row, plus coins tallied where they were earned.
                payload.AddGold(Math.Max(0L, gold) - payload.CurrentGold);

                long diamonds = read.Diamonds + payload.PendingDiamondDelta + (payload.DiamondsHandedToWriter - read.DiamondsHandedToWriter);
                payload.SetPremiumCurrency((int)Math.Clamp(diamonds, 0L, int.MaxValue));
            }

            payload.IsDirty = true;
            payload.WalletBroadcastDue = true;
            return true;
        }

        /// <summary>
        /// Gold that left the payload after the marks a row was read at: in Redis,
        /// or on a checkpoint, and so in no balance yet.
        /// </summary>
        internal static long NotInTheRow(in TickStatePayload live, long handedToRedis, long handedToWriter)
            // Never negative for Redis: a buffer left by an earlier session may count higher.
            => Math.Max(0L, live.GoldHandedToRedis - handedToRedis) + (live.GoldHandedToWriter - handedToWriter);
    }
}
