using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;

namespace FolkIdle.Server.Engine
{
    /// <summary>
    /// Re-applies the erasure journal: an account in it that exists again is
    /// erased again, and every id in it has its Redis keys cleared again.
    /// </summary>
    /// <remarks>
    /// Modul: R8 and the late-Redis-write question, owner 2026-12-10.
    ///
    /// AT START-UP, BEFORE THE GATEWAY OPENS (Program.cs). The restore
    /// procedure stops the app, restores a dump and starts the app again. The
    /// first thing the app does is this, so an account the dump brought back
    /// is gone again before anyone can sign in to it, and before cold recovery
    /// rebuilds sessions from Redis.
    ///
    /// EVERY HOUR AFTER THAT, because a Redis write can land after the
    /// erasure. Every writer of a player's Redis keys needs a live session
    /// (session state, the four buffers, world boss damage, telemetry, the
    /// dirty set) or a signed-in request (push tokens, and the session lock
    /// and login generation that every WebSocket handshake writes BEFORE it
    /// loads the player). The session is closed and its flushes are awaited
    /// before the erasure, and the refresh tokens are deleted with it, so the
    /// last way in is a JWT issued before the erasure: it lives 24 hours. A
    /// handshake with it writes lock:player:{id}:gen, which never expires, and
    /// then fails because the player is gone. The journal keeps the id for
    /// weeks, so the hourly pass removes such a key within an hour, long after
    /// the last token has expired. The same pass deletes database rows a late
    /// request wrote for an erased id (CompliancePurgeEngine.EraseLateRowsAsync).
    /// AccountErased empties the network layer's auth caches at the commit,
    /// which closes the long window; these passes cover the short one.
    /// </remarks>
    public sealed class ErasureJournalSweeper
    {
        private readonly IServiceProvider _serviceProvider;
        private readonly IConnectionMultiplexer? _redis;
        private readonly CompliancePurgeEngine _purge;
        private readonly ErasureJournal _journal;

        public static readonly TimeSpan Interval = TimeSpan.FromHours(1);

        public ErasureJournalSweeper(IServiceProvider serviceProvider, IConnectionMultiplexer? redis, CompliancePurgeEngine purge, ErasureJournal journal)
        {
            _serviceProvider = serviceProvider;
            _redis = redis;
            _purge = purge;
            _journal = journal;
        }

        public sealed record SweepResult(int Entries, int Pruned, int Reerased, int ReerasureFailed, int LateRows = 0);

        public async Task<SweepResult> RunOnceAsync(DateTimeOffset now)
        {
            int pruned = await _journal.PruneAsync(now);
            var entries = await _journal.ReadAsync();
            long[] ids = entries.Select(e => e.PlayerId).Distinct().ToArray();
            if (ids.Length == 0) return new SweepResult(0, pruned, 0, 0);

            long[] back;
            using (var scope = _serviceProvider.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                back = await db.PlayerRecords.AsNoTracking()
                    .Where(p => ids.Contains(p.Id))
                    .Select(p => p.Id)
                    .ToArrayAsync();
            }

            int reerased = 0, failed = 0, lateRows = 0;
            foreach (long id in back)
            {
                Console.WriteLine($"ERASURE JOURNAL: player {id} was erased but exists again (a restored backup?); erasing it again.");
                if (await _purge.PurgeWithRetryAsync(id)) reerased++;
                else failed++;
            }

            // Rows a late request wrote after an erasure that did commit.
            foreach (long id in ids.Except(back))
            {
                int removed = await _purge.EraseLateRowsAsync(id);
                if (removed > 0)
                {
                    lateRows += removed;
                    Console.WriteLine($"ERASURE JOURNAL: removed {removed} rows written for erased player {id} after the erasure.");
                }
            }

            if (_redis != null)
            {
                foreach (long id in ids)
                {
                    try
                    {
                        await CompliancePurgeEngine.EraseRedisAsync(_redis, id);
                    }
                    catch (Exception ex) when (ex is RedisException || ex is TimeoutException)
                    {
                        Console.WriteLine($"ERASURE JOURNAL: Redis sweep for player {id} failed ({ex.Message}); the next pass retries.");
                    }
                }
            }

            return new SweepResult(ids.Length, pruned, reerased, failed, lateRows);
        }

        /// <summary>
        /// The start-up pass. Retried a few times, because it guards the
        /// gateway; if the database is still unreachable after that, the
        /// server starts anyway (it could not serve anyone either) and the
        /// hourly pass finishes the job.
        /// </summary>
        public async Task RunAtStartupAsync()
        {
            for (int attempt = 1; attempt <= 3; attempt++)
            {
                try
                {
                    var result = await RunOnceAsync(DateTimeOffset.UtcNow);
                    Console.WriteLine($"Erasure journal: {result.Entries} entries, {result.Pruned} expired, {result.Reerased} accounts erased again, {result.ReerasureFailed} failed.");
                    return;
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"ERASURE JOURNAL: start-up pass {attempt} failed: {ex.Message}");
                    if (attempt < 3) await Task.Delay(TimeSpan.FromSeconds(5 * attempt));
                }
            }

            Console.WriteLine("ERASURE JOURNAL: the start-up pass did not complete; the hourly pass will retry. Accounts in the journal may be reachable until it does.");
        }

        public void StartHourly(CancellationToken token)
        {
            _ = Task.Run(async () =>
            {
                while (!token.IsCancellationRequested)
                {
                    try
                    {
                        await Task.Delay(Interval, token);
                        var result = await RunOnceAsync(DateTimeOffset.UtcNow);
                        if (result.Reerased > 0 || result.ReerasureFailed > 0 || result.Pruned > 0 || result.LateRows > 0)
                        {
                            Console.WriteLine($"Erasure journal: {result.Entries} entries, {result.Pruned} expired, {result.Reerased} accounts erased again, {result.ReerasureFailed} failed.");
                        }
                    }
                    catch (OperationCanceledException)
                    {
                        return;
                    }
                    catch (Exception ex)
                    {
                        Console.WriteLine($"ERASURE JOURNAL: hourly pass failed: {ex.Message}");
                    }
                }
            }, token);
        }
    }
}
