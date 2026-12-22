using System;
using System.Net;
using System.Text.Json;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.Extensions.DependencyInjection;

namespace FolkIdle.Server.Network
{
    // Expeditions (2026-11-13): /api/v1/expeditions* - see ExpeditionRules and
    // ExpeditionEngine. REST like the Delve and the loot chests: nothing here
    // touches the tick's payload (a benched ancestor is not on it), and the
    // chest a claim stages is opened on the Chest screen as any other.
    public partial class NetworkBroadcastSystem
    {
        /// <summary>
        /// Runs a write that owns its whole transaction, and again on a new
        /// context when Postgres rolls it back for a lost race
        /// (TransientDbConflict). ONLY for a write that touches nothing but the
        /// database before its commit.
        /// </summary>
        private Task<T> RetryOnFreshContextAsync<T>(string operation, Func<FolkIdleDbContext, Task<T>> write)
            => FolkIdle.Server.Domain.Shared.TransientDbConflict.RetryAsync(async () =>
            {
                using var scope = _serviceProvider.CreateScope();
                return await write(scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>());
            }, operation: operation);

        private async Task<bool> TryHandleExpeditionsAsync(HttpListenerContext context, string requestPath)
        {
            if (!requestPath.StartsWith("/api/v1/expeditions", StringComparison.Ordinal)) return false;
            string method = context.Request.HttpMethod;
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return true; }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                long now = GameClock.UtcNowOffset.ToUnixTimeSeconds();

                if (requestPath == "/api/v1/expeditions" && method == "GET")
                {
                    await WriteJsonAsync(context, await ExpeditionEngine.BoardAsync(db, playerId, now));
                    return true;
                }

                if (requestPath == "/api/v1/expeditions/start" && method == "POST")
                {
                    Guid characterId;
                    int hours;
                    bool provision;
                    try
                    {
                        string body = await ReadBodyAsync(context);
                        using var parsed = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
                        var root = parsed.RootElement;
                        hours = IntOf(root, "Hours");
                        provision = root.TryGetProperty("Provision", out var pv) && pv.ValueKind == JsonValueKind.True;
                        string? id = root.TryGetProperty("CharacterId", out var c) && c.ValueKind == JsonValueKind.String ? c.GetString() : null;
                        if (!Guid.TryParse(id, out characterId)) { context.Response.StatusCode = 400; return true; }
                    }
                    catch (JsonException) { context.Response.StatusCode = 400; return true; }

                    var result = await RetryOnFreshContextAsync("Expedition start",
                        fresh => ExpeditionEngine.StartAsync(fresh, playerId, characterId, hours, now, provision));
                    if (result == ExpeditionStartResult.Started) FolkIdle.Server.Domain.Progression.MissionEvents.Record(playerId, FolkIdle.Server.Domain.Progression.MissionAction.ExpeditionSent);
                    if (provision && result == ExpeditionStartResult.Started)
                    {
                        // Provisions took gold from the database; the live wallet follows on reload.
                        CommandQueue.Enqueue(new PlayerCommand { PlayerId = playerId, Packet = new ClientCommandPacket { Command = CommandType.ReloadState } });
                    }
                    await WriteJsonAsync(context, new { Result = result.ToString() });
                    return true;
                }

                if (requestPath == "/api/v1/expeditions/claim" && method == "POST")
                {
                    long id;
                    try
                    {
                        string body = await ReadBodyAsync(context);
                        using var parsed = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
                        id = parsed.RootElement.TryGetProperty("Id", out var e) && e.TryGetInt64(out long v) ? v : 0;
                    }
                    catch (JsonException) { context.Response.StatusCode = 400; return true; }

                    var claim = await RetryOnFreshContextAsync("Expedition claim",
                        fresh => ExpeditionEngine.ClaimAsync(fresh, playerId, id, now, GameClock.UtcNow, Random.Shared));
                    await WriteJsonAsync(context, claim);
                    return true;
                }

                if (requestPath == "/api/v1/expeditions/buy-slot" && method == "POST")
                {
                    var (result, price) = await RetryOnFreshContextAsync("Expedition slot",
                        fresh => ExpeditionEngine.BuySlotAsync(fresh, playerId));
                    if (result == ExpeditionSlotPurchase.Bought)
                    {
                        // The gold left the database; the live wallet follows on reload.
                        CommandQueue.Enqueue(new PlayerCommand { PlayerId = playerId, Packet = new ClientCommandPacket { Command = CommandType.ReloadState } });
                    }
                    await WriteJsonAsync(context, new { Result = result.ToString(), Price = price });
                    return true;
                }

                if (requestPath == "/api/v1/expeditions/dev/return" && method == "POST")
                {
                    if (!DevToolsEnabled()) { context.Response.StatusCode = 404; return true; }
                    int n = await ExpeditionEngine.DevReturnAllAsync(db, playerId, now);
                    await WriteJsonAsync(context, new { Returned = n });
                    return true;
                }

                context.Response.StatusCode = 404;
                return true;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Expeditions error: {ex}");
                context.Response.StatusCode = 500;
                return true;
            }
            finally
            {
                context.Response.Close();
            }
        }
    }
}
