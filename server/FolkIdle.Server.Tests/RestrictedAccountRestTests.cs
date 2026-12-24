using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// A restricted account changes nothing over REST, and is told so; it still
    /// reads, signs in and manages the account itself.
    /// </summary>
    [Collection("Postgres collection")]
    public class RestrictedAccountRestTests
    {
        private readonly PostgresTestFixture _fixture;

        public RestrictedAccountRestTests(PostgresTestFixture fixture) => _fixture = fixture;

        private static int FreePort()
        {
            var probe = new TcpListener(IPAddress.Loopback, 0);
            probe.Start();
            int port = ((IPEndPoint)probe.LocalEndpoint).Port;
            probe.Stop();
            return port;
        }

        private async Task RunAsync(long id, bool restricted, Func<HttpClient, Task> act)
        {
            var account = Guid.NewGuid();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = id, PlayerGuid = account, AuthenticatorToken = Guid.NewGuid(), Username = $"res{id}", IsQuarantined = restricted, Quarantine_Active = restricted });
                db.CommodityRecords.Add(new CommodityRecord { PlayerId = id, ItemId = "iron_ore", Quantity = 40 });
                await db.SaveChangesAsync();
            }

            int port = FreePort();
            var network = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, $"http://localhost:{port}/");
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            network.Start();
            try
            {
                using var http = new HttpClient { BaseAddress = new Uri($"http://localhost:{port}"), Timeout = TimeSpan.FromSeconds(20) };
                http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", E2ETestHarness.MintTestJwt(account));
                await act(http);
            }
            finally
            {
                GlobalEngineState.IsColdBootRecoveryComplete = false;
                network.Stop();
            }
        }

        private static StringContent Json(object body) => new(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");

        private async Task<long> OreAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.CommodityRecords.Where(c => c.PlayerId == id && c.ItemId == "iron_ore").SumAsync(c => c.Quantity);
        }

        [Theory]
        [InlineData(true, 40)]
        [InlineData(false, 0)]
        public async Task ASale_IsRefusedOnlyWhileRestricted(bool restricted, long oreLeft)
        {
            long id = restricted ? 960_454_001L : 960_454_002L;
            await RunAsync(id, restricted, async http =>
            {
                using var response = await http.PostAsync("/api/v1/chest/sell", Json(new { itemId = "iron_ore", quantity = 40 }));
                Assert.Equal(restricted ? HttpStatusCode.Forbidden : HttpStatusCode.OK, response.StatusCode);
                if (restricted)
                {
                    using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                    Assert.Equal("Restricted", body.RootElement.GetProperty("Reason").GetString());
                    Assert.False(string.IsNullOrWhiteSpace(body.RootElement.GetProperty("Message").GetString()));
                }
            });
            Assert.Equal(oreLeft, await OreAsync(id));
        }

        [Fact]
        public async Task EveryGameplayWrite_IsRefused()
        {
            string[] writes =
            {
                "chest/sell", "chest/bulk-sell", "chest/settings", "chests/open", "missions/claim", "login-bonus/claim", "chronicle/claim",
                "event/gift", "nav/descend", "dungeon/run", "delve/start", "worldboss/strike", "expeditions/start", "village/queue",
                "village/layout", "skilltree/commit", "guilds/create", "guilds/leave", "guilds/depot/donate", "market/cancel",
                "market/cosmetics/buy", "cosmetics/open", "workshop/collect", "rebirth", "player/title", "automation-rules", "family/head",
            };
            await RunAsync(960_454_003L, restricted: true, async http =>
            {
                foreach (string path in writes)
                {
                    using var response = await http.PostAsync("/api/v1/" + path, Json(new { }));
                    Assert.True(response.StatusCode == HttpStatusCode.Forbidden, $"{path} answered {(int)response.StatusCode}");
                }
            });
        }

        [Fact]
        public async Task ReadingAndTheAccountItself_StayOpen()
        {
            await RunAsync(960_454_004L, restricted: true, async http =>
            {
                foreach (string path in new[] { "missions", "chest/settings", "player/inventory", "quests", "player/email-consent" })
                {
                    using var response = await http.GetAsync("/api/v1/" + path);
                    Assert.True(response.IsSuccessStatusCode, $"GET {path} answered {(int)response.StatusCode}");
                }
                foreach (string path in new[] { "auth/login", "auth/refresh", "auth/revoke", "auth/request-password-reset", "support/tickets/create", "player/email-consent", "player/push-token", "app/bundle", "conversations/read" })
                {
                    using var response = await http.PostAsync("/api/v1/" + path, Json(new { }));
                    Assert.False((await response.Content.ReadAsStringAsync()).Contains("Restricted"), $"POST {path} was refused");
                }
                // The routes that already explain a refusal in their own view keep doing so.
                using var claim = await http.PostAsync("/api/v1/quests/fuse/claim", Json(new { }));
                Assert.Equal(HttpStatusCode.OK, claim.StatusCode);
                Assert.Contains("Restricted", await claim.Content.ReadAsStringAsync());
            });
        }
    }
}
