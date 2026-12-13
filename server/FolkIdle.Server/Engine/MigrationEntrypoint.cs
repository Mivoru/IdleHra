using System;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// The `--migrate` entrypoint: checks the start prerequisites, then
    /// applies every pending migration and the data back-fills that ride on it.
    /// </summary>
    /// <remarks>
    /// Modul: owner review 2026-12-13 - A MISSING PREREQUISITE MUST NOT LEAVE A
    /// HALF-DONE DEPLOY. The container runs `--migrate && exec server`. Until
    /// now only the server checked the erasure journal, so the image test of
    /// 2026-12-13 showed a production start without FOLKIDLE_ERASURE_JOURNAL
    /// migrating the database first and refusing to serve after: a new schema
    /// under a server that would not run. The journal check now runs here,
    /// before the first statement reaches the database, with the same rule the
    /// server applies (ErasureJournal.FromSettings). The server keeps its own
    /// check too: a start without `--migrate` must not skip it.
    /// </remarks>
    public static class MigrationEntrypoint
    {
        public static async Task RunAsync(string? connectionString, string? journalPath, string? journalRetentionDays, bool isProduction)
        {
            if (string.IsNullOrEmpty(connectionString))
            {
                throw new InvalidOperationException("FOLKIDLE_DB_CONN must be set to run --migrate.");
            }

            // Throws before any connection is opened. Creates the journal file
            // (empty) when it does not exist yet, exactly as the server would.
            ErasureJournal.FromSettings(journalPath, journalRetentionDays, isProduction);

            var options = new DbContextOptionsBuilder<FolkIdleDbContext>()
                .UseNpgsql(connectionString)
                .Options;
            await using var context = new FolkIdleDbContext(options);
            await context.Database.MigrateAsync();
            await CharacterNameBackfill.RunAsync(context);
            await CharacterAgeBackfill.RunAsync(context);
        }
    }
}
