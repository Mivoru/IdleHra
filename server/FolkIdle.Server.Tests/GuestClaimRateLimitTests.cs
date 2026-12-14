using System;
using System.Collections.Generic;
using System.Data.Common;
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
using Microsoft.EntityFrameworkCore.Diagnostics;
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
    /// three. The ...WithTheAccountLockRemoved test takes that lock away for
    /// its account; GuestClaimMultiProcessTests runs two real server
    /// PROCESSES, which share no memory at all, and is the measurement the
    /// owner asked for. Negative control, same day, old engine and handler
    /// with the lock removed: 1 x 202, 19 x 500, 20 mails sent, the claim row
    /// counting 1 - three runs out of three.
    ///
    /// Modul: the failure tests at the end (owner condition 2026-12-14) pin
    /// what each outage does to the three things that matter: how many mails
    /// left, what the caps counted, and what the claim row holds.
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
            public readonly List<string> Bodies = new();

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
                lock (Sent)
                {
                    Sent.Add(toAddress);
                    Bodies.Add(body);
                }
                return true;
            }
        }

        /// <summary>A provider call that dies mid-way: the mail may or may not have left.</summary>
        private sealed class ThrowingSender : IEmailSender
        {
            public int Calls;

            public async Task<bool> SendAsync(string toAddress, string subject, string body)
            {
                await Task.Delay(10);
                Interlocked.Increment(ref Calls);
                throw new HttpRequestException("simulated provider failure (test)");
            }
        }

        /// <summary>A send that fails after Redis has gone away, so the release cannot run.</summary>
        private sealed class RedisDropsThenFailSender : IEmailSender
        {
            private readonly IConnectionMultiplexer _redis;

            public RedisDropsThenFailSender(IConnectionMultiplexer redis)
            {
                _redis = redis;
            }

            public async Task<bool> SendAsync(string toAddress, string subject, string body)
            {
                await _redis.CloseAsync();
                return false;
            }
        }

        /// <summary>
        /// Fails every database command the predicate picks, the way a dropped
        /// Postgres connection fails it: with an NpgsqlException.
        /// </summary>
        private sealed class FailingSql : DbCommandInterceptor
        {
            private readonly Func<string, bool> _fails;
            public int Failed;

            public FailingSql(Func<string, bool> fails)
            {
                _fails = fails;
            }

            private void Check(DbCommand command)
            {
                if (!_fails(command.CommandText)) return;
                Interlocked.Increment(ref Failed);
                throw new Npgsql.NpgsqlException("simulated database failure (test)");
            }

            public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData,
                InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
            {
                Check(command);
                return base.ReaderExecutingAsync(command, eventData, result, cancellationToken);
            }

            public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData,
                InterceptionResult<int> result, CancellationToken cancellationToken = default)
            {
                Check(command);
                return base.NonQueryExecutingAsync(command, eventData, result, cancellationToken);
            }

            public override ValueTask<InterceptionResult<object>> ScalarExecutingAsync(DbCommand command, CommandEventData eventData,
                InterceptionResult<object> result, CancellationToken cancellationToken = default)
            {
                Check(command);
                return base.ScalarExecutingAsync(command, eventData, result, cancellationToken);
            }
        }

        private static bool IsClaimSql(string sql, string verb)
            => sql.TrimStart().StartsWith(verb, StringComparison.OrdinalIgnoreCase)
               && sql.Contains("guest_account_claims", StringComparison.Ordinal);

        /// <summary>
        /// The fixture's services with a chosen sender and, optionally, a
        /// chosen Redis and a database whose commands fail on purpose.
        /// </summary>
        private sealed class Services : IServiceProvider
        {
            private readonly IServiceProvider _inner;
            private readonly IEmailSender _sender;
            private readonly IConnectionMultiplexer? _redis;
            private readonly IServiceScopeFactory? _scopes;

            public Services(IServiceProvider inner, IEmailSender sender, IConnectionMultiplexer? redis,
                DbContextOptions<FolkIdleDbContext>? dbOptions = null)
            {
                _inner = inner;
                _sender = sender;
                _redis = redis;
                if (dbOptions != null) _scopes = new ScopeFactory(this, inner.GetRequiredService<IServiceScopeFactory>(), dbOptions);
            }

            public object? GetService(Type serviceType)
            {
                if (serviceType == typeof(IEmailSender)) return _sender;
                if (serviceType == typeof(IConnectionMultiplexer) && _redis != null) return _redis;
                if (serviceType == typeof(IServiceScopeFactory) && _scopes != null) return _scopes;
                return _inner.GetService(serviceType);
            }

            // Scopes whose FolkIdleDbContext carries the failing interceptor;
            // everything else comes from the fixture's own scope.
            private sealed class ScopeFactory : IServiceScopeFactory
            {
                private readonly Services _root;
                private readonly IServiceScopeFactory _inner;
                private readonly DbContextOptions<FolkIdleDbContext> _options;

                public ScopeFactory(Services root, IServiceScopeFactory inner, DbContextOptions<FolkIdleDbContext> options)
                {
                    _root = root;
                    _inner = inner;
                    _options = options;
                }

                public IServiceScope CreateScope() => new Scope(_root, _inner.CreateScope(), _options);
            }

            private sealed class Scope : IServiceScope, IServiceProvider
            {
                private readonly Services _root;
                private readonly IServiceScope _inner;
                private readonly DbContextOptions<FolkIdleDbContext> _options;
                private FolkIdleDbContext? _db;

                public Scope(Services root, IServiceScope inner, DbContextOptions<FolkIdleDbContext> options)
                {
                    _root = root;
                    _inner = inner;
                    _options = options;
                }

                public IServiceProvider ServiceProvider => this;

                public object? GetService(Type serviceType)
                {
                    if (serviceType == typeof(FolkIdleDbContext)) return _db ??= new FolkIdleDbContext(_options);
                    if (serviceType == typeof(IEmailSender) || serviceType == typeof(IConnectionMultiplexer)
                        || serviceType == typeof(IServiceScopeFactory))
                    {
                        return _root.GetService(serviceType);
                    }
                    return _inner.ServiceProvider.GetService(serviceType);
                }

                public void Dispose()
                {
                    _db?.Dispose();
                    _inner.Dispose();
                }
            }
        }

        private DbContextOptions<FolkIdleDbContext> FailingDb(FailingSql interceptor)
            => new DbContextOptionsBuilder<FolkIdleDbContext>()
                .UseNpgsql(_fixture.ConnectionString)
                .AddInterceptors(interceptor)
                .Options;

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
            Func<HttpClient, Task<T>> body, DbContextOptions<FolkIdleDbContext>? dbOptions = null)
        {
            AuthThrottle.ResetForTests();
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var servers = new List<NetworkBroadcastSystem>();
            try
            {
                for (int i = 0; i < count; i++)
                {
                    var server = new NetworkBroadcastSystem(new Services(_fixture.ServiceProvider, sender, redis, dbOptions),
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

        // Twenty concurrent durable reservations of one account's FIRST claim:
        // no unique violation, exactly the cap passes, and the row counts
        // exactly that many. (Was: twenty concurrent commits all counted - the
        // count has moved from the commit to the reservation before the send.)
        [Fact]
        public async Task TwentyConcurrentReservations_PassExactlyTheCap()
        {
            var guest = await NewGuestAsync();
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var pending = new GuestClaimPending(guest.AccountId, guest.PlayerId, NewEmail(), NewName(),
                string.Empty, string.Empty, now, now + GuestClaimEngine.TokenLifetimeSeconds);

            var passed = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => Task.Run(async () =>
            {
                await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
                return await GuestClaimEngine.ReserveMailAsync(db, pending, now);
            })));

            Assert.Equal(GuestClaimEngine.MailsPerAccountPerHour, passed.Count(p => p));
            var row = await ReadClaimAsync(guest.AccountId);
            Assert.NotNull(row);
            Assert.Equal(GuestClaimEngine.MailsPerAccountPerHour, row!.MailsSentInWindow);
            Assert.Equal(now, row.WindowStartedEpoch);
            Assert.Equal(string.Empty, row.TokenHash);
        }

        // A reservation in a window that has passed starts a new window.
        [Fact]
        public async Task AReservationAfterTheWindow_StartsANewOne()
        {
            var guest = await NewGuestAsync();
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var pending = new GuestClaimPending(guest.AccountId, guest.PlayerId, NewEmail(), NewName(),
                string.Empty, string.Empty, now, now + GuestClaimEngine.TokenLifetimeSeconds);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            for (int i = 0; i < 3; i++) Assert.True(await GuestClaimEngine.ReserveMailAsync(db, pending, now));
            Assert.False(await GuestClaimEngine.ReserveMailAsync(db, pending, now + 10));
            long later = now + GuestClaimEngine.CapWindowSeconds;
            Assert.True(await GuestClaimEngine.ReserveMailAsync(db, pending, later));
            var row = await ReadClaimAsync(guest.AccountId);
            Assert.Equal(1, row!.MailsSentInWindow);
            Assert.Equal(later, row.WindowStartedEpoch);
        }

        // A release takes a fresh, link-less row away entirely, and otherwise
        // counts down by one, never below zero.
        [Fact]
        public async Task ARelease_RemovesAFreshRow_AndOtherwiseCountsDown()
        {
            var guest = await NewGuestAsync();
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var pending = new GuestClaimPending(guest.AccountId, guest.PlayerId, NewEmail(), NewName(),
                "hash", "pw", now, now + GuestClaimEngine.TokenLifetimeSeconds);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.True(await GuestClaimEngine.ReserveMailAsync(db, pending, now));
            await GuestClaimEngine.ReleaseMailAsync(db, guest.AccountId);
            Assert.Null(await ReadClaimAsync(guest.AccountId));

            Assert.True(await GuestClaimEngine.ReserveMailAsync(db, pending, now));
            await GuestClaimEngine.CommitStartAsync(db, pending, now);
            Assert.True(await GuestClaimEngine.ReserveMailAsync(db, pending, now));
            await GuestClaimEngine.ReleaseMailAsync(db, guest.AccountId);
            var row = await ReadClaimAsync(guest.AccountId);
            Assert.Equal(1, row!.MailsSentInWindow);
            Assert.Equal("hash", row.TokenHash);
            await GuestClaimEngine.ReleaseMailAsync(db, guest.AccountId);
            await GuestClaimEngine.ReleaseMailAsync(db, guest.AccountId);
            Assert.Equal(0, (await ReadClaimAsync(guest.AccountId))!.MailsSentInWindow);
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

        // The same with the in-process lock taken away for this account's
        // stripe, for the test's own duration: the Redis reservation must hold
        // the cap on its own. A model of separate processes inside one; the
        // real thing is GuestClaimMultiProcessTests.
        [Fact]
        public async Task TwentyConcurrentStarts_WithTheAccountLockRemoved_SendExactlyThreeMails()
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

        // --- failures (owner condition 2026-12-14) ---------------------------------------

        // The address counter is given back too, not only the account's.
        [Fact]
        public async Task AFailedSend_GivesBackTheAddressCountToo()
        {
            var guest = await NewGuestAsync();
            var failing = new CountingSender(succeed: false);
            string email = NewEmail();

            var status = await WithServersAsync(1, failing, null, http => StartAsync(http, 0, guest.Jwt, email, 0));

            Assert.Equal(HttpStatusCode.ServiceUnavailable, status);
            Assert.Equal(0L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AddressKey(email)));
        }

        // A provider call that throws may have delivered the mail, so the
        // reservation stays spent: the account then has two mails left, and
        // at most three can have left in the window whatever happened. Both
        // counts keep it - Redis and, since the post-Yule durable count, the
        // claim row (count 1, no link: nothing anybody received can be used).
        [Fact]
        public async Task ASenderThatThrows_KeepsTheReservation_AndWritesNoLink()
        {
            var guest = await NewGuestAsync();
            var throwing = new ThrowingSender();
            string email = NewEmail();

            var status = await WithServersAsync(1, throwing, null, http => StartAsync(http, 0, guest.Jwt, email, 0));

            Assert.Equal(HttpStatusCode.InternalServerError, status);
            Assert.Equal(1, throwing.Calls);
            var reserved = await ReadClaimAsync(guest.AccountId);
            Assert.NotNull(reserved);
            Assert.Equal(1, reserved!.MailsSentInWindow);
            Assert.Equal(string.Empty, reserved.TokenHash);
            Assert.Equal(1L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(guest.AccountId)));
            Assert.Equal(1L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AddressKey(email)));

            var sender = new CountingSender();
            var after = await WithServersAsync(1, sender, null, async http =>
            {
                var list = new List<HttpStatusCode>();
                for (int i = 0; i < 3; i++) list.Add(await StartAsync(http, 0, guest.Jwt, NewEmail(), i + 1));
                return list;
            });

            Assert.Equal(new[] { HttpStatusCode.Accepted, HttpStatusCode.Accepted, (HttpStatusCode)429 }, after);
            Assert.Equal(2, sender.Sent.Count);
            Assert.Equal(3, (await ReadClaimAsync(guest.AccountId))!.MailsSentInWindow);
        }

        // The send fails and Redis is gone before the reservation can be
        // given back: the start still answers 503 and the slot stays spent -
        // one mail fewer, never one more.
        [Fact]
        public async Task AFailedSend_WithRedisGoneBeforeTheRelease_KeepsTheSlotSpent()
        {
            var guest = await NewGuestAsync();
            string config = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>().Configuration;
            using var own = await ConnectionMultiplexer.ConnectAsync(config + ",abortConnect=false,connectTimeout=300,syncTimeout=500,asyncTimeout=500");
            string email = NewEmail();

            var status = await WithServersAsync(1, new RedisDropsThenFailSender(own), own, http => StartAsync(http, 0, guest.Jwt, email, 0));

            Assert.Equal(HttpStatusCode.ServiceUnavailable, status);
            Assert.Null(await ReadClaimAsync(guest.AccountId));
            Assert.Equal(1L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(guest.AccountId)));
        }

        // Postgres fails while the start is being prepared (the claim row is
        // read before anything is reserved): no mail, no reservation, no row.
        [Fact]
        public async Task PostgresFailing_BeforeTheReservation_SendsNothing_AndSpendsNothing()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();
            var failing = new FailingSql(sql => IsClaimSql(sql, "SELECT"));
            string email = NewEmail();

            var status = await WithServersAsync(1, sender, null, http => StartAsync(http, 0, guest.Jwt, email, 0), FailingDb(failing));

            Assert.Equal(HttpStatusCode.InternalServerError, status);
            Assert.True(failing.Failed > 0, "The simulated failure never fired: the start no longer reads the claim row the way this test expects.");
            Assert.Empty(sender.Sent);
            Assert.False(await Redis.KeyExistsAsync(GuestClaimMailCap.AccountKey(guest.AccountId)));
            Assert.False(await Redis.KeyExistsAsync(GuestClaimMailCap.AddressKey(email)));
            Assert.Null(await ReadClaimAsync(guest.AccountId));
        }

        // Postgres entirely down: whatever fails first, nothing is mailed and
        // nothing is reserved.
        [Fact]
        public async Task PostgresDown_SendsNothing_AndSpendsNothing()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();
            var failing = new FailingSql(_ => true);
            string email = NewEmail();

            var status = await WithServersAsync(1, sender, null, http => StartAsync(http, 0, guest.Jwt, email, 0), FailingDb(failing));

            Assert.NotEqual(HttpStatusCode.Accepted, status);
            Assert.Empty(sender.Sent);
            Assert.False(await Redis.KeyExistsAsync(GuestClaimMailCap.AccountKey(guest.AccountId)));
            Assert.False(await Redis.KeyExistsAsync(GuestClaimMailCap.AddressKey(email)));
        }

        // The mail has left and THEN the claim's commit cannot be written. The
        // start answers 500; both reservations stay spent, so the cap still
        // counts that mail; the link in it is dead. The claim row counted the
        // mail before it left, so the durable count is 3, not 2 (the first
        // B2 pass recorded 2 here: the limit the next test reproduces).
        [Fact]
        public async Task ACommitThatFails_AfterTheMailLeft_KeepsTheCap_AndTheLinkIsDead()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();
            var failing = new FailingSql(sql => IsClaimSql(sql, "UPDATE"));

            var status = await WithServersAsync(1, sender, null, http => StartAsync(http, 0, guest.Jwt, NewEmail(), 0), FailingDb(failing));

            Assert.Equal(HttpStatusCode.InternalServerError, status);
            Assert.Equal(1, failing.Failed);
            Assert.Single(sender.Sent);
            var reserved = await ReadClaimAsync(guest.AccountId);
            Assert.NotNull(reserved);
            Assert.Equal(1, reserved!.MailsSentInWindow);
            Assert.Equal(string.Empty, reserved.TokenHash);
            Assert.Equal(1L, (long)await Redis.StringGetAsync(GuestClaimMailCap.AccountKey(guest.AccountId)));

            string body = sender.Bodies.Single();
            int at = body.IndexOf("#claim=", StringComparison.Ordinal);
            Assert.True(at >= 0, "The link mail no longer carries #claim=<token>.");
            string token = new string(body.Substring(at + "#claim=".Length).TakeWhile(c => !char.IsWhiteSpace(c)).ToArray());
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                Assert.Null(await GuestClaimEngine.PreviewAsync(db, token, DateTimeOffset.UtcNow.ToUnixTimeSeconds()));
            }

            var after = await WithServersAsync(1, sender, null, async http =>
            {
                var list = new List<HttpStatusCode>();
                for (int i = 0; i < 3; i++) list.Add(await StartAsync(http, 0, guest.Jwt, NewEmail(), i + 1));
                return list;
            });

            Assert.Equal(new[] { HttpStatusCode.Accepted, HttpStatusCode.Accepted, (HttpStatusCode)429 }, after);
            Assert.Equal(3, sender.Sent.Count);
            Assert.Equal(3, (await ReadClaimAsync(guest.AccountId))!.MailsSentInWindow);
        }

        // The recorded limit of the first B2 pass, as a test (post-Yule sprint
        // 2026-12-14): the mail leaves, the claim's commit fails, and then
        // Redis restarts inside the same window (production Redis keeps
        // nothing). The account must still get at most three mails in the
        // hour. Each start uses a new address, so only the ACCOUNT cap can
        // hold the line - which is what has to survive the restart. The
        // commit is failed by its own statement (an UPDATE of the claim row
        // or the old INSERT ... ON CONFLICT), whichever the engine uses.
        [Fact]
        public async Task ACommitThatFails_ThenARedisRestart_StillCapsTheAccountAtThree()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();
            int commitsSeen = 0;
            var failing = new FailingSql(sql =>
                (IsClaimSql(sql, "UPDATE") || (IsClaimSql(sql, "INSERT") && sql.Contains("\"TokenHash\" = EXCLUDED", StringComparison.Ordinal)))
                && Interlocked.Increment(ref commitsSeen) == 1);

            var first = await WithServersAsync(1, sender, null, http => StartAsync(http, 0, guest.Jwt, NewEmail(), 0), FailingDb(failing));
            Assert.Equal(HttpStatusCode.InternalServerError, first);
            Assert.Equal(1, failing.Failed);
            Assert.Single(sender.Sent);

            // The restart: every counter this account and its addresses had in Redis is gone.
            await Redis.KeyDeleteAsync(GuestClaimMailCap.AccountKey(guest.AccountId));
            foreach (var to in sender.Sent.ToArray()) await Redis.KeyDeleteAsync(GuestClaimMailCap.AddressKey(to));

            var after = await WithServersAsync(1, sender, null, async http =>
            {
                var list = new List<HttpStatusCode>();
                for (int i = 0; i < 3; i++) list.Add(await StartAsync(http, 0, guest.Jwt, NewEmail(), i + 1));
                return list;
            });

            Assert.True(sender.Sent.Count <= GuestClaimEngine.MailsPerAccountPerHour,
                $"{sender.Sent.Count} mails left for one account in one window (cap {GuestClaimEngine.MailsPerAccountPerHour}); answers after the restart: {string.Join(", ", after.Select(a => (int)a))}");
            Assert.Equal(new[] { HttpStatusCode.Accepted, HttpStatusCode.Accepted, (HttpStatusCode)429 }, after);
        }

        // The sweep of OTHER accounts' expired rows fails after the claim was
        // written: the start still answers 202, because the mail left and the
        // link works. A 500 here would invite a retry that spends a mail.
        [Fact]
        public async Task AFailingSweep_StillAnswers202()
        {
            var guest = await NewGuestAsync();
            var sender = new CountingSender();
            var failing = new FailingSql(sql => IsClaimSql(sql, "DELETE"));

            var status = await WithServersAsync(1, sender, null, http => StartAsync(http, 0, guest.Jwt, NewEmail(), 0), FailingDb(failing));

            Assert.Equal(HttpStatusCode.Accepted, status);
            Assert.Equal(1, failing.Failed);
            Assert.Single(sender.Sent);
            Assert.Equal(1, (await ReadClaimAsync(guest.AccountId))!.MailsSentInWindow);
        }
    }
}
