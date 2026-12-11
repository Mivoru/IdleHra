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
            if (context.Request.HttpMethod != "GET") return false;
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

        private static int IntOr(string? text, int fallback) =>
            int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int v) ? v : fallback;

        private static int? IntOrNull(string? text) =>
            int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out int v) ? v : null;
    }
}
