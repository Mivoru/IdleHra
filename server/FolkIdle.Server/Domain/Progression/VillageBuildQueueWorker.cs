using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FolkIdle.Server.Domain.Progression
{
    /// <summary>
    /// Finishes matured village upgrades and starts queued ones for every
    /// player, online or not (2026-12-07).
    /// </summary>
    /// <remarks>
    /// Modul: THE QUEUE HAS TO RUN WHILE NOBODY IS LOOKING. Before the queue,
    /// a matured upgrade was finished only when its player next acted or logged
    /// in, which was harmless because nothing waited behind it. A queue entry
    /// does, so a builder must be freed and handed on without the player. The
    /// worker only finds the players with something to do; the timing is exact
    /// regardless of its period, because ProcessBuildsAsync starts each queued
    /// upgrade at the moment the builder was freed. Off with the queue: without
    /// one there is nothing to start, and the old lazy completion stays.
    /// </remarks>
    public sealed class VillageBuildQueueWorker
    {
        public const int CyclePeriodMs = 5000;
        private const int PlayersPerCycle = 500;

        private readonly IServiceProvider _serviceProvider;
        private readonly VillageManagementEngine _village;
        private CancellationTokenSource? _cts;

        public VillageBuildQueueWorker(IServiceProvider serviceProvider, VillageManagementEngine village)
        {
            _serviceProvider = serviceProvider;
            _village = village;
        }

        public void StartCron()
        {
            _cts = new CancellationTokenSource();
            Task.Run(() => ExecuteAsync(_cts.Token));
            Console.WriteLine($"Village build queue worker started ({VillageBuilders.Describe()}).");
        }

        public void StopCron() => _cts?.Cancel();

        private async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(CyclePeriodMs, stoppingToken);
                    await RunCycleAsync();
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"Village build queue worker cycle failed: {ex.Message}");
                }
            }
        }

        /// <summary>One cycle: every player with a matured upgrade or a queue entry gets one locked pass.</summary>
        public async Task RunCycleAsync()
        {
            if (!VillageBuilders.QueueEnabled) return;

            long now = GameClock.UtcNowOffset.ToUnixTimeSeconds();
            System.Collections.Generic.List<long> players;
            using (var scope = _serviceProvider.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var matured = db.VillageInfrastructures
                    .Where(v => v.UpgradeTargetLevel > 0 && v.UpgradeCompletesAtEpoch <= now)
                    .Select(v => v.PlayerId);
                var queued = db.VillageBuildQueue.Select(q => q.PlayerId);
                players = await matured.Union(queued).Distinct().OrderBy(id => id).Take(PlayersPerCycle).ToListAsync();
            }

            foreach (long playerId in players)
            {
                try
                {
                    await _village.RunBuildPassAsync(playerId);
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"Village build pass failed for {playerId}: {ex.Message}");
                }
            }
        }
    }
}
