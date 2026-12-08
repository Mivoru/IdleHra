using System;
using System.Collections.Generic;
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

        // The village map (2026-12-07): GET the arrangement, POST a whole new one.
        // VillageLayout checks it; a refusal answers 200 with a code and the map
        // as it stands, so the editor can snap back.
        private async Task<bool> TryHandleVillageLayoutAsync(HttpListenerContext context, string requestPath)
        {
            if (requestPath != "/api/v1/village/layout") return false;
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return true; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                string method = context.Request.HttpMethod;
                if (method == "GET")
                {
                    await WriteJsonAsync(context, VillageLayoutView(await VillageLayout.LoadAsync(db, playerId)));
                    return true;
                }
                if (method != "POST") { context.Response.StatusCode = 405; return true; }

                var layout = new Dictionary<int, (int X, int Y)>();
                try
                {
                    string body = await ReadBodyAsync(context);
                    using var parsed = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
                    if (!parsed.RootElement.TryGetProperty("Placements", out var list) || list.ValueKind != JsonValueKind.Array)
                    {
                        context.Response.StatusCode = 400;
                        return true;
                    }
                    foreach (var p in list.EnumerateArray())
                    {
                        int id = IntOf(p, "BuildingId");
                        // A building twice is not a map; refuse it rather than keep either.
                        if (!layout.TryAdd(id, (IntOf(p, "X"), IntOf(p, "Y"))))
                        {
                            await WriteJsonAsync(context, new { Refusal = "duplicate", Layout = VillageLayoutView(await VillageLayout.LoadAsync(db, playerId)) });
                            return true;
                        }
                    }
                }
                catch (JsonException) { context.Response.StatusCode = 400; return true; }

                string? refusal = await VillageLayout.SaveAsync(db, playerId, layout);
                await WriteJsonAsync(context, new { Refusal = refusal, Layout = VillageLayoutView(await VillageLayout.LoadAsync(db, playerId)) });
                return true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Village layout error: {ex}");
                context.Response.StatusCode = 500;
                return true;
            }
            finally
            {
                context.Response.Close();
            }
        }

        // Decorations (2026-12-08): GET the catalog and the player's pieces;
        // POST buy / place / store. A refusal answers 200 with a code and the
        // view as it stands, like the layout. Gold spent is told to the live
        // session the way a village upgrade tells it, or the header would
        // show the old balance until the next checkpoint.
        private async Task<bool> TryHandleVillageDecorationsAsync(HttpListenerContext context, string requestPath)
        {
            const string root = "/api/v1/village/decorations";
            if (requestPath != root && !requestPath.StartsWith(root + "/", StringComparison.Ordinal)) return false;
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return true; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                string method = context.Request.HttpMethod;
                if (requestPath == root)
                {
                    if (method != "GET") { context.Response.StatusCode = 405; return true; }
                    await WriteJsonAsync(context, await VillageDecorationsViewAsync(db, playerId));
                    return true;
                }
                if (method != "POST") { context.Response.StatusCode = 405; return true; }

                JsonElement body;
                try
                {
                    string text = await ReadBodyAsync(context);
                    using var parsed = JsonDocument.Parse(string.IsNullOrWhiteSpace(text) ? "{}" : text);
                    body = parsed.RootElement.Clone();
                }
                catch (JsonException) { context.Response.StatusCode = 400; return true; }

                long pieceId = body.TryGetProperty("Id", out var idEl) && idEl.TryGetInt64(out long id) ? id : 0;
                string? refusal;
                switch (requestPath[(root.Length + 1)..])
                {
                    case "buy":
                    {
                        string kind = body.TryGetProperty("Kind", out var k) && k.ValueKind == JsonValueKind.String ? k.GetString() ?? "" : "";
                        var bought = await VillageDecorations.BuyAsync(db, playerId, kind, GameClock.UtcNowOffset.ToUnixTimeSeconds());
                        refusal = bought.Refusal;
                        if (bought.GoldSpent > 0 && _playerSessionRegistry != null)
                        {
                            var notification = await VillageManagementEngine.BuildInfrastructureNotificationAsync(db, playerId);
                            notification.GoldSpent = bought.GoldSpent;
                            _playerSessionRegistry.InfrastructureUpdateQueue.Enqueue(notification);
                        }
                        break;
                    }
                    case "place":
                        refusal = await VillageDecorations.PlaceAsync(db, playerId, pieceId, IntOf(body, "X"), IntOf(body, "Y"), IntOf(body, "Rotation"));
                        break;
                    case "store":
                        refusal = await VillageDecorations.StoreAsync(db, playerId, pieceId);
                        break;
                    case "claim":
                    {
                        string kind = body.TryGetProperty("Kind", out var k) && k.ValueKind == JsonValueKind.String ? k.GetString() ?? "" : "";
                        refusal = await VillageDecorations.ClaimMilestoneAsync(db, playerId, kind, GameClock.UtcNowOffset.ToUnixTimeSeconds());
                        break;
                    }
                    case "path":
                    case "path/erase":
                    {
                        var tiles = new List<(int X, int Y)>();
                        if (body.TryGetProperty("Tiles", out var list) && list.ValueKind == JsonValueKind.Array)
                            foreach (var t in list.EnumerateArray().Take(VillageDecorations.MaxStrokeTiles + 1))
                                tiles.Add((IntOf(t, "X"), IntOf(t, "Y")));
                        if (requestPath.EndsWith("/erase", StringComparison.Ordinal))
                        {
                            await VillageDecorations.LiftPathAsync(db, playerId, tiles);
                            refusal = null;
                            break;
                        }
                        string kind = body.TryGetProperty("Kind", out var k) && k.ValueKind == JsonValueKind.String ? k.GetString() ?? "" : "";
                        var laid = await VillageDecorations.LayPathAsync(db, playerId, kind, tiles, GameClock.UtcNowOffset.ToUnixTimeSeconds());
                        refusal = laid.Refusal;
                        if (laid.GoldSpent > 0 && _playerSessionRegistry != null)
                        {
                            var notification = await VillageManagementEngine.BuildInfrastructureNotificationAsync(db, playerId);
                            notification.GoldSpent = laid.GoldSpent;
                            _playerSessionRegistry.InfrastructureUpdateQueue.Enqueue(notification);
                        }
                        break;
                    }
                    default:
                        context.Response.StatusCode = 404;
                        return true;
                }

                db.ChangeTracker.Clear();
                await WriteJsonAsync(context, new { Refusal = refusal, View = await VillageDecorationsViewAsync(db, playerId) });
                return true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Village decorations error: {ex}");
                context.Response.StatusCode = 500;
                return true;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private static async Task<object> VillageDecorationsViewAsync(FolkIdleDbContext db, long playerId)
        {
            int townHall = await db.VillageInfrastructures.AsNoTracking()
                .Where(v => v.PlayerId == playerId && v.BuildingId == VillageManagementEngine.TownHallBuildingId)
                .Select(v => (int?)v.CurrentLevel).FirstOrDefaultAsync() ?? 0;
            var pieces = await db.VillageDecorations.AsNoTracking().Where(d => d.PlayerId == playerId).ToListAsync();
            VillageDecorations.Settle(await VillageLayout.LoadAsync(db, playerId), pieces);
            long now = GameClock.UtcNowOffset.ToUnixTimeSeconds();
            var cleared = await db.SeasonalBossClears.AsNoTracking().Where(c => c.PlayerId == playerId)
                .Select(c => new { c.EventId, c.Tier }).ToListAsync();
            // Modul: an event decoration shows while its event's shop is open, or
            // once it is earned or owned - and an owned one never disappears.
            bool Earned(DecorationKind k) => k.Event is { Enabled: true, Source: EventDecorationSource.Milestone } e
                && cleared.Any(c => c.EventId == e.EventId && c.Tier == e.MilestoneTier);
            return new
            {
                TownHall = townHall,
                Catalog = VillageDecorations.Catalog
                    .Where(k => k.Event == null || pieces.Any(p => p.Kind == k.Id) || Earned(k) || VillageDecorations.EventOpen(k, now))
                    .Select(k => new
                    {
                        k.Id, k.Name, k.Size, k.TownHall, k.Gold, k.Limit, k.Path,
                        Owned = pieces.Count(p => p.Kind == k.Id),
                        Event = k.Event == null ? null : new
                        {
                            k.Event.Collection,
                            EventName = SeasonalEventRegistry.Find(k.Event.EventId)?.Name ?? k.Event.Collection,
                            Source = (int)k.Event.Source,
                            k.Event.Price,
                            k.Event.MilestoneTier,
                            Earned = Earned(k),
                            Open = VillageDecorations.EventOpen(k, now),
                        },
                    }).ToList(),
                Pieces = pieces.Where(p => VillageDecorations.KindOf(p.Kind) != null).OrderBy(p => p.Id).Select(p => new
                {
                    p.Id, p.Kind, p.X, p.Y, p.Rotation,
                    Size = VillageDecorations.KindOf(p.Kind)!.Size,
                }).ToList(),
            };
        }

        private static object VillageLayoutView(IReadOnlyDictionary<int, (int X, int Y)> layout) => new
        {
            GridSize = VillageLayout.GridSize,
            Buildings = VillageLayout.BuildingIds.Select(id => new
            {
                BuildingId = id,
                layout[id].X,
                layout[id].Y,
                Size = VillageLayout.FootprintOf(id),
            }).ToList(),
        };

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
