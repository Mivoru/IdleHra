using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using StackExchange.Redis;
using Xunit;
using Xunit.Abstractions;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// B2, measured the way production would meet it with more than one
    /// container: two real FolkIdle.Server PROCESSES on one database and one
    /// Redis, twenty concurrent claim starts of one guest split between them.
    /// Exactly three mails may leave.
    /// </summary>
    /// <remarks>
    /// Modul: owner condition 2026-12-14 - "the concurrency test must really
    /// cover independent processes, not two instances of the service sharing
    /// a static semaphore". Two NetworkBroadcastSystem instances in one test
    /// process share AccountStripes, the per-account request lock, which by
    /// itself serialised the old handler (GuestClaimRateLimitTests remarks).
    /// Two processes share nothing in memory: no lock, no nonce cache, no
    /// throttle. What they share is what two containers behind one proxy
    /// would share - Postgres and Redis.
    ///
    /// Modul: everything a process touches is its own. The servers run the
    /// production entry point (--migrate, then the server) against a database
    /// created for this test in the fixture's Postgres container, and use
    /// their own Redis logical database (9), so their background systems
    /// cannot disturb the rows and keys other tests read. Both are dropped at
    /// the end. Ports 8124 and 8125.
    ///
    /// Modul: the mails are counted from the processes' own output: outside
    /// Production with no provider key, Program.cs registers the console
    /// sender, which prints one marker line per mail. The test removes every
    /// mail variable from the child environment, so a developer's real key
    /// can never make this test send mail.
    ///
    /// Modul: FOLKIDLE_CLAIM_MP_SERVER_DLL points the test at another build of
    /// the server - how the negative control runs the same test against the
    /// pre-B2 code. Unset, it uses the server this test project builds.
    /// Measured 2026-12-14, three runs each: with B2, 3 x 202 and 17 x 429,
    /// mails 2 + 1 across the two processes, every run; the pre-B2 server
    /// (84892ed7), same test, sent 6, 6 and 7 mails and answered one 500 in
    /// each run - each process honoured the cap on its own and they passed it
    /// together.
    /// </remarks>
    [Collection("Postgres collection")]
    public class GuestClaimMultiProcessTests
    {
        private const string Password = "a long enough password";
        private const string MailMarker = "---- email (development sender; nothing was sent) ----";
        private const int RedisDatabase = 9;
        private static readonly int[] Ports = { 8124, 8125 };

        private readonly PostgresTestFixture _fixture;
        private readonly ITestOutputHelper _output;

        public GuestClaimMultiProcessTests(PostgresTestFixture fixture, ITestOutputHelper output)
        {
            _fixture = fixture;
            _output = output;
        }

        private sealed class ServerProcess : IDisposable
        {
            private readonly Process _process;
            private readonly StringBuilder _log = new();
            private int _mails;

            public ServerProcess(Process process)
            {
                _process = process;
                _process.OutputDataReceived += (_, e) => Collect(e.Data);
                _process.ErrorDataReceived += (_, e) => Collect(e.Data);
                _process.BeginOutputReadLine();
                _process.BeginErrorReadLine();
            }

            private void Collect(string? line)
            {
                if (line == null) return;
                if (line == MailMarker) Interlocked.Increment(ref _mails);
                lock (_log) _log.AppendLine(line);
            }

            public int Mails => Volatile.Read(ref _mails);

            public bool HasExited => _process.HasExited;

            public bool Logged(string text)
            {
                lock (_log) return _log.ToString().Contains(text, StringComparison.Ordinal);
            }

            public string Tail(int lines)
            {
                string all;
                lock (_log) all = _log.ToString();
                var split = all.Split('\n');
                return string.Join("\n", split.Skip(Math.Max(0, split.Length - lines)));
            }

            public async Task<int> WaitForExitAsync(TimeSpan timeout)
            {
                using var cts = new CancellationTokenSource(timeout);
                await _process.WaitForExitAsync(cts.Token);
                _process.WaitForExit(); // drains the redirected output
                return _process.ExitCode;
            }

            public void Dispose()
            {
                try
                {
                    if (!_process.HasExited) _process.Kill(entireProcessTree: true);
                    _process.WaitForExit(10000);
                }
                catch (InvalidOperationException)
                {
                }
                _process.Dispose();
            }
        }

        private static string ServerDll()
        {
            string? overridden = Environment.GetEnvironmentVariable("FOLKIDLE_CLAIM_MP_SERVER_DLL");
            string dll = string.IsNullOrWhiteSpace(overridden)
                ? Path.Combine(AppContext.BaseDirectory, "FolkIdle.Server.dll")
                : overridden;
            Assert.True(File.Exists(dll), $"Server build not found at {dll}.");
            return dll;
        }

        private ServerProcess Launch(string dll, string connection, string redis, int? port, string arguments)
        {
            var info = new ProcessStartInfo("dotnet")
            {
                WorkingDirectory = Path.GetDirectoryName(dll)!,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
            };
            info.ArgumentList.Add(dll);
            if (arguments.Length > 0) info.ArgumentList.Add(arguments);

            // Nothing from the developer's shell that could change what the
            // server is: no mail provider, no production switch, no test
            // identities, no inherited port or database.
            foreach (string name in new[]
            {
                "FOLKIDLE_RESEND_API_KEY", "FOLKIDLE_MAIL_FROM", "DOTNET_ENVIRONMENT", "ASPNETCORE_ENVIRONMENT",
                "FOLKIDLE_TEST_IDENTITIES", "JWT_SECRET_KEY", "FOLKIDLE_HTTP_PORT", "FOLKIDLE_DB_CONN", "REDIS_CONNECTION",
                "FOLKIDLE_ADMIN_KEY",
            })
            {
                info.Environment.Remove(name);
            }
            info.Environment["DOTNET_ENVIRONMENT"] = "Development";
            info.Environment["FOLKIDLE_DB_CONN"] = connection;
            info.Environment["REDIS_CONNECTION"] = redis;
            if (port.HasValue) info.Environment["FOLKIDLE_HTTP_PORT"] = port.Value.ToString();

            var process = Process.Start(info) ?? throw new InvalidOperationException("dotnet did not start.");
            return new ServerProcess(process);
        }

        private static async Task<bool> WaitUntilServingAsync(HttpClient http, int port, ServerProcess server, TimeSpan timeout)
        {
            var until = DateTime.UtcNow + timeout;
            while (DateTime.UtcNow < until && !server.HasExited)
            {
                // Modul: NOT BEFORE IT LISTENS (2026-12-24). On Linux a request that
                // arrives while HttpListener.Start() is still running makes .NET throw
                // ArgumentNullException from its own constructor, and this poll was
                // that request: the server died at start and CI went red.
                if (!server.Logged("Engine started."))
                {
                    await Task.Delay(100);
                    continue;
                }

                try
                {
                    using var response = await http.GetAsync($"http://localhost:{port}/gamedata");
                    if (response.StatusCode == HttpStatusCode.OK) return true;
                }
                catch (HttpRequestException)
                {
                }
                catch (TaskCanceledException)
                {
                }
                await Task.Delay(500);
            }
            return false;
        }

        private static async Task<string> GuestLoginAsync(HttpClient http, int port)
        {
            string body = JsonSerializer.Serialize(new { deviceId = "claim-mp-" + Guid.NewGuid().ToString("N") });
            using var request = new HttpRequestMessage(HttpMethod.Post, $"http://localhost:{port}/api/v1/auth/login")
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json"),
            };
            request.Headers.TryAddWithoutValidation("X-Forwarded-For", "198.51.100.251");
            using var response = await http.SendAsync(request);
            string text = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == HttpStatusCode.OK, $"Guest login answered {(int)response.StatusCode}.");
            using var document = JsonDocument.Parse(text);
            foreach (var property in document.RootElement.EnumerateObject())
            {
                if (string.Equals(property.Name, "token", StringComparison.OrdinalIgnoreCase)) return property.Value.GetString()!;
            }
            throw new InvalidOperationException("The login answer has no token.");
        }

        private static Guid AccountIdOf(string jwt)
        {
            string payload = jwt.Split('.')[1].Replace('-', '+').Replace('_', '/');
            payload = payload.PadRight(payload.Length + (4 - payload.Length % 4) % 4, '=');
            using var document = JsonDocument.Parse(Convert.FromBase64String(payload));
            if (document.RootElement.TryGetProperty("aid", out var aid) && Guid.TryParse(aid.GetString(), out var id)) return id;
            throw new InvalidOperationException("No account id in the token.");
        }

        private static HttpRequestMessage StartRequest(int port, string jwt, int clientNumber, string? email = null)
        {
            string json = JsonSerializer.Serialize(new
            {
                email = email ?? $"claimmp_{Guid.NewGuid():N}@example.com",
                username = "m" + Guid.NewGuid().ToString("N").Substring(0, 12),
                password = Password,
            });
            var request = new HttpRequestMessage(HttpMethod.Post, $"http://localhost:{port}/api/v1/auth/claim-guest")
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json"),
            };
            request.Headers.TryAddWithoutValidation("Authorization", "Bearer " + jwt);
            request.Headers.TryAddWithoutValidation("X-Forwarded-For", $"198.51.100.{clientNumber % 250 + 1}");
            return request;
        }

        [Fact]
        public async Task TwentyConcurrentStarts_OnTwoServerProcesses_SendExactlyThreeMails()
        {
            string dll = ServerDll();
            string database = "folkidle_claim_mp_" + Guid.NewGuid().ToString("N").Substring(0, 12);
            var builder = new NpgsqlConnectionStringBuilder(_fixture.ConnectionString) { Database = database };
            string connection = builder.ConnectionString;
            string redisConfig = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>().Configuration
                + $",defaultDatabase={RedisDatabase}";

            await using (var admin = new NpgsqlConnection(_fixture.ConnectionString))
            {
                await admin.OpenAsync();
                await using var create = new NpgsqlCommand($"CREATE DATABASE \"{database}\"", admin);
                await create.ExecuteNonQueryAsync();
            }

            var servers = new List<ServerProcess>();
            Guid accountId = Guid.Empty;
            try
            {
                using (var migrate = Launch(dll, connection, redisConfig, null, "--migrate"))
                {
                    int code = await migrate.WaitForExitAsync(TimeSpan.FromMinutes(4));
                    Assert.True(code == 0, "--migrate failed:\n" + migrate.Tail(40));
                }

                // Modul: ONE AT A TIME. Two servers started together on an
                // empty database both run DbSeeder and the loser dies on a
                // unique key (IX_CommodityRecords_PlayerId_ItemId) - seen
                // here 2026-12-14, a startup race outside B2 and recorded in
                // the post-RC13 report. The second process starts once the
                // first serves; the claim starts below still overlap fully.
                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
                for (int i = 0; i < Ports.Length; i++)
                {
                    servers.Add(Launch(dll, connection, redisConfig, Ports[i], string.Empty));
                    bool up = await WaitUntilServingAsync(http, Ports[i], servers[i], TimeSpan.FromMinutes(3));
                    Assert.True(up, $"Server on {Ports[i]} never served /gamedata:\n" + servers[i].Tail(40));
                }

                string jwt = await GuestLoginAsync(http, Ports[0]);
                accountId = AccountIdOf(jwt);

                // Warm both processes up on the claim route itself (an
                // invalid address answers 400 before anything is reserved),
                // so the first process to have JIT-compiled the path does not
                // win every race simply by being warm.
                for (int i = 0; i < Ports.Length; i++)
                {
                    for (int w = 0; w < 3; w++)
                    {
                        using var warm = StartRequest(Ports[i], jwt, 200 + i * 10 + w, "not-an-address");
                        using var warmAnswer = await http.SendAsync(warm);
                        Assert.Equal(HttpStatusCode.BadRequest, warmAnswer.StatusCode);
                    }
                }

                // Every request is built before any is sent, so the twenty
                // leave together rather than as the loop reaches them.
                var requests = Enumerable.Range(0, 20).Select(i => StartRequest(Ports[i % 2], jwt, i)).ToList();
                var answers = await Task.WhenAll(requests.Select(async r =>
                {
                    using (r)
                    using (var response = await http.SendAsync(r))
                    {
                        return response.StatusCode;
                    }
                }));

                // The console sender writes the marker before the start
                // answers, but the child's pipe may deliver it a moment later.
                for (int wait = 0; wait < 20 && servers.Sum(s => s.Mails) < 3; wait++) await Task.Delay(100);
                await Task.Delay(500);

                int mails = servers.Sum(s => s.Mails);
                string spread = string.Join(", ", answers.GroupBy(a => (int)a).OrderBy(g => g.Key).Select(g => $"{g.Count()} x {g.Key}"));
                _output.WriteLine($"answers: {spread}; mails: {servers[0].Mails} + {servers[1].Mails}");

                long rowCount;
                await using (var check = new NpgsqlConnection(connection))
                {
                    await check.OpenAsync();
                    await using var read = new NpgsqlCommand(
                        "SELECT \"MailsSentInWindow\" FROM guest_account_claims WHERE \"AccountId\" = @a", check);
                    read.Parameters.AddWithValue("a", accountId);
                    rowCount = Convert.ToInt64(await read.ExecuteScalarAsync() ?? -1L);
                }
                var redisDb = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>().GetDatabase(RedisDatabase);
                long reserved = (long)await redisDb.StringGetAsync(GuestClaimMailCap.AccountKey(accountId));

                Assert.Equal(3, mails);
                Assert.Equal(3, answers.Count(a => a == HttpStatusCode.Accepted));
                Assert.Equal(17, answers.Count(a => a == (HttpStatusCode)429));
                Assert.Equal(3L, rowCount);
                Assert.Equal(3L, reserved);
            }
            finally
            {
                foreach (var server in servers) server.Dispose();
                if (accountId != Guid.Empty)
                {
                    var redisDb = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>().GetDatabase(RedisDatabase);
                    await redisDb.KeyDeleteAsync(GuestClaimMailCap.AccountKey(accountId));
                }
                await using var admin = new NpgsqlConnection(_fixture.ConnectionString);
                await admin.OpenAsync();
                await using var drop = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{database}\" WITH (FORCE)", admin);
                await drop.ExecuteNonQueryAsync();
            }
        }
        // A Redis restart without persistence, for this test's own logical
        // database only (9): every key in it is deleted. A script rather than
        // FLUSHDB, which the shared fixture connection may not be allowed.
        private static Task EmptyRedisDatabaseAsync(IDatabase db)
            => db.ScriptEvaluateAsync("for _, k in ipairs(redis.call('KEYS', '*')) do redis.call('DEL', k) end return 0");

        // Modul: THE CRASH BETWEEN THE MAIL AND THE COMMIT, WITH REAL
        // PROCESSES (owner review of 2026-12-14: "restart aplikace nemá vlastní
        // reprodukční test"). The owner's sequence, step by step:
        //   1. Postgres reserves the mail (ReserveMailAsync);
        //   2. the mail leaves (the console sender's marker);
        //   3. the process dies before its remaining step, the commit;
        //   4. Redis restarts (its logical database is emptied);
        //   5. a new process starts on the same database;
        //   6. the guest repeats the request.
        // Only three mails may ever leave in the hour.
        //
        // Step 3 is made exact, not raced: a trigger THIS TEST installs holds
        // the commit's UPDATE (the statement that writes the link's hash) in
        // pg_sleep, the test sees that statement waiting in pg_stat_activity,
        // kills the server process, and terminates the waiting backend - the
        // statement is aborted, as if it had never been sent. Nothing in the
        // server knows about the trigger; it is dropped before the restart.
        [Fact]
        public async Task AProcessKilledAfterTheMailLeft_ThenRedisAndTheAppRestart_StillThreeMails()
        {
            string dll = ServerDll();
            string database = "folkidle_claim_crash_" + Guid.NewGuid().ToString("N").Substring(0, 12);
            var builder = new NpgsqlConnectionStringBuilder(_fixture.ConnectionString) { Database = database };
            string connection = builder.ConnectionString;
            var multiplexer = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();
            string redisConfig = multiplexer.Configuration + $",defaultDatabase={RedisDatabase}";
            var redisDb = multiplexer.GetDatabase(RedisDatabase);
            const string Address = "claimcrash@example.com";

            await using (var admin = new NpgsqlConnection(_fixture.ConnectionString))
            {
                await admin.OpenAsync();
                await using var create = new NpgsqlCommand($"CREATE DATABASE \"{database}\"", admin);
                await create.ExecuteNonQueryAsync();
            }

            async Task ExecAsync(string sql)
            {
                await using var c = new NpgsqlConnection(connection);
                await c.OpenAsync();
                await using var cmd = new NpgsqlCommand(sql, c);
                await cmd.ExecuteNonQueryAsync();
            }
            async Task<(int Mails, string TokenHash)> RowAsync(Guid account)
            {
                await using var c = new NpgsqlConnection(connection);
                await c.OpenAsync();
                await using var cmd = new NpgsqlCommand(
                    "SELECT \"MailsSentInWindow\", \"TokenHash\" FROM guest_account_claims WHERE \"AccountId\" = @a", c);
                cmd.Parameters.AddWithValue("a", account);
                await using var r = await cmd.ExecuteReaderAsync();
                return await r.ReadAsync() ? (r.GetInt32(0), r.GetString(1)) : (-1, "<no row>");
            }

            ServerProcess? first = null, second = null;
            Guid accountId = Guid.Empty;
            try
            {
                using (var migrate = Launch(dll, connection, redisConfig, null, "--migrate"))
                {
                    int code = await migrate.WaitForExitAsync(TimeSpan.FromMinutes(4));
                    Assert.True(code == 0, "--migrate failed:\n" + migrate.Tail(40));
                }

                using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
                first = Launch(dll, connection, redisConfig, Ports[0], string.Empty);
                Assert.True(await WaitUntilServingAsync(http, Ports[0], first, TimeSpan.FromMinutes(3)), "first server never served:\n" + first.Tail(40));
                string jwt = await GuestLoginAsync(http, Ports[0]);
                accountId = AccountIdOf(jwt);

                // The hold: only the commit changes the link's hash.
                await ExecAsync(@"
CREATE FUNCTION test_hold_claim_commit() RETURNS trigger AS $$
BEGIN
  IF NEW.""TokenHash"" <> '' AND NEW.""TokenHash"" IS DISTINCT FROM OLD.""TokenHash"" THEN PERFORM pg_sleep(300); END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER test_hold_claim_commit BEFORE UPDATE ON guest_account_claims
  FOR EACH ROW EXECUTE FUNCTION test_hold_claim_commit();");

                // 1-2: the start reserves and mails, then hangs in its commit.
                using var crashClient = new HttpClient { Timeout = TimeSpan.FromMinutes(6) };
                var request = StartRequest(Ports[0], jwt, 1, Address);
                var pendingAnswer = crashClient.SendAsync(request);
                for (int i = 0; i < 100 && first.Mails < 1; i++) await Task.Delay(100);
                Assert.Equal(1, first.Mails);

                int heldPid = 0;
                for (int i = 0; i < 100 && heldPid == 0; i++)
                {
                    await using var a = new NpgsqlConnection(_fixture.ConnectionString);
                    await a.OpenAsync();
                    await using var q = new NpgsqlCommand(
                        "SELECT pid FROM pg_stat_activity WHERE datname = @d AND state = 'active' AND query LIKE '%UPDATE guest_account_claims SET%' LIMIT 1", a);
                    q.Parameters.AddWithValue("d", database);
                    heldPid = Convert.ToInt32(await q.ExecuteScalarAsync() ?? 0);
                    if (heldPid == 0) await Task.Delay(100);
                }
                Assert.True(heldPid != 0, "the commit was never seen waiting");
                var reserved = await RowAsync(accountId);
                Assert.Equal((1, string.Empty), reserved);

                // 3: the process dies; its statement dies with its connection.
                first.Dispose();
                await using (var a = new NpgsqlConnection(_fixture.ConnectionString))
                {
                    await a.OpenAsync();
                    await using var kill = new NpgsqlCommand($"SELECT pg_terminate_backend({heldPid})", a);
                    await kill.ExecuteScalarAsync();
                }
                try { using var lost = await pendingAnswer; _output.WriteLine($"the killed start answered {(int)lost.StatusCode}"); }
                catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { _output.WriteLine("the killed start got no answer: " + ex.GetType().Name); }
                await ExecAsync("DROP TRIGGER test_hold_claim_commit ON guest_account_claims; DROP FUNCTION test_hold_claim_commit();");
                var afterCrash = await RowAsync(accountId);
                Assert.Equal((1, string.Empty), afterCrash); // counted, no link: the mailed link is dead

                // 4: Redis restarts with no persistence - everything in it is gone.
                long accountKeyBefore = (long)await redisDb.StringGetAsync(GuestClaimMailCap.AccountKey(accountId));
                await EmptyRedisDatabaseAsync(redisDb);
                Assert.False(await redisDb.KeyExistsAsync(GuestClaimMailCap.AccountKey(accountId)));

                // 5: a new process, same database, same port.
                second = Launch(dll, connection, redisConfig, Ports[0], string.Empty);
                Assert.True(await WaitUntilServingAsync(http, Ports[0], second, TimeSpan.FromMinutes(3)), "second server never served:\n" + second.Tail(40));

                // 6: the guest repeats the same request, then twice more.
                var answers = new List<HttpStatusCode>();
                for (int i = 0; i < 3; i++)
                {
                    using var again = StartRequest(Ports[0], jwt, 10 + i, Address);
                    using var answer = await http.SendAsync(again);
                    answers.Add(answer.StatusCode);
                }
                for (int wait = 0; wait < 20 && second.Mails < 2; wait++) await Task.Delay(100);
                await Task.Delay(500);
                var final = await RowAsync(accountId);
                _output.WriteLine($"redis account count before the restart {accountKeyBefore}; answers after: {string.Join(", ", answers.Select(a => (int)a))}; mails {1} + {second.Mails}; row {final.Mails}, link stored {final.TokenHash.Length > 0}");

                Assert.Equal(new[] { HttpStatusCode.Accepted, HttpStatusCode.Accepted, (HttpStatusCode)429 }, answers);
                Assert.Equal(2, second.Mails);
                Assert.Equal(3, final.Mails);
                Assert.NotEqual(string.Empty, final.TokenHash);
            }
            finally
            {
                first?.Dispose();
                second?.Dispose();
                await EmptyRedisDatabaseAsync(redisDb);
                await using var admin = new NpgsqlConnection(_fixture.ConnectionString);
                await admin.OpenAsync();
                await using var drop = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{database}\" WITH (FORCE)", admin);
                await drop.ExecuteNonQueryAsync();
            }
        }

    }
}
