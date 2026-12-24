using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// A reward is paid into the row, and the live balance follows it at once: the
    /// amount is in the row once, on screen once, whatever checkpoint, reload or
    /// write-behind flush runs beside it.
    /// </summary>
    [Collection("Postgres collection")]
    public class WalletSyncTests
    {
        private readonly PostgresTestFixture _fixture;

        public WalletSyncTests(PostgresTestFixture fixture) => _fixture = fixture;

        private IConnectionMultiplexer Redis => _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>();

        /// <summary>One live player and the parts of the tick that move money.</summary>
        private sealed class Session
        {
            public readonly long Id;
            public readonly PlayerSessionRegistry Registry = new();
            public readonly StateCheckpointManager Manager;
            public readonly Dictionary<long, TickStatePayload> Players = new();

            public Session(IServiceProvider services, long id)
            {
                Id = id;
                Manager = new StateCheckpointManager(services);
                Manager.BindAckQueue(Registry.FlushAckQueue);
            }

            public ref TickStatePayload Live => ref System.Runtime.InteropServices.CollectionsMarshal.GetValueRefOrNullRef(Players, Id);

            public async Task LoginAsync() => Players[Id] = await Manager.LoadPlayerState(Id);

            public void Kill(long gold)
            {
                Live.AddGold(gold);
                Live.RedisPendingGoldDelta += gold;
                Live.IsDirty = true;
            }

            // SimulationEngine's order: acks, reloads, reads, and requests last.
            public void Tick()
            {
                CheckpointAckTickCoordinator.Drain(Registry, Players, Manager);
                while (Registry.StateReloadQueue.TryDequeue(out var reloaded))
                {
                    StateReloadMerge.CarryLiveOnlyFields(in Live, ref reloaded);
                    Players[Id] = reloaded;
                }
                WalletTickCoordinator.ApplyReads(Registry, Players);
                WalletTickCoordinator.RequestReads(Registry, Players, Manager);
            }

            public async Task SettleAsync()
            {
                for (int i = 0; i < 4; i++)
                {
                    Tick();
                    await Manager.WhenWriterIdleAsync();
                }
                Tick();
            }
        }

        // The fixture's own provider has no RedisSessionCache, which production has.
        private IServiceProvider Services(bool withRedis)
        {
            var services = new ServiceCollection();
            services.AddSingleton(_fixture.RetryingOptions);
            services.AddDbContextFactory<FolkIdleDbContext>(o => o.UseNpgsql(_fixture.ConnectionString));
            if (withRedis) services.AddSingleton(new RedisSessionCache(Redis));
            return services.BuildServiceProvider();
        }

        private async Task<Session> SignInAsync(long id, long gold = 1_000)
        {
            await Redis.GetDatabase().KeyDeleteAsync(RedisSessionCache.GoldBufferKey(id));
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                db.PlayerRecords.Add(new PlayerRecord { Id = id, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(), Username = $"ws{id}", PremiumDiamonds = 10 });
                db.CommodityRecords.Add(new CommodityRecord { PlayerId = id, ItemId = "gold", Quantity = gold });
                await db.SaveChangesAsync();
            }
            var session = new Session(Services(withRedis: true), id);
            await session.LoginAsync();
            return session;
        }

        private async Task PayAsync(long id, long gold, int diamonds)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            await CommodityLedger.AddAsync(db, id, "gold", gold);
            await db.PlayerRecords.Where(p => p.Id == id).ExecuteUpdateAsync(u => u.SetProperty(p => p.PremiumDiamonds, p => p.PremiumDiamonds + diamonds));
        }

        private async Task<long> RowAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return await db.CommodityRecords.Where(c => c.PlayerId == id && c.ItemId == "gold").Select(c => c.Quantity).SingleAsync();
        }

        private Task FlushAsync() => new RedisWriteBehindEngine(_fixture.ServiceProvider, Redis).FlushNowAsync(CancellationToken.None);

        [Fact]
        public async Task ARewardReachesTheLiveBalance_AndCountsAsAGainOnlyOnce()
        {
            var session = await SignInAsync(960_484_001L);
            session.Kill(40);
            await PayAsync(session.Id, 500, 3);
            session.Registry.AnnounceWalletChange(session.Id, 500, 3);

            await session.SettleAsync();

            Assert.Equal(1_540L, session.Live.CurrentGold);
            Assert.Equal(13, session.Live.PremiumCurrency);
            // The kill is not announced.
            Assert.Equal(500L, session.Live.WalletGainGold);
            Assert.Equal(3L, session.Live.WalletGainDiamonds);
            Assert.True(session.Live.WalletBroadcastDue);
            Assert.Equal(1_540L, await RowAsync(session.Id));
        }

        [Fact]
        public async Task GoldEarnedWhileTheRowIsRead_StaysOnTheScreen()
        {
            var session = await SignInAsync(960_484_002L);
            session.Kill(40);
            await PayAsync(session.Id, 500, 0);
            session.Registry.AnnounceWalletChange(session.Id, 500);
            session.Tick(); // the read is on its way
            await session.Manager.WhenWriterIdleAsync();

            session.Kill(7);
            Assert.True(new RedisSessionCache(Redis).TryStoreFrame(ref session.Live));
            session.Kill(2);
            session.Tick();

            Assert.Equal(1_549L, session.Live.CurrentGold);
        }

        [Fact]
        public async Task AReload_KeepsTheKillGoldThatIsStillInRedis()
        {
            // It showed up to five minutes of kills less than the player owned.
            var session = await SignInAsync(960_484_003L);
            session.Kill(40);
            Assert.True(new RedisSessionCache(Redis).TryStoreFrame(ref session.Live));

            session.Manager.RequestReload(ref session.Live, session.Registry.StateReloadQueue);
            session.Kill(5);
            Assert.True(new RedisSessionCache(Redis).TryStoreFrame(ref session.Live));
            await session.SettleAsync();

            Assert.Equal(1_045L, session.Live.CurrentGold);
            await FlushAsync();
            Assert.Equal(1_045L, await RowAsync(session.Id));
        }

        [Fact]
        public async Task WhatTheHeaderShows_CanBeSpentAtOnce()
        {
            var session = await SignInAsync(960_484_004L);
            session.Kill(40);
            Assert.True(new RedisSessionCache(Redis).TryStoreFrame(ref session.Live));
            Assert.Equal(1_000L, await RowAsync(session.Id));

            await session.Manager.BankBufferedGoldAsync(session.Id);
            Assert.Equal(1_040L, await RowAsync(session.Id));
            await session.Manager.BankBufferedGoldAsync(session.Id);
            await FlushAsync();
            Assert.Equal(1_040L, await RowAsync(session.Id));
        }

        [Fact]
        public async Task ACommandsWork_FindsTheKillGoldInTheRow()
        {
            var session = await SignInAsync(960_484_005L);
            session.Kill(40);
            long seen = 0;
            session.Manager.RequestFlush(ref session.Live, FlushReason.Command, then: async () => seen = await RowAsync(session.Id));
            await session.Manager.WhenWriterIdleAsync();
            Assert.Equal(1_040L, seen);
        }

        [Fact]
        public async Task ACheckpointThatFails_NeitherLosesNorDoublesItsGold()
        {
            // Without Redis the coins ride on the checkpoint itself.
            var seeded = await SignInAsync(960_484_006L);
            var session = new Session(Services(withRedis: false), seeded.Id);
            await session.LoginAsync();

            session.Kill(40);
            session.Manager.FlushOverrideForTests = _ => Task.FromResult(false);
            await PayAsync(session.Id, 500, 0);
            session.Registry.AnnounceWalletChange(session.Id, 500);
            session.Tick();
            session.Manager.RequestFlush(ref session.Live, FlushReason.Periodic);
            await session.Manager.WhenWriterIdleAsync();
            session.Manager.FlushOverrideForTests = null;
            await session.SettleAsync();

            Assert.Equal(1_540L, session.Live.CurrentGold);
            session.Manager.RequestFlush(ref session.Live, FlushReason.Periodic);
            await session.SettleAsync();
            Assert.Equal(1_540L, session.Live.CurrentGold);
            Assert.Equal(1_540L, await RowAsync(session.Id));
        }

        [Fact]
        public async Task RewardsKillsCheckpointsReloadsAndFlushesAtOnce_PayEverythingExactlyOnce()
        {
            var session = await SignInAsync(960_484_007L);
            using var stop = new CancellationTokenSource();
            var flusher = Task.Run(async () => { while (!stop.IsCancellationRequested) await FlushAsync(); });
            var shopper = Task.Run(async () => { while (!stop.IsCancellationRequested) await session.Manager.BankBufferedGoldAsync(session.Id); });

            long owed = 1_000;
            for (int i = 1; i <= 60; i++)
            {
                session.Kill(i);
                owed += i;
                if (i % 3 == 0)
                {
                    await PayAsync(session.Id, 100, 1);
                    session.Registry.AnnounceWalletChange(session.Id, 100, 1);
                    owed += 100;
                }
                if (i % 7 == 0) session.Manager.RequestFlush(ref session.Live, FlushReason.Periodic);
                if (i % 11 == 0) session.Manager.RequestReload(ref session.Live, session.Registry.StateReloadQueue);
                session.Tick();
                await Task.Delay(5);
            }

            await session.SettleAsync();
            stop.Cancel();
            await Task.WhenAll(flusher, shopper);
            Assert.Equal(owed, session.Live.CurrentGold);
            Assert.Equal(30, session.Live.PremiumCurrency);
            Assert.Equal(2_000L, session.Live.WalletGainGold);

            await FlushAsync();
            Assert.Equal(owed, await RowAsync(session.Id));
        }

        [Fact]
        public void AReadForAnotherConnection_ChangesNothing()
        {
            var live = new TickStatePayload { PlayerId = 1, OwnerSessionId = 2 };
            live.AddGold(5);
            Assert.False(WalletTickCoordinator.Apply(ref live, new WalletRead { PlayerId = 1, OwnerSessionId = 1, Exact = true, Sequence = 9, Gold = 900, GoldChange = 10 }));
            Assert.Equal(5L, live.CurrentGold);
            Assert.Equal(0L, live.WalletGainGold);
        }

        [Fact]
        public void AnOlderReadThatArrivesLate_KeepsTheNewerBalance()
        {
            var live = new TickStatePayload { PlayerId = 1, WalletReadSequence = 9 };
            live.AddGold(900);
            Assert.True(WalletTickCoordinator.Apply(ref live, new WalletRead { PlayerId = 1, Exact = true, Sequence = 8, Gold = 700, GoldChange = 10 }));
            Assert.Equal(900L, live.CurrentGold);
            Assert.Equal(10L, live.WalletGainGold);
        }
    }
}
