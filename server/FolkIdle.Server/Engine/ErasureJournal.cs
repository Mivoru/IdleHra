using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// The list of accounts erased in the last few weeks: player id and time,
    /// nothing else, in a file that is not part of any database backup.
    /// </summary>
    /// <remarks>
    /// Modul: R8, owner decision 2026-12-10. A DATABASE ERASURE IS NOT FINAL
    /// WHILE A BACKUP STILL HOLDS THE ACCOUNT. The box keeps 7 nightly dumps
    /// and the owner's PC 30 (backup-db.sh, pull-backups.ps1), so restoring
    /// one would bring back every account erased since it was taken - its
    /// characters, its mail, its login. The journal is what a restore cannot
    /// roll back:
    ///   - It lives in a file, outside Postgres, so a restored dump cannot
    ///     overwrite it with an older version.
    ///   - It is written BEFORE the erasure starts (write-ahead). An erasure
    ///     that fails half way is still on the list, and the next sweep
    ///     finishes it.
    ///   - ErasureJournalSweeper re-applies every entry when the server
    ///     starts, before the gateway opens - so a server started on a
    ///     restored database erases those accounts again before anyone can
    ///     sign in - and every hour after that, which also removes Redis keys
    ///     a late write recreated.
    ///   - An entry is dropped after RetentionDays, once every backup that
    ///     could still contain the account has rotated out.
    /// The player id is the only data in it: no email, name or address. It
    /// is opaque without the database that no longer has the row.
    /// </remarks>
    public sealed class ErasureJournal
    {
        /// <summary>
        /// The PC keeps 30 daily dumps; ten more days cover a late pull, a
        /// dump copied for a restore drill, and the clock on either side.
        /// </summary>
        public const int DefaultRetentionDays = 40;

        public const string PathVariable = "FOLKIDLE_ERASURE_JOURNAL";
        public const string RetentionVariable = "FOLKIDLE_ERASURE_JOURNAL_DAYS";

        private readonly SemaphoreSlim _gate = new(1, 1);

        public ErasureJournal(string path, int retentionDays = DefaultRetentionDays)
        {
            if (string.IsNullOrWhiteSpace(path)) throw new ArgumentException("A journal needs a path.", nameof(path));
            if (retentionDays < 1) throw new ArgumentOutOfRangeException(nameof(retentionDays));
            FilePath = path;
            RetentionDays = retentionDays;
        }

        public string FilePath { get; }

        public int RetentionDays { get; }

        /// <summary>
        /// The journal named by <see cref="PathVariable"/>, checked to be writable.
        /// Outside production, an unset variable puts the file beside the
        /// server, which is fine for development and wrong in a container: it
        /// would vanish with the next image. Said loudly.
        /// </summary>
        /// <remarks>
        /// Modul: owner review 2026-12-10 - the journal must be on lasting
        /// storage, outside the image and outside the database it protects.
        /// A journal that silently fell back to a file inside the container
        /// would be lost at the next image rebuild, and every erasure of the
        /// last 40 days with it. So in production a missing variable, or a
        /// path that cannot be written, STOPS THE START rather than warning:
        /// the deploy shows it at once, where a warning in a log would not be
        /// read until a restore had already brought an account back.
        /// Compose sets the variable and mounts the directory.
        /// </remarks>
        public static ErasureJournal FromEnvironment(bool isProduction = false) =>
            FromSettings(Environment.GetEnvironmentVariable(PathVariable), Environment.GetEnvironmentVariable(RetentionVariable), isProduction);

        /// <summary>
        /// <see cref="FromEnvironment"/> with the two settings passed in, so
        /// a test can check the rule without changing the process's
        /// environment under other tests running in parallel.
        /// </summary>
        public static ErasureJournal FromSettings(string? path, string? retentionDays, bool isProduction)
        {
            if (string.IsNullOrWhiteSpace(path))
            {
                if (isProduction)
                {
                    throw new InvalidOperationException($"{PathVariable} must be set when DOTNET_ENVIRONMENT is Production: the erasure journal has to live on a mounted volume outside the database backups.");
                }

                path = "erasure-journal.log";
                Console.WriteLine($"ERASURE JOURNAL: {PathVariable} is not set; using {Path.GetFullPath(path)}. In production it must point at a mounted volume outside the database backups.");
            }

            int days = DefaultRetentionDays;
            if (int.TryParse(retentionDays, NumberStyles.Integer, CultureInfo.InvariantCulture, out int parsed) && parsed > 0)
            {
                days = parsed;
            }

            var journal = new ErasureJournal(path, days);
            try
            {
                journal.EnsureWritable();
            }
            catch (Exception ex) when (isProduction && ex is IOException or UnauthorizedAccessException)
            {
                throw new InvalidOperationException($"The erasure journal at {path} cannot be written ({ex.Message}). Check the volume mount.", ex);
            }

            return journal;
        }

        /// <summary>
        /// Creates the directory and opens the file for appending, writing
        /// nothing, so a read-only or missing mount fails at start.
        /// </summary>
        internal void EnsureWritable()
        {
            string? directory = Path.GetDirectoryName(Path.GetFullPath(FilePath));
            if (!string.IsNullOrEmpty(directory))
            {
                Directory.CreateDirectory(directory);
            }

            using var probe = new FileStream(FilePath, FileMode.Append, FileAccess.Write, FileShare.ReadWrite);
        }

        /// <summary>Appends one entry and waits until it is on disk.</summary>
        public async Task RecordAsync(long playerId, DateTimeOffset erasedAt)
        {
            string line = playerId.ToString(CultureInfo.InvariantCulture) + " " + erasedAt.UtcDateTime.ToString("O", CultureInfo.InvariantCulture) + "\n";
            byte[] bytes = Encoding.UTF8.GetBytes(line);

            await _gate.WaitAsync();
            try
            {
                string? directory = Path.GetDirectoryName(Path.GetFullPath(FilePath));
                if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);

                await using var stream = new FileStream(FilePath, FileMode.Append, FileAccess.Write, FileShare.Read, 4096, FileOptions.WriteThrough);
                await stream.WriteAsync(bytes);
                await stream.FlushAsync();
            }
            finally
            {
                _gate.Release();
            }
        }

        /// <summary>Every readable entry. A damaged line is skipped and reported, never fatal.</summary>
        public async Task<IReadOnlyList<(long PlayerId, DateTimeOffset ErasedAt)>> ReadAsync()
        {
            await _gate.WaitAsync();
            try
            {
                return await ReadLockedAsync();
            }
            finally
            {
                _gate.Release();
            }
        }

        /// <summary>
        /// Drops entries older than the retention. Rewritten through a
        /// temporary file and a rename, so a crash leaves the old journal or
        /// the new one, never half of either.
        /// </summary>
        public async Task<int> PruneAsync(DateTimeOffset now)
        {
            await _gate.WaitAsync();
            try
            {
                var entries = await ReadLockedAsync();
                DateTimeOffset cutoff = now.AddDays(-RetentionDays);
                var keep = entries.Where(e => e.ErasedAt >= cutoff).ToList();
                int dropped = entries.Count - keep.Count;
                if (dropped == 0) return 0;

                string temp = FilePath + ".tmp";
                var text = new StringBuilder();
                foreach (var entry in keep)
                {
                    text.Append(entry.PlayerId.ToString(CultureInfo.InvariantCulture)).Append(' ')
                        .Append(entry.ErasedAt.UtcDateTime.ToString("O", CultureInfo.InvariantCulture)).Append('\n');
                }

                await File.WriteAllTextAsync(temp, text.ToString(), new UTF8Encoding(false));
                File.Move(temp, FilePath, overwrite: true);
                return dropped;
            }
            finally
            {
                _gate.Release();
            }
        }

        private async Task<IReadOnlyList<(long PlayerId, DateTimeOffset ErasedAt)>> ReadLockedAsync()
        {
            var result = new List<(long, DateTimeOffset)>();
            if (!File.Exists(FilePath)) return result;

            string[] lines = await File.ReadAllLinesAsync(FilePath);
            foreach (string raw in lines)
            {
                string line = raw.Trim();
                if (line.Length == 0) continue;

                string[] parts = line.Split(' ', 2);
                if (parts.Length == 2
                    && long.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out long id)
                    && id > 0
                    && DateTimeOffset.TryParse(parts[1], CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var at))
                {
                    result.Add((id, at));
                }
                else
                {
                    Console.WriteLine($"ERASURE JOURNAL: skipped a line it cannot read in {FilePath}.");
                }
            }

            return result;
        }
    }
}
