using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Economy;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The two Workshop nodes that said "coming soon" until 2026-12-22: Fine
    /// Work (one rarity higher) and the Masterwork keystone (keep one of three).
    /// </summary>
    [Collection("Postgres collection")]
    public class MasterworkTests
    {
        private readonly PostgresTestFixture _fixture;
        private static long _nextPlayerId = 971_900_000L;

        public MasterworkTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        private static ContentRegistry.RecipeDefinition Recipe(string result)
            => ContentRegistry.Recipes.ToArray().First(r => ContentRegistry.GetItemBaseId(r.ResultItemId) == result);

        private static Dictionary<string, int> Affixes(EquipmentInstance e)
            => JsonSerializer.Deserialize<Dictionary<string, int>>(e.AffixPayload)!;

        private async Task<long> SeedAsync(int fineWork = 0, bool masterwork = false)
        {
            long playerId = Interlocked.Increment(ref _nextPlayerId);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = Guid.NewGuid(), AuthenticatorToken = Guid.NewGuid() });
            if (fineWork > 0) db.PlayerSkillTreeNodes.Add(new PlayerSkillTreeNode { PlayerId = playerId, BranchId = HearthTreeRegistry.FineWork, Level = fineWork });
            if (masterwork) db.PlayerSkillTreeNodes.Add(new PlayerSkillTreeNode { PlayerId = playerId, BranchId = HearthTreeRegistry.Masterwork, Level = 1 });
            await db.SaveChangesAsync();
            return playerId;
        }

        private async Task CraftAsync(long playerId, string result, int count)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            await CraftingEngine.GrantCraftedOutputAsync(db, playerId, Recipe(result), count);
            await db.SaveChangesAsync();
        }

        [Fact]
        public void FineWorkRaisesOneStepAtItsChance_AndNeverPastTheTop()
        {
            int chance = HearthTreeRegistry.ValueAtLevel(HearthTreeRegistry.FineWork, 5);
            Assert.Equal(50, chance); // 5%, in tenths
            var rng = new Random(7);
            int raised = 0;
            for (int i = 0; i < 100_000; i++)
            {
                int tier = MasterworkEngine.RaiseTier(3, chance, rng);
                Assert.InRange(tier, 3, 4);
                raised += tier - 3;
            }
            Assert.InRange(raised, 4_700, 5_300);
            Assert.Equal(3, MasterworkEngine.RaiseTier(3, 0, rng));
            Assert.Equal(RarityTier.Transcendent, MasterworkEngine.RaiseTier(RarityTier.Transcendent, 1000, rng));
        }

        [Fact]
        public void EveryCraftableToolOffersThreeDifferentStats()
        {
            foreach (string id in new[] { "birch_axe_tool", "golden_birch_axe_tool" })
                for (int i = 0; i < 200; i++)
                    for (int count = 1; count <= 3; count++)
                    {
                        var affixes = new Dictionary<string, int>();
                        AffixRegistry.RollAffixes(id, 1, 1, count, affixes);
                        var options = MasterworkEngine.BuildOptions(id, 1, 1, affixes)!;
                        Assert.Equal(3, options.Count);
                        Assert.Equal(3, options.Keys.Select(AffixRegistry.StripStackSuffix).Distinct().Count());
                        // The first is the piece's own; no other collides with what it keeps.
                        string current = options.Keys.First();
                        Assert.Equal(affixes[current], options[current]);
                        Assert.Empty(options.Keys.Skip(1).Intersect(affixes.Keys.Where(k => k != current)));
                    }
        }

        [Fact]
        public async Task WithoutTheNodes_ACraftIsWhatItAlwaysWas()
        {
            long playerId = await SeedAsync();
            await CraftAsync(playerId, "birch_axe_tool", 5);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.All(await db.EquipmentInstances.Where(e => e.PlayerId == playerId).ToListAsync(), e => Assert.Equal(RarityTier.Normal, e.QualityTier));
            Assert.Empty(await MasterworkEngine.ViewAsync(db, playerId));
        }

        [Fact]
        public async Task PickingAnOptionPutsItOnThePiece_AndTellsTheLiveSessionWhenWorn()
        {
            long playerId = await SeedAsync(masterwork: true);
            await CraftAsync(playerId, "birch_axe_tool", 1);

            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var offer = Assert.Single(await MasterworkEngine.ViewAsync(db, playerId));
            Assert.Equal(3, offer.Options.Count);
            db.CharacterRecords.Add(new CharacterRecord { Id = Guid.NewGuid(), PlayerId = playerId, AgePhase = 1, SlotIndex = 0, EquippedAxeId = offer.InstanceId });
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();

            var published = new List<EquipmentSlotUpdateNotification>();
            Assert.Equal(MasterworkEngine.PickResult.NotOffered,
                await MasterworkEngine.PickAsync(db, playerId, offer.InstanceId, "flat_hp@5", published.Add));
            db.ChangeTracker.Clear();
            Assert.Equal(MasterworkEngine.PickResult.NotFound,
                await MasterworkEngine.PickAsync(db, playerId + 5_000, offer.InstanceId, offer.Options[2].Key, published.Add));
            db.ChangeTracker.Clear();
            Assert.Empty(published);

            Assert.Equal(MasterworkEngine.PickResult.Ok,
                await MasterworkEngine.PickAsync(db, playerId, offer.InstanceId, offer.Options[2].Key, published.Add));
            Assert.Equal(playerId, Assert.Single(published).PlayerId);

            await using var verify = await _fixture.DbContextFactory.CreateDbContextAsync();
            var affix = Assert.Single(Affixes(await verify.EquipmentInstances.SingleAsync(e => e.Id == offer.InstanceId)));
            Assert.Equal(offer.Options[2].Key, affix.Key);
            Assert.Equal(offer.Options[2].Magnitude, affix.Value);
            Assert.False(await verify.MasterworkOffers.AnyAsync(o => o.PlayerId == playerId));
            Assert.Equal(MasterworkEngine.PickResult.NotFound,
                await MasterworkEngine.PickAsync(verify, playerId, offer.InstanceId, offer.Options[1].Key, null));
        }

        [Fact]
        public async Task ARerolledPieceVoidsItsOffer_AndASoldOneTakesItAlong()
        {
            long playerId = await SeedAsync(masterwork: true);
            await CraftAsync(playerId, "birch_axe_tool", 2);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var offers = await MasterworkEngine.ViewAsync(db, playerId);
            Assert.Equal(2, offers.Count);

            const string rerolled = "{\"gather_speed_pct@5\":999}";
            await db.EquipmentInstances.Where(e => e.Id == offers[0].InstanceId).ExecuteUpdateAsync(s => s.SetProperty(e => e.AffixPayload, rerolled));
            await db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM \"EquipmentInstances\" WHERE \"Id\" = {offers[1].InstanceId}");
            Assert.Empty(await MasterworkEngine.ViewAsync(db, playerId));
            Assert.Equal(1, await db.MasterworkOffers.CountAsync(o => o.PlayerId == playerId));

            Assert.Equal(MasterworkEngine.PickResult.Expired,
                await MasterworkEngine.PickAsync(db, playerId, offers[0].InstanceId, offers[0].Options[1].Key, null));
            db.ChangeTracker.Clear();
            Assert.Equal(rerolled, (await db.EquipmentInstances.SingleAsync(e => e.Id == offers[0].InstanceId)).AffixPayload.Replace(" ", ""));
        }

        [Fact]
        public async Task AnIdleBenchKeepsOnlyTheNewestOffers()
        {
            long playerId = await SeedAsync(masterwork: true);
            await CraftAsync(playerId, "birch_axe_tool", 5);
            await CraftAsync(playerId, "birch_axe_tool", 40);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var newest = await db.EquipmentInstances.Where(e => e.PlayerId == playerId).OrderByDescending(e => e.Id)
                .Select(e => e.Id).Take(MasterworkEngine.MaxOpenOffers).ToListAsync();
            Assert.Equal(newest, (await MasterworkEngine.ViewAsync(db, playerId)).Select(o => o.InstanceId));
            Assert.Equal(MasterworkEngine.MaxOpenOffers, await db.MasterworkOffers.CountAsync(o => o.PlayerId == playerId));
        }

        [Fact]
        public void ACommissionsOrderedAffixIsNeverTheOneExchanged()
        {
            string sword = ContentRegistry.GetItemBaseId(WorkshopCommissionRules.CommissionableItemIds()
                .First(id => AffixRegistry.ResolveSlot(ContentRegistry.GetItemBaseId(id)) == EquipmentSlotKind.Weapon));
            for (int i = 0; i < 200; i++)
            {
                var affixes = WorkshopCommissionRules.BuildAffixes(sword, 3, RarityTier.Epic, "crit_chance_pct");
                var options = MasterworkEngine.BuildOptions(sword, 3, RarityTier.Epic, affixes, "crit_chance_pct")!;
                Assert.Equal(3, options.Count);
                Assert.NotEqual("crit_chance_pct", AffixRegistry.StripStackSuffix(options.Keys.First()));
            }
            // Only the ordered affix on it: nothing is left to choose.
            Assert.Null(MasterworkEngine.BuildOptions(sword, 3, 1, new Dictionary<string, int> { ["crit_chance_pct@1"] = 10 }, "crit_chance_pct"));
        }
    }
}
