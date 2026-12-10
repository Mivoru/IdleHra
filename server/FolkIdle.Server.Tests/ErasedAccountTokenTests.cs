using System;
using System.Net;
using System.Net.Http;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Text;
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
    /// F6, owner review 2026-12-10: a token issued before an erasure must not
    /// let the erased account write anything again - not on the server that
    /// erased it, and not after a restart.
    /// </summary>
    /// <remarks>
    /// Modul: the hourly journal pass removes rows written late, but the
    /// owner asked for proof that the door is closed, not that the floor is
    /// mopped. Every REST route and the WebSocket handshake resolve the
    /// player through the same two caches (account to player id, session
    /// nonce), so a 401 from an authenticated route and an "Unknown account"
    /// close from the handshake show that no route can reach the player. The
    /// Redis keys the handshake writes before it loads anything (the session
    /// lock and the login generation) must stay absent.
    /// </remarks>
    [Collection("Postgres collection")]
    public class ErasedAccountTokenTests
    {
        private const string ListenerPrefix = "http://localhost:8119/";
        private const string HttpBase = "http://localhost:8119";
        private const string SocketUri = "ws://localhost:8119/";

        private readonly PostgresTestFixture _fixture;

        public ErasedAccountTokenTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public async Task ATokenFromBeforeTheErasure_IsRefused_OnTheSameServer_AndAfterARestart()
        {
            long playerId = 970_019_000L + Random.Shared.Next(1, 999);
            Guid accountId = Guid.NewGuid();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = accountId, AuthenticatorToken = Guid.NewGuid() });
                await db.SaveChangesAsync();
            }

            string jwt = AuthenticationEngine.GenerateJwt(accountId, AuthenticationEngine.GenerateSessionNonce(), "pw", AuthenticationDefaults.LocalDevelopmentFallback, out _);
            var redis = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>().GetDatabase();
            using var http = new HttpClient();

            GlobalEngineState.IsColdBootRecoveryComplete = true;
            try
            {
                // The server that performs the erasure, with the token's
                // account already in both caches from a REST call and a game
                // session, as for a player who was playing.
                var network = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
                network.Start();
                try
                {
                    Assert.NotEqual(HttpStatusCode.Unauthorized, await PostPushTokenAsync(http, jwt));
                    using (var socket = await ConnectAsync(jwt))
                    {
                        await WaitForSessionAsync(network, playerId);
                        await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
                    }

                    await WaitForNoSessionAsync(network, playerId);

                    var purge = new CompliancePurgeEngine(_fixture.ServiceProvider, _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>());
                    purge.AccountErased += (_, erasedAccount) => network.ForgetErasedAccount(erasedAccount);
                    Assert.True(await purge.ExecuteGdprPurgeAsync(playerId));

                    await AssertTheTokenReachesNothingAsync(http, jwt, playerId, redis);
                }
                finally
                {
                    network.Stop();
                }

                // A restart: a new process has empty caches and reads the
                // database, where the account no longer exists.
                var restarted = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
                restarted.Start();
                try
                {
                    await AssertTheTokenReachesNothingAsync(http, jwt, playerId, redis);
                    Assert.Null(restarted.PeekSession(playerId));
                }
                finally
                {
                    restarted.Stop();
                }
            }
            finally
            {
                GlobalEngineState.IsColdBootRecoveryComplete = false;
            }
        }

        private static async Task AssertTheTokenReachesNothingAsync(HttpClient http, string jwt, long playerId, IDatabase redis)
        {
            Assert.Equal(HttpStatusCode.Unauthorized, await PostPushTokenAsync(http, jwt));

            using var socket = await ConnectAsync(jwt);
            var (closed, description) = await ReadCloseAsync(socket, TimeSpan.FromSeconds(5));
            Assert.True(closed, "The handshake with an erased account's token was not closed.");
            Assert.Equal("Unknown account", description);

            Assert.False(await redis.KeyExistsAsync(RedisPlayerSessionLock.LockKey(playerId)));
            Assert.False(await redis.KeyExistsAsync(RedisPlayerSessionLock.GenerationKey(playerId)));
            Assert.False(await redis.KeyExistsAsync(PushNotificationTriggerEngine.PushTokenCacheKey(playerId)));
        }

        private static async Task<HttpStatusCode> PostPushTokenAsync(HttpClient http, string jwt)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, HttpBase + "/api/v1/player/push-token")
            {
                Content = new StringContent("{\"Token\":\"" + new string('a', 64) + "\",\"Platform\":\"android\"}", Encoding.UTF8, "application/json"),
            };
            request.Headers.TryAddWithoutValidation("Authorization", "Bearer " + jwt);
            using var response = await http.SendAsync(request);
            return response.StatusCode;
        }

        private static async Task<ClientWebSocket> ConnectAsync(string jwt)
        {
            var socket = new ClientWebSocket();
            await socket.ConnectAsync(new Uri(SocketUri), CancellationToken.None);
            byte[] auth = BuildAuthHandshakeBuffer(jwt);
            await socket.SendAsync(new ArraySegment<byte>(auth), WebSocketMessageType.Binary, true, CancellationToken.None);
            return socket;
        }

        private static async Task<(bool Closed, string? Description)> ReadCloseAsync(ClientWebSocket socket, TimeSpan timeout)
        {
            using var cts = new CancellationTokenSource(timeout);
            var buffer = new byte[4096];
            try
            {
                while (socket.State == WebSocketState.Open)
                {
                    var result = await socket.ReceiveAsync(new ArraySegment<byte>(buffer), cts.Token);
                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        return (true, result.CloseStatusDescription);
                    }
                }
            }
            catch (OperationCanceledException)
            {
                return (false, null);
            }
            catch (WebSocketException)
            {
                return (true, socket.CloseStatusDescription);
            }

            return (socket.State != WebSocketState.Open, socket.CloseStatusDescription);
        }

        private static async Task WaitForSessionAsync(NetworkBroadcastSystem network, long playerId)
        {
            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (DateTime.UtcNow < deadline)
            {
                if (network.PeekSession(playerId) != null) return;
                await Task.Delay(25);
            }

            throw new TimeoutException($"No session registered for player {playerId}.");
        }

        private static async Task WaitForNoSessionAsync(NetworkBroadcastSystem network, long playerId)
        {
            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (DateTime.UtcNow < deadline)
            {
                if (network.PeekSession(playerId) == null) return;
                await Task.Delay(25);
            }

            throw new TimeoutException($"The session of player {playerId} did not end.");
        }

        private static unsafe byte[] BuildAuthHandshakeBuffer(string jwt)
        {
            byte[] jwtBytes = Encoding.UTF8.GetBytes(jwt);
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
