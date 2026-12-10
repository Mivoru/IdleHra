using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// F18 (release sprint 2026-12-10): a superseded session must never take
    /// down the session that superseded it.
    /// </summary>
    /// <remarks>
    /// Modul: THE OLD TEST ONLY LOOKED AT THE CLIENT'S SOCKET. The existing
    /// eviction test asserted that the second socket was still Open, and it
    /// was - but the server had already dropped it from its session table and
    /// queued a Logout behind its Login, so the simulation removed the player
    /// and the open socket received nothing. These tests read the server's own
    /// session table and command queue, where the damage was.
    ///
    /// No SimulationEngine runs here, so the command queue keeps every Login
    /// and Logout the network layer produced, in order.
    /// </remarks>
    [Collection("Postgres collection")]
    public class SessionSupersedeTests
    {
        private const string ListenerPrefix = "http://localhost:8118/";
        private const string SocketUri = "ws://localhost:8118/";

        private readonly PostgresTestFixture _fixture;

        public SessionSupersedeTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public async Task ReplacedSession_ItsCleanupLeavesTheNewSession_AndItsLogoutComesFirst()
        {
            const long playerId = 970018001L;
            Guid accountId = await CreateAccountAsync(playerId);

            await WithNetworkAsync(async network =>
            {
                var first = await ConnectAsync(accountId);
                WebSocketSession firstSession = await WaitForSessionAsync(network, playerId, previous: null);
                var firstClosed = WatchForClose(first);

                var second = await ConnectAsync(accountId);
                WebSocketSession secondSession = await WaitForSessionAsync(network, playerId, previous: firstSession);

                Assert.True(await CompletesWithin(firstClosed, TimeSpan.FromSeconds(5)), "The superseded socket was never closed.");
                // The reason the client reads as "stay down" (interpretClose).
                Assert.Equal(NetworkBroadcastSystem.SupersededCloseReason, first.CloseStatusDescription);

                // The first connection's receive loop has ended by now; its
                // cleanup used to remove whatever session the player id held.
                await Task.Delay(500);

                Assert.Same(secondSession, network.PeekSession(playerId));
                Assert.Equal(WebSocketState.Open, secondSession.Socket.State);
                Assert.Equal(new[] { CommandType.Login, CommandType.Logout, CommandType.Login }, LifecycleCommands(network, playerId));

                second.Dispose();
                first.Dispose();
            });
        }

        [Fact]
        public async Task LateEvictionNotice_FromAnOlderLogin_DoesNotEvictTheNewerSession()
        {
            const long playerId = 970018002L;
            Guid accountId = await CreateAccountAsync(playerId);

            await WithNetworkAsync(async network =>
            {
                var first = await ConnectAsync(accountId);
                WebSocketSession firstSession = await WaitForSessionAsync(network, playerId, previous: null);

                var second = await ConnectAsync(accountId);
                WebSocketSession secondSession = await WaitForSessionAsync(network, playerId, previous: firstSession);
                Assert.True(secondSession.Generation > firstSession.Generation, "Logins must be numbered in order.");

                // The first login's notice, delivered only now - after the
                // second login registered. Out of order, as Pub/Sub allows.
                network.HandleSessionEvictionNotice(
                    RedisPlayerSessionLock.FormatEvictionNotice(playerId, firstSession.RedisLockToken, firstSession.Generation));

                // The same late notice through Redis itself.
                var redis = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();
                await redis.GetSubscriber().PublishAsync(
                    RedisChannel.Literal(RedisPlayerSessionLock.EvictionChannel),
                    RedisPlayerSessionLock.FormatEvictionNotice(playerId, firstSession.RedisLockToken, firstSession.Generation));
                await Task.Delay(500);

                Assert.Same(secondSession, network.PeekSession(playerId));
                Assert.Equal(WebSocketState.Open, secondSession.Socket.State);

                // A genuinely newer login elsewhere still evicts it.
                var secondClosed = WatchForClose(second);
                network.HandleSessionEvictionNotice(
                    RedisPlayerSessionLock.FormatEvictionNotice(playerId, "another-pod", secondSession.Generation + 1));

                Assert.True(await CompletesWithin(secondClosed, TimeSpan.FromSeconds(5)), "A notice from a newer login must still evict.");
                Assert.Equal(NetworkBroadcastSystem.SupersededCloseReason, second.CloseStatusDescription);
                Assert.Null(network.PeekSession(playerId));
                Assert.Equal(new[] { CommandType.Login, CommandType.Logout, CommandType.Login, CommandType.Logout }, LifecycleCommands(network, playerId));

                second.Dispose();
                first.Dispose();
            });
        }

        [Fact]
        public async Task LegacyNoticeWithoutAGeneration_KeepsTheTokenRule()
        {
            Assert.True(RedisPlayerSessionLock.TryParseEvictionNotice("42:abc", out long playerId, out string token, out long generation));
            Assert.Equal(42L, playerId);
            Assert.Equal("abc", token);
            Assert.Equal(0L, generation);

            Assert.True(RedisPlayerSessionLock.TryParseEvictionNotice("42:abc:7", out _, out _, out generation));
            Assert.Equal(7L, generation);

            Assert.False(RedisPlayerSessionLock.TryParseEvictionNotice("x:abc:7", out _, out _, out _));
            Assert.False(RedisPlayerSessionLock.TryParseEvictionNotice("42::7", out _, out _, out _));
            Assert.False(RedisPlayerSessionLock.TryParseEvictionNotice("42:abc:z", out _, out _, out _));
            await Task.CompletedTask;
        }

        [Fact]
        public async Task ConcurrentLogins_LeaveTheNewestLoginLive_AndAWellFormedLoginLogoutSequence()
        {
            const long playerId = 970018003L;
            const int logins = 6;
            Guid accountId = await CreateAccountAsync(playerId);

            await WithNetworkAsync(async network =>
            {
                var sockets = await Task.WhenAll(Enumerable.Range(0, logins).Select(_ => ConnectAsync(accountId)));
                var closes = sockets.Select(WatchForClose).ToArray();

                await Task.Delay(2500);

                WebSocketSession? live = network.PeekSession(playerId);
                Assert.NotNull(live);
                Assert.Equal(WebSocketState.Open, live!.Socket.State);

                var redis = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();
                long newest = (long)await redis.GetDatabase().StringGetAsync($"lock:player:{playerId}:gen");
                Assert.Equal(newest, live.Generation);

                // Every Logout closes the Login before it; the last word is a
                // Login, for the session that is live.
                var sequence = LifecycleCommands(network, playerId);
                int open = 0;
                foreach (var command in sequence)
                {
                    open += command == CommandType.Login ? 1 : -1;
                    Assert.InRange(open, 0, 1);
                }

                Assert.Equal(1, open);
                Assert.Equal(CommandType.Login, sequence[^1]);

                // One client socket stays open; the others were told to go.
                await Task.Delay(500);
                Assert.Equal(logins - 1, closes.Count(c => c.IsCompleted));

                foreach (var socket in sockets)
                {
                    socket.Dispose();
                }
            });
        }

        // ---------- helpers ----------

        private async Task<Guid> CreateAccountAsync(long playerId)
        {
            Guid accountId = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = accountId, AuthenticatorToken = Guid.NewGuid() });
            await db.SaveChangesAsync();
            return accountId;
        }

        private async Task WithNetworkAsync(Func<NetworkBroadcastSystem, Task> body)
        {
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var network = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
            network.Start();
            try
            {
                await body(network);
            }
            finally
            {
                GlobalEngineState.IsColdBootRecoveryComplete = false;
                network.Stop();
            }
        }

        private static async Task<ClientWebSocket> ConnectAsync(Guid accountId)
        {
            var socket = new ClientWebSocket();
            await socket.ConnectAsync(new Uri(SocketUri), CancellationToken.None);
            byte[] auth = BuildAuthHandshakeBuffer(AuthenticationEngine.GenerateJwt(accountId, AuthenticationEngine.GenerateSessionNonce(), "pw", AuthenticationDefaults.LocalDevelopmentFallback, out _));
            await socket.SendAsync(new ArraySegment<byte>(auth), WebSocketMessageType.Binary, true, CancellationToken.None);
            return socket;
        }

        private static async Task<WebSocketSession> WaitForSessionAsync(NetworkBroadcastSystem network, long playerId, WebSocketSession? previous)
        {
            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (DateTime.UtcNow < deadline)
            {
                var session = network.PeekSession(playerId);
                if (session != null && !ReferenceEquals(session, previous))
                {
                    return session;
                }

                await Task.Delay(25);
            }

            throw new TimeoutException($"No new session registered for player {playerId}.");
        }

        private static Task WatchForClose(ClientWebSocket socket)
        {
            return Task.Run(async () =>
            {
                var buffer = new byte[4096];
                try
                {
                    while (socket.State == WebSocketState.Open)
                    {
                        var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), CancellationToken.None);
                        if (result.MessageType == WebSocketMessageType.Close)
                        {
                            // Answer the close as a browser does on its own.
                            // Without the answer the server's receive loop
                            // never ends, and its cleanup - where F18 lived -
                            // never runs.
                            await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
                            return;
                        }
                    }
                }
                catch
                {
                }
            });
        }

        private static async Task<bool> CompletesWithin(Task task, TimeSpan timeout)
            => await Task.WhenAny(task, Task.Delay(timeout)) == task;

        private static CommandType[] LifecycleCommands(NetworkBroadcastSystem network, long playerId)
            => network.CommandQueue
                .Where(c => c.PlayerId == playerId && (c.Packet.Command == CommandType.Login || c.Packet.Command == CommandType.Logout))
                .Select(c => c.Packet.Command)
                .ToArray();

        private static unsafe byte[] BuildAuthHandshakeBuffer(string jwt)
        {
            byte[] jwtBytes = System.Text.Encoding.UTF8.GetBytes(jwt);
            var packet = new AuthHandshakePacket
            {
                JwtTokenLength = (ushort)jwtBytes.Length,
                AssetHash = 0,
                PlatformSignature = 0
            };

            byte* target = packet.JwtToken;
            for (int i = 0; i < AuthHandshakePacket.JwtTokenCapacity; i++)
            {
                target[i] = i < jwtBytes.Length ? jwtBytes[i] : (byte)0;
            }

            byte[] buffer = new byte[Marshal.SizeOf<AuthHandshakePacket>()];
            MemoryMarshal.Write(new Span<byte>(buffer), packet);
            return buffer;
        }
    }
}
