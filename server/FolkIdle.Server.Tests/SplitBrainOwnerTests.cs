using System;
using System.Linq;
using System.Net.WebSockets;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// F1 (owner, 2026-12-15): a decision about a PAYLOAD reaches the connection
    /// that loaded it, never a newer connection of the same player.
    /// </summary>
    /// <remarks>
    /// Modul: THE RACE, MADE DETERMINISTIC. Two simultaneous logins each read
    /// the player's row at the same LogicEpochCounter. The newer login wrote
    /// first; the superseded one's copy then wrote at the old epoch, was
    /// refused as a split brain - correctly - and the refusal called the
    /// player-wide ForceDisconnect, which closed the NEWER, valid login with
    /// the security reason and mailed 1000 gold. The original theory
    /// (Two_simultaneous_logins_leave_exactly_one_live_session) hit it in 7 of
    /// 30 repeats. Here the first login is held inside its load
    /// (SimulationEngine.AfterLoginLoadForTests) until the second has taken
    /// over AND has read the row too - the interleaving that failed - or, when
    /// the second login cannot read yet because it waits for the first (the
    /// fix), until a fixed cap. Releasing as soon as the second connection was
    /// registered was not enough: its login could still read after the first
    /// one's write, and the mutation then passed once in two runs.
    ///
    /// Each account is seeded with a logout stamp an hour in the FUTURE, so
    /// every login marks its payload dirty (ReconcileLoginTime clamps it) and
    /// writes at login: the write that made the old copy stale.
    /// </remarks>
    [Collection("Postgres collection")]
    public class SplitBrainOwnerTests
    {
        private readonly PostgresTestFixture _fixture;

        public SplitBrainOwnerTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public async Task A_superseded_logins_stale_copy_never_signs_out_the_newer_login()
        {
            const int port = 8231;
            const long playerId = 980003101L;
            var account = await SeedAsync(playerId);
            var graph = Start(port);
            try
            {
                var hold = HoldFirstLoad(graph.SimulationEngine, playerId);

                var (first, firstW) = await OpenWatchedAsync(port, Jwt(account));
                long firstSessionId = await hold.Entered.Task.WaitAsync(TimeSpan.FromSeconds(10));

                var (second, secondW) = await OpenWatchedAsync(port, Jwt(account));
                var secondSession = await WaitForSessionAsync(graph.NetworkSystem, playerId, s => s.SessionId != firstSessionId);

                // The old copy goes on only now, after the newer login took over.
                await hold.SecondHasReadOrWaits();
                hold.Release.SetResult();

                var firstSeen = await ObserveAsync(firstW, 4000);
                var secondSeen = await ObserveAsync(secondW, 4000);
                Assert.True(firstSeen.Closed, "the superseded socket must be closed");
                Assert.Equal(NetworkBroadcastSystem.SupersededCloseReason, firstSeen.CloseReason);
                Assert.False(secondSeen.Closed, $"the newer login was closed: {secondSeen.CloseStatus} '{secondSeen.CloseReason}'");
                Assert.True(secondSeen.Messages > 0, "the newer login must receive state");

                // Exactly one session, and the live payload is the newer login's,
                // at the database's own epoch: nothing older was written over it.
                Assert.Same(secondSession, graph.NetworkSystem.PeekSession(playerId));
                var (owner, epoch) = await WaitForOwnerAsync(graph.SimulationEngine, playerId, secondSession.SessionId);
                Assert.Equal(secondSession.SessionId, owner);
                Assert.Equal(await DbEpochAsync(playerId), epoch);
                Assert.Equal(0, await SplitBrainIncidentsAsync(playerId));
                Assert.Equal(0, await CompensationMailsAsync(playerId));

                // No orphan: a kick reaches the newer socket, the one registered.
                graph.NetworkSystem.ForceDisconnect(playerId);
                Assert.True((await ObserveAsync(secondW, 3000)).Closed, "a kick must reach the newer socket");

                first.Dispose();
                second.Dispose();
            }
            finally { Stop(graph); }
        }

        [Fact]
        public async Task A_split_brain_on_the_LIVE_payload_still_disconnects_it_with_the_security_reason()
        {
            // The strictness that must not be lost: when the payload that is
            // refused is the live connection's own, that connection goes.
            const int port = 8232;
            const long playerId = 980003102L;
            var account = await SeedAsync(playerId);
            var graph = Start(port);
            try
            {
                var (socket, watch) = await OpenWatchedAsync(port, Jwt(account));
                var session = await WaitForSessionAsync(graph.NetworkSystem, playerId, _ => true);
                await WaitForOwnerAsync(graph.SimulationEngine, playerId, session.SessionId);
                await ObserveAsync(watch, 500);

                // Another writer moved the row on (a second node, a split brain).
                await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                {
                    await db.Database.ExecuteSqlRawAsync("UPDATE \"PlayerRecords\" SET \"LogicEpochCounter\" = \"LogicEpochCounter\" + 5 WHERE \"Id\" = {0}", playerId);
                }

                // Any checkpoint of the live payload is now refused. A reload asks for one.
                graph.SimulationEngine.InjectBenchmarkCommand(playerId, new ClientCommandPacket { Command = CommandType.ReloadState, TargetId = playerId });

                var seen = await ObserveAsync(watch, 5000);
                Assert.True(seen.Closed, "the live payload's own connection must be disconnected");
                Assert.Equal(WebSocketCloseStatus.PolicyViolation, seen.CloseStatus);
                Assert.Equal(DisconnectReasons.Security, seen.CloseReason);
                socket.Dispose();
            }
            finally { Stop(graph); }
        }

        [Fact]
        public async Task A_database_fault_in_a_superseded_logins_load_does_not_touch_the_newer_login()
        {
            const int port = 8233;
            const long playerId = 980003103L;
            var account = await SeedAsync(playerId);
            var graph = Start(port);
            try
            {
                var hold = HoldFirstLoad(graph.SimulationEngine, playerId);
                var (first, firstW) = await OpenWatchedAsync(port, Jwt(account));
                long firstSessionId = await hold.Entered.Task.WaitAsync(TimeSpan.FromSeconds(10));

                var (second, secondW) = await OpenWatchedAsync(port, Jwt(account));
                var secondSession = await WaitForSessionAsync(graph.NetworkSystem, playerId, s => s.SessionId != firstSessionId);

                // The superseded login's load fails as Postgres would fail it.
                await hold.SecondHasReadOrWaits();
                hold.Release.SetException(new Npgsql.NpgsqlException("simulated database failure (test)"));

                var secondSeen = await ObserveAsync(secondW, 4000);
                Assert.False(secondSeen.Closed, $"the newer login was closed: {secondSeen.CloseStatus} '{secondSeen.CloseReason}'");
                Assert.True(secondSeen.Messages > 0, "the newer login must still load and receive state");
                var (owner, _) = await WaitForOwnerAsync(graph.SimulationEngine, playerId, secondSession.SessionId);
                Assert.Equal(secondSession.SessionId, owner);
                Assert.Equal(0, await SplitBrainIncidentsAsync(playerId));

                first.Dispose();
                second.Dispose();
            }
            finally { Stop(graph); }
        }

        [Fact]
        public async Task A_database_fault_in_the_live_logins_load_still_closes_it_for_a_retry()
        {
            const int port = 8234;
            const long playerId = 980003104L;
            var account = await SeedAsync(playerId);
            var graph = Start(port);
            try
            {
                var hold = HoldFirstLoad(graph.SimulationEngine, playerId);
                var (socket, watch) = await OpenWatchedAsync(port, Jwt(account));
                await hold.Entered.Task.WaitAsync(TimeSpan.FromSeconds(10));
                hold.Release.SetException(new Npgsql.NpgsqlException("simulated database failure (test)"));

                var seen = await ObserveAsync(watch, 4000);
                Assert.True(seen.Closed, "a login whose load failed must not be left waiting");
                Assert.Equal(WebSocketCloseStatus.InternalServerError, seen.CloseStatus);
                Assert.Equal(DisconnectReasons.ServerFault, seen.CloseReason);
                Assert.False(graph.SimulationEngine.IsActivePlayerPresent(playerId));

                // The retry the client makes gets in.
                var (retry, retryW) = await OpenWatchedAsync(port, Jwt(account));
                var back = await ObserveAsync(retryW, 4000);
                Assert.False(back.Closed, $"retry closed {back.CloseStatus} '{back.CloseReason}'");
                Assert.True(back.Messages > 0, "the retry must be a live session");
                socket.Dispose();
                retry.Dispose();
            }
            finally { Stop(graph); }
        }

        [Fact]
        public async Task A_logout_during_the_load_leaves_no_payload_and_the_player_offline()
        {
            const int port = 8235;
            const long playerId = 980003105L;
            var account = await SeedAsync(playerId);
            var graph = Start(port);
            try
            {
                var hold = HoldFirstLoad(graph.SimulationEngine, playerId);
                var (socket, watch) = await OpenWatchedAsync(port, Jwt(account));
                await hold.Entered.Task.WaitAsync(TimeSpan.FromSeconds(10));

                // The window closes while its login is still loading.
                await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
                await WaitUntilAsync(() => graph.NetworkSystem.PeekSession(playerId) == null, "the closed connection must be retired");
                hold.Release.SetResult();

                await Task.Delay(1500);
                Assert.False(graph.SimulationEngine.IsActivePlayerPresent(playerId), "a payload nobody owns must not be adopted");
                Assert.False(graph.PlayerRegistry.IsPlayerOnline(playerId), "the player must be offline");

                // And the next login is an ordinary one.
                var (next, nextW) = await OpenWatchedAsync(port, Jwt(account));
                var nextSession = await WaitForSessionAsync(graph.NetworkSystem, playerId, _ => true);
                var (owner, _) = await WaitForOwnerAsync(graph.SimulationEngine, playerId, nextSession.SessionId);
                Assert.Equal(nextSession.SessionId, owner);
                Assert.True((await ObserveAsync(nextW, 2000)).Messages > 0);
                socket.Dispose();
                next.Dispose();
            }
            finally { Stop(graph); }
        }

        [Fact]
        public async Task An_owner_kick_for_an_ended_connection_leaves_the_live_one_and_an_owner_of_zero_keeps_the_old_rule()
        {
            const int port = 8236;
            const long playerId = 980003106L;
            var account = await SeedAsync(playerId);
            var graph = Start(port);
            try
            {
                var (socket, watch) = await OpenWatchedAsync(port, Jwt(account));
                var live = await WaitForSessionAsync(graph.NetworkSystem, playerId, _ => true);
                await WaitForOwnerAsync(graph.SimulationEngine, playerId, live.SessionId);

                graph.NetworkSystem.ForceDisconnectOwner(playerId, live.SessionId + 1_000_000);
                graph.NetworkSystem.ForceDisconnectRetryable(playerId, "test", live.SessionId + 1_000_000);
                Assert.False((await ObserveAsync(watch, 1000)).Closed, "a kick for another connection must not close this one");
                Assert.Same(live, graph.NetworkSystem.PeekSession(playerId));

                // A payload no connection loaded keeps the player-wide rule.
                graph.NetworkSystem.ForceDisconnectOwner(playerId, 0);
                var seen = await ObserveAsync(watch, 3000);
                Assert.True(seen.Closed);
                Assert.Equal(DisconnectReasons.Security, seen.CloseReason);
                socket.Dispose();
            }
            finally { Stop(graph); }
        }

        [Fact]
        public async Task Repeated_simultaneous_logins_on_one_account_mail_no_compensation()
        {
            // F2 (owner, 2026-12-15): could a player farm the split-brain
            // compensation (1000 gold per incident, once per db epoch) by
            // logging in twice at once, again and again? Before F1 the race
            // refused a stale copy in about 1 round in 4, and every refusal at
            // a new epoch was a new incident. One account, many rounds, each
            // with a login that writes (a future logout stamp is clamped):
            // after F1 no round may refuse a flush, so nothing is mailed.
            const int port = 8237;
            const long playerId = 980003107L;
            const int rounds = 15;
            var account = await SeedAsync(playerId);
            var graph = Start(port);
            try
            {
                for (int round = 0; round < rounds; round++)
                {
                    await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                    {
                        await db.Database.ExecuteSqlRawAsync("UPDATE \"PlayerRecords\" SET \"LastLogoutTimestamp\" = {0} WHERE \"Id\" = {1}",
                            DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 3600, playerId);
                    }

                    var opens = await Task.WhenAll(OpenWatchedAsync(port, Jwt(account)), OpenWatchedAsync(port, Jwt(account)));
                    await Task.WhenAll(ObserveAsync(opens[0].watch, 1500), ObserveAsync(opens[1].watch, 1500));
                    int open = opens.Count(o => !o.watch.Closed);
                    Assert.True(open <= 1, $"round {round}: two live sockets for one account");

                    graph.NetworkSystem.ForceDisconnect(playerId);
                    await Task.WhenAll(ObserveAsync(opens[0].watch, 2000), ObserveAsync(opens[1].watch, 2000));
                    Assert.True(opens[0].watch.Closed && opens[1].watch.Closed, $"round {round}: a socket the kick did not reach is an orphan");
                    foreach (var o in opens) o.socket.Dispose();
                    await WaitUntilAsync(() => !graph.SimulationEngine.IsActivePlayerPresent(playerId), $"round {round}: the payload must leave");
                    await graph.SimulationEngine.CheckpointManager.WaitForPendingFlushesAsync(playerId);
                }

                int incidents = await SplitBrainIncidentsAsync(playerId);
                int mails = await CompensationMailsAsync(playerId);
                Console.WriteLine($"F2 rounds={rounds} split-brain incidents={incidents} compensation mails={mails} gold={mails * 1000}");
                Assert.Equal(0, incidents);
                Assert.Equal(0, mails);
            }
            finally { Stop(graph); }
        }

        // ---------- helpers ----------

        private sealed class Hold
        {
            public readonly TaskCompletionSource<long> Entered = new(TaskCreationOptions.RunContinuationsAsynchronously);
            public readonly TaskCompletionSource Release = new(TaskCreationOptions.RunContinuationsAsynchronously);
            public readonly TaskCompletionSource SecondLoaded = new(TaskCreationOptions.RunContinuationsAsynchronously);

            // Old code: the second login reads the row while the first is held.
            // Fixed code: it waits for the first, so it cannot - the cap ends
            // the wait, and the outcome no longer depends on timing.
            public Task SecondHasReadOrWaits() => Task.WhenAny(SecondLoaded.Task, Task.Delay(1500));
        }

        // Holds the player's FIRST login inside its load (after the row is
        // read, before anything is written) until the test releases it.
        private static Hold HoldFirstLoad(SimulationEngine sim, long playerId)
        {
            var hold = new Hold();
            int calls = 0;
            sim.AfterLoginLoadForTests = async (pid, sessionId) =>
            {
                if (pid != playerId) return;
                int call = Interlocked.Increment(ref calls);
                if (call == 2) hold.SecondLoaded.TrySetResult();
                if (call != 1) return;
                hold.Entered.TrySetResult(sessionId);
                await hold.Release.Task;
            };
            return hold;
        }

        private static string Jwt(Guid accountId)
            => AuthenticationEngine.GenerateJwt(accountId, AuthenticationEngine.GenerateSessionNonce(), "pw", AuthenticationDefaults.LocalDevelopmentFallback, out _);

        private async Task<Guid> SeedAsync(long playerId)
        {
            var accountId = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord
            {
                Id = playerId,
                PlayerGuid = accountId,
                AuthenticatorToken = Guid.NewGuid(),
                // In the future: every login clamps it and so writes at login.
                LastLogoutTimestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 3600,
            });
            await db.SaveChangesAsync();
            return accountId;
        }

        private async Task<long> DbEpochAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.PlayerRecords.AsNoTracking().Where(p => p.Id == playerId).Select(p => p.LogicEpochCounter).SingleAsync();
        }

        private async Task<int> SplitBrainIncidentsAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.SplitBrainIncidents.AsNoTracking().CountAsync(i => i.PlayerId == playerId);
        }

        private async Task<int> CompensationMailsAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.MailboxInstances.AsNoTracking().CountAsync(m => m.PlayerId == playerId && m.BaseItemId == "GOLD_COMPENSATION");
        }

        private E2ETestHarness.EngineGraph Start(int port)
        {
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var graph = E2ETestHarness.BuildEngineGraph(_fixture.ServiceProvider, _fixture.DbContextFactory, _fixture.RetryingOptions, $"http://localhost:{port}/");
            graph.NetworkSystem.Start();
            graph.SimulationEngine.Start();
            return graph;
        }

        private static void Stop(E2ETestHarness.EngineGraph graph)
        {
            graph.SimulationEngine.AfterLoginLoadForTests = null;
            graph.SimulationEngine.Stop();
            graph.NetworkSystem.Stop();
            GlobalEngineState.IsColdBootRecoveryComplete = false;
        }

        private static async Task<WebSocketSession> WaitForSessionAsync(NetworkBroadcastSystem net, long playerId, Func<WebSocketSession, bool> match)
        {
            var deadline = DateTime.UtcNow.AddSeconds(10);
            while (DateTime.UtcNow < deadline)
            {
                var session = net.PeekSession(playerId);
                if (session != null && match(session)) return session;
                await Task.Delay(20);
            }
            throw new TimeoutException($"no matching session for player {playerId}");
        }

        private static async Task<(long Owner, long Epoch)> WaitForOwnerAsync(SimulationEngine sim, long playerId, long sessionId)
        {
            var deadline = DateTime.UtcNow.AddSeconds(10);
            (long Owner, long Epoch) state = (-1, -1);
            while (DateTime.UtcNow < deadline)
            {
                state = sim.GetActivePlayerOwnerAndEpoch(playerId);
                if (state.Owner == sessionId) return state;
                await Task.Delay(20);
            }
            return state;
        }

        private static async Task WaitUntilAsync(Func<bool> condition, string because)
        {
            var deadline = DateTime.UtcNow.AddSeconds(10);
            while (DateTime.UtcNow < deadline)
            {
                if (condition()) return;
                await Task.Delay(20);
            }
            throw new TimeoutException(because);
        }

        private static async Task<(ClientWebSocket socket, Watcher watch)> OpenWatchedAsync(int port, string jwt)
        {
            var socket = new ClientWebSocket();
            await socket.ConnectAsync(new Uri($"ws://localhost:{port}/"), CancellationToken.None);
            byte[] auth = E2ETestHarness.BuildAuthHandshakeBuffer(jwt);
            await socket.SendAsync(new ArraySegment<byte>(auth), WebSocketMessageType.Binary, true, CancellationToken.None);
            return (socket, new Watcher(socket));
        }

        private sealed class Observed
        {
            public int Messages;
            public WebSocketCloseStatus? CloseStatus;
            public string? CloseReason;
            public bool Closed => CloseStatus != null;
        }

        private static async Task<Observed> ObserveAsync(Watcher watcher, int milliseconds)
        {
            int before = watcher.Messages;
            await Task.WhenAny(watcher.Loop, Task.Delay(milliseconds));
            return new Observed
            {
                Messages = watcher.Messages - before,
                CloseStatus = watcher.Closed ? (watcher.CloseStatus ?? WebSocketCloseStatus.Empty) : null,
                CloseReason = watcher.CloseReason,
            };
        }

        // Reads one socket for its whole life; a test never times a receive
        // out (cancelling a ClientWebSocket receive aborts the socket).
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
                    while (_socket.State == WebSocketState.Open || _socket.State == WebSocketState.CloseSent)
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
        }
    }
}
