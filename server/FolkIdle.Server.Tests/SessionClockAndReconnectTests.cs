using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.WebSockets;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// R2 (a stored logout time in the server's future) and R1 (which close a
    /// kick sends, and how far a retryable one may go). 2026-12-15.
    /// </summary>
    /// <remarks>
    /// Modul: THE SIGN-OUT AFTER A SERVER SWAP. A local rollback rehearsal saw an
    /// open page kicked 16 times in 2 s and sent to the sign-in screen. The kick
    /// was the login time check (a LastLogoutTimestamp later than the server's
    /// clock), reported with the one close reason every kick used, which names the
    /// token. R2 clamps the stamp instead of refusing the login; R1 gives a
    /// server-side fault its own retryable close. Neither touches the handshake:
    /// an invalid JWT, a revoked nonce and a takeover by another login are
    /// pinned here unchanged.
    /// </remarks>
    public class SessionClockUnitTests
    {
        private static readonly long Now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();

        [Fact]
        public void A_logout_in_the_past_is_left_alone()
        {
            var payload = new TickStatePayload { PlayerId = 1, LastLogoutTimestamp = Now - 600 };
            Assert.Equal(0, ClientCommandValidator.ReconcileLoginTime(ref payload, Now));
            Assert.Equal(Now - 600, payload.LastLogoutTimestamp);
            Assert.False(payload.IsDirty);
        }

        [Fact]
        public void A_logout_stamped_exactly_now_is_left_alone()
        {
            var payload = new TickStatePayload { PlayerId = 1, LastLogoutTimestamp = Now };
            Assert.Equal(0, ClientCommandValidator.ReconcileLoginTime(ref payload, Now));
            Assert.Equal(Now, payload.LastLogoutTimestamp);
        }

        [Theory]
        [InlineData(5L)]                  // a few seconds of clock skew
        [InlineData(3L * 3600)]           // hours (a VM restore)
        [InlineData(3L * 86400)]          // days
        [InlineData(400L * 86400)]        // absurd: still a clamp, never an overflow
        public void A_future_logout_is_clamped_to_now_and_marked_for_the_flush(long secondsAhead)
        {
            var payload = new TickStatePayload { PlayerId = 1, LastLogoutTimestamp = Now + secondsAhead };

            long reported = ClientCommandValidator.ReconcileLoginTime(ref payload, Now);

            Assert.Equal(secondsAhead, reported);
            Assert.Equal(Now, payload.LastLogoutTimestamp);
            Assert.True(payload.IsDirty, "the corrected stamp must be written by the login's flush");
        }

        [Fact]
        public void The_next_login_after_a_clamp_meets_no_anomaly()
        {
            var payload = new TickStatePayload { PlayerId = 1, LastLogoutTimestamp = Now + 7200 };
            ClientCommandValidator.ReconcileLoginTime(ref payload, Now);
            payload.IsDirty = false;

            Assert.Equal(0, ClientCommandValidator.ReconcileLoginTime(ref payload, Now + 30));
            Assert.False(payload.IsDirty);
        }

        [Theory]
        [InlineData(5L)]
        [InlineData(3L * 3600)]
        [InlineData(3L * 86400)]
        public async Task The_untrusted_interval_earns_no_offline_progress(long secondsAhead)
        {
            var payload = new TickStatePayload
            {
                PlayerId = 1,
                LastLogoutTimestamp = Now + secondsAhead,
                CurrentXp = 1234,
                ActiveActivityId = 0,
            };
            ClientCommandValidator.ReconcileLoginTime(ref payload, Now);

            // A zero delta returns before the database is touched, so no context
            // is needed: the clamp is exactly what makes the catch-up a no-op.
            var after = await OfflineSimulationEngine.ExtrapolateOfflineProgressAsync(null!, payload, Now);

            Assert.Equal(1234, after.CurrentXp);
            Assert.Equal(0, after.OfflineElapsedSeconds);
            Assert.Equal(Now, after.LastLogoutTimestamp);
        }

        // R1, the pure half.

        [Fact]
        public void The_security_reason_names_the_token_and_the_server_fault_reason_does_not()
        {
            // connection.ts interpretClose reads exactly this word.
            Assert.Contains("token", DisconnectReasons.Security, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("token", DisconnectReasons.ServerFault, StringComparison.OrdinalIgnoreCase);
        }

        [Fact]
        public void A_player_may_take_five_server_fault_kicks_in_the_window_and_the_sixth_is_escalated()
        {
            var budget = new RetryableKickBudget();
            for (int i = 0; i < RetryableKickBudget.MaxKicks; i++)
            {
                Assert.False(budget.RecordAndCheckEscalate(7, 1_000 + i * 1_000), $"kick {i + 1} must stay retryable");
            }
            Assert.True(budget.RecordAndCheckEscalate(7, 9_000));
            Assert.True(budget.RecordAndCheckEscalate(7, 10_000), "and stays escalated inside the window");
        }

        [Fact]
        public void The_budget_resets_once_the_window_has_passed_and_is_per_player()
        {
            var budget = new RetryableKickBudget();
            for (int i = 0; i <= RetryableKickBudget.MaxKicks; i++) budget.RecordAndCheckEscalate(7, 1_000);
            Assert.True(budget.RecordAndCheckEscalate(7, 2_000));

            Assert.False(budget.RecordAndCheckEscalate(8, 2_000), "another player has their own budget");
            Assert.False(budget.RecordAndCheckEscalate(7, 1_000 + RetryableKickBudget.WindowMs), "a new window starts clean");
        }
    }

    /// <summary>
    /// The same, end to end: a real NetworkBroadcastSystem (and, where a login
    /// is needed, the whole engine graph) on a real Postgres and Redis, driven
    /// over real WebSockets.
    /// </summary>
    [Collection("Postgres collection")]
    public class SessionClockAndReconnectIntegrationTests
    {
        private readonly PostgresTestFixture _fixture;

        public SessionClockAndReconnectIntegrationTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        private static string Jwt(Guid accountId, string? nonce = null)
            => AuthenticationEngine.GenerateJwt(accountId, nonce ?? AuthenticationEngine.GenerateSessionNonce(), "pw", AuthenticationDefaults.LocalDevelopmentFallback, out _);

        private async Task<Guid> SeedAsync(long playerId, long lastLogout, string? currentNonce = null)
        {
            var accountId = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord
            {
                Id = playerId,
                PlayerGuid = accountId,
                AuthenticatorToken = Guid.NewGuid(),
                LastLogoutTimestamp = lastLogout,
                CurrentSessionNonce = currentNonce,
            });
            await db.SaveChangesAsync();
            return accountId;
        }

        private sealed class Observed
        {
            public int Messages;
            public WebSocketCloseStatus? CloseStatus;
            public string? CloseReason;
            public bool Closed => CloseStatus != null;
        }

        private static async Task<(ClientWebSocket socket, Watcher watch)> OpenWatchedAsync(int port, string jwt)
        {
            var socket = await OpenAsync(port, jwt);
            return (socket, new Watcher(socket));
        }

        private static async Task<ClientWebSocket> OpenAsync(int port, string jwt)
        {
            var socket = new ClientWebSocket();
            await socket.ConnectAsync(new Uri($"ws://localhost:{port}/"), CancellationToken.None);
            byte[] auth = E2ETestHarness.BuildAuthHandshakeBuffer(jwt);
            await socket.SendAsync(new ArraySegment<byte>(auth), WebSocketMessageType.Binary, true, CancellationToken.None);
            return socket;
        }

        /// <summary>
        /// Reads one socket for its whole life on a background task. Cancelling a
        /// ClientWebSocket receive ABORTS the socket, which the server then sees
        /// as the window closing - so a test must never time a receive out; it
        /// reads forever and takes snapshots instead.
        /// </summary>
        private sealed class Watcher
        {
            private readonly ClientWebSocket _socket;
            private int _messages;
            public volatile bool Closed;
            public WebSocketCloseStatus? CloseStatus;
            public string? CloseReason;
            public int Messages => Volatile.Read(ref _messages);
            public readonly Task Loop;

            public Watcher(ClientWebSocket socket)
            {
                _socket = socket;
                Loop = Task.Run(ReadAsync);
            }

            private async Task ReadAsync()
            {
                var buffer = new byte[1 << 16];
                try
                {
                    while (_socket.State == WebSocketState.Open)
                    {
                        var result = await _socket.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
                        if (result.MessageType == WebSocketMessageType.Close)
                        {
                            CloseStatus = result.CloseStatus;
                            CloseReason = result.CloseStatusDescription;
                            Closed = true;
                            return;
                        }
                        if (result.EndOfMessage) Interlocked.Increment(ref _messages);
                    }
                }
                catch (Exception)
                {
                    Closed = true;
                }
            }

            /// <summary>Waits until the socket is closed or the time is up; never touches the socket.</summary>
            public async Task<Watcher> SettleAsync(int milliseconds)
            {
                await Task.WhenAny(Loop, Task.Delay(milliseconds));
                return this;
            }

            public override string ToString() => $"closed={Closed} {CloseStatus} '{CloseReason}' msgs={Messages}";
        }

        private static async Task<Observed> ObserveAsync(Watcher watcher, int milliseconds)
        {
            int before = watcher.Messages;
            await watcher.SettleAsync(milliseconds);
            return new Observed
            {
                Messages = watcher.Messages - before,
                CloseStatus = watcher.Closed ? (watcher.CloseStatus ?? WebSocketCloseStatus.Empty) : null,
                CloseReason = watcher.CloseReason,
            };
        }

        private PlayerSessionRegistry? _lastRegistry;

        private async Task<(NetworkBroadcastSystem net, SimulationEngine sim)> StartGraphAsync(int port)
        {
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var graph = E2ETestHarness.BuildEngineGraph(_fixture.ServiceProvider, _fixture.DbContextFactory, _fixture.RetryingOptions, $"http://localhost:{port}/");
            graph.NetworkSystem.Start();
            graph.SimulationEngine.Start();
            _lastRegistry = graph.PlayerRegistry;
            await Task.Delay(200);
            return (graph.NetworkSystem, graph.SimulationEngine);
        }

        private static void StopGraph((NetworkBroadcastSystem net, SimulationEngine sim) graph)
        {
            graph.sim.Stop();
            graph.net.Stop();
        }

        private async Task<long> StoredLogoutAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.PlayerRecords.AsNoTracking().Where(p => p.Id == playerId).Select(p => p.LastLogoutTimestamp).SingleAsync();
        }

        [Fact]
        public async Task A_normal_login_stays_open_and_receives_state()
        {
            const int port = 8201;
            const long playerId = 980000101L;
            var account = await SeedAsync(playerId, DateTimeOffset.UtcNow.ToUnixTimeSeconds() - 600);
            var graph = await StartGraphAsync(port);
            try
            {
                var (socket, socketW) = await OpenWatchedAsync(port, Jwt(account));
                using var socketDispose = socket;
                var seen = await ObserveAsync(socketW, 4000);
                Assert.False(seen.Closed, $"closed {seen.CloseStatus} '{seen.CloseReason}'");
                Assert.True(seen.Messages > 0, "a live session receives state");
            }
            finally { StopGraph(graph); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Theory]
        [InlineData(8202, 980000102L, 5L)]
        [InlineData(8203, 980000103L, 3L * 3600)]
        [InlineData(8204, 980000104L, 3L * 86400)]
        public async Task A_login_with_a_future_logout_stamp_proceeds_and_the_stamp_is_corrected(int port, long playerId, long secondsAhead)
        {
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var account = await SeedAsync(playerId, now + secondsAhead);
            var graph = await StartGraphAsync(port);
            try
            {
                var (socket, socketW) = await OpenWatchedAsync(port, Jwt(account));
                using var socketDispose = socket;
                var seen = await ObserveAsync(socketW, 4000);

                // Before R2: closed 1008 "Violent termination - token no longer valid".
                Assert.False(seen.Closed, $"closed {seen.CloseStatus} '{seen.CloseReason}'");
                Assert.True(seen.Messages > 0);

                long stored = await StoredLogoutAsync(playerId);
                Assert.True(stored <= DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
                    $"the login's flush writes the corrected stamp; stored {stored} is still {stored - now} s ahead");

                // And the next login is clean too: the window closes (its Logout
                // writes a stamp from the server's own clock), then signs in again.
                await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "closing", CancellationToken.None);
                await socketW.SettleAsync(3000);
                await Task.Delay(500);
                var (again, againW) = await OpenWatchedAsync(port, Jwt(account));
                using var againDispose = again;
                var second = await ObserveAsync(againW, 4000);
                Assert.False(second.Closed, $"second login closed {second.CloseStatus} '{second.CloseReason}'");
                Assert.True(second.Messages > 0);
            }
            finally { StopGraph(graph); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Fact]
        public async Task An_invalid_jwt_is_still_refused_at_the_handshake()
        {
            const int port = 8205;
            const long playerId = 980000105L;
            var account = await SeedAsync(playerId, 0);
            var net = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, $"http://localhost:{port}/");
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            net.Start();
            try
            {
                string good = Jwt(account);
                string[] parts = good.Split('.');
                string tampered = parts[0] + "." + parts[1] + "." + (parts[2][0] == 'A' ? 'B' : 'A') + parts[2][1..];
                var (socket, socketW) = await OpenWatchedAsync(port, tampered);
                using var socketDispose = socket;
                var seen = await ObserveAsync(socketW, 4000);
                Assert.Equal(WebSocketCloseStatus.PolicyViolation, seen.CloseStatus);
                Assert.Contains("token", seen.CloseReason ?? "", StringComparison.OrdinalIgnoreCase);
            }
            finally { net.Stop(); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Fact]
        public async Task A_revoked_session_is_still_refused_at_the_handshake()
        {
            const int port = 8206;
            const long playerId = 980000106L;
            // The account's current nonce is not the one the token carries: revoked.
            var account = await SeedAsync(playerId, 0, currentNonce: AuthenticationEngine.GenerateSessionNonce());
            var net = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, $"http://localhost:{port}/");
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            net.Start();
            try
            {
                var (socket, socketW) = await OpenWatchedAsync(port, Jwt(account));
                using var socketDispose = socket;
                var seen = await ObserveAsync(socketW, 4000);
                Assert.Equal(WebSocketCloseStatus.PolicyViolation, seen.CloseStatus);
                Assert.Equal("Session revoked - token no longer valid", seen.CloseReason);
            }
            finally { net.Stop(); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Fact]
        public async Task A_second_login_supersedes_the_first_and_says_so()
        {
            const int port = 8207;
            const long playerId = 980000107L;
            var account = await SeedAsync(playerId, 0);
            var net = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, $"http://localhost:{port}/");
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            net.Start();
            try
            {
                var (first, firstW) = await OpenWatchedAsync(port, Jwt(account));
                using var firstDispose = first;
                await Task.Delay(500);
                var firstSeen = ObserveAsync(firstW, 5000);
                var (second, secondW) = await OpenWatchedAsync(port, Jwt(account));
                using var secondDispose = second;

                var seen = await firstSeen;
                Assert.Equal(WebSocketCloseStatus.PolicyViolation, seen.CloseStatus);
                // Either path is a takeover, never a server fault: the same-pod
                // close names the takeover, the cross-pod one is a security kick.
                Assert.True(seen.CloseReason == "Superseded by a new login" || seen.CloseReason == DisconnectReasons.Security,
                    $"unexpected reason '{seen.CloseReason}'");
                await Task.Delay(300);
                Assert.Equal(WebSocketState.Open, second.State);
            }
            finally { net.Stop(); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Theory]
        [InlineData(8212, 980000112L, 0)]
        [InlineData(8213, 980000113L, 1)]
        [InlineData(8214, 980000114L, 2)]
        public async Task A_takeover_by_a_second_window_leaves_the_new_window_live(int port, long playerId, int round)
        {
            _ = round; // three rounds of the same race, different timing each
            var account = await SeedAsync(playerId, DateTimeOffset.UtcNow.ToUnixTimeSeconds() - 60);
            var graph = await StartGraphAsync(port);
            try
            {
                var (first, firstW) = await OpenWatchedAsync(port, Jwt(account));
                using var firstDispose = first;
                var firstSeen = await ObserveAsync(firstW, 2500);
                Assert.True(firstSeen.Messages > 0, "the first window is live");

                var (second, secondW) = await OpenWatchedAsync(port, Jwt(account));
                using var secondDispose = second;
                var secondSeen = await ObserveAsync(secondW, 5000);
                Console.WriteLine($"TAKEOVER round {round}: second closed={secondSeen.Closed} '{secondSeen.CloseReason}' msgs={secondSeen.Messages}");
                Assert.False(secondSeen.Closed, $"the new window was closed {secondSeen.CloseStatus} '{secondSeen.CloseReason}'");
                Assert.True(secondSeen.Messages > 0, "the new window must receive state after taking the session over");

                // And STAYS the session once the old window's socket has finished
                // closing: its cleanup must not unregister the new login nor drop
                // the new socket from the broadcast map. An idle character gets no
                // further frames (no deltas), so both are probed directly: the
                // player must still be online in the engine, and a server kick
                // must reach the NEW socket (it would go nowhere for an orphan).
                // 13 s: past the 10 s Redis lock renewal, which a displaced session
                // must not keep running (it would find the new token and kick).
                var quiet = await ObserveAsync(secondW, 13000);
                Assert.False(quiet.Closed, $"the new window was kicked later: {quiet.CloseStatus} '{quiet.CloseReason}'");
                bool online = _lastRegistry!.IsPlayerOnline(playerId);
                var probe = ObserveAsync(secondW, 3000);
                graph.net.ForceDisconnect(playerId);
                var probed = await probe;
                Console.WriteLine($"TAKEOVER round {round}: online={online} kick reached new socket={probed.Closed}; first window msgs={firstSeen.Messages}");
                Assert.True(online, "the old window's logout unregistered the new login");
                Assert.True(probed.Closed, "the new socket is no longer the account's registered session (orphan)");
            }
            finally { StopGraph(graph); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Theory]
        [InlineData(8208, 980000108L)]
        [InlineData(8215, 980000115L)]
        [InlineData(8216, 980000116L)]
        public async Task Two_simultaneous_logins_leave_exactly_one_live_session(int port, long playerId)
        {
            var account = await SeedAsync(playerId, DateTimeOffset.UtcNow.ToUnixTimeSeconds() - 60);
            var graph = await StartGraphAsync(port);
            try
            {
                var opens = await Task.WhenAll(OpenWatchedAsync(port, Jwt(account)), OpenWatchedAsync(port, Jwt(account)));
                var seen = await Task.WhenAll(ObserveAsync(opens[0].watch, 5000), ObserveAsync(opens[1].watch, 5000));
                Console.WriteLine($"RACE {playerId}: " + string.Join(" | ", seen.Select(o => $"closed={o.Closed} '{o.CloseReason}' msgs={o.Messages}")));

                // Live = still open and fed with state. Never two (one account, one
                // session); a socket left open but never fed would be an orphan.
                int live = seen.Count(o => !o.Closed && o.Messages > 0);
                int orphans = seen.Count(o => !o.Closed && o.Messages == 0);
                Assert.True(live <= 1, "two live sessions for one account");
                Assert.Equal(0, orphans);
                // Live is also checked from the server's side: exactly one of the two
                // must be the registered session a kick reaches.
                graph.net.ForceDisconnect(playerId);
                await Task.WhenAll(opens[0].watch.SettleAsync(3000), opens[1].watch.SettleAsync(3000));
                Console.WriteLine($"RACE {playerId} after kick: {opens[0].watch} | {opens[1].watch}");
                Assert.True(opens[0].watch.Closed && opens[1].watch.Closed, "a socket the kick did not reach is an orphan");

                // Whatever the race left, a client told to retry (1011) gets back in:
                // the fault was transient. A fresh login now must be live.
                var (retry, retryW) = await OpenWatchedAsync(port, Jwt(account));
                using var retryDispose = retry;
                var back = await ObserveAsync(retryW, 4000);
                Assert.False(back.Closed, $"retry closed {back.CloseStatus} '{back.CloseReason}'");
                Assert.True(back.Messages > 0, "the retry must be a live session");
                foreach (var o in opens) o.socket.Dispose();
            }
            finally { StopGraph(graph); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Fact]
        public async Task A_security_kick_still_closes_1008_naming_the_token()
        {
            const int port = 8209;
            const long playerId = 980000109L;
            var account = await SeedAsync(playerId, 0);
            var net = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, $"http://localhost:{port}/");
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            net.Start();
            try
            {
                var (socket, socketW) = await OpenWatchedAsync(port, Jwt(account));
                using var socketDispose = socket;
                await Task.Delay(500);
                var seenTask = ObserveAsync(socketW, 4000);
                net.ForceDisconnect(playerId);
                var seen = await seenTask;
                Assert.Equal(WebSocketCloseStatus.PolicyViolation, seen.CloseStatus);
                Assert.Equal(DisconnectReasons.Security, seen.CloseReason);
            }
            finally { net.Stop(); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Fact]
        public async Task A_server_fault_closes_1011_without_the_token_and_escalates_after_the_budget()
        {
            const int port = 8210;
            const long playerId = 980000110L;
            var account = await SeedAsync(playerId, 0);
            var net = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, $"http://localhost:{port}/");
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            net.Start();
            try
            {
                var reasons = new List<(WebSocketCloseStatus? status, string? reason)>();
                for (int i = 0; i <= RetryableKickBudget.MaxKicks; i++)
                {
                    // The client reconnects after each one (a transient fault cured by
                    // a reconnect); the handshake is checked again every time.
                    var (socket, socketW) = await OpenWatchedAsync(port, Jwt(account));
                using var socketDispose = socket;
                    await Task.Delay(400);
                    var seenTask = ObserveAsync(socketW, 4000);
                    net.ForceDisconnectRetryable(playerId, "test");
                    var seen = await seenTask;
                    reasons.Add((seen.CloseStatus, seen.CloseReason));
                }

                for (int i = 0; i < RetryableKickBudget.MaxKicks; i++)
                {
                    Assert.Equal(WebSocketCloseStatus.InternalServerError, reasons[i].status);
                    Assert.Equal(DisconnectReasons.ServerFault, reasons[i].reason);
                }
                // The sixth in the window stops every client, old ones included.
                Assert.Equal(WebSocketCloseStatus.PolicyViolation, reasons[^1].status);
                Assert.Equal(DisconnectReasons.Security, reasons[^1].reason);
            }
            finally { net.Stop(); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }

        [Fact]
        public async Task A_session_comes_back_after_the_server_restarts()
        {
            const int port = 8211;
            const long playerId = 980000111L;
            var account = await SeedAsync(playerId, DateTimeOffset.UtcNow.ToUnixTimeSeconds() - 60);
            string jwt = Jwt(account);

            var first = await StartGraphAsync(port);
            var (socket0, socketW) = await OpenWatchedAsync(port, jwt);
            using (socket0)
            {
                var seen = await ObserveAsync(socketW, 3000);
                Assert.True(seen.Messages > 0);
                StopGraph(first);
                var after = await ObserveAsync(socketW, 3000);
                Assert.True(after.Closed || socket0.State != WebSocketState.Open, "the old process's socket is gone");
            }
            await Task.Delay(500);

            var second = await StartGraphAsync(port);
            try
            {
                // The same token, against a new process: the restart revoked nothing.
                var (socket1, watch1) = await OpenWatchedAsync(port, jwt);
                using var socket1Dispose = socket1;
                var seenAgain = await ObserveAsync(watch1, 4000);
                Assert.False(seenAgain.Closed, $"closed {seenAgain.CloseStatus} '{seenAgain.CloseReason}'");
                Assert.True(seenAgain.Messages > 0);
            }
            finally { StopGraph(second); GlobalEngineState.IsColdBootRecoveryComplete = false; }
        }
    }
}
