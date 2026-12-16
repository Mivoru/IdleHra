using System;
using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;

namespace FolkIdle.Server.Network
{
    // Modul: F2, THE FAMILY TREE'S THREE READ ROUTES
    // (docs/design/F2_FAMILY_TREE_DESIGN_2026_12.md section 3). All GET, all for
    // the signed-in account only; nothing here writes. A member id from
    // another account is a 404, exactly like an id that does not exist, so the
    // answer never says whether somebody else's character is real.
    public partial class NetworkBroadcastSystem
    {
        // Nulls are left out: a focus window is up to 200 nodes, and an
        // unknown ancestor is almost entirely nulls by design.
        private static readonly JsonSerializerOptions FamilyJson = new()
        {
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        };

        private async Task<bool> TryHandleFamilyAsync(HttpListenerContext context, string requestPath)
        {
            if (!requestPath.StartsWith("/api/v1/family/", StringComparison.Ordinal)) return false;

            // F3: the Head of the household and the heir. One read, two
            // explicit POSTs; nothing about the household changes on a GET.
            if (requestPath == "/api/v1/family/household" && context.Request.HttpMethod == "GET")
            {
                await HandleHouseholdReadAsync(context);
                return true;
            }
            if ((requestPath == "/api/v1/family/head" || requestPath == "/api/v1/family/heir") && context.Request.HttpMethod == "POST")
            {
                await HandleHouseholdWriteAsync(context, isHead: requestPath.EndsWith("/head", StringComparison.Ordinal));
                return true;
            }

            if (context.Request.HttpMethod != "GET") return false;
            if (requestPath == "/api/v1/family/chronicle")
            {
                await HandleChronicleReadAsync(context);
                return true;
            }
            switch (requestPath)
            {
                case "/api/v1/family/summary": await HandleFamily(context, FamilyRoute.Summary); return true;
                case "/api/v1/family/focus": await HandleFamily(context, FamilyRoute.Focus); return true;
                case "/api/v1/family/members": await HandleFamily(context, FamilyRoute.Members); return true;
                default: return false;
            }
        }

        private enum FamilyRoute { Summary, Focus, Members }

        private async Task HandleFamily(HttpListenerContext context, FamilyRoute route)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                var q = context.Request.QueryString;
                FamilyTree.FocusView? focus = null;
                Guid focusId = Guid.Empty;
                if (route == FamilyRoute.Focus && !Guid.TryParse(q["id"], out focusId))
                {
                    context.Response.StatusCode = 400;
                    return;
                }

                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var graph = await FamilyTree.LoadAsync(db, playerId);

                object answer;
                switch (route)
                {
                    case FamilyRoute.Summary:
                        answer = FamilyTree.Summary(graph);
                        break;
                    case FamilyRoute.Focus:
                        focus = FamilyTree.Focus(graph, focusId, IntOr(q["up"], 3), IntOr(q["down"], 2));
                        if (focus == null) { context.Response.StatusCode = 404; return; }
                        answer = focus;
                        break;
                    default:
                        answer = FamilyTree.Members(graph, new FamilyTree.MembersQuery
                        {
                            GenerationFrom = IntOrNull(q["generationFrom"] ?? q["generation"]),
                            GenerationTo = IntOrNull(q["generationTo"] ?? q["generation"]),
                            RaceId = IntOrNull(q["race"]),
                            Branch = Guid.TryParse(q["branch"], out var branch) ? branch : null,
                            Status = q["status"],
                            Search = q["q"],
                            Cursor = q["cursor"],
                            Limit = IntOr(q["limit"], FamilyTree.DefaultPageSize),
                        });
                        break;
                }

                context.Response.StatusCode = 200;
                context.Response.ContentType = "application/json";
                await JsonSerializer.SerializeAsync(context.Response.OutputStream, answer, answer.GetType(), FamilyJson);
            }
            catch (Exception ex)
            {
                // Type only: the family holds names, and a log line is not the place for them.
                Console.WriteLine($"Family tree error ({route}): {ex.GetType().Name}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        /// <summary>
        /// F4: GET /api/v1/family/chronicle?kind=all|births|departures|household&amp;cursor=&amp;limit=.
        /// Only the caller's own chronicle; read only (FamilyChronicleView).
        /// </summary>
        private async Task HandleChronicleReadAsync(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }
                var q = context.Request.QueryString;
                using var scope = _serviceProvider.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
                var page = await FamilyChronicleView.LoadAsync(db, playerId, q["kind"], q["cursor"], IntOr(q["limit"], FamilyChronicleView.DefaultPageSize));
                if (page == null) { context.Response.StatusCode = 404; return; }
                context.Response.StatusCode = 200;
                context.Response.ContentType = "application/json";
                await JsonSerializer.SerializeAsync(context.Response.OutputStream, page, FamilyJson);
            }
            catch (Exception ex)
            {
                // Type only: the chronicle holds names.
                Console.WriteLine($"Family chronicle error: {ex.GetType().Name}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task HandleHouseholdReadAsync(HttpListenerContext context)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }
                await WriteHouseholdAsync(context, playerId);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Family household error: {ex.GetType().Name}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task HandleHouseholdWriteAsync(HttpListenerContext context, bool isHead)
        {
            try
            {
                long playerId = await TryResolveAuthenticatedPlayerAsync(context.Request);
                if (playerId <= 0) { context.Response.StatusCode = 401; return; }

                // { "characterId": "<uuid>" }; for the heir, null clears it.
                Guid? characterId = null;
                try
                {
                    using var body = JsonDocument.Parse(await ReadBodyAsync(context));
                    if (body.RootElement.ValueKind != JsonValueKind.Object
                        || !body.RootElement.TryGetProperty("characterId", out var idElement))
                    {
                        context.Response.StatusCode = 400;
                        return;
                    }
                    if (idElement.ValueKind == JsonValueKind.String && Guid.TryParse(idElement.GetString(), out var parsed))
                        characterId = parsed;
                    else if (idElement.ValueKind != JsonValueKind.Null || isHead)
                    {
                        context.Response.StatusCode = 400;
                        return;
                    }
                }
                catch (JsonException)
                {
                    context.Response.StatusCode = 400;
                    return;
                }

                var factory = _serviceProvider.GetRequiredService<Microsoft.EntityFrameworkCore.IDbContextFactory<FolkIdleDbContext>>();
                var result = isHead
                    ? await FamilyHousehold.SetHeadAsync(factory, playerId, characterId!.Value)
                    : await FamilyHousehold.SetHeirAsync(factory, playerId, characterId);

                if (!result.Found) { context.Response.StatusCode = 404; return; }
                if (result.Refusal != null)
                {
                    context.Response.StatusCode = 409;
                    context.Response.ContentType = "application/json";
                    await JsonSerializer.SerializeAsync(context.Response.OutputStream, new { Error = result.Refusal });
                    return;
                }
                await WriteHouseholdAsync(context, playerId);
            }
            catch (Exception ex)
            {
                Console.WriteLine($"Family household write error: {ex.GetType().Name}");
                context.Response.StatusCode = 500;
            }
            finally
            {
                context.Response.Close();
            }
        }

        private async Task WriteHouseholdAsync(HttpListenerContext context, long playerId)
        {
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            var view = await FamilyHousehold.LoadAsync(db, playerId);
            if (view == null) { context.Response.StatusCode = 404; return; }
            context.Response.StatusCode = 200;
            context.Response.ContentType = "application/json";
            await JsonSerializer.SerializeAsync(context.Response.OutputStream, view, FamilyJson);
        }

        private static int IntOr(string? text, int fallback) =>
            int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int v) ? v : fallback;

        private static int? IntOrNull(string? text) =>
            int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int v) ? v : null;
    }
}
