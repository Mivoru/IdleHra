namespace FolkIdle.Server.Models
{
    /// <summary>
    /// One decoration a player owns (village customisation, 2026-12-08).
    /// </summary>
    /// <remarks>
    /// Modul: ONE ROW PER PIECE, PLACED OR STORED (owner, 2026-12-08). A piece
    /// with X and Y null is in storage; with them set it stands on the map with
    /// its top-left tile there. The per-kind limit is the number of rows of
    /// that kind, so there is no separate stock count that could disagree with
    /// the pieces. Purely visual - nothing in the simulation reads it.
    /// </remarks>
    public class VillageDecoration
    {
        public long Id { get; set; }
        public long PlayerId { get; set; }
        /// <summary>VillageDecorations.Catalog id, e.g. "birch".</summary>
        public string Kind { get; set; } = "";
        public int? X { get; set; }
        public int? Y { get; set; }
        /// <summary>Quarter turns, 0-3. The client mirrors a painted piece for odd values.</summary>
        public short Rotation { get; set; }
        public long BoughtAtEpoch { get; set; }
    }
}
