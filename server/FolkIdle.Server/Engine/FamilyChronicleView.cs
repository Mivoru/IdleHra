using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// F4: the family chronicle as one readable timeline - every birth,
    /// departure, handover and household change, newest life first.
    /// </summary>
    /// <remarks>
    /// Modul: READ ONLY, AND THE CHRONICLE IS THE ONLY SOURCE. Names, sexes
    /// and parents come from the Birth rows, never from character rows, so a
    /// member culled ten lives ago still has a name here; that is the whole
    /// reason the chronicle keeps them (F1). Nothing on this path writes.
    ///
    /// Modul: ORDER BY LIFE, THEN ID. A rebirth writes the next life's Head
    /// before it writes the Handover that ends the current one, so id order
    /// alone would put "life 2 began" under "life 1 ended". Backfilled rows
    /// have no life and sort last, as "before the chronicle began". The cursor
    /// is that same pair, so a page boundary never drops or repeats a row.
    /// </remarks>
    public static class FamilyChronicleView
    {
        public const int DefaultPageSize = 50;
        public const int MaxPageSize = 200;

        public sealed class Page
        {
            public int Life { get; set; }
            public List<Row> Rows { get; set; } = new();
            public string? NextCursor { get; set; }
            /// <summary>Every row of the account, by filter, whatever page this is.</summary>
            public Counts Counts { get; set; } = new();
        }

        public sealed class Counts
        {
            public int Births { get; set; }
            public int Departures { get; set; }
            public int Handovers { get; set; }
            public int HouseholdChanges { get; set; }
            public int Recorded { get; set; }
            public int Backfilled { get; set; }
        }

        public sealed class Row
        {
            public long Id { get; set; }
            /// <summary>"birth", "departure", "handover", "head" or "heir".</summary>
            public string Kind { get; set; } = string.Empty;
            public int? Life { get; set; }
            public long At { get; set; }
            public bool IsBackfill { get; set; }
            public string? CharacterId { get; set; }
            /// <summary>From the Birth row, so a culled member keeps its name.</summary>
            public string? Name { get; set; }
            public bool? IsFemale { get; set; }
            /// <summary>Handover: the level the life ended at. Head and heir: HouseholdReason.</summary>
            public int? Value { get; set; }

            // ---- Birth only ----
            /// <summary>ChronicleBirthOrigin.</summary>
            public int? Origin { get; set; }
            public int? RaceId { get; set; }
            public int? Generation { get; set; }
            public string? FatherName { get; set; }
            public string? MotherName { get; set; }
            /// <summary>The parent from the Inn, who has no name: its race.</summary>
            public int? NewcomerRaceId { get; set; }
            public bool? NewcomerIsFemale { get; set; }
        }

        /// <summary>The filters the screen offers. Anything else reads as "all".</summary>
        public static short[] KindsFor(string? filter) => filter switch
        {
            "births" => new[] { (short)ChronicleEventKind.Birth },
            "departures" => new[] { (short)ChronicleEventKind.Retired },
            "household" => new[] { (short)ChronicleEventKind.Handover, (short)ChronicleEventKind.HeadNamed, (short)ChronicleEventKind.HeirNamed },
            _ => new[]
            {
                (short)ChronicleEventKind.Birth, (short)ChronicleEventKind.Retired, (short)ChronicleEventKind.Handover,
                (short)ChronicleEventKind.HeadNamed, (short)ChronicleEventKind.HeirNamed,
            },
        };

        public static string KindName(short kind) => (ChronicleEventKind)kind switch
        {
            ChronicleEventKind.Birth => "birth",
            ChronicleEventKind.Retired => "departure",
            ChronicleEventKind.Handover => "handover",
            ChronicleEventKind.HeadNamed => "head",
            ChronicleEventKind.HeirNamed => "heir",
            _ => "other",
        };

        public static string CursorOf(int lifeKey, long id) => $"{lifeKey.ToString(CultureInfo.InvariantCulture)}:{id.ToString(CultureInfo.InvariantCulture)}";

        public static bool TryParseCursor(string? text, out int lifeKey, out long id)
        {
            lifeKey = 0; id = 0;
            if (string.IsNullOrEmpty(text)) return false;
            int colon = text.IndexOf(':');
            return colon > 0
                && int.TryParse(text.AsSpan(0, colon), NumberStyles.Integer, CultureInfo.InvariantCulture, out lifeKey)
                && long.TryParse(text.AsSpan(colon + 1), NumberStyles.Integer, CultureInfo.InvariantCulture, out id);
        }

        public static async Task<Page?> LoadAsync(FolkIdleDbContext db, long playerId, string? filter, string? cursor, int limit, CancellationToken ct = default)
        {
            var player = await db.PlayerRecords.AsNoTracking()
                .Where(p => p.Id == playerId)
                .Select(p => new { p.RebirthCount })
                .FirstOrDefaultAsync(ct);
            if (player == null) return null;
            limit = Math.Clamp(limit, 1, MaxPageSize);

            var kinds = KindsFor(filter);
            var query = db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId && kinds.Contains(e.Kind));
            if (TryParseCursor(cursor, out int cLife, out long cId))
                query = query.Where(e => (e.Life ?? 0) < cLife || ((e.Life ?? 0) == cLife && e.Id < cId));

            var rows = await query
                .OrderByDescending(e => e.Life ?? 0).ThenByDescending(e => e.Id)
                .Take(limit + 1)
                .ToListAsync(ct);
            bool more = rows.Count > limit;
            if (more) rows.RemoveAt(rows.Count - 1);

            // Names for the rows on this page and for the parents of its births,
            // from the Birth rows only.
            var wanted = rows.SelectMany(r => new[] { r.CharacterId, r.ParentPaternalId, r.ParentMaternalId })
                .Where(g => g.HasValue).Select(g => g!.Value).Distinct().ToList();
            short birth = (short)ChronicleEventKind.Birth;
            var identities = (await db.FamilyChronicleEvents.AsNoTracking()
                    .Where(e => e.PlayerId == playerId && e.Kind == birth && e.CharacterId != null && wanted.Contains(e.CharacterId!.Value))
                    .Select(e => new { Id = e.CharacterId!.Value, e.Name, e.IsFemale })
                    .ToListAsync(ct))
                .GroupBy(e => e.Id).ToDictionary(g => g.Key, g => g.First());

            var page = new Page { Life = FamilyChronicle.LifeOf(player.RebirthCount) };
            foreach (var e in rows)
            {
                identities.TryGetValue(e.CharacterId ?? Guid.Empty, out var self);
                var row = new Row
                {
                    Id = e.Id,
                    Kind = KindName(e.Kind),
                    Life = e.Life,
                    At = e.OccurredAtEpoch,
                    IsBackfill = e.IsBackfill,
                    CharacterId = e.CharacterId?.ToString(),
                    Name = self?.Name,
                    IsFemale = self?.IsFemale,
                    Value = e.Value,
                };
                if (e.Kind == birth)
                {
                    row.Origin = e.Origin;
                    row.RaceId = FamilyTree.RaceOf(e.GeneticVector);
                    row.Generation = e.GenerationIndex;
                    row.FatherName = e.ParentPaternalId is { } f && identities.TryGetValue(f, out var fi) ? fi.Name : null;
                    row.MotherName = e.ParentMaternalId is { } m && identities.TryGetValue(m, out var mi) ? mi.Name : null;
                    row.NewcomerRaceId = e.NewcomerRaceId;
                    row.NewcomerIsFemale = e.NewcomerIsFemale;
                }
                page.Rows.Add(row);
            }
            if (more) page.NextCursor = CursorOf(rows[^1].Life ?? 0, rows[^1].Id);

            var byKind = await db.FamilyChronicleEvents.AsNoTracking()
                .Where(e => e.PlayerId == playerId)
                .GroupBy(e => new { e.Kind, e.IsBackfill })
                .Select(g => new { g.Key.Kind, g.Key.IsBackfill, Count = g.Count() })
                .ToListAsync(ct);
            int Of(params ChronicleEventKind[] k) => byKind.Where(x => k.Contains((ChronicleEventKind)x.Kind)).Sum(x => x.Count);
            page.Counts = new Counts
            {
                Births = Of(ChronicleEventKind.Birth),
                Departures = Of(ChronicleEventKind.Retired),
                Handovers = Of(ChronicleEventKind.Handover),
                HouseholdChanges = Of(ChronicleEventKind.HeadNamed, ChronicleEventKind.HeirNamed),
                Recorded = byKind.Where(x => !x.IsBackfill).Sum(x => x.Count),
                Backfilled = byKind.Where(x => x.IsBackfill).Sum(x => x.Count),
            };
            return page;
        }
    }
}
