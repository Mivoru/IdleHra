using System;
using System.Linq;
using System.Net;
using System.Text.Json;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FolkIdle.Server.Network
{
    // Builders and the build queue (2026-12-07). The upgrades running now and
    // the queue live here rather than on /api/v1/village/quote: the quote
    // prices the next level of every building, this says what the builders are
    // doing - two answers that change for different reasons. Nothing here rides
    // the 10 Hz snapshot; the screen asks again when an infrastructure
    // notification lands.
    public partial class NetworkBroadcastSystem
    {
        private async Task<bool> TryHandleVillageBuildsAsync(HttpListenerContext context, string requestPath)
        {
            if (requestPath != "/api/v1/village/builds" && requestPath != "/api/v1/village/queue" && requestPath != "/api/v1/village/queue/remove") return false;
            string method = context.Request.HttpMethod;
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return true; }

                if (requestPath == "/api/v1/village/builds" && method == "GET")
                {
                    using var scope = _serviceProvider.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                    await WriteJsonAsync(context, await VillageBuildsViewAsync(db, playerId));
                    return true;
                }

                if (method != "POST") { context.Response.StatusCode = 405; return true; }

                int buildingId;
                try
                {
                    string body = await ReadBodyAsync(context);
                    using var parsed = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
                    buildingId = IntOf(parsed.RootElement, "BuildingId");
                }
                catch (JsonException) { context.Response.StatusCode = 400; return true; }

                var engine = new VillageManagementEngine(_serviceProvider, _playerSessionRegistry!);
                string? refusal = null;
                if (requestPath == "/api/v1/village/queue")
                {
                    // Queued and, when a builder is free and it is affordable,
                    // started in the same locked pass.
                    await engine.RunBuildPassAsync(playerId, async (db, now) =>
                    {
                        refusal = await VillageManagementEngine.EnqueueAsync(db, playerId, buildingId, now);
                    });
                }
                else
                {
                    await engine.RunBuildPassAsync(playerId, async (db, now) =>
                    {
                        var entries = await db.VillageBuildQueue.Where(q => q.PlayerId == playerId && q.BuildingId == buildingId).ToListAsync();
                        if (entries.Count == 0) { refusal = "not_queued"; return; }
                        db.VillageBuildQueue.RemoveRange(entries);
                        await db.SaveChangesAsync();
                        VillageManagementEngine.LogBuild("unqueued", playerId, buildingId, 0, now, now, "-", entries[0].QueuedAtEpoch);
                    });
                }

                using (var scope = _serviceProvider.CreateScope())
                {
                    var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                    // 200 either way: a refusal is an answer the screen shows, not a failed request.
                    await WriteJsonAsync(context, new { Refusal = refusal, Builds = await VillageBuildsViewAsync(db, playerId) });
                }
                return true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Village builds error: {ex}");
                context.Response.StatusCode = 500;
                return true;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private static async Task<object> VillageBuildsViewAsync(FolkIdleDbContext db, long playerId)
        {
            long now = GameClock.UtcNowOffset.ToUnixTimeSeconds();
            var rows = await db.VillageInfrastructures.AsNoTracking()
                .Where(v => v.PlayerId == playerId)
                .Select(v => new { v.BuildingId, v.CurrentLevel, v.UpgradeTargetLevel, v.UpgradeCompletesAtEpoch })
                .ToListAsync();
            var queue = await db.VillageBuildQueue.AsNoTracking()
                .Where(q => q.PlayerId == playerId)
                .OrderBy(q => q.QueuedAtEpoch).ThenBy(q => q.Id)
                .Select(q => new { q.BuildingId, q.QueuedAtEpoch })
                .ToListAsync();
            int townHall = rows.FirstOrDefault(r => r.BuildingId == VillageManagementEngine.TownHallBuildingId)?.CurrentLevel ?? 0;

            return new
            {
                NowEpoch = now,
                Builders = VillageBuilders.BuildersFor(townHall),
                NextBuilderAtTownHall = VillageBuilders.NextUnlockFor(townHall),
                QueueEnabled = VillageBuilders.QueueEnabled,
                QueueCapacity = VillageBuilders.QueueEnabled ? VillageBuilders.QueueCapacity : 0,
                // A row whose timer has run out still counts here until a pass
                // finishes it (seconds, with the queue's worker); the screen
                // shows it as finishing rather than as a free builder.
                Active = rows
                    .Where(r => r.UpgradeTargetLevel > 0)
                    .OrderBy(r => r.UpgradeCompletesAtEpoch)
                    .Select(r => new
                    {
                        r.BuildingId,
                        TargetLevel = r.UpgradeTargetLevel,
                        CompletesAtEpoch = r.UpgradeCompletesAtEpoch,
                        DurationSeconds = VillageManagementEngine.CalculateUpgradeDurationSeconds(
                            VillageManagementEngine.DurationLevelFor(r.BuildingId, r.UpgradeTargetLevel - 1)),
                    })
                    .ToList(),
                Queue = queue.Select(q => new
                {
                    q.BuildingId,
                    q.QueuedAtEpoch,
                    TargetLevel = (rows.FirstOrDefault(r => r.BuildingId == q.BuildingId)?.CurrentLevel ?? 0) + 1,
                }).ToList(),
            };
        }
    }
}
