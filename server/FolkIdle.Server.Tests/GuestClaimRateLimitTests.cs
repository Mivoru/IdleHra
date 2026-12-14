using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// B2 (RC13 pre-night review 2026-12-13): the guest claim's send caps hold
    /// under concurrency, across server instances, across a Redis restart, and
    /// fail closed without Redis. Every assertion counts what really happened -
    /// mails handed to the sender, the Redis counters, the claim row - not
    /// merely that a command did not throw.
    /// </summary>
    /// <remarks>
    /// Modul: ports 8122 and 8123, their own (GuestClaimHttpTests has 8120).
    /// Each test uses a fresh account and fresh addresses, so the fixture's
    /// shared Redis and database can hold them beside other tests' keys.
    /// Two NetworkBroadcastSystem instances in one test process share the
    /// static per-account request lock (AccountStripes), so on their own they
    /// model ONE process, not two. Within one process that lock already
    /// serialised the old handler: measured 2026-12-14 on 84892ed7, 20
    /// concurrent starts gave 3 x 202, 17 x 429 and 3 mails, three runs out of
    /// three. Separate processes share no lock; the ...AcrossProcesses test
    /// removes it for its account and is the one that measures B2. Negative
    /// control, same day, old engine and handler with the lock removed: 1 x
    /// 202, 19 x 500, 20 mails sent, the claim row counting 1 - three runs out
    /// of three.
    /// </remarks>
    [Collection("Postgres collection")]
    public class GuestClaimRateLimitTests
    {
        private const string Password = "a long enough password";
        private static readonly string[] Prefixes = { "http://localhost:8122/", "http://localhost:8123/" };
        private static readonly string[] Bases = { "http://localhost:8122", "http://localhost:8123" };

        private readonly PostgresTestFixture _fixture;

        public GuestClaimRateLimitTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        private sealed class CountingSender : IEmailSender
        {
            private readonly bool _succeed;
            public readonly List<string> Sent = new();

            public CountingSender(bool succeed = true)
            {
                _succeed = succeed;
            }

            public async Task<bool> SendAsync(string toAddress, string subject, string body)
            {
                // A real send takes time; without a pause every request would
                // finish before the next began and nothing would overlap.
                await Task.Delay(50);
                if (!_succeed) return false;
                lock (Sent) Sent.Add(toAddress);
                return true;
            }
        }

        /// <summary>The fixture's services with a chosen sender and, optionally, a chosen Redis.</summary>
        private sealed class Services : IServiceProvider
        {
            private readonly IServiceProvider _inner;
            private readonly IEmailSender _sender;
            private readonly IConnectionMultiplexer? _redis;

            public Services(IServiceProvider inner, IEmailSender sender, IConnectionMultiplexer? redis)
            {
                _inner = inner;
                _sender = sender;
                _redis = redis;
            }

            public object? GetService(Type serviceType)
            {
                if (serviceType == typeof(IEmailSender)) return _sender;
                if (serviceType == typeof(IConnectionMultiplexer) && _redis != null) return _redis;
                return _inner.GetService(serviceType);
            }
        }

        private static string NewEmail() => $"claimcap_{Guid.NewGuid():N}@example.com";

        private static string NewName() => "c" + Guid.NewGuid().ToString("N").Substring(0, 12);

        private IDatabase Redis => _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>().GetDatabase();

        private async Task<(long PlayerId, Guid AccountId, string Jwt)> NewGuestAsync()
        {
            var (playerId, accountId) = await AuthenticationEngine.LoginOrProvisionAsync(
                _fixture.RetryingOptions, "claimcap-device-" + Guid.NewGuid().ToString("N"));
            string nonce = AuthenticationEngine.GenerateSessionNonce();
            await AuthenticationEngine.SetCurrentSessionNonceAsync(_fixture.RetryingOptions, accountId, nonce);
            string jwt = AuthenticationEngine.GenerateJwt(accountId, nonce, "dev", AuthenticationDefaults.LocalDevelopmentFallback, out _);
            return (playerId, accountId, jwt);
        }

        private async Task<GuestAccountClaim?> ReadClaimAsync(Guid accountId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.GuestAccountClaims.AsNoTracking().SingleOrDefaultAsync(c => c.AccountId == accountId);
        }

        /// <summary>
        /// Starts <paramref name="count"/> server instances on the same database
        /// and Redis - what two containers behind one proxy share.
        /// </summary>
        private async Task<T> WithServersAsync<T>(int count, IEmailSender sender, IConnectionMultiplexer? redis,
            Func<HttpClient, Task<T>> body)
        {
            AuthThrottle.ResetForTests();
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var servers = new List<NetworkBroadcastSystem>();
            try
            {
                for (int i = 0; i < count; i++)
                {
                    var server = new NetworkBroadcastSystem(new Services(_fixture.ServiceProvider, sender, redis),
                        AuthenticationDefaults.LocalDevelopmentFallback, Prefixes[i]);
                    server.Start();
                    servers.Add(server);
                }
                using var http = new HttpClient();
                return await body(http);
            }
            finally
            {
                foreach (var server in servers) server.Stop();
                GlobalEngineState.IsColdBootRecoveryComplete = false;
            }
        }

        /// <summary>
        /// One start. Each request names its own client address, so the auth
        /// IP budget (15 a minute) is not what refuses it: this measures the
        /// claim cap, which an attacker with many addresses also meets.
        /// </summary>
        private static async Task<HttpStatusCode> StartAsync(HttpClient http, int instance, string jwt, string email, int clientNumber)
        {
            string json = System.Text.Json.JsonSerializer.Serialize(new { email, username = NewName(), password = Password });
            using var request = new HttpRequestMessage(HttpMethod.Post, Bases[instance] + NetworkBroadcastSystem.GuestClaimStartPath)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json"),
            };
            request.Headers.TryAddWithoutValidation("Authorization", "Bearer " + jwt);
            request.Headers.TryAddWithoutValidation("X-Forwarded-For", $"198.51.100.{clientNumber % 250 + 1}");
            using var response = await http.SendAsync(request);
            return response.StatusCode;
        }

        // --- the atomic reservation itself ---------------------------------------------

        // 1-3: one, then three in a row, then the fourth is refused with a
        // Retry-After inside the window.
        [Fact]
        public async Task OneThenThree_AreReserved_AndTheFourthIsRefused()
        {
            var account = Guid.NewGuid();
            var first = await GuestClaimMailCap.TryReserveAsync(Redis, account, NewEmail());
            Assert.Equal(GuestClaimCapOutcome.Reserved, first.Outcome);
            Assert.Equal(1L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(account)));

            for (int i = 1; i < GuestClaimEngine.MailsPerAccountPerHour; i++)
            {
                Assert.Equal(GuestClaimCapOutcome.Reserved, (await GuestClaimMailCap.TryReserveAsync(Redis, account, NewEmail())).Outcome);
            }

            var fourth = await GuestClaimMailCap.TryReserveAsync(Redis, account, NewEmail());
            Assert.Equal(GuestClaimCapOutcome.AccountCapReached, fourth.Outcome);
            Assert.InRange(fourth.RetryAfterSeconds, 1L, GuestClaimEngine.CapWindowSeconds);
            // A refusal spends nothing.
            Assert.Equal(3L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(account)));
            var ttl = await Redis.KeyTimeToLiveAsync(GuestClaimMailCap.AccountKey(account));
            Assert.NotNull(ttl);
            Assert.InRange(ttl!.Value.TotalSeconds, 1, GuestClaimEngine.CapWindowSeconds);
        }

        // 4: twenty at once on one account and one address - exactly three.
        [Fact]
        public async Task TwentyConcurrentReservations_OneAccountOneAddress_ExactlyThree()
        {
            var account = Guid.NewGuid();
            string email = NewEmail();
            var results = await Task.WhenAll(Enumerable.Range(0, 20)
                .Select(_ => Task.Run(() => GuestClaimMailCap.TryReserveAsync(Redis, account, email))));

            Assert.Equal(3, results.Count(r => r.Outcome == GuestClaimCapOutcome.Reserved));
            Assert.Equal(3L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(account)));
            Assert.Equal(3L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AddressKey(email)));
        }

        // 5: twenty at once on one account, twenty different addresses - the
        // per-address cap cannot help here, so this is the account cap alone.
        [Fact]
        public async Task TwentyConcurrentReservations_TwentyAddresses_ExactlyThree()
        {
            var account = Guid.NewGuid();
            var emails = Enumerable.Range(0, 20).Select(_ => NewEmail()).ToArray();
            var results = await Task.WhenAll(emails
                .Select(e => Task.Run(() => GuestClaimMailCap.TryReserveAsync(Redis, account, e))));

            Assert.Equal(3, results.Count(r => r.Outcome == GuestClaimCapOutcome.Reserved));
            Assert.Equal(17, results.Count(r => r.Outcome == GuestClaimCapOutcome.AccountCapReached));
            Assert.Equal(3L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(account)));
            // A refused address was never counted.
            long addressCounts = 0;
            foreach (var e in emails) addressCounts += (long)await Redis.StringGetAsync(GuestClaimMailCap.AddressKey(e));
            Assert.Equal(3L, addressCounts);
        }

        // The per-address cap across twenty accounts, unchanged by the fix.
        [Fact]
        public async Task TwentyAccounts_OneAddress_ExactlyThree()
        {
            string email = NewEmail();
            var results = await Task.WhenAll(Enumerable.Range(0, 20)
                .Select(_ => Task.Run(() => GuestClaimMailCap.TryReserveAsync(Redis, Guid.NewGuid(), email))));

            Assert.Equal(3, results.Count(r => r.Outcome == GuestClaimCapOutcome.Reserved));
            Assert.Equal(17, results.Count(r => r.Outcome == GuestClaimCapOutcome.AddressCapReached));
            Assert.Equal(3L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AddressKey(email)));
        }

        // 6 at the Redis level: two separate connections, as two server
        // processes hold, share one cap.
        [Fact]
        public async Task TwoConnections_ShareOneCap()
        {
            var shared = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();
            using var second = await ConnectionMultiplexer.ConnectAsync(shared.Configuration);
            var account = Guid.NewGuid();
            var dbs = new[] { shared.GetDatabase(), second.GetDatabase() };
            var results = await Task.WhenAll(Enumerable.Range(0, 20)
                .Select(i => Task.Run(() => GuestClaimMailCap.TryReserveAsync(dbs[i % 2], account, NewEmail()))));

            Assert.Equal(3, results.Count(r => r.Outcome == GuestClaimCapOutcome.Reserved));
        }

        // 7: the window ends and the account may mail again. A two-second
        // window stands in for the hour; the script is the same.
        [Fact]
        public async Task TheWindowExpires_AndTheCapReopens()
        {
            var account = Guid.NewGuid();
            for (int i = 0; i < 3; i++)
            {
                Assert.Equal(GuestClaimCapOutcome.Reserved, (await GuestClaimMailCap.TryReserveAsync(Redis, account, NewEmail(), 3, 3, 2)).Outcome);
            }
            Assert.Equal(GuestClaimCapOutcome.AccountCapReached, (await GuestClaimMailCap.TryReserveAsync(Redis, account, NewEmail(), 3, 3, 2)).Outcome);

            await Task.Delay(TimeSpan.FromSeconds(3));

            Assert.Equal(GuestClaimCapOutcome.Reserved, (await GuestClaimMailCap.TryReserveAsync(Redis, account, NewEmail(), 3, 3, 2)).Outcome);
            Assert.Equal(1L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(account)));
        }

        // A counter left without a TTL (a process that died between the old
        // code's INCR and EXPIRE) gets one, instead of blocking forever.
        [Fact]
        public async Task ACounterWithoutTtl_GetsOne()
        {
            string email = NewEmail();
            await Redis.StringSetAsync(GuestClaimMailCap.AddressKey(email), 5);
            Assert.Null(await Redis.KeyTimeToLiveAsync(GuestClaimMailCap.AddressKey(email)));

            var refused = await GuestClaimMailCap.TryReserveAsync(Redis, Guid.NewGuid(), email);

            Assert.Equal(GuestClaimCapOutcome.AddressCapReached, refused.Outcome);
            Assert.NotNull(await Redis.KeyTimeToLiveAsync(GuestClaimMailCap.AddressKey(email)));
        }

        // A mail that did not leave gives its reservation back, never below zero.
        [Fact]
        public async Task Release_GivesOneBack_AndNeverGoesBelowZero()
        {
            var account = Guid.NewGuid();
            string email = NewEmail();
            for (int i = 0; i < 3; i++) await GuestClaimMailCap.TryReserveAsync(Redis, account, email);
            await GuestClaimMailCap.ReleaseAsync(Redis, account, email);
            Assert.Equal(2L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(account)));
            Assert.Equal(GuestClaimCapOutcome.Reserved, (await GuestClaimMailCap.TryReserveAsync(Redis, account, email)).Outcome);

            var unused = Guid.NewGuid();
            await GuestClaimMailCap.ReleaseAsync(Redis, unused, NewEmail());
            Assert.False(await Redis.KeyExistsAsync(GuestClaimMailCap.AccountKey(unused)));
        }

        // 8 at the Redis level: an unreachable Redis throws a type the handler
        // catches, so the handler can fail closed.
        [Fact]
        public async Task AnUnreachableRedis_Throws_SoNothingIsReserved()
        {
            using var dead = await ConnectionMultiplexer.ConnectAsync("127.0.0.1:1,abortConnect=false,connectTimeout=300,syncTimeout=500,asyncTimeout=500");
            var ex = await Record.ExceptionAsync(() => GuestClaimMailCap.TryReserveAsync(dead.GetDatabase(), Guid.NewGuid(), NewEmail()));
            Assert.True(ex is RedisException or TimeoutException, $"Unexpected {ex?.GetType().Name ?? "no exception"}");
        }

        // --- the durable floor in Postgres ---------------------------------------------

        // Twenty concurrent commits of one account's FIRST claim: no unique
        // violation, and the database counts every one of them.
        [Fact]
        public async Task TwentyConcurrentCommits_LoseNoCount_AndNeverCollide()
        {
            var guest = await NewGuestAsync();
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var pending = new GuestClaimPending(guest.AccountId, guest.PlayerId, NewEmail(), NewName(),
                string.Empty, string.Empty, now, now + GuestClaimEngine.TokenLifetimeSeconds);

            await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => Task.Run(async () =>
            {
                await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
                await GuestClaimEngine.CommitStartAsync(db, pending, now);
            })));

            var row = await ReadClaimAsync(guest.AccountId);
            Assert.NotNull(row);
            Assert.Equal(20, row!.MailsSentInWindow);
            Assert.Equal(now, row.WindowStartedEpoch);
        }

        // --- end to end, over HTTP ------------------------------------------------------

        // 4, 5 and 6 end to end: twenty starts of one guest at once, twenty
        // addresses, split across two server instances on one database and
        // one Redis. Exactly three mails leave; nothing answers 500.
        [Fact]
        public async Task TwentyConcurrentStarts_OnTwoInstances_SendExactlyThreeMails()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();

            var statuses = await WithServersAsync(2, sender, null, http =>
                Task.WhenAll(Enumerable.Range(0, 20).Select(i => StartAsync(http, i % 2, guest.Jwt, NewEmail(), i))));

            Assert.Equal(3, statuses.Count(s => s == HttpStatusCode.Accepted));
            Assert.Equal(17, statuses.Count(s => s == (HttpStatusCode)429));
            Assert.Equal(3, sender.Sent.Count);
            var row = await ReadClaimAsync(guest.AccountId);
            Assert.Equal(3, row!.MailsSentInWindow);
            Assert.Equal(3L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(guest.AccountId)));
        }

        // The same, as separate processes: each container has its own
        // AccountStripes, so nothing in-process serialises the account. The
        // test takes the lock away for this account's stripe only, for its own
        // duration; the Redis reservation must hold the cap on its own.
        [Fact]
        public async Task TwentyConcurrentStarts_AcrossProcesses_SendExactlyThreeMails()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();

            HttpStatusCode[] statuses;
            using (WithoutAccountLock(guest.AccountId))
            {
                statuses = await WithServersAsync(2, sender, null, http =>
                    Task.WhenAll(Enumerable.Range(0, 20).Select(i => StartAsync(http, i % 2, guest.Jwt, NewEmail(), i))));
            }

            Assert.Equal(3, statuses.Count(s => s == HttpStatusCode.Accepted));
            Assert.Equal(17, statuses.Count(s => s == (HttpStatusCode)429));
            Assert.Equal(3, sender.Sent.Count);
            var row = await ReadClaimAsync(guest.AccountId);
            Assert.Equal(3, row!.MailsSentInWindow);
            Assert.Equal(3L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(guest.AccountId)));
        }

        /// <summary>
        /// Replaces the account's request-lock stripe with one that admits
        /// everyone, and puts the original back on dispose. A request releases
        /// the semaphore it took, not the array slot, so the swap is safe once
        /// the requests are done.
        /// </summary>
        private static IDisposable WithoutAccountLock(Guid accountId)
        {
            var field = typeof(NetworkBroadcastSystem).GetField("AccountStripes", BindingFlags.NonPublic | BindingFlags.Static)
                ?? throw new InvalidOperationException("AccountStripes not found: the per-account lock moved; update this test.");
            var stripes = (SemaphoreSlim[])field.GetValue(null)!;
            int index = accountId.GetHashCode() & (stripes.Length - 1);
            var original = stripes[index];
            stripes[index] = new SemaphoreSlim(1000, 1000);
            return new Restore(() => stripes[index] = original);
        }

        private sealed class Restore : IDisposable
        {
            private readonly Action _undo;
            public Restore(Action undo) => _undo = undo;
            public void Dispose() => _undo();
        }

        // Redis restarts (production Redis keeps nothing): the account's
        // window does NOT reopen, because the claim row still counts it.
        [Fact]
        public async Task ARedisRestart_DoesNotReopenTheAccountWindow()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();
            var emails = Enumerable.Range(0, 4).Select(_ => NewEmail()).ToArray();

            await WithServersAsync(1, sender, null, async http =>
            {
                for (int i = 0; i < 3; i++) Assert.Equal(HttpStatusCode.Accepted, await StartAsync(http, 0, guest.Jwt, emails[i], i));
                // What a restart leaves of this account in Redis: nothing.
                await Redis.KeyDeleteAsync(GuestClaimMailCap.AccountKey(guest.AccountId));
                foreach (var e in emails) await Redis.KeyDeleteAsync(GuestClaimMailCap.AddressKey(e));
                Assert.Equal((HttpStatusCode)429, await StartAsync(http, 0, guest.Jwt, emails[3], 3));
                return true;
            });

            Assert.Equal(3, sender.Sent.Count);
        }

        // 8 end to end: Redis unreachable - 503, no mail, no claim row.
        [Fact]
        public async Task WithoutRedis_TheStartFailsClosed()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();
            using var dead = await ConnectionMultiplexer.ConnectAsync("127.0.0.1:1,abortConnect=false,connectTimeout=300,syncTimeout=500,asyncTimeout=500");

            var status = await WithServersAsync(1, sender, dead, http => StartAsync(http, 0, guest.Jwt, NewEmail(), 0));

            Assert.Equal(HttpStatusCode.ServiceUnavailable, status);
            Assert.Empty(sender.Sent);
            Assert.Null(await ReadClaimAsync(guest.AccountId));
        }

        // A send that fails gives the reservation back and writes nothing.
        [Fact]
        public async Task AFailedSend_SpendsNoCap_AndWritesNothing()
        {
            var guest = await NewGuestAsync();
            var failing = new CountingSender(succeed: false);

            var status = await WithServersAsync(1, failing, null, http => StartAsync(http, 0, guest.Jwt, NewEmail(), 0));

            Assert.Equal(HttpStatusCode.ServiceUnavailable, status);
            Assert.Null(await ReadClaimAsync(guest.AccountId));
            Assert.Equal(0L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(guest.AccountId)));
        }
    }
}
