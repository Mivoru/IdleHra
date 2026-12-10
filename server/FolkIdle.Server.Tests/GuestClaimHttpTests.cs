using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// N4, the guest claim over HTTP and the WebSocket: plan items 2, 5, 13
    /// (per address), 16, 17 and 19 of
    /// docs/design/GUEST_ACCOUNT_CLAIM_SECURITY_REVIEW_2026_12.md section 5.
    /// </summary>
    /// <remarks>
    /// Modul: port 8120, its own. The server tests bind fixed ports; a
    /// second class on one port fails at Start.
    /// </remarks>
    [Collection("Postgres collection")]
    public class GuestClaimHttpTests
    {
        private const string ListenerPrefix = "http://localhost:8120/";
        private const string HttpBase = "http://localhost:8120";
        private const string SocketUri = "ws://localhost:8120/";
        private const string Password = "a long enough password";

        private readonly PostgresTestFixture _fixture;

        public GuestClaimHttpTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        /// <summary>Records each mail; the claim link is read out of its body.</summary>
        private sealed class RecordingSender : IEmailSender
        {
            public readonly List<(string To, string Subject, string Body)> Sent = new();

            public Task<bool> SendAsync(string toAddress, string subject, string body)
            {
                lock (Sent) Sent.Add((toAddress, subject, body));
                return Task.FromResult(true);
            }

            public string TokenFor(string address)
            {
                lock (Sent)
                {
                    var mail = Sent.Last(m => m.To == address);
                    var match = Regex.Match(mail.Body, "#claim=([A-Za-z0-9_-]+)");
                    Assert.True(match.Success, "The mail carries no claim link.");
                    return match.Groups[1].Value;
                }
            }
        }

        /// <summary>The fixture's services, with the recording sender in place of none.</summary>
        private sealed class WithSender : IServiceProvider
        {
            private readonly IServiceProvider _inner;
            private readonly IEmailSender _sender;

            public WithSender(IServiceProvider inner, IEmailSender sender)
            {
                _inner = inner;
                _sender = sender;
            }

            public object? GetService(Type serviceType)
                => serviceType == typeof(IEmailSender) ? _sender : _inner.GetService(serviceType);
        }

        private static string NewEmail() => $"claimhttp_{Guid.NewGuid():N}@example.com";

        private static string NewName() => "h" + Guid.NewGuid().ToString("N").Substring(0, 12);

        private async Task<(long PlayerId, Guid AccountId, string Jwt)> NewGuestAsync()
        {
            var (playerId, accountId) = await AuthenticationEngine.LoginOrProvisionAsync(
                _fixture.RetryingOptions, "claimhttp-device-" + Guid.NewGuid().ToString("N"));
            string nonce = AuthenticationEngine.GenerateSessionNonce();
            await AuthenticationEngine.SetCurrentSessionNonceAsync(_fixture.RetryingOptions, accountId, nonce);
            string jwt = AuthenticationEngine.GenerateJwt(accountId, nonce, "dev", AuthenticationDefaults.LocalDevelopmentFallback, out _);
            return (playerId, accountId, jwt);
        }

        private static async Task<(HttpStatusCode Status, string Body)> PostAsync(HttpClient http, string path, string json, string? jwt = null)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, HttpBase + path)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json"),
            };
            if (jwt != null) request.Headers.TryAddWithoutValidation("Authorization", "Bearer " + jwt);
            using var response = await http.SendAsync(request);
            return (response.StatusCode, await response.Content.ReadAsStringAsync());
        }

        private static string StartJson(string email, string name)
            => System.Text.Json.JsonSerializer.Serialize(new { email, username = name, password = Password });

        private static string TokenJson(string token) => System.Text.Json.JsonSerializer.Serialize(new { token });

        private async Task<T> WithServerAsync<T>(RecordingSender sender, Func<NetworkBroadcastSystem, HttpClient, Task<T>> body)
        {
            // The claim routes share the auth IP budget, and every test here
            // posts from localhost: each starts with a full budget.
            AuthThrottle.ResetForTests();
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var network = new NetworkBroadcastSystem(new WithSender(_fixture.ServiceProvider, sender), AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
            network.Start();
            try
            {
                using var http = new HttpClient();
                return await body(network, http);
            }
            finally
            {
                network.Stop();
                GlobalEngineState.IsColdBootRecoveryComplete = false;
            }
        }

        // 2 and 16: the confirm closes the guest's live socket, and every
        // pre-claim credential - the socket handshake and REST - is refused.
        // The negative control (removing EvictAccountSessionAsync from the
        // confirm handler) was run by hand and made this test fail: the
        // socket stayed open and the old token still passed REST.
        [Fact]
        public async Task TheConfirm_ClosesTheLiveSocket_AndThePreClaimTokenReachesNothing()
        {
            var sender = new RecordingSender();
            var guest = await NewGuestAsync();
            string email = NewEmail();

            await WithServerAsync(sender, async (network, http) =>
            {
                Assert.NotEqual(HttpStatusCode.Unauthorized, await PostPushTokenAsync(http, guest.Jwt));
                using var socket = await ConnectAsync(guest.Jwt);
                await WaitForSessionAsync(network, guest.PlayerId);

                var start = await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(email, NewName()), guest.Jwt);
                Assert.Equal(HttpStatusCode.Accepted, start.Status);
                // Starting changes no session.
                Assert.Equal(WebSocketState.Open, socket.State);

                var confirm = await PostAsync(http, NetworkBroadcastSystem.GuestClaimConfirmPath, TokenJson(sender.TokenFor(email)));
                Assert.Equal(HttpStatusCode.OK, confirm.Status);
                Assert.DoesNotContain("Token", confirm.Body);

                var (closed, _) = await ReadCloseAsync(socket, TimeSpan.FromSeconds(5));
                Assert.True(closed, "The guest's socket survived the claim.");

                Assert.Equal(HttpStatusCode.Unauthorized, await PostPushTokenAsync(http, guest.Jwt));
                using var again = await ConnectAsync(guest.Jwt);
                var (refused, _) = await ReadCloseAsync(again, TimeSpan.FromSeconds(5));
                Assert.True(refused, "A pre-claim token passed the handshake.");
                return true;
            });
        }

        // 5: a free address and a taken one get the same status and body.
        [Fact]
        public async Task AFreeAndATakenAddress_LookTheSame()
        {
            var sender = new RecordingSender();
            string taken = NewEmail();
            await AuthenticationEngine.RegisterWithEmailAsync(_fixture.RetryingOptions, taken, NewName(), Password, null);
            var a = await NewGuestAsync();
            var b = await NewGuestAsync();
            string free = NewEmail();

            await WithServerAsync(sender, async (_, http) =>
            {
                var toFree = await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(free, NewName()), a.Jwt);
                var toTaken = await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(taken, NewName()), b.Jwt);
                Assert.Equal(HttpStatusCode.Accepted, toFree.Status);
                Assert.Equal(toFree.Status, toTaken.Status);
                Assert.Equal(toFree.Body, toTaken.Body);
                return true;
            });

            Assert.Contains("#claim=", sender.Sent.Single(m => m.To == free).Body);
            Assert.DoesNotContain("#claim=", sender.Sent.Single(m => m.To == taken).Body);
        }

        // 13 (per address, across accounts): the fourth mail to one address
        // inside the hour is refused.
        [Fact]
        public async Task TheFourthMailToOneAddress_IsRefused()
        {
            var sender = new RecordingSender();
            string email = NewEmail();
            var guests = new List<(long, Guid, string Jwt)>();
            for (int i = 0; i < 4; i++) guests.Add(await NewGuestAsync());

            await WithServerAsync(sender, async (_, http) =>
            {
                for (int i = 0; i < GuestClaimEngine.MailsPerAddressPerHour; i++)
                {
                    Assert.Equal(HttpStatusCode.Accepted, (await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(email, NewName()), guests[i].Jwt)).Status);
                }
                Assert.Equal((HttpStatusCode)429, (await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(email, NewName()), guests[3].Jwt)).Status);
                return true;
            });

            Assert.Equal(GuestClaimEngine.MailsPerAddressPerHour, sender.Sent.Count(m => m.To == email));
        }

        // 17: no GET completes, previews or starts anything.
        [Fact]
        public async Task NoGet_UnderTheClaimRoutes_ChangesAnything()
        {
            var sender = new RecordingSender();
            var guest = await NewGuestAsync();
            string email = NewEmail();

            await WithServerAsync(sender, async (_, http) =>
            {
                Assert.Equal(HttpStatusCode.Accepted, (await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(email, NewName()), guest.Jwt)).Status);
                string token = sender.TokenFor(email);

                foreach (string path in new[]
                {
                    NetworkBroadcastSystem.GuestClaimConfirmPath + "?token=" + token,
                    NetworkBroadcastSystem.GuestClaimPreviewPath + "?token=" + token,
                    NetworkBroadcastSystem.GuestClaimStartPath,
                    "/api/v1/auth/claim-guest/" + token,
                })
                {
                    using var response = await http.GetAsync(HttpBase + path);
                    Assert.False(response.IsSuccessStatusCode, $"GET {path} answered {(int)response.StatusCode}");
                }

                await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
                var row = await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == guest.PlayerId);
                Assert.True(GuestClaimEngine.IsPureGuest(row));
                Assert.True(await db.GuestAccountClaims.AnyAsync(c => c.AccountId == guest.AccountId));
                return true;
            });
        }

        // 19: a failing confirm and a successful one write no raw token to the log.
        [Fact]
        public async Task NoTokenReachesTheLog()
        {
            var sender = new RecordingSender();
            var guest = await NewGuestAsync();
            string email = NewEmail();
            var captured = new StringWriter();
            var original = Console.Out;

            await WithServerAsync(sender, async (_, http) =>
            {
                await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(email, NewName()), guest.Jwt);
                string token = sender.TokenFor(email);
                Console.SetOut(captured);
                try
                {
                    Assert.Equal(HttpStatusCode.Gone, (await PostAsync(http, NetworkBroadcastSystem.GuestClaimConfirmPath, TokenJson(token + "x"))).Status);
                    Assert.Equal(HttpStatusCode.OK, (await PostAsync(http, NetworkBroadcastSystem.GuestClaimPreviewPath, TokenJson(token))).Status);
                    Assert.Equal(HttpStatusCode.OK, (await PostAsync(http, NetworkBroadcastSystem.GuestClaimConfirmPath, TokenJson(token))).Status);
                    Assert.Equal(HttpStatusCode.Gone, (await PostAsync(http, NetworkBroadcastSystem.GuestClaimConfirmPath, TokenJson(token))).Status);
                }
                finally
                {
                    Console.SetOut(original);
                }

                Assert.DoesNotContain(token, captured.ToString());
                Assert.DoesNotContain(PasswordResetEngine.HashToken(token), captured.ToString());
                return true;
            });
        }

        [Fact]
        public async Task WithoutAMailSender_TheStartSaysSo_AndStoresNothing()
        {
            var guest = await NewGuestAsync();
            AuthThrottle.ResetForTests();
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var network = new NetworkBroadcastSystem(new WithSender(_fixture.ServiceProvider, new DisabledEmailSender()), AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
            network.Start();
            try
            {
                using var http = new HttpClient();
                var answer = await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(NewEmail(), NewName()), guest.Jwt);
                Assert.Equal(HttpStatusCode.ServiceUnavailable, answer.Status);
                Assert.Contains("MailUnavailable", answer.Body);
                Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(http, NetworkBroadcastSystem.GuestClaimStartPath, StartJson(NewEmail(), NewName()))).Status);
            }
            finally
            {
                network.Stop();
                GlobalEngineState.IsColdBootRecoveryComplete = false;
            }

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.False(await db.GuestAccountClaims.AnyAsync(c => c.AccountId == guest.AccountId));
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
            var buffer = new byte[65536];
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
            var deadline = DateTime.UtcNow.AddSeconds(10);
            while (DateTime.UtcNow < deadline)
            {
                if (network.PeekSession(playerId) != null) return;
                await Task.Delay(25);
            }

            throw new TimeoutException($"No session registered for player {playerId}.");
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
