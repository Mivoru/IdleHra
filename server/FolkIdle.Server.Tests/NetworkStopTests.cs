using System;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// NetworkBroadcastSystem.Stop() must not throw and must release the port,
    /// even when the listener underneath is already disposed.
    /// </summary>
    /// <remarks>
    /// Modul: main's CI run 49905541318 (attempt 3) failed from a test's
    /// finally because the managed Linux HttpListener.Stop() met a disposed
    /// connection and threw ObjectDisposedException. That race needs a peer
    /// closing its socket at the exact moment of the stop, so it cannot be
    /// replayed on demand. What can be replayed is the same exception from the
    /// same call: Stop() on a listener that is already closed throws
    /// ObjectDisposedException on every platform. Before the fix this test
    /// threw; after it, Stop() logs, falls back to Abort(), and the port is
    /// free for the next server.
    /// </remarks>
    [Collection("Postgres collection")]
    public class NetworkStopTests
    {
        private const string ListenerPrefix = "http://localhost:8124/";
        private const string HealthUrl = "http://localhost:8124/healthz";

        private readonly PostgresTestFixture _fixture;

        public NetworkStopTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
        }

        [Fact]
        public async Task Stop_OnAnAlreadyDisposedListener_DoesNotThrow_AndThePortIsFreeAfterwards()
        {
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            try
            {
                var network = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
                network.Start();

                // The state the CI run reached: the listener is disposed
                // underneath a Stop() that has not run yet.
                ListenerOf(network).Close();
                Assert.Throws<ObjectDisposedException>(() => ListenerOf(network).Stop());

                var thrown = Record.Exception(() => network.Stop());
                Assert.Null(thrown);

                await AssertANewServerCanTakeThePortAsync();
            }
            finally
            {
                GlobalEngineState.IsColdBootRecoveryComplete = false;
            }
        }

        [Fact]
        public async Task Stop_OnARunningListener_ReleasesThePort_AndASecondStopIsHarmless()
        {
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            try
            {
                var network = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
                network.Start();
                using (var http = new HttpClient())
                {
                    var before = await http.GetAsync(HealthUrl);
                    Assert.Equal(HttpStatusCode.OK, before.StatusCode);
                }

                network.Stop();
                Assert.False(ListenerOf(network).IsListening);
                Assert.Null(Record.Exception(() => network.Stop()));

                await AssertANewServerCanTakeThePortAsync();
            }
            finally
            {
                GlobalEngineState.IsColdBootRecoveryComplete = false;
            }
        }

        private async Task AssertANewServerCanTakeThePortAsync()
        {
            var next = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, ListenerPrefix);
            next.Start();
            try
            {
                using var http = new HttpClient();
                var response = await http.GetAsync(HealthUrl);
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            }
            finally
            {
                next.Stop();
            }
        }

        private static HttpListener ListenerOf(NetworkBroadcastSystem network)
        {
            var field = typeof(NetworkBroadcastSystem).GetField("_httpListener", BindingFlags.Instance | BindingFlags.NonPublic);
            Assert.NotNull(field);
            return (HttpListener)field!.GetValue(network)!;
        }
    }
}
