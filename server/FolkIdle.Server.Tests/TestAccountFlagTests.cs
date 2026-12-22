using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Masterplan P0-4: <c>PlayerRecord.IsTest</c>. Set only by trusted
    /// server-side paths (<c>--seed-dev</c>, the configured identity allowlist
    /// at registration and login, the operator's <c>--mark-test</c>); never by
    /// anything a client sends. Excluded from the funnel and the leaderboards.
    /// </summary>
    /// <remarks>
    /// Every allowlist here names exact identities unique to one test, so a
    /// registration another class makes while one is configured is never
    /// matched. Port 8121 is this class's own.
    /// </remarks>
    [Collection("Postgres collection")]
    public class TestAccountFlagTests
    {
        private const string HttpBase = "http://localhost:8121";
        private const string ListenerPrefix = "http://localhost:8121/";
        private const string Password = "a long enough password";

        private readonly PostgresTestFixture _fixture;

        public TestAccountFlagTests(PostgresTestFixture fixture) => _fixture = fixture;

        private static string Stamp() => Guid.NewGuid().ToString("N")[..10];

        private async Task<bool> IsTestAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.PlayerRecords.AsNoTracking().Where(p => p.Id == playerId).Select(p => p.IsTest).SingleAsync();
        }

        // ---- the allowlist itself, no database ----

        [Fact]
        public void Allowlist_MatchesExactIdentitiesOnly()
        {
            try
            {
                TestIdentities.Configure("email:Owner.Alt@Example.com; device:e2e-smoke-guest-v1, email-suffix:@folkidle.local, email-suffix:folkidle.local, email-suffix:@a@b, nonsense, other:x");

                Assert.True(TestIdentities.Matches("owner.alt@example.com", null));
                Assert.True(TestIdentities.Matches("exercise123@folkidle.local", null));
                Assert.True(TestIdentities.Matches(null, "e2e-smoke-guest-v1"));

                Assert.False(TestIdentities.Matches("owner.alt2@example.com", null));
                Assert.False(TestIdentities.Matches("someone@example.com", null));
                // A suffix without its '@' was refused, so it cannot reach a
                // look-alike domain.
                Assert.False(TestIdentities.Matches("player@notfolkidle.local.com", null));
                Assert.False(TestIdentities.Matches("player@evilfolkidle.local", null));
                Assert.False(TestIdentities.Matches(null, "e2e-smoke-guest-v2"));
                Assert.False(TestIdentities.Matches(null, null));

                // An account with an address is judged by the address alone:
                // the smoke guest's device id does not mark a registered player.
                Assert.False(TestIdentities.Matches("someone@example.com", "e2e-smoke-guest-v1"));

                TestIdentities.Configure("");
                Assert.False(TestIdentities.Matches("exercise123@folkidle.local", null));
                Assert.False(TestIdentities.Matches(null, "e2e-smoke-guest-v1"));
            }
            finally
            {
                TestIdentities.Configure(null);
            }
        }

        // ---- registration and login ----

        [Fact]
        public async Task Registration_AnAllowlistedAddressIsATestAccount_AndOthersAreNot()
        {
            string s = Stamp();
            string listed = $"listed_{s}@example.com";
            string unlisted = $"unlisted_{s}@example.com";
            string listedDevice = $"device_listed_{s}";
            string otherDevice = $"device_other_{s}";
            try
            {
                TestIdentities.Configure($"email:{listed}, device:{listedDevice}");

                var a = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, listed, $"Listed{s}", Password, null);
                var b = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, unlisted, $"Unlisted{s}", Password, null);
                var guest = await AuthenticationEngine.LoginOrProvisionAsync(_fixture.RetryingOptions, listedDevice);
                var otherGuest = await AuthenticationEngine.LoginOrProvisionAsync(_fixture.RetryingOptions, otherDevice);

                Assert.Equal(EmailRegisterOutcome.Success, a.Outcome);
                Assert.Equal(EmailRegisterOutcome.Success, b.Outcome);
                Assert.True(await IsTestAsync(a.PlayerId));
                Assert.False(await IsTestAsync(b.PlayerId));
                Assert.True(await IsTestAsync(guest.PlayerId));
                Assert.False(await IsTestAsync(otherGuest.PlayerId));
            }
            finally
            {
                TestIdentities.Configure(null);
            }
        }

        [Fact]
        public async Task Registration_BindingAListedDeviceDoesNotMarkARegisteredAccount()
        {
            string s = Stamp();
            string device = $"device_bound_{s}";
            try
            {
                TestIdentities.Configure($"device:{device}");
                var reg = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, $"binder_{s}@example.com", $"Binder{s}", Password, device);
                Assert.Equal(EmailRegisterOutcome.Success, reg.Outcome);
                Assert.False(await IsTestAsync(reg.PlayerId));

                // Nor does signing in with it - by address or by the device it now holds.
                var login = await AuthenticationEngine.LoginWithEmailAsync(_fixture.RetryingOptions, $"binder_{s}@example.com", Password, device);
                Assert.Equal(EmailLoginOutcome.Success, login.Outcome);
                var byDevice = await AuthenticationEngine.TryLoginByDeviceIdAsync(_fixture.RetryingOptions, device);
                Assert.True(byDevice.Found);
                Assert.False(await IsTestAsync(reg.PlayerId));
            }
            finally
            {
                TestIdentities.Configure(null);
            }
        }

        [Fact]
        public async Task Login_MarksAnAccountListedAfterItRegistered_AndNeverClearsTheMark()
        {
            string s = Stamp();
            string email = $"later_{s}@example.com";
            try
            {
                TestIdentities.Configure("");
                var reg = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, email, $"Later{s}", Password, null);
                Assert.False(await IsTestAsync(reg.PlayerId));

                TestIdentities.Configure($"email:{email}");
                var first = await AuthenticationEngine.LoginWithEmailAsync(_fixture.RetryingOptions, email, Password, null);
                Assert.Equal(EmailLoginOutcome.Success, first.Outcome);
                Assert.True(await IsTestAsync(reg.PlayerId));

                // Off the list again: the next sign-in leaves the mark alone.
                // Only the operator's --mark-test --clear takes it off.
                TestIdentities.Configure("");
                var second = await AuthenticationEngine.LoginWithEmailAsync(_fixture.RetryingOptions, email, Password, null);
                Assert.Equal(EmailLoginOutcome.Success, second.Outcome);
                Assert.True(await IsTestAsync(reg.PlayerId));
            }
            finally
            {
                TestIdentities.Configure(null);
            }
        }

        [Fact]
        public async Task GuestLogin_MarksAListedDeviceOnItsNextSignIn()
        {
            string s = Stamp();
            string device = $"device_guest_later_{s}";
            try
            {
                TestIdentities.Configure("");
                var guest = await AuthenticationEngine.LoginOrProvisionAsync(_fixture.RetryingOptions, device);
                Assert.False(await IsTestAsync(guest.PlayerId));

                TestIdentities.Configure($"device:{device}");
                var again = await AuthenticationEngine.LoginOrProvisionAsync(_fixture.RetryingOptions, device);
                Assert.Equal(guest.PlayerId, again.PlayerId);
                Assert.True(await IsTestAsync(guest.PlayerId));
            }
            finally
            {
                TestIdentities.Configure(null);
            }
        }

        // ---- nothing a client sends reaches the flag ----

        [Fact]
        public async Task HttpRegistration_CarryingIsTestLikeFields_IsNotATestAccount()
        {
            string s = Stamp();
            string email = $"forged_{s}@example.com";
            TestIdentities.Configure("");
            AuthThrottle.ResetForTests();
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var network = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
            network.Start();
            try
            {
                string body = "{\"email\":\"" + email + "\",\"username\":\"Forged" + s + "\",\"password\":\"" + Password + "\","
                    + "\"IsTest\":true,\"isTest\":true,\"is_test\":true,\"isTestAccount\":1,\"test\":true}";
                using var http = new HttpClient();
                using var request = new HttpRequestMessage(HttpMethod.Post, HttpBase + "/api/v1/auth/register")
                {
                    Content = new StringContent(body, Encoding.UTF8, "application/json"),
                };
                request.Headers.TryAddWithoutValidation("X-Is-Test", "true");
                request.Headers.TryAddWithoutValidation("X-Test-Account", "1");
                using var response = await http.SendAsync(request);
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);

                await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
                var row = await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Email == email);
                Assert.False(row.IsTest);
            }
            finally
            {
                network.Stop();
                GlobalEngineState.IsColdBootRecoveryComplete = false;
                TestIdentities.Configure(null);
            }
        }

        /// <summary>The live bots' projection: a marked account gets through, a player and every other dev route do not.</summary>
        [Fact]
        public async Task WithoutDevTools_OnlyAMarkedAccountReachesTheProjection_AndNoOtherDevRoute()
        {
            Assert.False(NetworkBroadcastSystem.DevToolsEnabled());
            string s = Stamp();
            string marked = $"bot_{s}@example.com", player = $"player_{s}@example.com";
            TestIdentities.Configure("email:" + marked);
            AuthThrottle.ResetForTests();
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var network = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
            network.Start();
            try
            {
                using var http = new HttpClient();
                async Task<string> RegisterAsync(string email, string name)
                {
                    string body = "{\"email\":\"" + email + "\",\"username\":\"" + name + "\",\"password\":\"" + Password + "\"}";
                    using var response = await http.PostAsync(HttpBase + "/api/v1/auth/register", new StringContent(body, Encoding.UTF8, "application/json"));
                    Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                    using var parsed = System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                    return parsed.RootElement.GetProperty("Token").GetString()!;
                }
                async Task<HttpStatusCode> PostAsync(string path, string? token)
                {
                    using var request = new HttpRequestMessage(HttpMethod.Post, HttpBase + path) { Content = new StringContent("{}", Encoding.UTF8, "application/json") };
                    if (token != null) request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
                    using var response = await http.SendAsync(request);
                    return response.StatusCode;
                }

                string botToken = await RegisterAsync(marked, "Bot" + s);
                string playerToken = await RegisterAsync(player, "Real" + s);
                const string WhatIf = "/api/v1/dev/projection/whatif";
                Assert.NotEqual(HttpStatusCode.NotFound, await PostAsync(WhatIf, botToken));   // no live session here: "NoSession", not "no route"
                Assert.Equal(HttpStatusCode.NotFound, await PostAsync(WhatIf, playerToken));
                Assert.Equal(HttpStatusCode.NotFound, await PostAsync(WhatIf, null));
                Assert.Equal(HttpStatusCode.NotFound, await PostAsync("/api/v1/dev/delve/at-bottom", botToken));
            }
            finally
            {
                network.Stop();
                GlobalEngineState.IsColdBootRecoveryComplete = false;
                TestIdentities.Configure(null);
            }
        }

        [Fact]
        public void NoWireTypeCarriesTheFlag()
        {
            // Nothing in the client's packets or the server's network layer
            // has a field or property that names the flag, so no message can
            // be deserialised onto it.
            var wire = typeof(ClientCommandPacket).Assembly.GetTypes()
                .Where(t => t.Namespace == typeof(ClientCommandPacket).Namespace);
            var offenders = wire
                .SelectMany(t => t.GetMembers(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
                    .Where(m => (m.MemberType == MemberTypes.Field || m.MemberType == MemberTypes.Property)
                                && m.Name.Replace("_", "").Contains("IsTest", StringComparison.OrdinalIgnoreCase))
                    .Select(m => $"{t.Name}.{m.Name}"))
                .ToList();
            Assert.Empty(offenders);
        }

        // ---- excluded from the boards ----

        [Fact]
        public async Task Boards_LeaveOutTestAccounts()
        {
            string s = Stamp();
            var now = DateTime.UtcNow;
            int week = DelveEngine.CurrentWeekKey(now);
            try
            {
                TestIdentities.Configure("");
                var real = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, $"real_{s}@example.com", $"Real{s}", Password, null);
                var test = await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, $"test_{s}@example.com", $"Test{s}", Password, null);

                int qualifyingBefore;
                await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                {
                    qualifyingBefore = await QualifyingPopulation.CountPlayersAsync(db);
                    foreach (var p in await db.PlayerRecords.Where(p => p.Id == real.PlayerId || p.Id == test.PlayerId).ToListAsync())
                    {
                        p.CurrentLevel = 60;
                        // Fastest lives ever recorded, so both would make the top 50.
                        p.BestLifeSecondsTo50 = 1;
                        p.DelveWeekKey = week;
                        p.DelveDeepestThisWeek = 100_000;
                        p.DelveDeepestThisWeekAtUtc = now.AddYears(-1);
                        p.IsTest = p.Id == test.PlayerId;
                    }
                    await db.SaveChangesAsync();
                }

                await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                {
                    var lives = await LifeRecordBoard.TopAsync(db);
                    Assert.Contains(lives, r => r.PlayerId == real.PlayerId);
                    Assert.DoesNotContain(lives, r => r.PlayerId == test.PlayerId);

                    var deepest = await DeepestBoard.TopAsync(db, now);
                    Assert.Contains(deepest, r => r.PlayerId == real.PlayerId);
                    Assert.DoesNotContain(deepest, r => r.PlayerId == test.PlayerId);

                    Assert.Equal(qualifyingBefore + 1, await QualifyingPopulation.CountPlayersAsync(db));
                }
            }
            finally
            {
                TestIdentities.Configure(null);
                await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
                // Leave no record-holders behind for the other board tests.
                await db.PlayerRecords
                    .Where(p => p.Email == $"real_{s}@example.com" || p.Email == $"test_{s}@example.com")
                    .ExecuteUpdateAsync(set => set
                        .SetProperty(p => p.BestLifeSecondsTo50, 0L)
                        .SetProperty(p => p.DelveDeepestThisWeek, 0)
                        .SetProperty(p => p.CurrentLevel, 1));
            }
        }
    }
}
