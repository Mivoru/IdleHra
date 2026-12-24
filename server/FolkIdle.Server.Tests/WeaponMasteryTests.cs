using System;
using System.Collections.Concurrent;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Domain.Shared;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>Weapon Mastery on the tick and in the away window: one enemy, one kill, for the weapon in hand.</summary>
    [Collection("Static loot queues")]
    public class WeaponMasteryTickTests
    {
        public WeaponMasteryTickTests() => ContentRegistry.Initialize();

        private static void Drain()
        {
            while (CombatLootEngine.DropRequestQueue.TryDequeue(out _)) { }
            while (CodexEngine.KillEventQueue.TryDequeue(out _)) { }
        }

        private static TickStatePayload Fighter(byte kind, long weaponId = 77, int variant = 0)
        {
            var payload = OfflineCombatParityTests.Build(3, true, ContentRegistry.FirstCanonicalMonsterId + 10, 20_000, variant);
            payload.EquippedWeaponId = weaponId;
            payload.EquippedWeaponKind = kind;
            return payload;
        }

        private static long Of(in TickStatePayload p, byte kind) => kind switch
        {
            WeaponMastery.Ranged => p.PendingWeaponKills.Ranged,
            WeaponMastery.Magic => p.PendingWeaponKills.Magic,
            _ => p.PendingWeaponKills.Melee,
        };

        private static long Total(in TickStatePayload p) => p.PendingWeaponKills.Melee + p.PendingWeaponKills.Ranged + p.PendingWeaponKills.Magic;

        /// <summary>Runs live ticks; every tick that finished the monster is one death.</summary>
        private static int LiveTicks(ref TickStatePayload payload, int ticks, Random rng)
        {
            var war = new ConcurrentQueue<GuildWarPointEvent>();
            var sessions = new ConcurrentDictionary<long, LiveSessionContext>();
            int deaths = 0;
            for (int t = 0; t < ticks; t++)
            {
                int fleece = payload.KillsSinceFleece;
                SimulationEngine.RunCombatTick(ref payload, 100, 100, war, sessions, rng);
                if (payload.KillsSinceFleece != fleece) deaths++;
            }
            return deaths;
        }

        [Theory]
        [InlineData(WeaponMastery.Melee)]
        [InlineData(WeaponMastery.Ranged)]
        [InlineData(WeaponMastery.Magic)]
        public void EveryLiveKillCountsOnce_ForItsOwnTypeOnly(byte kind)
        {
            Drain();
            var payload = Fighter(kind);
            int deaths = LiveTicks(ref payload, 12_000, new Random(5));
            Drain();
            Assert.True(deaths > 20, $"{deaths} deaths");
            Assert.Equal(deaths, Of(in payload, kind));
            Assert.Equal(deaths, Total(in payload));
        }

        [Fact]
        public void ScholarsExtraRewardIsNotASecondEnemy()
        {
            Drain();
            var payload = TestTree.With(Fighter(WeaponMastery.Melee), (HearthTreeRegistry.Homebody, 5), (HearthTreeRegistry.LongAbsence, 3));
            Assert.True(ScholarRate.BonusPermille(in payload) > 0, "the row must draw extra rewards");
            int deaths = LiveTicks(ref payload, 12_000, new Random(5));
            int paid = 0;
            while (CodexEngine.KillEventQueue.TryDequeue(out var k)) paid += k.Kills;
            Drain();
            Assert.True(paid > deaths, $"paid {paid}, deaths {deaths}");
            Assert.Equal(deaths, Total(in payload));
        }

        [Fact]
        public void ASwapInMidFightCountsTheKillForTheNewWeapon_AndAnEmptyHandCountsNothing()
        {
            Drain();
            var rng = new Random(9);
            var payload = Fighter(WeaponMastery.Melee);
            LiveTicks(ref payload, 30, rng);
            Assert.True(payload.CurrentMonsterHp > 0 && Total(in payload) == 0, "the fight must be under way");
            payload.EquippedWeaponId = 78;
            payload.EquippedWeaponKind = WeaponMastery.Ranged;
            while (Total(in payload) == 0) LiveTicks(ref payload, 1, rng);
            Assert.Equal(1, payload.PendingWeaponKills.Ranged);
            Assert.Equal(0, payload.PendingWeaponKills.Melee);

            // ResolveWeaponKind answers 0 for an empty hand, as for a sword.
            payload.EquippedWeaponId = 0;
            payload.EquippedWeaponKind = 0;
            Assert.True(LiveTicks(ref payload, 6_000, rng) > 0);
            Assert.Equal(1, Total(in payload));
            Drain();
        }

        [Theory]
        [InlineData(false)]
        [InlineData(true)]
        public void AnAwayWindowCountsItsKillsOnce_OnBothOfflinePaths(bool simulated)
        {
            Drain();
            var payload = Fighter(WeaponMastery.Magic);
            long kills;
            if (simulated)
            {
                kills = OfflineSimulationEngine.CalculateSimulatedCombatProjection(ref payload, 3600, new Random(3), out _).Actions;
            }
            else
            {
                kills = OfflineSimulationEngine.ProjectCombatLegs(ref payload, 3600, new Random(3)).Where(l => !l.IsGathering).Sum(l => (long)l.Projection.Actions);
            }
            Drain();
            Assert.True(kills > 50, $"{kills} kills");
            Assert.Equal(kills, payload.PendingWeaponKills.Magic);
            Assert.Equal(kills, Total(in payload));
        }

        /// <summary>The count must read the fight and never touch it: the same seed gives the same hour with any weapon type.</summary>
        [Fact]
        public void TheWeaponTypeChangesNothingInTheFight()
        {
            (long, long, long, long, int) Hour(byte kind, long id)
            {
                Drain();
                var p = Fighter(kind, id, variant: 3);
                int deaths = LiveTicks(ref p, 12_000, new Random(11));
                Drain();
                return (p.CurrentGold, p.CurrentXp, p.PlayerHp, p.CurrentMonsterHp, deaths);
            }
            var none = Hour(0, 0);
            Assert.Equal(none, Hour(WeaponMastery.Melee, 77));
            Assert.Equal(none, Hour(WeaponMastery.Ranged, 77));
            Assert.Equal(none, Hour(WeaponMastery.Magic, 77));
        }

        /// <summary>Characters 2 and 3 used to swing slot 1's kind.</summary>
        [Fact]
        public void EachSlotKeepsItsOwnWeaponKind()
        {
            var payload = new TickStatePayload { EquippedWeaponId = 1, EquippedWeaponKind = WeaponMastery.Melee };
            payload.Slot2Activity.EquippedWeaponId = 2;
            payload.Slot2Activity.EquippedWeaponKind = WeaponMastery.Ranged;
            payload.Slot3Activity.EquippedWeaponId = 3;
            payload.Slot3Activity.EquippedWeaponKind = WeaponMastery.Magic;

            for (int slot = 0; slot < 3; slot++)
            {
                SimulationEngine.SwapSlotIntoActiveRegister(ref payload, slot);
                WeaponMastery.NoteKills(ref payload, slot + 1);
                SimulationEngine.SwapSlotIntoActiveRegister(ref payload, slot);
            }

            Assert.Equal(1, payload.PendingWeaponKills.Melee);
            Assert.Equal(2, payload.PendingWeaponKills.Ranged);
            Assert.Equal(3, payload.PendingWeaponKills.Magic);
            Assert.Equal(WeaponMastery.Melee, payload.EquippedWeaponKind);
        }

        [Fact]
        public void ThreeTitlesPerType_AtTheOwnersNumbers_EachWithAWayToEarnIt()
        {
            Assert.Equal(new byte[] { 0, 1, 2 }, WeaponMastery.Types.Select(t => t.Kind));
            Assert.All(WeaponMastery.Types, t => Assert.Equal(new long[] { 1_000, 10_000, 50_000 }, t.Steps.Select(s => s.Kills)));
            var slugs = WeaponMastery.Types.SelectMany(t => t.Steps).Select(s => s.TitleSlug).ToList();
            Assert.Equal(9, slugs.Distinct().Count());
            Assert.All(slugs, s => Assert.NotNull(TitleRegistry.Find(s)));
            Assert.All(slugs, s => Assert.NotEqual("", TitleRegistry.HowToEarn(s)));
            Assert.All(slugs, s => Assert.InRange(TitleRegistry.Find(s)!.DisplayName.Length, 1, TitleRegistry.MaxNameLength));
            Assert.Equal("10,000 kills with a bow", TitleRegistry.HowToEarn("mastery_ranged_2"));
        }

        /// <summary>Every weapon in the game has the type its name says.</summary>
        [Fact]
        public void EveryWeaponOfTheGameCountsForAType()
        {
            var kinds = Enumerable.Range(0, ContentRegistry.ItemDefinitions.Length)
                .Select(i => ContentRegistry.GetItemBaseId(ContentRegistry.ItemDefinitions[i].Id))
                .Where(b => b.Contains("_weapon_slot"))
                .GroupBy(EquipmentSlotEngine.ResolveWeaponKind)
                .ToDictionary(g => g.Key, g => g.Count());
            Assert.Equal(3, kinds.Count);
            Assert.All(kinds.Values, n => Assert.Equal(5, n));
        }
    }

    /// <summary>Weapon Mastery through the checkpoint: saved once, whatever the save goes through.</summary>
    [Collection("Postgres collection")]
    public class WeaponMasteryPostgresTests
    {
        private readonly PostgresTestFixture _fixture;
        public WeaponMasteryPostgresTests(PostgresTestFixture fixture) => _fixture = fixture;

        private async Task<long> PlayerAsync(long melee = 0)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = new PlayerRecord
            {
                PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid(),
                Username = $"mastery_{Guid.NewGuid():N}".Substring(0, 20), CurrentLevel = 10, MeleeWeaponKills = melee,
            };
            db.PlayerRecords.Add(player);
            await db.SaveChangesAsync();
            db.CharacterRecords.Add(new CharacterRecord { Id = Guid.NewGuid(), PlayerId = player.Id, AgePhase = 1, SlotIndex = 0 });
            await db.SaveChangesAsync();
            return player.Id;
        }

        private async Task<(long Melee, long Ranged, long Magic, string[] Titles)> SavedAsync(long id)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var p = await db.PlayerRecords.AsNoTracking().SingleAsync(x => x.Id == id);
            var titles = await db.PlayerTitles.AsNoTracking().Where(t => t.PlayerId == id).Select(t => t.TitleSlug).OrderBy(s => s).ToArrayAsync();
            return (p.MeleeWeaponKills, p.RangedWeaponKills, p.MagicWeaponKills, titles);
        }

        private static void Kill(ref TickStatePayload p, byte kind, long kills)
        {
            p.EquippedWeaponId = 1;
            p.EquippedWeaponKind = kind;
            WeaponMastery.NoteKills(ref p, kills);
        }

        [Fact]
        public async Task ACheckpointSavesEachKillOnce_AndARelogin_CountsNothingAgain()
        {
            long id = await PlayerAsync();
            var manager = new StateCheckpointManager(_fixture.ServiceProvider);
            try
            {
                var live = new[] { await manager.LoadPlayerState(id) };
                Kill(ref live[0], WeaponMastery.Melee, 12);
                Kill(ref live[0], WeaponMastery.Ranged, 5);
                manager.RequestFlush(ref live[0], FlushReason.Periodic);
                Assert.True(live[0].PendingWeaponKills.IsEmpty);
                await manager.WhenWriterIdleAsync();
                manager.ApplyPendingAcks(ref live[0]);
                manager.RequestFlush(ref live[0], FlushReason.Periodic); // nothing new
                await manager.WhenWriterIdleAsync();
                manager.ApplyPendingAcks(ref live[0]);

                var fresh = await new StateCheckpointManager(_fixture.ServiceProvider).LoadPlayerState(id);
                Assert.True(fresh.PendingWeaponKills.IsEmpty);
                Kill(ref fresh, WeaponMastery.Magic, 40); // the away window
                Assert.True(manager.FlushStateAndAdvance(ref fresh));
                Assert.True(fresh.PendingWeaponKills.IsEmpty);

                var saved = await SavedAsync(id);
                Assert.Equal((12L, 5L, 40L), (saved.Melee, saved.Ranged, saved.Magic));
                Assert.Empty(saved.Titles);
            }
            finally { manager.DrainWriter(TimeSpan.FromSeconds(10)); }
        }

        [Fact]
        public async Task AFailedSaveHandsTheKillsBack_AndAStaleOneIsRefused()
        {
            long id = await PlayerAsync();
            var manager = new StateCheckpointManager(_fixture.ServiceProvider);
            bool fail = true;
            manager.FlushOverrideForTests = s => fail ? Task.FromResult(false) : manager.FlushState(s);
            try
            {
                var live = new[] { await manager.LoadPlayerState(id) };
                var stale = live[0];
                Kill(ref live[0], WeaponMastery.Ranged, 7);
                manager.RequestFlush(ref live[0], FlushReason.Periodic);
                await manager.WhenWriterIdleAsync();
                manager.ApplyPendingAcks(ref live[0]);
                Assert.Equal(7, live[0].PendingWeaponKills.Ranged);
                Assert.Equal(0, (await SavedAsync(id)).Ranged);

                fail = false;
                Kill(ref live[0], WeaponMastery.Ranged, 3);
                manager.RequestFlush(ref live[0], FlushReason.Periodic);
                await manager.WhenWriterIdleAsync();
                manager.ApplyPendingAcks(ref live[0]);
                Assert.Equal(10, (await SavedAsync(id)).Ranged);

                // An older copy of the same session, arriving late.
                Kill(ref stale, WeaponMastery.Ranged, 500);
                Assert.False(await manager.FlushState(stale));
                if (manager.LastSplitBrainCompensation != null) await manager.LastSplitBrainCompensation;
                Assert.Equal(10, (await SavedAsync(id)).Ranged);
            }
            finally { manager.DrainWriter(TimeSpan.FromSeconds(10)); }
        }

        [Fact]
        public async Task TheShutdownSaveRunTwiceCountsOnce()
        {
            long id = await PlayerAsync(melee: 995);
            var manager = new StateCheckpointManager(_fixture.ServiceProvider);
            var live = await manager.LoadPlayerState(id);
            Kill(ref live, WeaponMastery.Melee, 9);
            Assert.True(await manager.FlushBatch(new[] { live }));
            Assert.True(await manager.FlushBatch(new[] { live }));
            var saved = await SavedAsync(id);
            Assert.Equal(1_004, saved.Melee);
            Assert.Equal(new[] { "mastery_melee_1" }, saved.Titles);
        }

        [Fact]
        public void AReloadCarriesTheKillsMadeWhileItRan()
        {
            var live = new TickStatePayload { PlayerId = 5 };
            Kill(ref live, WeaponMastery.Magic, 4);
            var reloaded = new TickStatePayload { PlayerId = 5 };
            StateReloadMerge.CarryLiveOnlyFields(in live, ref reloaded);
            Assert.Equal(4, reloaded.PendingWeaponKills.Magic);
        }

        /// <summary>999 earns nothing, 1,000 earns the first, one batch over two numbers earns both, and none twice.</summary>
        [Fact]
        public async Task TitlesComeAtTheirExactNumbers_OnceEach_AlsoTwoInOneBatch()
        {
            long id = await PlayerAsync();
            var manager = new StateCheckpointManager(_fixture.ServiceProvider);
            async Task Save(byte kind, long kills)
            {
                var p = await manager.LoadPlayerState(id);
                Kill(ref p, kind, kills);
                Assert.True(manager.FlushStateAndAdvance(ref p));
            }

            await Save(WeaponMastery.Melee, 999);
            Assert.Empty((await SavedAsync(id)).Titles);
            await Save(WeaponMastery.Melee, 1);
            Assert.Equal(new[] { "mastery_melee_1" }, (await SavedAsync(id)).Titles);
            await Save(WeaponMastery.Melee, 1);

            await Save(WeaponMastery.Ranged, 10_000);
            Assert.Equal(new[] { "mastery_melee_1", "mastery_ranged_1", "mastery_ranged_2" }, (await SavedAsync(id)).Titles);
            await Save(WeaponMastery.Ranged, 39_999);
            Assert.DoesNotContain("mastery_ranged_3", (await SavedAsync(id)).Titles);
            await Save(WeaponMastery.Ranged, 1);
            var end = await SavedAsync(id);
            Assert.Equal((1_001L, 50_000L, 0L), (end.Melee, end.Ranged, end.Magic));
            Assert.Equal(new[] { "mastery_melee_1", "mastery_ranged_1", "mastery_ranged_2", "mastery_ranged_3" }, end.Titles);
        }

        /// <summary>The kind is read from the database for every fielded character, not only the first.</summary>
        [Fact]
        public async Task ALoginGivesEveryFighterItsOwnWeaponKind()
        {
            long id = await PlayerAsync();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var bow = new EquipmentInstance { PlayerId = id, BaseItemId = "eq_ash_shortbow_range_weapon_slot_base", QualityTier = 1, AffixPayload = "{}" };
                var wand = new EquipmentInstance { PlayerId = id, BaseItemId = "eq_birch_wand_magic_weapon_slot_base", QualityTier = 1, AffixPayload = "{}" };
                db.EquipmentInstances.AddRange(bow, wand);
                await db.SaveChangesAsync();
                (await db.CharacterRecords.SingleAsync(c => c.PlayerId == id)).EquippedWeaponId = bow.Id;
                db.CharacterRecords.Add(new CharacterRecord { Id = Guid.NewGuid(), PlayerId = id, AgePhase = 1, SlotIndex = 1, EquippedWeaponId = wand.Id });
                await db.SaveChangesAsync();
            }
            var loaded = await new StateCheckpointManager(_fixture.ServiceProvider).LoadPlayerState(id);
            Assert.Equal(WeaponMastery.Ranged, loaded.EquippedWeaponKind);
            Assert.Equal(WeaponMastery.Magic, loaded.Slot2Activity.EquippedWeaponKind);
        }

        /// <summary>The previous server version writes a row without naming the new columns.</summary>
        [Fact]
        public async Task TheNewColumnsHaveADefault_SoAnOlderServerCanStillInsert()
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var defaults = await db.Database.SqlQueryRaw<string>(
                "SELECT column_default || '/' || is_nullable AS \"Value\" FROM information_schema.columns WHERE table_name = 'PlayerRecords' AND column_name LIKE '%WeaponKills'").ToListAsync();
            Assert.Equal(new[] { "0/NO", "0/NO", "0/NO" }, defaults.Select(d => d.Replace("'", "").Replace("::bigint", "")));
        }
    }
}
