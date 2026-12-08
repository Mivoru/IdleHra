namespace FolkIdle.Server.Models
{
    /// <summary>
    /// One planned village upgrade waiting for a free builder (2026-12-07).
    /// </summary>
    /// <remarks>
    /// Modul: NOTHING IS PAID WHILE IT WAITS. The materials and gold are taken
    /// when a builder starts the entry (VillageManagementEngine.ProcessBuildsAsync),
    /// so a queued entry the player cannot afford yet simply waits, and taking
    /// one out refunds nothing because nothing was charged. One entry per
    /// building (unique on PlayerId + BuildingId), and never for a building that
    /// is upgrading now - the entry means "the next level of this building".
    /// </remarks>
    public class VillageBuildQueueEntry
    {
        public long Id { get; set; }
        public long PlayerId { get; set; }
        public int BuildingId { get; set; }

        /// <summary>When it was queued, game-clock epoch seconds; also the queue order.</summary>
        public long QueuedAtEpoch { get; set; }
    }
}
