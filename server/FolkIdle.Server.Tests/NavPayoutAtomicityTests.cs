using System;
using System.Data.Common;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// Nav's gold and diamonds commit with the depths they pay for, or not at all.
    /// They used to be added after the commit that marked the depths as paid, so a
    /// failure between the two left the depths paid and the wallet empty.
    /// </summary>
    [Collection("Postgres collection")]
    public class NavPayoutAtomicityTests
    {
        private readonly PostgresTestFixture _fixture;

        public NavPayoutAtomicityTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        /// <summary>Runs an action once, just before the wallet write reaches the database.</summary>
        private sealed class BeforeGoldWrite : DbCommandInterceptor
        {
            private readonly Func<Task> _act;
            private int _fired;

            public BeforeGoldWrite(Func<Task> act) => _act = act;

            public bool Fired => _fired != 0;

            public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
                DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
            {
                if (command.CommandText.Contains("INSERT INTO \"CommodityRecords\"") && Interlocked.Exchange(ref _fired, 1) == 0)
                {
                    await _act();
                }
                return result;
            }
        }

        private FolkIdleDbContext ContextWith(IInterceptor interceptor) => new(
            new DbContextOptionsBuilder<FolkIdleDbContext>().UseNpgsql(_fixture.ConnectionString).AddInterceptors(interceptor).Options);

        /// <summary>A row from before every depth paid: ten depths are owed.</summary>
        private async Task SeedOwedAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = id, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), Username = $"navp{id}" });
            db.CommodityRecords.Add(new CommodityRecord { PlayerId = id, ItemId = "gold", Quantity = 0 });
            db.NavProgress.Add(new NavProgress { PlayerId = id, BestDepths = "1:10", DepthRewardsVersion = 0, Charges = 5 });
            await db.SaveChangesAsync();
        }

        private async Task<(long Gold, int Diamonds, int Version, int Charges, int Chests)> StateAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var row = await db.NavProgress.AsNoTracking().SingleAsync(n => n.PlayerId == id);
            return (
                await db.CommodityRecords.Where(c => c.PlayerId == id && c.ItemId == "gold").SumAsync(c => c.Quantity),
                await db.PlayerRecords.Where(p => p.Id == id).Select(p => p.PremiumDiamonds).SingleAsync(),
                row.DepthRewardsVersion, row.Charges,
                await db.LootChests.CountAsync(c => c.PlayerId == id));
        }

        [Fact]
        public async Task AFailedWalletWrite_LeavesTheDepthsOwed_AndTheNextVisitPaysThem()
        {
            const long id = 960_451_001L;
            await SeedOwedAsync(id);

            await using (var db = ContextWith(new BeforeGoldWrite(() => throw new InvalidOperationException("the process died here"))))
            {
                await Assert.ThrowsAnyAsync<Exception>(() => NavEngine.SettleBacklogAsync(db, id, DateTime.UtcNow));
            }

            var after = await StateAsync(id);
            Assert.Equal((0L, 0, 0, 0), (after.Gold, after.Diamonds, after.Version, after.Chests));

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var (_, payout) = await NavEngine.SettleBacklogAsync(db, id, DateTime.UtcNow);
                var paid = await StateAsync(id);
                Assert.True(payout.Gold > 0 && payout.Diamonds > 0);
                Assert.Equal((payout.Gold, payout.Diamonds, 1, 10), (paid.Gold, paid.Diamonds, paid.Version, paid.Chests));
            }
        }

        [Fact]
        public async Task ADescentWhoseWalletWriteFails_KeepsItsCharge()
        {
            const long id = 960_451_002L;
            await SeedOwedAsync(id);

            await using (var db = ContextWith(new BeforeGoldWrite(() => throw new InvalidOperationException("the process died here"))))
            {
                await Assert.ThrowsAnyAsync<Exception>(() => DescendAsync(db, id));
            }

            var after = await StateAsync(id);
            Assert.Equal((0L, 0, 0, 5, 0), after);
        }

        /// <summary>
        /// A checkpoint that commits between the descent's first read and its
        /// wallet write is an ordinary race: the retry the routes use pays once.
        /// </summary>
        [Fact]
        public async Task ACheckpointInTheMiddle_IsRetried_AndPaysOnce()
        {
            const long id = 960_451_003L;
            await SeedOwedAsync(id);

            var race = new BeforeGoldWrite(async () =>
            {
                await using var other = await _fixture.DbContextFactory.CreateDbContextAsync();
                await CommodityLedger.AddAsync(other, id, "gold", 7);
            });

            int attempts = 0;
            var ran = await TransientDbConflict.RetryAsync(async () =>
            {
                attempts++;
                await using var db = ContextWith(race);
                return await DescendAsync(db, id);
            });

            Assert.True(race.Fired);
            Assert.Equal(2, attempts);
            Assert.Equal(NavDescendResult.Ran, ran.Result);
            var after = await StateAsync(id);
            Assert.Equal((ran.Payout.Gold + 7, ran.Payout.Diamonds, 1, 4), (after.Gold, after.Diamonds, after.Version, after.Charges));
        }

        private static Task<(NavDescendResult Result, NavRunResult? Run, System.Collections.Generic.List<string> Rewards, NavPayout Payout, object? View)> DescendAsync(FolkIdleDbContext db, long id)
            => NavEngine.DescendAsync(db, id, new TickStatePayload { PlayerId = id, CurrentLevel = 1 }, slot: 0, circle: 1,
                DateTimeOffset.UtcNow.ToUnixTimeSeconds(), DateTime.UtcNow, seed: 1);
    }
}
