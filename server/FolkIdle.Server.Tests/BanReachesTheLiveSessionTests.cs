using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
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
    /// Modul: A BAN AND ITS LIFTING ARE FOR THE PERSON PLAYING NOW (2026-12-22).
    /// Both wrote the row only. The live session kept its own flag, and the
    /// Redis write-behind copied that flag back over the row minutes later.
    /// Port 8125 is this class's own.
    /// </summary>
    [Collection("Postgres collection")]
    public class BanReachesTheLiveSessionTests
    {
        private const string Base = "http://localhost:8125";
        private readonly PostgresTestFixture _fixture;

        public BanReachesTheLiveSessionTests(PostgresTestFixture fixture) => _fixture = fixture;

        /// <summary>What --lift-quarantine left behind until 2026-12-25: the session frame, and an open penalty.</summary>
        [Fact]
        public async Task ALift_ClearsTheRowAndTheFrameAndStampsThePenalty()
        {
            const long target = 957600003L;
            const long untouched = 957600004L;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                foreach (long id in new[] { target, untouched })
                {
                    db.PlayerRecords.Add(new PlayerRecord { Id = id, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), IsQuarantined = true, Quarantine_Active = true });
                    db.AccountPenalties.Add(new AccountPenalty { PlayerId = id, ReasonCode = 54, DetailCode = 1, AppliedAtEpochMs = 1 });
                }
                await db.SaveChangesAsync();
            }

            var redis = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();
            var frames = redis.GetDatabase();
            await frames.HashSetAsync(RedisSessionCache.SessionStateKey(target), "is_quarantined", 1);
            await frames.KeyDeleteAsync(RedisSessionCache.SessionStateKey(untouched));

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                Assert.False(await QuarantineLift.LiftAsync(db, redis, 957600999L, "nobody"));
                Assert.True(await QuarantineLift.LiftAsync(db, redis, target, "--lift-quarantine"));
            }

            Assert.Equal((false, false), await RowAsync(target));
            Assert.Equal(0, (int)await frames.HashGetAsync(RedisSessionCache.SessionStateKey(target), "is_quarantined"));
            Assert.Equal((true, true), await RowAsync(untouched));
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var stamped = await db.AccountPenalties.AsNoTracking().SingleAsync(p => p.PlayerId == target);
                Assert.True(stamped.LiftedAtEpochMs > 0);
                Assert.Equal("--lift-quarantine", stamped.LiftedBy);
                Assert.Null((await db.AccountPenalties.AsNoTracking().SingleAsync(p => p.PlayerId == untouched)).LiftedAtEpochMs);

                // No frame, none made: a half frame would be read as a session.
                Assert.True(await QuarantineLift.LiftAsync(db, redis, untouched, null));
                Assert.False(await frames.KeyExistsAsync(RedisSessionCache.SessionStateKey(untouched)));
            }
            await frames.KeyDeleteAsync(RedisSessionCache.SessionStateKey(target));
        }

        [Fact]
        public async Task BanAndUnban_MoveTheRowAndTheLiveSession()
        {
            const long target = 957600001L;
            string name = "Banned" + Guid.NewGuid().ToString("N")[..8];
            string jwt;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var admin = await db.PlayerRecords.FirstOrDefaultAsync(p => p.Username == "Mivoru");
                if (admin == null)
                {
                    admin = new PlayerRecord { Id = 957600002L, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), Username = "Mivoru" };
                    db.PlayerRecords.Add(admin);
                }
                db.PlayerRecords.Add(new PlayerRecord { Id = target, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), Username = name });
                await db.SaveChangesAsync();
                jwt = AuthenticationEngine.GenerateJwt(admin.PlayerGuid, AuthenticationEngine.GenerateSessionNonce(), "pw", AuthenticationDefaults.LocalDevelopmentFallback, out _);
            }

            var registry = new PlayerSessionRegistry();
            var live = new Dictionary<long, TickStatePayload> { [target] = new TickStatePayload { PlayerId = target } };
            GlobalEngineState.IsColdBootRecoveryComplete = true;
            var network = new NetworkBroadcastSystem(_fixture.ServiceProvider, AuthenticationDefaults.LocalDevelopmentFallback, Base + "/");
            network.RegisterPlayerSessionRegistry(registry);
            network.Start();
            try
            {
                using var http = new HttpClient();
                http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", jwt);

                foreach (bool banned in new[] { true, false })
                {
                    using var response = await http.PostAsync($"{Base}/api/v1/admin/{(banned ? "ban" : "unban")}?username={name}", null);
                    Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                    SimulationEngine.DrainQuarantines(registry, live);
                    Assert.Equal((banned, banned), (live[target].IsQuarantined, live[target].Quarantine_Active));
                    Assert.Equal((banned, banned), await RowAsync(target));
                }
            }
            finally
            {
                network.Stop();
                GlobalEngineState.IsColdBootRecoveryComplete = false;
            }
        }

        [Theory]
        [InlineData(true)]
        [InlineData(false)]
        public async Task AnOldRedisFrame_DoesNotUndoTheDecision(bool banned)
        {
            long playerId = banned ? 957600011L : 957600012L;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), IsQuarantined = banned, Quarantine_Active = banned });
                await db.SaveChangesAsync();
                db.ChangeTracker.Clear();

                var frame = new HashEntry[] { new("current_level", 7), new("is_quarantined", banned ? 0 : 1) };
                await RedisWriteBehindEngine.UpsertPlayerRecordAsync(db, playerId, frame, CancellationToken.None);
                await db.SaveChangesAsync();
            }

            Assert.Equal((banned, banned), await RowAsync(playerId));
        }

        private async Task<(bool, bool)> RowAsync(long playerId)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var row = await db.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == playerId);
            return (row.IsQuarantined, row.Quarantine_Active);
        }
    }
}
