using System;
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
    /// A login the handshake refuses must leave every other session alone
    /// (H4, owner 2026-12-15).
    /// </summary>
    /// <remarks>
    /// Modul: THE REFUSAL USED TO COME AFTER THE TAKEOVER. The asset-integrity
    /// check ran after RedisPlayerSessionLock.ForceAcquireAndEvictAsync, so a
    /// handshake it refused had already bumped the generation and published
    /// an eviction - the live session was thrown out by a login that never got
    /// in - and the refused handshake's cleanup then released the lock the
    /// live session held. These tests put a live session in place, send a
    /// second handshake that must be refused for each reason the handshake
    /// knows, and read the server's own state afterwards: the session table,
    /// the command queue, the Redis lock holder, and the generation the next
    /// real login receives.
    ///
    /// The asset check enforces only when ExpectedCatalogHashLong is set, so
    /// the asset tests set it for their own duration. Every test that opens a
    /// socket to a NetworkBroadcastSystem sits in the "Postgres collection",
    /// which runs one test at a time, so no other handshake can see the value.
    /// </remarks>
    [Collection("Postgres collection")]
    public class RefusedHandshakeTests
    {
        private const string ListenerPrefix = "http://localhost:8119/";
        private const string SocketUri = "ws://localhost:8119/";
        private const long ExpectedHash = 7_123_456_789L;
        private const string CatalogHashVariable = "ExpectedCatalogHashLong";

        private readonly PostgresTestFixture _fixture;

        public RefusedHandshakeTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public async Task AMatchingAssetHash_IsLetIn()
        {
            const long playerId = 970044001L;
            Guid accountId = await CreateAccountAsync(playerId, nonce: null);

            await WithAssetCheckAsync(() => WithNetworkAsync(async network =>
            {
                var socket = await ConnectAsync(accountId, ExpectedHash);
                WebSocketSession session = await WaitForSessionAsync(network, playerId, previous: null);

                Assert.Equal(WebSocketState.Open, session.Socket.State);
                Assert.Equal(new[] { CommandType.Login }, LifecycleCommands(network, playerId));
                socket.Dispose();
            }));
        }

        [Fact]
        public async Task AWrongAssetHash_WithNoLiveSession_IsRefused_AndTakesNoLock()
        {
            const long playerId = 970044002L;
            Guid accountId = await CreateAccountAsync(playerId, nonce: null);

            await WithAssetCheckAsync(() => WithNetworkAsync(async network =>
            {
                var socket = await ConnectAsync(accountId, ExpectedHash + 1);
                string? reason = await ReadCloseReasonAsync(socket);

                Assert.Equal("Asset Integrity Failure", reason);
                Assert.Null(network.PeekSession(playerId));
                Assert.Empty(LifecycleCommands(network, playerId));
                Assert.Null(await LockHolderAsync(playerId));
                socket.Dispose();
            }));
        }

        [Fact]
        public async Task AWrongAssetHash_DoesNotEvictTheLiveSession()
        {
            const long playerId = 970044003L;
            Guid accountId = await CreateAccountAsync(playerId, nonce: null);

            await WithAssetCheckAsync(() => WithNetworkAsync(async network =>
            {
                var first = await ConnectAsync(accountId, ExpectedHash);
                WebSocketSession live = await WaitForSessionAsync(network, playerId, previous: null);
                string? holder = await LockHolderAsync(playerId);
                Assert.Equal(live.RedisLockToken, holder);

                var refused = await ConnectAsync(accountId, ExpectedHash + 1);
                Assert.Equal("Asset Integrity Failure", await ReadCloseReasonAsync(refused));

                await AssertLiveSessionUntouchedAsync(network, playerId, live, first);

                // The next REAL login is numbered right after the live one: the
                // refused handshake took no generation, so it published no
                // eviction a pod could act on.
                var next = await ConnectAsync(accountId, ExpectedHash);
                WebSocketSession replaced = await WaitForSessionAsync(network, playerId, previous: live);
                Assert.Equal(live.Generation + 1, replaced.Generation);

                next.Dispose();
                refused.Dispose();
                first.Dispose();
            }));
        }

        [Fact]
        public async Task AnInvalidToken_DoesNotEvictTheLiveSession()
        {
            const long playerId = 970044004L;
            Guid accountId = await CreateAccountAsync(playerId, nonce: null);

            await WithNetworkAsync(async network =>
            {
                var first = await ConnectAsync(accountId, 0);
                WebSocketSession live = await WaitForSessionAsync(network, playerId, previous: null);

                string forged = AuthenticationEngine.GenerateJwt(accountId, AuthenticationEngine.GenerateSessionNonce(), "pw",
                    "a-different-signing-key-of-sufficient-length-0123456789", out _);
                var refused = await ConnectWithJwtAsync(forged, 0);
                Assert.Equal("Invalid or expired token", await ReadCloseReasonAsync(refused));

                await AssertLiveSessionUntouchedAsync(network, playerId, live, first);
                refused.Dispose();
                first.Dispose();
            });
        }

        [Fact]
        public async Task ARevokedToken_DoesNotEvictTheLiveSession()
        {
            const long playerId = 970044005L;
            string currentNonce = AuthenticationEngine.GenerateSessionNonce();
            Guid accountId = await CreateAccountAsync(playerId, currentNonce);

            await WithNetworkAsync(async network =>
            {
                var first = await ConnectWithJwtAsync(JwtFor(accountId, currentNonce), 0);
                WebSocketSession live = await WaitForSessionAsync(network, playerId, previous: null);

                // A token from before the last revocation: valid signature, old nonce.
                var refused = await ConnectWithJwtAsync(JwtFor(accountId, AuthenticationEngine.GenerateSessionNonce()), 0);
                Assert.Equal("Session revoked - token no longer valid", await ReadCloseReasonAsync(refused));

                await AssertLiveSessionUntouchedAsync(network, playerId, live, first);
                refused.Dispose();
                first.Dispose();
            });
        }

        [Fact]
        public async Task AValidSecondLogin_StillTakesOver()
        {
            // The rule the reorder must not weaken: a login that passes every
            // check claims the account's single live session.
            const long playerId = 970044006L;
            Guid accountId = await CreateAccountAsync(playerId, nonce: null);

            await WithAssetCheckAsync(() => WithNetworkAsync(async network =>
            {
                var first = await ConnectAsync(accountId, ExpectedHash);
                WebSocketSession live = await WaitForSessionAsync(network, playerId, previous: null);
                var firstClosed = WatchForClose(first);

                var second = await ConnectAsync(accountId, ExpectedHash);
                WebSocketSession replaced = await WaitForSessionAsync(network, playerId, previous: live);

                Assert.True(await CompletesWithin(firstClosed, TimeSpan.FromSeconds(5)), "The superseded socket was never closed.");
                Assert.Equal(NetworkBroadcastSystem.SupersededCloseReason, first.CloseStatusDescription);
                Assert.Equal(replaced.RedisLockToken, await LockHolderAsync(playerId));
                Assert.Equal(new[] { CommandType.Login, CommandType.Logout, CommandType.Login }, LifecycleCommands(network, playerId));

                second.Dispose();
                first.Dispose();
            }));
        }

        [Fact]
        public async Task ConcurrentRefusedLogins_LeaveTheLiveSessionAlone()
        {
            const long playerId = 970044007L;
            Guid accountId = await CreateAccountAsync(playerId, nonce: null);

            await WithAssetCheckAsync(() => WithNetworkAsync(async network =>
            {
                var first = await ConnectAsync(accountId, ExpectedHash);
                WebSocketSession live = await WaitForSessionAsync(network, playerId, previous: null);

                var refused = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => ConnectAsync(accountId, ExpectedHash + 1)));
                var reasons = await Task.WhenAll(refused.Select(ReadCloseReasonAsync));
                Assert.All(reasons, r => Assert.Equal("Asset Integrity Failure", r));

                await AssertLiveSessionUntouchedAsync(network, playerId, live, first);
                foreach (var socket in refused) socket.Dispose();
                first.Dispose();
            }));
        }

        // ---------- helpers ----------

        private async Task AssertLiveSessionUntouchedAsync(NetworkBroadcastSystem network, long playerId, WebSocketSession live, ClientWebSocket client)
        {
            // Long enough for an eviction notice to cross Redis Pub/Sub and for
            // the refused handshake's own cleanup to finish.
            await Task.Delay(700);

            Assert.Same(live, network.PeekSession(playerId));
            Assert.Equal(WebSocketState.Open, live.Socket.State);
            Assert.Equal(WebSocketState.Open, client.State);
            Assert.Equal(live.RedisLockToken, await LockHolderAsync(playerId));
            Assert.Equal(new[] { CommandType.Login }, LifecycleCommands(network, playerId));
        }

        private async Task<string?> LockHolderAsync(long playerId)
        {
            var redis = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();
            return await new RedisPlayerSessionLock(redis).PeekHolderAsync(playerId);
        }

        private static async Task WithAssetCheckAsync(Func<Task> body)
        {
            string? before = Environment.GetEnvironmentVariable(CatalogHashVariable);
            Environment.SetEnvironmentVariable(CatalogHashVariable, ExpectedHash.ToString());
            try
            {
                await body();
            }
            finally
            {
                Environment.SetEnvironmentVariable(CatalogHashVariable, before);
            }
        }

        private async Task<Guid> CreateAccountAsync(long playerId, string? nonce)
        {
            Guid accountId = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = accountId, AuthenticatorToken = Guid.NewGuid(), CurrentSessionNonce = nonce });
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

        private static string JwtFor(Guid accountId, string nonce)
            => AuthenticationEngine.GenerateJwt(accountId, nonce, "pw", AuthenticationDefaults.LocalDevelopmentFallback, out _);

        private static Task<ClientWebSocket> ConnectAsync(Guid accountId, long assetHash)
            => ConnectWithJwtAsync(JwtFor(accountId, AuthenticationEngine.GenerateSessionNonce()), assetHash);

        private static async Task<ClientWebSocket> ConnectWithJwtAsync(string jwt, long assetHash)
        {
            var socket = new ClientWebSocket();
            await socket.ConnectAsync(new Uri(SocketUri), CancellationToken.None);
            byte[] auth = BuildAuthHandshakeBuffer(jwt, assetHash);
            await socket.SendAsync(new ArraySegment<byte>(auth), WebSocketMessageType.Binary, true, CancellationToken.None);
            return socket;
        }

        private static async Task<string?> ReadCloseReasonAsync(ClientWebSocket socket)
        {
            var buffer = new byte[4096];
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            try
            {
                while (socket.State == WebSocketState.Open)
                {
                    var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), cts.Token);
                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        return socket.CloseStatusDescription;
                    }
                }
            }
            catch (OperationCanceledException)
            {
                return "(no close within 5 s)";
            }
            catch (WebSocketException)
            {
            }

            return socket.CloseStatusDescription;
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

        private static unsafe byte[] BuildAuthHandshakeBuffer(string jwt, long assetHash)
        {
            byte[] jwtBytes = System.Text.Encoding.UTF8.GetBytes(jwt);
            var packet = new AuthHandshakePacket
            {
                JwtTokenLength = (ushort)jwtBytes.Length,
                AssetHash = assetHash,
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
