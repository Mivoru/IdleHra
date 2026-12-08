using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>
    /// Where each building stands on the village map (visual village, 2026-12-07).
    /// </summary>
    /// <remarks>
    /// Modul: THE SERVER OWNS THE LAYOUT. The map is an invisible square grid of
    /// <see cref="GridSize"/> tiles (drawn isometric by the client), and every
    /// building covers a square footprint. The player can move buildings, so
    /// the positions are game state: stored here, checked here (inside the map,
    /// no two footprints overlapping), never trusted from the client. A building
    /// with no row stands at its default spot, which is how every player who
    /// never opened the editor - and every player from before it existed - has
    /// a sensible village without a data migration.
    ///
    /// Positions are purely visual. Nothing in the simulation reads them; an
    /// adjacency bonus would make this a balance surface and is not built.
    /// </remarks>
    public static class VillageLayout
    {
        /// <summary>Tiles per side. Fixed: the map does not grow with the Town Hall (owner, 2026-12-07).</summary>
        public const int GridSize = 24;

        /// <summary>The buildings on the map, in drawing-independent order. Same set as IsValidBuildingId.</summary>
        public static readonly int[] BuildingIds =
        {
            VillageManagementEngine.TownHallBuildingId,
            VillageManagementEngine.ForgeBuildingId,
            VillageManagementEngine.InnBuildingId,
            VillageManagementEngine.BreedingGroundsBuildingId,
            VillageManagementEngine.LumberjackBuildingId,
            VillageManagementEngine.MineBuildingId,
            VillageManagementEngine.WarehouseBuildingId,
            VillageManagementEngine.CraftingWorkshopBuildingId,
            VillageManagementEngine.ShrineBuildingId,
        };

        /// <summary>Side of the square footprint, in tiles.</summary>
        public static int FootprintOf(int buildingId) => buildingId switch
        {
            VillageManagementEngine.TownHallBuildingId => 4,
            VillageManagementEngine.LumberjackBuildingId => 2,
            VillageManagementEngine.MineBuildingId => 2,
            VillageManagementEngine.ShrineBuildingId => 2,
            _ => 3,
        };

        // Modul: the default village is the Town Hall in the middle with the
        // others around it and a one-tile lane between neighbours, so a fresh
        // map already reads as a village rather than a pile. Guarded by
        // VillageLayoutTests.DefaultLayout_IsValid.
        private static readonly Dictionary<int, (int X, int Y)> Defaults = new()
        {
            [VillageManagementEngine.TownHallBuildingId] = (10, 10),
            [VillageManagementEngine.ForgeBuildingId] = (6, 10),
            [VillageManagementEngine.CraftingWorkshopBuildingId] = (15, 10),
            [VillageManagementEngine.InnBuildingId] = (10, 6),
            [VillageManagementEngine.WarehouseBuildingId] = (10, 15),
            [VillageManagementEngine.BreedingGroundsBuildingId] = (6, 6),
            [VillageManagementEngine.LumberjackBuildingId] = (15, 6),
            [VillageManagementEngine.MineBuildingId] = (15, 15),
            [VillageManagementEngine.ShrineBuildingId] = (6, 15),
        };

        public static (int X, int Y) DefaultOf(int buildingId) => Defaults[buildingId];

        public static IReadOnlyDictionary<int, (int X, int Y)> DefaultLayout() => Defaults;

        /// <summary>
        /// Null when <paramref name="layout"/> is a complete, legal map: every
        /// building exactly once, each footprint inside the grid, no overlap.
        /// Otherwise a refusal code: unknown_building, incomplete, out_of_bounds, overlap.
        /// </summary>
        public static string? Validate(IReadOnlyDictionary<int, (int X, int Y)> layout)
        {
            foreach (int id in layout.Keys)
                if (!BuildingIds.Contains(id)) return "unknown_building";
            if (BuildingIds.Any(id => !layout.ContainsKey(id))) return "incomplete";

            foreach (var (id, (x, y)) in layout)
            {
                int size = FootprintOf(id);
                if (x < 0 || y < 0 || x + size > GridSize || y + size > GridSize) return "out_of_bounds";
            }

            var ids = layout.Keys.ToArray();
            for (int i = 0; i < ids.Length; i++)
            for (int j = i + 1; j < ids.Length; j++)
                if (Overlaps(ids[i], layout[ids[i]], ids[j], layout[ids[j]])) return "overlap";
            return null;
        }

        private static bool Overlaps(int a, (int X, int Y) pa, int b, (int X, int Y) pb)
        {
            int sa = FootprintOf(a), sb = FootprintOf(b);
            return pa.X < pb.X + sb && pb.X < pa.X + sa && pa.Y < pb.Y + sb && pb.Y < pa.Y + sa;
        }

        /// <summary>The player's map: stored rows over the defaults.</summary>
        public static async Task<Dictionary<int, (int X, int Y)>> LoadAsync(FolkIdleDbContext db, long playerId)
        {
            var layout = new Dictionary<int, (int X, int Y)>(Defaults);
            var rows = await db.VillageLayout.AsNoTracking().Where(p => p.PlayerId == playerId).ToListAsync();
            foreach (var row in rows)
                if (layout.ContainsKey(row.BuildingId)) layout[row.BuildingId] = (row.X, row.Y);

            // Modul: A STORED MAP THAT NO LONGER FITS falls back whole. If a
            // footprint or the default set changes in a later release, a saved
            // layout can stop being legal; mixing it with defaults could stack
            // two buildings, so the player gets the default village back and
            // can arrange it again.
            return Validate(layout) == null ? layout : new Dictionary<int, (int X, int Y)>(Defaults);
        }

        /// <summary>
        /// Replaces the player's map with <paramref name="layout"/> if it is legal.
        /// Returns null on success or the refusal code. The whole map is sent and
        /// written at once, under a per-player lock, so two saves racing cannot
        /// interleave into an overlap.
        /// </summary>
        public static async Task<string?> SaveAsync(FolkIdleDbContext db, long playerId, IReadOnlyDictionary<int, (int X, int Y)> layout)
        {
            string? refusal = Validate(layout);
            if (refusal != null) return refusal;

            await using var tx = await db.Database.BeginTransactionAsync();
            await db.Database.ExecuteSqlRawAsync(
                "SELECT pg_advisory_xact_lock(hashtextextended('village-layout:' || {0}::text, 0))", playerId);
            var rows = await db.VillageLayout.Where(p => p.PlayerId == playerId).ToListAsync();
            foreach (var (id, (x, y)) in layout)
            {
                var row = rows.FirstOrDefault(r => r.BuildingId == id);
                if (row == null)
                {
                    db.VillageLayout.Add(new VillageLayoutPlacement { PlayerId = playerId, BuildingId = id, X = x, Y = y });
                }
                else
                {
                    row.X = x;
                    row.Y = y;
                }
            }
            // Modul: a building moved onto decorations sends them back to
            // storage rather than refusing the move: the player rearranging
            // the village should not have to clear a lawn of trees first.
            // Same transaction and lock, so a piece is never left inside a
            // building (VillageDecorations).
            await VillageDecorations.StoreCoveredAsync(db, playerId, layout);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
            return null;
        }
    }
}
