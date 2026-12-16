using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// What one login's away window did, for the return card's extra lines
    /// (masterplan P1-3): the time lost past the cap, who came of age, and
    /// the best piece the away kills dropped.
    /// </summary>
    /// <remarks>
    /// Modul: IN MEMORY, AND REST, NOT THE PACKET. The summary's gold and XP
    /// ride StateUpdatePacket because they existed first; these are one-off
    /// facts about one login, and the packet's own rule moves low-frequency
    /// data to REST (see the struct's trailing comment). The best drop also
    /// cannot be on the packet at all: the away kills are rolled by the loot
    /// worker AFTER the summary is built (OfflineSimulationEngine enqueues
    /// them), so it arrives here a moment later, from
    /// CombatLootEngine, and the card reads it when it opens.
    ///
    /// A server restart forgets an entry. The card then shows its old lines
    /// only, which is what it showed before P1-3 - a decoration lost, not a
    /// reward. Nothing here is ever paid out.
    /// </remarks>
    public static class ReturnReport
    {
        public sealed record AgedUp(int Slot, Guid CharacterId, int FromPhase, int ToPhase);

        public sealed class Entry
        {
            public long LogoutUnix { get; init; }
            public long LoginUnix { get; init; }
            /// <summary>The real absence, before the cap took its share.</summary>
            public long AwaySeconds { get; init; }
            public long CapSeconds { get; init; }
            // Modul: the offline simulation appends to this list on the login
            // thread while the client's GET /api/v1/offline/return may already
            // be reading it on an HTTP thread (the card asks 1.2 s after the
            // shell opens). Enumerating a List<T> that another thread appends
            // to throws, so every read and write of the list and of the best
            // find goes through the entry's own lock.
            private readonly List<AgedUp> _agedUp = new();
            private int _bestTier;
            private string _bestBaseItemId = string.Empty;

            public int BestTier { get { lock (this) return _bestTier; } }
            public string BestBaseItemId { get { lock (this) return _bestBaseItemId; } }

            internal void NoteAgedUp(AgedUp aged)
            {
                lock (this) _agedUp.Add(aged);
            }

            /// <summary>A copy, taken under the lock, safe to enumerate anywhere.</summary>
            public IReadOnlyList<AgedUp> AgedUpSnapshot()
            {
                lock (this) return _agedUp.ToArray();
            }

            /// <summary>The best find as one consistent pair.</summary>
            public (int Tier, string BaseItemId) Best()
            {
                lock (this) return (_bestTier, _bestBaseItemId);
            }

            public long LostSeconds => Math.Max(0L, AwaySeconds - CapSeconds);

            internal void NoteDrop(int tier, string baseItemId)
            {
                lock (this)
                {
                    if (tier <= _bestTier) return;
                    _bestTier = tier;
                    _bestBaseItemId = baseItemId;
                }
            }
        }

        private static readonly ConcurrentDictionary<long, Entry> Entries = new();

        /// <summary>A new away window replaces the last one: the card is about this return.</summary>
        public static Entry Begin(long playerId, long logoutUnix, long loginUnix, long awaySeconds, long capSeconds)
        {
            var entry = new Entry
            {
                LogoutUnix = logoutUnix,
                LoginUnix = loginUnix,
                AwaySeconds = awaySeconds,
                CapSeconds = capSeconds,
            };
            Entries[playerId] = entry;
            return entry;
        }

        /// <summary>
        /// The loot worker's report of a committed away drop. Ignored when this
        /// player has no window (a restart, or a test that never logged in).
        /// </summary>
        public static void NoteOfflineDrop(long playerId, int tier, string baseItemId)
        {
            if (tier <= 0 || string.IsNullOrEmpty(baseItemId)) return;
            if (Entries.TryGetValue(playerId, out var entry)) entry.NoteDrop(tier, baseItemId);
        }

        public static Entry? Get(long playerId) => Entries.TryGetValue(playerId, out var entry) ? entry : null;

        public sealed class View
        {
            /// <summary>False when the server has no away window for this player (a restart, a first login).</summary>
            public bool Available { get; set; }
            public long AwaySeconds { get; set; }
            public long CapSeconds { get; set; }
            public long LostSeconds { get; set; }
            public int BestTier { get; set; }
            public string BestBaseItemId { get; set; } = string.Empty;
            public List<NamedEvent> AgedUp { get; set; } = new();
            public List<NamedEvent> ExpeditionsReturned { get; set; } = new();
        }

        /// <summary>One line of household news: who, and the phase they reached or the region they came back from.</summary>
        public sealed class NamedEvent
        {
            public string Name { get; set; } = string.Empty;
            public int Phase { get; set; }
            public int Region { get; set; }
        }

        /// <summary>
        /// GET /api/v1/offline/return. Names are read now, not at login, so a
        /// rename shows; the expeditions are the rows whose return fell inside
        /// the window - a claim deletes the row, and nothing can be claimed
        /// while the player is away.
        /// </summary>
        public static async Task<View> BuildViewAsync(FolkIdleDbContext db, long playerId)
        {
            Entry? entry = Get(playerId);
            if (entry == null) return new View { Available = false };

            var best = entry.Best();
            var agedUp = entry.AgedUpSnapshot();
            var view = new View
            {
                Available = true,
                AwaySeconds = entry.AwaySeconds,
                CapSeconds = entry.CapSeconds,
                LostSeconds = entry.LostSeconds,
                BestTier = best.Tier,
                BestBaseItemId = best.BaseItemId,
            };

            var returned = await db.Expeditions.AsNoTracking()
                .Where(e => e.PlayerId == playerId && e.ReturnsAtEpoch > entry.LogoutUnix && e.ReturnsAtEpoch <= entry.LoginUnix)
                .OrderBy(e => e.ReturnsAtEpoch)
                .Select(e => new { e.CharacterId, e.Region })
                .ToListAsync();

            var ids = agedUp.Select(a => a.CharacterId).Concat(returned.Select(r => r.CharacterId)).Distinct().ToList();
            var names = ids.Count == 0
                ? new Dictionary<Guid, string>()
                : await db.CharacterRecords.AsNoTracking()
                    .Where(c => c.PlayerId == playerId && ids.Contains(c.Id))
                    .ToDictionaryAsync(c => c.Id, c => c.Name);

            foreach (var aged in agedUp)
                view.AgedUp.Add(new NamedEvent { Name = names.GetValueOrDefault(aged.CharacterId, string.Empty), Phase = aged.ToPhase });
            foreach (var trip in returned)
                view.ExpeditionsReturned.Add(new NamedEvent { Name = names.GetValueOrDefault(trip.CharacterId, string.Empty), Region = trip.Region });

            return view;
        }

        internal static void ClearForTests() => Entries.Clear();
    }
}
