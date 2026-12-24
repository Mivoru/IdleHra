using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The seasonal event shop: the item and its price reach the database
    /// together, whatever the process does next. "Restart" here means that the
    /// live payload is dropped and only the database is read.
    /// </summary>
    [Collection("Postgres collection")]
    public class EventShopPurchaseAtomicityTests : IDisposable
    {
        private const int Balance = 100_000;
        private readonly PostgresTestFixture _fixture;
        private readonly int _forcedBefore = SeasonalEventRegistry.ForceLive;
        private readonly SeasonalEventDefinition _event;
        private readonly int _index;
        private readonly EventShopItem _item;

        public EventShopPurchaseAtomicityTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
            // Any day of the year: the calendar's own event if one is on, else a forced one.
            if (SeasonalEventRegistry.Current(GameClock.UtcNowOffset).Event == null) SeasonalEventRegistry.ForceLive = SeasonalEventRegistry.All[0].Id;
            _event = SeasonalEventRegistry.Current(GameClock.UtcNowOffset).Event!;
            _index = _event.Shop.ToList().FindIndex(i => i.Kind == EventShopKind.Avatar);
            _item = _event.Shop[_index];
        }

        public void Dispose() => SeasonalEventRegistry.ForceLive = _forcedBefore;

        private StateCheckpointManager Manager()
        {
            var services = new ServiceCollection();
            services.AddSingleton(_fixture.RetryingOptions);
            return new StateCheckpointManager(services.BuildServiceProvider());
        }

        private async Task SeedAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord
            {
                Id = id, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), Username = $"evs{id}",
                EventCurrency = Balance, EventCurrencyEventId = _event.CurrencyStamp,
            });
            await db.SaveChangesAsync();
        }

        private async Task<(int Currency, bool Owned)> RowAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return (
                await db.PlayerRecords.Where(p => p.Id == id).Select(p => p.EventCurrency).SingleAsync(),
                await db.CosmeticItems.AnyAsync(c => c.PlayerId == id && c.DefinitionId == _item.Id));
        }

        private void Buy(ref TickStatePayload live, StateCheckpointManager manager, Action<string, long, Func<Task>> dispatch)
        {
            var cmd = new ClientCommandPacket { Command = CommandType.BuyEventShopItem, SecondaryId = _event.Id, TargetId = _index };
            var ctx = new CommandCoordinatorContext
            {
                RoutingPlayerId = live.PlayerId,
                PlayerRegistry = new PlayerSessionRegistry(),
                CheckpointManager = manager,
                ContextFactory = _fixture.DbContextFactory,
                SafeDispatch = dispatch,
            };
            EventShopTickCoordinator.HandleBuy(ref live, ref cmd, in ctx);
        }

        [Fact]
        public async Task ARestartAfterThePurchase_KeepsTheItemAndTheSpend()
        {
            const long id = 960_452_001L;
            await SeedAsync(id);
            var manager = Manager();
            var live = await manager.LoadPlayerState(id);

            var dispatched = new List<Task>();
            Buy(ref live, manager, (_, _, work) => dispatched.Add(work()));
            await Task.WhenAll(dispatched);
            await manager.WhenWriterIdleAsync();

            Assert.Equal(Balance - _item.Price, live.EventCurrency);
            Assert.Equal((Balance - _item.Price, true), await RowAsync(id)); // no checkpoint ever ran
        }

        [Fact]
        public async Task ACheckpointNeverSavesTheSpendAheadOfTheItem()
        {
            const long id = 960_452_002L;
            await SeedAsync(id);
            var manager = Manager();
            var live = await manager.LoadPlayerState(id);

            // Work handed to the thread pool may not have started when the process stops.
            Buy(ref live, manager, (_, _, _) => { });
            manager.RequestFlush(ref live, FlushReason.Periodic);
            await manager.WhenWriterIdleAsync();

            var (currency, owned) = await RowAsync(id);
            Assert.Equal(owned ? Balance - _item.Price : Balance, currency);
        }

        [Fact]
        public async Task ARefundForAPlayerWhoHasLeft_GoesToTheRow()
        {
            const long id = 960_452_003L;
            await SeedAsync(id);
            var manager = Manager();
            var live = await manager.LoadPlayerState(id);
            Assert.True(SeasonalEventEarning.TrySpend(ref live, _item.Price, GameClock.UtcNowOffset.ToUnixTimeSeconds()));
            manager.RequestFlush(ref live, FlushReason.Logout);

            EventShopEngine.Refunds.Enqueue(new EventShopRefund(id, _event.CurrencyStamp, _item.Price));
            DrainRefunds(new Dictionary<long, TickStatePayload>(), manager);
            await manager.WhenWriterIdleAsync();

            Assert.Equal((Balance, false), await RowAsync(id));
        }

        private void DrainRefunds(Dictionary<long, TickStatePayload> live, StateCheckpointManager manager)
            => EventShopTickCoordinator.DrainRefunds(live, new PlayerSessionRegistry(), manager, _fixture.DbContextFactory);
    }
}
