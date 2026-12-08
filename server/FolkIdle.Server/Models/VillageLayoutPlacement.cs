namespace FolkIdle.Server.Models
{
    /// <summary>
    /// Where one building stands on the player's village map (2026-12-07).
    /// </summary>
    /// <remarks>
    /// Modul: NO ROW MEANS THE DEFAULT SPOT (VillageLayout.DefaultOf). Rows are
    /// written only when the player saves an arrangement, and then for every
    /// building at once, so a stored map is always complete. X and Y are the
    /// footprint's top-left tile on the square grid; the client draws it
    /// isometric. Purely visual - nothing in the simulation reads it.
    /// </remarks>
    public class VillageLayoutPlacement
    {
        public long PlayerId { get; set; }
        public int BuildingId { get; set; }
        public int X { get; set; }
        public int Y { get; set; }
    }
}
