using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Progression;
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
    /// Task 88: rebirth on demand. The season rollover, for one player.
    ///
    /// On the SHARED collection on purpose, unlike the global rollover tests,
    /// which need their own container because they truncate whole tables. A
    /// rebirth must touch exactly one player, and a neighbour seeded beside
    /// the reborn player - with every table filled in - is how that is proved
    /// rather than assumed.
    /// </summary>
    [Collection("Postgres collection")]
    public class RebirthTests
    {
        private readonly PostgresTestFixture _fixture;

        public RebirthTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        private sealed record Seeded(long PlayerId, Guid Main, Guid Kept, List<Guid> Benched);

        /// <summary>
        /// A player deep into a run: every table the rollover resets and every
        /// table it must leave standing has a row.
        /// </summary>
        private async Task<Seeded> SeedAsync(long playerId, int level, int hallMembers = 12)
        {
            var main = Guid.NewGuid();
            var kept = Guid.NewGuid();
            var benched = new List<Guid>();

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();

            var sword = new EquipmentInstance { PlayerId = playerId, BaseItemId = "test_sword", QualityTier = 3, AffixPayload = "{}" };
            var axe = new EquipmentInstance { PlayerId = playerId, BaseItemId = "test_axe", QualityTier = 2, AffixPayload = "{}" };
            db.EquipmentInstances.AddRange(sword, axe);
            await db.SaveChangesAsync();

            db.PlayerRecords.Add(new PlayerRecord
            {
                Id = playerId,
                PlayerGuid = main,
                AuthenticatorToken = Guid.NewGuid(),
                CurrentLevel = level,
                CurrentXp = 987_654,
                BaseStrength = 300,
                BaseDexterity = 120,
                BaseConstitution = 90,
                BaseLuck = 40,
                UnspentAttributePoints = 13,
                AvailableSkillPoints = 7,
                SealsEarnedMask = 0b101, // two Seals
                PremiumDiamonds = 4_321,
                MeleeWeaponKills = 812, RangedWeaponKills = 40, MagicWeaponKills = 7,
                LegacyPerks = LegacyPerkResolver.SetPerkRank(0, LegacyPerkResolver.XpMultiplierBitOffset, 9),
                AncestorSlotsPurchased = 0,
                LastVillagerArrivalEpoch = 1_700_000_000L,
                VillagerRecruitmentsThisSeason = 3,
                ActiveOffensivePotionId = 5,
                OffensivePotionDurationMs = 60_000,
                FreeRespecUsed = true,
                PaidRespecGrants = 2,
                WoodcuttingMasteryLevel = 17,
                LogicEpochCounter = 40,
            });

            // The Hall: the main character wearing the sword and the axe (a
            // tool slot - the list that used to stop at eight), one member
            // marked Keep, and the rest ordinary so the cull has work to do.
            db.CharacterRecords.Add(new CharacterRecord
            {
                Id = main, PlayerId = playerId, Name = "Founder", SlotIndex = 0, AgePhase = 2, AgeTicks = 9_999_999,
                ActiveActivityId = 23, EquippedWeaponId = sword.Id, EquippedAxeId = axe.Id,
            });
            var mainLineage = new CharacterLineageRegistry { CharacterId = main, GenerationIndex = 1 };
            mainLineage.SetAptitudeVector(new[] { 5, 5, 5, 5 });
            db.CharacterLineages.Add(mainLineage);

            db.CharacterRecords.Add(new CharacterRecord { Id = kept, PlayerId = playerId, Name = "Keeper", SlotIndex = 1 });
            var keptLineage = new CharacterLineageRegistry { CharacterId = kept, GenerationIndex = 4, IsKeptAtRollover = true, IsEpicMutation = true };
            // The WEAKEST blood in the Hall: only the mark can save it.
            keptLineage.SetAptitudeVector(new[] { 1, 1, 1, 1 });
            db.CharacterLineages.Add(keptLineage);

            for (int i = 2; i < hallMembers; i++)
            {
                var id = Guid.NewGuid();
                benched.Add(id);
                db.CharacterRecords.Add(new CharacterRecord { Id = id, PlayerId = playerId, Name = $"Child {i}", SlotIndex = i });
                var lineage = new CharacterLineageRegistry { CharacterId = id, GenerationIndex = 2 };
                lineage.SetAptitudeVector(new[] { 2 + i, 3, 3, 3 });
                db.CharacterLineages.Add(lineage);
            }

            db.CommodityRecords.Add(new CommodityRecord { PlayerId = playerId, ItemId = "gold", Quantity = 1_000_000L });
            db.CommodityRecords.Add(new CommodityRecord { PlayerId = playerId, ItemId = "iron_ore", Quantity = 900L });
            db.MarketEquipmentInstances.Add(new MarketEquipmentInstance { PlayerId = playerId, BaseItemId = "test_listing", QualityTier = 4 });
            db.PlayerSkillTreeNodes.Add(new PlayerSkillTreeNode { PlayerId = playerId, BranchId = 0, Level = 6 });

            var newcomer = new VillageNewcomer { PlayerId = playerId, RaceId = RaceIds.Human, IsFemale = true, ArrivedAtEpoch = 1_700_000_000L };
            newcomer.SetAptitudeVector(new[] { 9, 9, 9, 9 });
            db.VillageNewcomers.Add(newcomer);
            db.PlayerChroniclePasses.Add(new PlayerChroniclePass { PlayerId = playerId, PassLevel = 12, AccumulatedXp = 3_000 });

            // What carries.
            db.VillageInfrastructures.Add(new VillageInfrastructure { PlayerId = playerId, BuildingId = 9, CurrentLevel = 7 });
            db.PlayerRaceMasteries.Add(new PlayerRaceMastery { PlayerId = playerId, RaceId = 1, MasteryLevel = 5, CumulativeXp = 40_000L });
            db.PlayerInheritanceStats.Add(new PlayerInheritanceStat { PlayerId = playerId, StatId = InheritanceRegistry.StatDamage, Level = 6 });

            await db.SaveChangesAsync();
            return new Seeded(playerId, main, kept, benched);
        }

        private async Task<int> ActiveEraAsync()
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var era = await db.SeasonalEraRecords.Where(e => e.IsActive).OrderBy(e => e.EndTimestamp).FirstOrDefaultAsync();
            if (era != null) return era.EraId;
            era = new SeasonalEraRecord { IsActive = true, IsRolloverPaused = true, EndTimestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 3600 };
            db.SeasonalEraRecords.Add(era);
            await db.SaveChangesAsync();
            return era.EraId;
        }

        [Fact]
        public async Task ARebirthKeepsExactlyTheCarryList_ResetsTheRest_AndTouchesNobodyElse()
        {
            var me = await SeedAsync(950_088_001L, level: 72);
            var neighbour = await SeedAsync(950_088_002L, level: 72, hallMembers: 11);
            int eraId = await ActiveEraAsync();

            var engine = new RebirthEngine(_fixture.ServiceProvider);
            var preview = await engine.PreviewAsync(me.PlayerId);
            Assert.NotNull(preview);
            Assert.True(preview!.Renowned);
            Assert.Equal(0, preview.RebirthCount);
            Assert.Equal(RebirthRules.DamageBonusPct(1), preview.DamageBonusPctAfter);
            Assert.Equal(2, preview.HallLetGo.Count); // 12 members, cap 10
            Assert.Equal(1_000_000L, preview.Gold);
            Assert.Equal(2, preview.EquipmentPieces);
            Assert.Equal(6, preview.SkillTreeLevels);
            Assert.Equal(300 + 120 + 90 + 40 + 13, preview.AttributePoints);

            var outcome = await engine.RebirthAsync(me.PlayerId, expectedRebirthCount: 0);

            Assert.Equal(RebirthResult.Ok, outcome.Result);
            Assert.Equal(1, outcome.RebirthCount);
            Assert.Equal(1, outcome.RenownedRebirths);
            Assert.True(outcome.Renowned);
            Assert.Equal(RebirthRules.DamageBonusPct(1), outcome.DamageBonusPct);
            // What the preview promised is what was paid.
            Assert.Equal(preview.ShardsEarned, outcome.ShardsEarned);
            Assert.True(outcome.ShardsEarned > 0);

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = await verify.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == me.PlayerId);

            // RESETS.
            Assert.Equal(1, player.CurrentLevel);
            Assert.Equal(0L, player.CurrentXp);
            Assert.Equal(AttributeRegistry.StartingValue(AttributeRegistry.Might), player.BaseStrength);
            Assert.Equal(AttributeRegistry.StartingValue(AttributeRegistry.Finesse), player.BaseDexterity);
            Assert.Equal(AttributeRegistry.StartingValue(AttributeRegistry.Vigour), player.BaseConstitution);
            Assert.Equal(AttributeRegistry.StartingValue(AttributeRegistry.Fortune), player.BaseLuck);
            Assert.Equal(0, player.UnspentAttributePoints);
            Assert.Equal(0, player.ActiveOffensivePotionId);
            Assert.False(player.FreeRespecUsed);
            Assert.Equal(0L, player.LastVillagerArrivalEpoch);
            Assert.Equal(0, player.VillagerRecruitmentsThisSeason);
            Assert.Equal(0L, (await verify.CommodityRecords.AsNoTracking().SingleAsync(c => c.PlayerId == me.PlayerId && c.ItemId == "gold")).Quantity);
            // Every material goes; what is left is the starter kit a new
            // account gets - the starter fish, a claymore and three Normal tools.
            var stacks = await verify.CommodityRecords.AsNoTracking()
                .Where(c => c.PlayerId == me.PlayerId && c.ItemId != "gold").ToListAsync();
            Assert.DoesNotContain(stacks, c => c.ItemId == "iron_ore");
            Assert.Equal(StarterEquipmentGrant.StarterFishCount, stacks.Sum(c => c.Quantity));
            var gear = await verify.EquipmentInstances.AsNoTracking().Where(e => e.PlayerId == me.PlayerId).ToListAsync();
            Assert.DoesNotContain(gear, e => e.BaseItemId == "test_sword" || e.BaseItemId == "test_axe");
            Assert.Equal(
                StarterEquipmentGrant.StarterToolBaseIds.Append(StarterEquipmentGrant.StarterWeaponBaseId).OrderBy(x => x),
                gear.Select(e => e.BaseItemId).OrderBy(x => x));
            Assert.False(await verify.MarketEquipmentInstances.AnyAsync(e => e.PlayerId == me.PlayerId));
            Assert.False(await verify.PlayerSkillTreeNodes.AnyAsync(n => n.PlayerId == me.PlayerId));
            Assert.False(await verify.VillageNewcomers.AnyAsync(v => v.PlayerId == me.PlayerId));
            Assert.Equal(0, (await verify.PlayerChroniclePasses.AsNoTracking().SingleAsync(c => c.PlayerId == me.PlayerId)).PassLevel);

            var founder = await verify.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == me.Main);
            Assert.Null(founder.EquippedWeaponId);
            // Slot 8 - the list that used to stop at eight. The old axe is
            // gone and the starter axe is worn in its place.
            Assert.NotNull(founder.EquippedAxeId);
            Assert.Equal("normal_axe_tool", gear.Single(e => e.Id == founder.EquippedAxeId).BaseItemId);
            Assert.Equal(0L, founder.ActiveActivityId);
            Assert.Equal(AgePhaseCurve.Adult, founder.AgePhase);
            Assert.Equal(AgePhaseCurve.ChildEndTicks, founder.AgeTicks);

            // The Hall is culled to its cap: the founder and the marked member
            // stay, and the marked one is the weakest blood in the Hall.
            var hall = await verify.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == me.PlayerId).ToListAsync();
            Assert.Equal(HallOfAncestorsRules.CapFor(0), hall.Count);
            Assert.Contains(hall, c => c.Id == me.Kept);
            Assert.Equal(0, hall.Single(c => c.Id == me.Main).SlotIndex);
            Assert.Equal(preview.HallLetGo.OrderBy(n => n),
                (await SeededNamesAsync(me)).Except(hall.Select(c => c.Name)).OrderBy(n => n));

            // CARRIES.
            // Two Seals, plus what one rebirth pays (task 114).
            Assert.Equal(2 * DeedRegistry.SkillPointsPerSeal + RebirthRules.SkillPointsPerRebirth, player.AvailableSkillPoints);
            Assert.Equal(72, player.PeakLevel);
            Assert.Equal(0b101, player.SealsEarnedMask);
            Assert.Equal(4_321, player.PremiumDiamonds);
            Assert.Equal((812L, 40L, 7L), (player.MeleeWeaponKills, player.RangedWeaponKills, player.MagicWeaponKills));
            Assert.Equal(9, LegacyPerkResolver.GetXpBonusPct(player.LegacyPerks));
            Assert.Equal(2, player.PaidRespecGrants);
            Assert.Equal(17, player.WoodcuttingMasteryLevel);
            Assert.Equal(7, (await verify.VillageInfrastructures.AsNoTracking().SingleAsync(v => v.PlayerId == me.PlayerId)).CurrentLevel);
            Assert.Equal(5, (await verify.PlayerRaceMasteries.AsNoTracking().SingleAsync(m => m.PlayerId == me.PlayerId)).MasteryLevel);
            Assert.Equal(6, (await verify.PlayerInheritanceStats.AsNoTracking().SingleAsync(s => s.PlayerId == me.PlayerId)).Level);
            var keptLineage = await verify.CharacterLineages.AsNoTracking().SingleAsync(l => l.CharacterId == me.Kept);
            Assert.True(keptLineage.IsEpicMutation);
            Assert.Equal(4, keptLineage.GenerationIndex);
            Assert.Equal(new[] { 1, 1, 1, 1 }, keptLineage.AptitudeVector());
            var ledger = await verify.PlayerLegacyLedgers.AsNoTracking().SingleAsync(l => l.PlayerId == me.PlayerId && l.EraId == eraId);
            Assert.Equal(outcome.ShardsEarned, ledger.LegacyShardBalance);

            // THE COUNTERS, and the epoch fence past every stale snapshot.
            Assert.Equal(1, player.RebirthCount);
            Assert.Equal(1, player.RenownedRebirths);
            Assert.Equal(40 + RebirthRules.EpochFence, player.LogicEpochCounter);

            // AND NOBODY ELSE. The neighbour keeps every row it had.
            var other = await verify.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == neighbour.PlayerId);
            Assert.Equal(72, other.CurrentLevel);
            Assert.Equal(300, other.BaseStrength);
            Assert.Equal(0, other.RebirthCount);
            Assert.Equal(1_000_000L, (await verify.CommodityRecords.AsNoTracking().SingleAsync(c => c.PlayerId == neighbour.PlayerId && c.ItemId == "gold")).Quantity);
            Assert.Equal(2, await verify.EquipmentInstances.CountAsync(e => e.PlayerId == neighbour.PlayerId));
            Assert.Equal(1, await verify.MarketEquipmentInstances.CountAsync(e => e.PlayerId == neighbour.PlayerId));
            Assert.Equal(11, await verify.CharacterRecords.CountAsync(c => c.PlayerId == neighbour.PlayerId));
            Assert.Equal(1, await verify.PlayerSkillTreeNodes.CountAsync(n => n.PlayerId == neighbour.PlayerId));
            Assert.Equal(1, await verify.VillageNewcomers.CountAsync(v => v.PlayerId == neighbour.PlayerId));
            Assert.Equal(12, (await verify.PlayerChroniclePasses.AsNoTracking().SingleAsync(c => c.PlayerId == neighbour.PlayerId)).PassLevel);
            var neighbourFounder = await verify.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == neighbour.Main);
            Assert.NotNull(neighbourFounder.EquippedWeaponId);
            Assert.Equal(23L, neighbourFounder.ActiveActivityId);
        }

        // Modul: the owner's first rebirth (2026-10-20) carried 588 + 9999 +
        // 9999 rations out of the larder into a level-1 life, and the +50% XP
        // window was the best level ever reached, so rebirthing at 50 again
        // and again kept a 112 window open. Both are about what a NEW life
        // starts with.
        [Fact]
        public async Task ARebirthEmptiesTheLarder_AndTheXpWindowIsTheLifeJustEnded()
        {
            var me = await SeedAsync(950_088_051L, level: 72, hallMembers: 2);
            await ActiveEraAsync();
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var p = await db.PlayerRecords.SingleAsync(x => x.Id == me.PlayerId);
                p.LarderSlot1ItemId = 3; p.LarderSlot1Count = 588;
                p.LarderSlot2ItemId = 4; p.LarderSlot2Count = 9999;
                p.LarderSlot3ItemId = 5; p.LarderSlot3Count = 9999;
                await db.SaveChangesAsync();
            }

            var engine = new RebirthEngine(_fixture.ServiceProvider);
            Assert.Equal(RebirthResult.Ok, (await engine.RebirthAsync(me.PlayerId, 0)).Result);

            await using (var verify = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var p = await verify.PlayerRecords.AsNoTracking().SingleAsync(x => x.Id == me.PlayerId);
                Assert.Equal(0, p.LarderSlot1Count + p.LarderSlot2Count + p.LarderSlot3Count);
                Assert.Equal(0, p.LarderSlot1ItemId + p.LarderSlot2ItemId + p.LarderSlot3ItemId);
                Assert.Equal(72, p.PeakLevel);
            }

            // A shorter second life: the window shrinks to it rather than
            // staying at the best one.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var p = await db.PlayerRecords.SingleAsync(x => x.Id == me.PlayerId);
                p.CurrentLevel = 50;
                await db.SaveChangesAsync();
            }
            var preview = await engine.PreviewAsync(me.PlayerId);
            Assert.Equal(50, preview!.PeakLevelAfter);
            Assert.Equal(RebirthResult.Ok, (await engine.RebirthAsync(me.PlayerId, 1)).Result);

            await using (var verify = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var p = await verify.PlayerRecords.AsNoTracking().SingleAsync(x => x.Id == me.PlayerId);
                Assert.Equal(50, p.PeakLevel);
                Assert.Equal(RebirthRules.ReLevelXpBonusPct, RebirthRules.ReLevelXpBonus(49, p.PeakLevel));
                Assert.Equal(0, RebirthRules.ReLevelXpBonus(60, p.PeakLevel));
            }
        }

        private async Task<List<string>> SeededNamesAsync(Seeded s)
        {
            var names = new List<string> { "Founder", "Keeper" };
            for (int i = 2; i < 2 + s.Benched.Count; i++) names.Add($"Child {i}");
            await Task.CompletedTask;
            return names;
        }

        [Fact]
        public async Task ADoubleSubmitRebirthsOnce_AndTheBonusIsPaidOnce()
        {
            var me = await SeedAsync(950_088_011L, level: 60, hallMembers: 3);
            await ActiveEraAsync();
            var engine = new RebirthEngine(_fixture.ServiceProvider);

            // Two submits of the same preview at the same moment - a double
            // tap that got past the client. The row lock serialises them and
            // the count token refuses the second.
            var results = await Task.WhenAll(
                engine.RebirthAsync(me.PlayerId, 0),
                engine.RebirthAsync(me.PlayerId, 0));
            Assert.Equal(1, results.Count(r => r.Result == RebirthResult.Ok));
            Assert.Equal(1, results.Count(r => r.Result == RebirthResult.AlreadyReborn));

            // Something earned after the rebirth must survive a late retry.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var gold = await db.CommodityRecords.SingleAsync(c => c.PlayerId == me.PlayerId && c.ItemId == "gold");
                gold.Quantity = 555;
                var p = await db.PlayerRecords.SingleAsync(x => x.Id == me.PlayerId);
                p.CurrentLevel = 8;
                await db.SaveChangesAsync();
            }

            var late = await engine.RebirthAsync(me.PlayerId, 0);
            Assert.Equal(RebirthResult.AlreadyReborn, late.Result);
            Assert.Equal(1, late.RebirthCount);

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = await verify.PlayerRecords.AsNoTracking().SingleAsync(x => x.Id == me.PlayerId);
            Assert.Equal(1, player.RebirthCount);
            Assert.Equal(1, player.RenownedRebirths);
            Assert.Equal(8, player.CurrentLevel);
            Assert.Equal(555L, (await verify.CommodityRecords.AsNoTracking().SingleAsync(c => c.PlayerId == me.PlayerId && c.ItemId == "gold")).Quantity);
        }

        [Fact]
        public async Task ARebirthBelowTheMinimumLevelIsRefused_AndChangesNothing()
        {
            // Modul: owner 2026-11-09 - two players took all twenty rebirths
            // at level 1 in minutes. This test used to assert that a rebirth
            // below level 50 was ALLOWED; it pinned the hole as the design.
            var me = await SeedAsync(950_088_021L, level: RebirthRules.MinimumLevel - 1, hallMembers: 2);
            await ActiveEraAsync();
            var engine = new RebirthEngine(_fixture.ServiceProvider);

            var preview = await engine.PreviewAsync(me.PlayerId);
            Assert.False(preview!.Renowned);
            Assert.Equal(RebirthRules.MinimumLevel, preview.MinimumLevel);

            var outcome = await engine.RebirthAsync(me.PlayerId, 0);
            Assert.Equal(RebirthResult.LevelTooLow, outcome.Result);
            Assert.Equal(0, outcome.RebirthCount);

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = await verify.PlayerRecords.AsNoTracking().SingleAsync(x => x.Id == me.PlayerId);
            Assert.Equal(0, player.RebirthCount);
            Assert.Equal(RebirthRules.MinimumLevel - 1, player.CurrentLevel);
        }

        [Fact]
        public async Task ARebirthAtTheMinimumLevelGoesThrough()
        {
            var me = await SeedAsync(950_088_022L, level: RebirthRules.MinimumLevel, hallMembers: 2);
            await ActiveEraAsync();
            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 0);
            Assert.Equal(RebirthResult.Ok, outcome.Result);
            Assert.Equal(1, outcome.RebirthCount);
        }

        [Fact]
        public async Task AnOnlineRebirthFlushesFirst_ReloadsTheResetPayload_AndRefusesTheOldLife()
        {
            var me = await SeedAsync(950_088_031L, level: 66, hallMembers: 2);
            await ActiveEraAsync();

            var checkpoints = new StateCheckpointManager(_fixture.ServiceProvider);
            var registry = new PlayerSessionRegistry();

            // The player is online and has earned something the database has
            // not seen yet: a Seal (+2 skill points forever) and diamonds.
            var live = await checkpoints.LoadPlayerState(me.PlayerId);
            Assert.Equal(66, live.CurrentLevel);
            live.PremiumCurrency += 100;
            live.PendingDiamondDelta += 100; // the tick mints both (TickStatePayload.PendingDiamondDelta)
            live.ActiveActivityId = 23;
            live.IsDirty = true;
            var oldLife = live;

            var activePlayers = new Dictionary<long, TickStatePayload> { [me.PlayerId] = live };
            var request = new RebirthRequest
            {
                PlayerId = me.PlayerId,
                ExpectedRebirthCount = 0,
                Engine = new RebirthEngine(_fixture.ServiceProvider),
            };
            registry.RebirthRequestQueue.Enqueue(request);

            RebirthTickCoordinator.Drain(registry, activePlayers, checkpoints);
            Assert.True(activePlayers[me.PlayerId].IsSuspended);
            Assert.True(activePlayers[me.PlayerId].RebirthPending);

            var outcome = await request.Completion.Task.WaitAsync(TimeSpan.FromSeconds(30));
            Assert.NotNull(outcome);
            Assert.Equal(RebirthResult.Ok, outcome!.Value.Result);

            // The flush ran BEFORE the reset: the diamonds the live session
            // held reached the row and survived the rebirth.
            await using (var verify = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var row = await verify.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == me.PlayerId);
                Assert.Equal(4_321 + 100, row.PremiumDiamonds);
                Assert.Equal(1, row.CurrentLevel);
            }

            // The reborn payload lands through the reload drain, and the old
            // life's fight does not come with it.
            Assert.True(registry.StateReloadQueue.TryDequeue(out var reloaded));
            var livePayload = activePlayers[me.PlayerId];
            StateReloadMerge.CarryLiveOnlyFields(in livePayload, ref reloaded);
            Assert.Equal(1, reloaded.CurrentLevel);
            Assert.False(reloaded.IsSuspended);
            Assert.False(reloaded.RebirthPending);
            Assert.Equal(1, reloaded.RenownedRebirths);
            Assert.Equal(0L, reloaded.ActiveActivityId);
            Assert.Equal(0L, reloaded.CurrentGold);

            // A stale snapshot of the old life (a flush queued behind the
            // rebirth) is refused by the epoch fence, not written over it.
            oldLife.LogicEpochCounter += 1;
            Assert.False(await checkpoints.FlushState(oldLife));
            await using (var verify = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                Assert.Equal(1, (await verify.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == me.PlayerId)).CurrentLevel);
            }
            await checkpoints.LastSplitBrainCompensation;
            checkpoints.DrainWriter(TimeSpan.FromSeconds(10));
        }

        /// <summary>
        /// Lockstep (docs/design/LOCKSTEP_SIM.md): the tick is parked while a bot
        /// thinks, so a rebirth asked for over REST would wait for a tick that
        /// waits for the bot. The parked tick's LockstepRestService takes the
        /// request; the REST call must complete with NO tick run at all.
        /// </summary>
        [Fact]
        public async Task UnderLockstepTheParkedTickAnswersARebirthWithoutRunningATick()
        {
            var me = await SeedAsync(950_088_951L, level: 66, hallMembers: 2);
            await ActiveEraAsync();

            var checkpoints = new StateCheckpointManager(_fixture.ServiceProvider);
            var registry = new PlayerSessionRegistry();
            var live = await checkpoints.LoadPlayerState(me.PlayerId);
            var activePlayers = new Dictionary<long, TickStatePayload> { [me.PlayerId] = live };

            var request = new RebirthRequest
            {
                PlayerId = me.PlayerId,
                ExpectedRebirthCount = 0,
                Engine = new RebirthEngine(_fixture.ServiceProvider),
            };
            registry.RebirthRequestQueue.Enqueue(request);
            var snapshot = new FolkIdle.Server.Domain.Combat.PayloadSnapshotOrder { PlayerId = me.PlayerId };
            registry.PayloadSnapshotQueue.Enqueue(snapshot);
            Assert.True(FolkIdle.Server.Domain.Combat.LockstepRestService.HasWaitingCallers(registry));

            FolkIdle.Server.Domain.Combat.LockstepRestService.Serve(registry, activePlayers, worldBossEngine: null, checkpoints);

            Assert.False(FolkIdle.Server.Domain.Combat.LockstepRestService.HasWaitingCallers(registry));
            var served = await snapshot.Completion.Task.WaitAsync(TimeSpan.FromSeconds(5));
            Assert.NotNull(served);
            var outcome = await request.Completion.Task.WaitAsync(TimeSpan.FromSeconds(30));
            Assert.Equal(RebirthResult.Ok, outcome!.Value.Result);
            Assert.True(registry.StateReloadQueue.TryDequeue(out var reloaded));
            Assert.Equal(1, reloaded.CurrentLevel);
            checkpoints.DrainWriter(TimeSpan.FromSeconds(10));
        }

        [Fact]
        public async Task ARebirthPurgesTheRedisFrameThatWouldWriteTheOldLevelBack()
        {
            var me = await SeedAsync(950_088_041L, level: 55, hallMembers: 1);
            await ActiveEraAsync();
            var redis = _fixture.ServiceProvider.GetRequiredService<IConnectionMultiplexer>().GetDatabase();
            await redis.HashSetAsync(RedisSessionCache.SessionStateKey(me.PlayerId), new[] { new HashEntry("current_level", 55) });
            await redis.HashSetAsync(RedisSessionCache.GoldBufferKey(me.PlayerId), new[] { new HashEntry("delta", 9_999) });

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 0);
            Assert.Equal(RebirthResult.Ok, outcome.Result);

            Assert.False(await redis.KeyExistsAsync(RedisSessionCache.SessionStateKey(me.PlayerId)));
            Assert.False(await redis.KeyExistsAsync(RedisSessionCache.GoldBufferKey(me.PlayerId)));
        }

        [Fact]
        public void RenownIsACurveUnderItsCeiling()
        {
            Assert.Equal(0, RebirthRules.DamageBonusPct(0));
            Assert.Equal(3, RebirthRules.DamageBonusPct(1));
            Assert.Equal(5, RebirthRules.DamageBonusPct(2));
            int previous = 0;
            for (int n = 1; n <= 10_000; n++)
            {
                int pct = RebirthRules.DamageBonusPct(n);
                Assert.True(pct >= previous, $"renown fell at {n}");
                Assert.True(pct < RebirthRules.MaxDamageBonusPct, $"renown reached its ceiling at {n}");
                previous = pct;
            }
            Assert.False(RebirthRules.IsRenowned(RebirthRules.RenownLevel - 1));
            Assert.True(RebirthRules.IsRenowned(RebirthRules.RenownLevel));
        }

        [Fact]
        public void TheReloadAfterARebirthCarriesNoGoldAndNoFight()
        {
            var live = new TickStatePayload
            {
                RebirthPending = true,
                FlushesInFlight = 1,
                LogicEpochCounter = 90,
                RedisPendingGoldDelta = 500,
                ActiveActivityId = 23,
                CurrentMonsterId = 7,
            };
            var reloaded = new TickStatePayload { LogicEpochCounter = 44 };
            StateReloadMerge.CarryLiveOnlyFields(in live, ref reloaded);

            Assert.Equal(1, reloaded.FlushesInFlight);
            Assert.Equal(90, reloaded.LogicEpochCounter);
            Assert.Equal(0L, reloaded.RedisPendingGoldDelta);
            Assert.Equal(0L, reloaded.ActiveActivityId);
            Assert.Equal(0, reloaded.CurrentMonsterId);
        }

        // 2026-10-08: two accidental rebirths in one evening. The endpoint
        // refuses a request without the typed word; this pins the word rule.
        [Theory]
        [InlineData("REBIRTH", true)]
        [InlineData(" rebirth ", true)]
        [InlineData("Rebirth", true)]
        [InlineData("", false)]
        [InlineData(null, false)]
        [InlineData("REBIRT", false)]
        [InlineData("yes", false)]
        public void ARebirthNeedsTheTypedWord(string? typed, bool accepted)
        {
            Assert.Equal(accepted, RebirthRules.IsConfirmed(typed));
        }
        // ------------------------------------------------------------------
        // Task 114 (owner, 2026-10-11): a rebirth worth taking.
        // ------------------------------------------------------------------

        private async Task SetGoldAsync(long playerId, long gold)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            await db.Database.ExecuteSqlRawAsync(
                "UPDATE \"CommodityRecords\" SET \"Quantity\" = {0} WHERE \"PlayerId\" = {1} AND \"ItemId\" = 'gold'", gold, playerId);
        }

        private async Task<(long SwordId, long AxeId)> GearAsync(Seeded s)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var main = await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == s.Main);
            return (main.EquippedWeaponId!.Value, main.EquippedAxeId!.Value);
        }

        [Fact]
        public async Task AKeptPieceSurvivesUnworn_AndTheRestIsWiped()
        {
            var me = await SeedAsync(950_114_001L, level: 60);
            var (sword, axe) = await GearAsync(me);
            long price = RebirthRules.KeepPrice(3);
            await SetGoldAsync(me.PlayerId, price + 1_000L);

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 0, new[] { sword });

            Assert.Equal(RebirthResult.Ok, outcome.Result);
            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var left = await verify.EquipmentInstances.AsNoTracking().Where(e => e.PlayerId == me.PlayerId).Select(e => e.Id).ToListAsync();
            Assert.Contains(sword, left);
            Assert.DoesNotContain(axe, left);
            var main = await verify.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == me.Main);
            Assert.NotEqual(sword, main.EquippedWeaponId ?? 0L); // back in the chest, not worn

            // The badge beside the name reads the count from the batched worn lookup.
            var worn = await CosmeticEngine.WornAsync(verify, new[] { me.PlayerId });
            Assert.Equal(1, worn.Single().RebirthCount);
        }

        // Modul: THE VAULT LOCK (owner, 2026-10-20). The owner kept a region-5
        // set through their first rebirth and beat Malakor again within hours.
        // A kept piece now waits until the new life has killed in its region.
        [Fact]
        public async Task AKeptPieceIsVaultLockedUntilThisLifeReachesItsRegion()
        {
            var me = await SeedAsync(950_114_009L, level: 90, hallMembers: 2);
            string regionFive = ContentRegistry.ItemDefinitions.ToArray()
                .Where(i => i.RegionTier == 5)
                .Select(i => ContentRegistry.GetItemBaseId(i.Id))
                .First(id => Domain.Combat.EquipmentSlotEngine.ResolveSlotIndex(id) == Domain.Combat.EquipmentSlotEngine.SlotHelmet);
            long pieceId;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var piece = new EquipmentInstance { PlayerId = me.PlayerId, BaseItemId = regionFive, QualityTier = 9, AffixPayload = "{}" };
                db.EquipmentInstances.Add(piece);
                for (int region = RaceUnlockRegistry.FirstRegion; region <= RaceUnlockRegistry.LastRegion; region++)
                {
                    db.MonsterCodexEntries.Add(new MonsterCodexEntry { PlayerId = me.PlayerId, MonsterId = RaceUnlockRegistry.GetRegionBossMonsterId(region), KillCount = 1 });
                }
                var p = await db.PlayerRecords.SingleAsync(x => x.Id == me.PlayerId);
                p.LifeHighestRegion = 5;
                await db.SaveChangesAsync();
                pieceId = piece.Id;
            }
            await SetGoldAsync(me.PlayerId, RebirthRules.KeepPrice(9) + 1_000L);

            Assert.Equal(RebirthResult.Ok, (await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 0, new[] { pieceId })).Result);

            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                Assert.Equal(5, (await db.EquipmentInstances.AsNoTracking().SingleAsync(e => e.Id == pieceId)).VaultLockRegion);
                var p = await db.PlayerRecords.SingleAsync(x => x.Id == me.PlayerId);
                Assert.Equal(0, p.LifeHighestRegion);
                // The attributes are met, so only the lock can refuse it.
                p.BaseStrength = p.BaseDexterity = p.BaseConstitution = p.BaseLuck = 500;
                await db.SaveChangesAsync();
            }

            var slots = new Domain.Combat.EquipmentSlotEngine(_fixture.ServiceProvider, _fixture.PlayerRegistry);
            await slots.EquipItemAsync(me.PlayerId, pieceId);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var main = await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == me.Main);
                Assert.NotEqual(pieceId, main.EquippedHelmetId ?? 0L);
                var p = await db.PlayerRecords.SingleAsync(x => x.Id == me.PlayerId);
                p.LifeHighestRegion = 5;
                await db.SaveChangesAsync();
            }

            await slots.EquipItemAsync(me.PlayerId, pieceId);
            await using (var verify = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var main = await verify.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == me.Main);
                Assert.Equal(pieceId, main.EquippedHelmetId);
                Assert.Equal(0, (await verify.EquipmentInstances.AsNoTracking().SingleAsync(e => e.Id == pieceId)).VaultLockRegion);
            }
        }

        [Fact]
        public async Task KeepingMoreThanTheGoldCoversIsRefused_AndNothingChanges()
        {
            var me = await SeedAsync(950_114_002L, level: 60);
            var (sword, axe) = await GearAsync(me);
            await SetGoldAsync(me.PlayerId, RebirthRules.KeepPrice(3)); // the sword alone, not the axe too

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 0, new[] { sword, axe });

            Assert.Equal(RebirthResult.NotEnoughGold, outcome.Result);
            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = await verify.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == me.PlayerId);
            Assert.Equal(60, player.CurrentLevel);
            Assert.Equal(0, player.RebirthCount);
        }

        [Fact]
        public async Task KeepingSomebodyElsesPieceIsRefused()
        {
            var me = await SeedAsync(950_114_003L, level: 60);
            var other = await SeedAsync(950_114_004L, level: 60, hallMembers: 2);
            var (theirSword, _) = await GearAsync(other);
            await SetGoldAsync(me.PlayerId, 500_000_000L);

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 0, new[] { theirSword });

            Assert.Equal(RebirthResult.KeepNotOwned, outcome.Result);
        }

        [Fact]
        public async Task TheTenthRebirthBringsTheTitle_AndRebirthGoesOnPastTwenty()
        {
            var me = await SeedAsync(950_114_005L, level: 55);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.Database.ExecuteSqlRawAsync("UPDATE \"PlayerRecords\" SET \"RebirthCount\" = {0} WHERE \"Id\" = {1}", RebirthRules.RewardedRebirths - 1, me.PlayerId);
            }
            var engine = new RebirthEngine(_fixture.ServiceProvider);

            var tenth = await engine.RebirthAsync(me.PlayerId, RebirthRules.RewardedRebirths - 1);
            Assert.Equal(RebirthResult.Ok, tenth.Result);

            await using (var verify = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                Assert.True(await verify.PlayerTitles.AnyAsync(t => t.PlayerId == me.PlayerId && t.TitleSlug == TitleRegistry.RebirthTitleSlug));
                // The Phoenix and the tenth rebirth's avatar (owner, 2026-10-11).
                Assert.True(await verify.PlayerPets.AnyAsync(p => p.PlayerId == me.PlayerId && p.PetId == PetRegistry.PhoenixId));
                Assert.True(await verify.CosmeticItems.AnyAsync(c => c.PlayerId == me.PlayerId && c.DefinitionId == "avatar_rebirth_morana"));
            }

            // Rebirths 11-20 are allowed and pay only the bloodline ceiling
            // (owner 2026-10-14): the skill points stay at the tenth's.
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                // The tenth reset the level to 1; the twentieth needs a life
                // past the minimum level again.
                await db.Database.ExecuteSqlRawAsync("UPDATE \"PlayerRecords\" SET \"RebirthCount\" = {0}, \"CurrentLevel\" = {2} WHERE \"Id\" = {1}", RebirthRules.BloodlineRebirths - 1, me.PlayerId, RebirthRules.MinimumLevel);
            }
            var twentieth = await engine.RebirthAsync(me.PlayerId, RebirthRules.BloodlineRebirths - 1);
            Assert.Equal(RebirthResult.Ok, twentieth.Result);

            // No cap since 2026-11-13: the twenty-first is a rebirth like any
            // other once the life reaches the minimum level again.
            var tooLow = await engine.RebirthAsync(me.PlayerId, RebirthRules.BloodlineRebirths);
            Assert.Equal(RebirthResult.LevelTooLow, tooLow.Result);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.Database.ExecuteSqlRawAsync("UPDATE \"PlayerRecords\" SET \"CurrentLevel\" = {1} WHERE \"Id\" = {0}", me.PlayerId, 80);
            }
            var past = await engine.RebirthAsync(me.PlayerId, RebirthRules.BloodlineRebirths);
            Assert.Equal(RebirthResult.Ok, past.Result);
            Assert.Equal(RebirthRules.ShardsForLevel(80), past.ShardsEarned);

            await using (var verify = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var player = await verify.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == me.PlayerId);
                Assert.Equal(2 * DeedRegistry.SkillPointsPerSeal + RebirthRules.SkillPointsFor(RebirthRules.RewardedRebirths), player.AvailableSkillPoints);
                // Granted once: the twentieth did not bring a second Phoenix.
                Assert.Equal(1, await verify.PlayerPets.CountAsync(p => p.PlayerId == me.PlayerId && p.PetId == PetRegistry.PhoenixId));
                // The twentieth's title milestone (RebirthRules.TitleMilestones).
                Assert.True(await verify.PlayerTitles.AnyAsync(t => t.PlayerId == me.PlayerId && t.TitleSlug == "rebirth_bloodline"));
                Assert.Equal(RebirthRules.BloodlineRebirths + 1, player.RebirthCount);
            }
        }

        /// <summary>
        /// THE WHOLE BLOODLINE LOOP, end to end (2026-10-14): a child is bred
        /// from a villager, marked Keep, the account is reborn - and the same
        /// child is still there with the same aptitudes, traits and epic mark.
        /// Every link of this was tested on its own and the chain never was;
        /// exercise.mjs cannot drive it, because the fixture is never reborn.
        /// </summary>
        [Fact]
        public async Task ABredChildMarkedKeepSurvivesARebirthUnchanged()
        {
            var me = await SeedAsync(950_114_010L, level: 55);
            long villagerId;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                var genome = new GeneticVector(0);
                genome.LocusRace = new Locus { Dominant = RaceIds.Human, Recessive = RaceIds.Human };
                await db.Database.ExecuteSqlRawAsync(
                    "UPDATE character_lineage_registry SET \"GeneticVector\" = {0} WHERE \"CharacterId\" = {1}", genome.RawValue, me.Main);
                db.VillageInfrastructures.Add(new VillageInfrastructure { PlayerId = me.PlayerId, BuildingId = VillageManagementEngine.BreedingGroundsBuildingId, CurrentLevel = 1 });
                await db.SaveChangesAsync();
                villagerId = await db.VillageNewcomers.Where(v => v.PlayerId == me.PlayerId).Select(v => v.Id).SingleAsync();
            }

            await new BreedingEngine(_fixture.ServiceProvider, new PlayerSessionRegistry())
                .ExecuteHeroVillagerBreedingAsync(me.PlayerId, me.Main, villagerId);

            CharacterLineageRegistry born;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                born = await db.CharacterLineages.AsNoTracking().SingleAsync(l => l.ParentPaternalId == me.Main);
            }

            // Twelve in the Hall and a cap of ten: unmarked, a newborn can be
            // culled. The mark is the player's answer, and it must save it.
            await new HallOfAncestorsEngine(_fixture.ServiceProvider).SetKeptAsync(me.PlayerId, born.CharacterId, true);

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 0);
            Assert.Equal(RebirthResult.Ok, outcome.Result);

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var after = await verify.CharacterLineages.AsNoTracking().SingleOrDefaultAsync(l => l.CharacterId == born.CharacterId);
            Assert.NotNull(after);
            Assert.Equal(born.AptitudeVector(), after!.AptitudeVector());
            Assert.Equal(born.TraitMask, after.TraitMask);
            Assert.Equal(born.IsEpicMutation, after.IsEpicMutation);
            Assert.Equal(born.GenerationIndex, after.GenerationIndex);
            Assert.True(after.IsKeptAtRollover);
            Assert.True(await verify.CharacterRecords.AnyAsync(c => c.Id == born.CharacterId && c.PlayerId == me.PlayerId));
            // And the villager it came from is gone with the rest of the village.
            Assert.False(await verify.VillageNewcomers.AnyAsync(v => v.Id == villagerId));
        }

        [Fact]
        public void TheRebirthRewardsHaveTheOwnersNumbers()
        {
            // Quality tiers 1 (Normal) to 14 (Transcendent).
            Assert.Equal(5_000_000L, RebirthRules.KeepPrice(1));
            Assert.Equal(100_000_000L, RebirthRules.KeepPrice(14));
            Assert.Equal(14, RebirthRules.TopQualityTier);
            for (int t = 2; t <= RebirthRules.TopQualityTier; t++)
            {
                Assert.True(RebirthRules.KeepPrice(t) >= RebirthRules.KeepPrice(t - 1));
            }

            // +50% only below a level an earlier life reached, never before a rebirth.
            Assert.Equal(0, RebirthRules.ReLevelXpBonus(currentLevel: 10, peakLevel: 0));
            Assert.Equal(50, RebirthRules.ReLevelXpBonus(currentLevel: 10, peakLevel: 70));
            Assert.Equal(0, RebirthRules.ReLevelXpBonus(currentLevel: 70, peakLevel: 70));

            // Twenty rebirths, but the points, Renown and the milestones stop
            // at ten (owner 2026-10-14).
            Assert.Equal(20, RebirthRules.BloodlineRebirths);
            // Shards by the level the life reached (2026-11-13).
            Assert.Equal(1250, RebirthRules.ShardsForLevel(50));
            Assert.Equal(4050, RebirthRules.ShardsForLevel(90));
            Assert.Equal(5000, RebirthRules.ShardsForLevel(100));
            Assert.Equal(10, RebirthRules.RewardedRebirths);
            Assert.Equal(20, RebirthRules.SkillPointsFor(10));
            Assert.Equal(20, RebirthRules.SkillPointsFor(15));
            Assert.Equal(20, RebirthRules.SkillPointsFor(20));
            Assert.Equal(RebirthRules.DamageBonusPct(10), RebirthRules.DamageBonusPct(20));
            Assert.All(RebirthRules.AvatarMilestones, m => Assert.True(m.Rebirths <= RebirthRules.RewardedRebirths));
        }

        [Fact]
        public async Task TheThirdRebirthBringsItsAvatar_AndOnlyThatOne()
        {
            var me = await SeedAsync(950_114_006L, level: 55);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.Database.ExecuteSqlRawAsync("UPDATE \"PlayerRecords\" SET \"RebirthCount\" = 2 WHERE \"Id\" = {0}", me.PlayerId);
            }

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 2);

            Assert.Equal(RebirthResult.Ok, outcome.Result);
            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var avatars = await verify.CosmeticItems.AsNoTracking()
                .Where(c => c.PlayerId == me.PlayerId && c.DefinitionId.StartsWith("avatar_rebirth_"))
                .Select(c => c.DefinitionId).ToListAsync();
            Assert.Equal(new[] { "avatar_rebirth_jarilo" }, avatars);
            Assert.False(await verify.PlayerPets.AnyAsync(p => p.PlayerId == me.PlayerId && p.PetId == PetRegistry.PhoenixId));
        }

        /// <summary>
        /// Owner, 2026-10-11: "what happens to my pumpkins if I rebirth?" -
        /// nothing. The event currency is not the run's; it must survive.
        /// </summary>
        [Fact]
        public async Task ARebirthKeepsTheEventCurrency()
        {
            var me = await SeedAsync(950_114_007L, level: 60);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await db.Database.ExecuteSqlRawAsync(
                    "UPDATE \"PlayerRecords\" SET \"EventCurrency\" = 6103, \"EventCurrencyEventId\" = 1 WHERE \"Id\" = {0}", me.PlayerId);
            }

            var outcome = await new RebirthEngine(_fixture.ServiceProvider).RebirthAsync(me.PlayerId, 0);

            Assert.Equal(RebirthResult.Ok, outcome.Result);
            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = await verify.PlayerRecords.AsNoTracking().SingleAsync(p => p.Id == me.PlayerId);
            Assert.Equal(6103, player.EventCurrency);
            Assert.Equal(1, player.EventCurrencyEventId);
        }
    }
}
