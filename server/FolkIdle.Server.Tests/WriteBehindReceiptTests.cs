using System;
using System.Data.Common;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The write-behind moves a buffered amount from Redis to Postgres. The two
    /// stores share no transaction, so a stop between them must be recognised by
    /// the next flush: the amount arrives exactly once.
    /// </summary>
    [Collection("Postgres collection")]
    public class WriteBehindReceiptTests
    {
        private readonly PostgresTestFixture _fixture;

        public WriteBehindReceiptTests(PostgresTestFixture fixture) => _fixture = fixture;

        private sealed class Outage { public volatile bool Down; }

        /// <summary>Redis goes away around the flush's database commit.</summary>
        private sealed class OutageAtCommit : DbTransactionInterceptor
        {
            private readonly Outage _outage;
            private readonly bool _beforeCommit;
            public OutageAtCommit(Outage outage, bool beforeCommit) { _outage = outage; _beforeCommit = beforeCommit; }

            public override ValueTask<InterceptionResult> TransactionCommittingAsync(DbTransaction transaction, TransactionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default)
            {
                if (_beforeCommit) { _outage.Down = true; throw new InvalidOperationException("stopped before the commit"); }
                return ValueTask.FromResult(result);
            }

            public override Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData, CancellationToken cancellationToken = default)
            {
                _outage.Down = true;
                return Task.CompletedTask;
            }
        }

        public class RedisProxy : DispatchProxy
        {
            private object _target = null!;
            private Func<bool> _down = null!;

            public static T Wrap<T>(T target, Func<bool> down) where T : class
            {
                object proxy = Create<T, RedisProxy>();
                ((RedisProxy)proxy)._target = target;
                ((RedisProxy)proxy)._down = down;
                return (T)proxy;
            }

            protected override object? Invoke(MethodInfo? method, object?[]? args)
            {
                if (_target is IDatabase && _down()) throw new RedisConnectionException(ConnectionFailureType.SocketClosed, "Redis went away");
                try
                {
                    object? result = method!.Invoke(_target, args);
                    return result is IDatabase db ? Wrap(db, _down) : result;
                }
                catch (TargetInvocationException ex) when (ex.InnerException != null)
                {
                    throw ex.InnerException;
                }
            }
        }

        private IConnectionMultiplexer Redis => _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();

        private async Task SeedAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = id, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), Username = $"wb{id}" });
            db.CommodityRecords.Add(new CommodityRecord { PlayerId = id, ItemId = "gold", Quantity = 1_000 });
            await db.SaveChangesAsync();
        }

        private void Earn(long id, long gold, long wood)
        {
            var frame = new TickStatePayload { PlayerId = id, CurrentLevel = 3, RedisPendingGoldDelta = gold, PendingWoodDelta = wood };
            Assert.True(new RedisSessionCache(Redis).TryStoreFrame(ref frame));
        }

        private async Task<(long Gold, long Wood)> BankedAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return (
                await db.CommodityRecords.Where(c => c.PlayerId == id && c.ItemId == "gold").SumAsync(c => c.Quantity),
                await db.CommodityRecords.Where(c => c.PlayerId == id && c.ItemId == VillageManagementEngine.WoodCommodityId).SumAsync(c => c.Quantity));
        }

        private async Task FlushWithOutageAsync(bool beforeCommit)
        {
            var outage = new Outage();
            var services = new ServiceCollection();
            services.AddDbContext<FolkIdleDbContext>(o => o.UseNpgsql(_fixture.ConnectionString).AddInterceptors(new OutageAtCommit(outage, beforeCommit)));
            await new RedisWriteBehindEngine(services.BuildServiceProvider(), RedisProxy.Wrap(Redis, () => outage.Down)).FlushNowAsync(CancellationToken.None);
            Assert.True(outage.Down);
        }

        private Task FlushAsync() => new RedisWriteBehindEngine(_fixture.ServiceProvider, Redis).FlushNowAsync(CancellationToken.None);

        [Fact]
        public async Task RedisLostAfterTheCommit_TheNextFlushDoesNotPayAgain()
        {
            const long id = 960_453_001L;
            await SeedAsync(id);
            Earn(id, 40, 6);
            await FlushWithOutageAsync(beforeCommit: false);
            Assert.Equal((1_040L, 6L), await BankedAsync(id));

            Earn(id, 5, 1); // the player keeps playing
            await FlushAsync();
            Assert.Equal((1_045L, 7L), await BankedAsync(id));
            await FlushAsync();
            Assert.Equal((1_045L, 7L), await BankedAsync(id));
        }

        [Fact]
        public async Task StoppedBeforeTheCommit_TheNextFlushStillPays()
        {
            const long id = 960_453_002L;
            await SeedAsync(id);
            Earn(id, 40, 6);
            await FlushWithOutageAsync(beforeCommit: true);
            Assert.Equal((1_000L, 0L), await BankedAsync(id));

            Earn(id, 5, 1);
            await FlushAsync();
            await FlushAsync();
            Assert.Equal((1_045L, 7L), await BankedAsync(id));
        }

        [Fact]
        public async Task ACleanFlush_LeavesNoReceiptBehind()
        {
            const long id = 960_453_003L;
            await SeedAsync(id);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            int before = await db.ProcessedTransactions.CountAsync();
            Earn(id, 40, 6);
            await FlushAsync();
            Assert.Equal((1_040L, 6L), await BankedAsync(id));
            Assert.Equal(before, await db.ProcessedTransactions.CountAsync());
        }
    }
}
