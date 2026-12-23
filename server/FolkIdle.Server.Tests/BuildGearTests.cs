using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// The gear and pets of a saved build. A saved id is a wish: every piece
    /// passes the checks of an ordinary equip again, what cannot go on is named,
    /// and nobody else is undressed for it.
    /// </summary>
    [Collection("Postgres collection")]
    public class BuildGearTests
    {
        private const string Hood = "eq_linen_hood_helmet_armor_slot_base";
        private const string Boots = "eq_linen_sandals_boots_armor_slot_base";
        private const string HelmRegion2 = "eq_sentry_helm_helmet_armor_slot_base";
        private const int Helmet = EquipmentSlotEngine.SlotHelmet;
        private const int Feet = EquipmentSlotEngine.SlotBoots;

        private readonly PostgresTestFixture _fixture;
        private readonly PlayerSessionRegistry _registry = new();

        public BuildGearTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        private BuildPresetEngine Presets => new(_fixture.ServiceProvider, _registry);
        private BuildGearEngine Gear => new(_fixture.ServiceProvider, _registry);

        private async Task<(long Player, Guid First, Guid Second)> SeedAsync()
        {
            var first = Guid.NewGuid();
            var second = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var player = new PlayerRecord
            {
                PlayerGuid = first,
                AuthenticatorToken = Guid.NewGuid(),
                Username = $"gear_{Guid.NewGuid():N}"[..20],
                SelectedLineageId = 1,
                CurrentLevel = 40,
                BaseStrength = 200, BaseDexterity = 200, BaseConstitution = 200, BaseLuck = 200,
            };
            db.PlayerRecords.Add(player);
            await db.SaveChangesAsync();
            db.CharacterRecords.Add(new CharacterRecord { Id = first, PlayerId = player.Id, AgePhase = 1, SlotIndex = 0 });
            db.CharacterRecords.Add(new CharacterRecord { Id = second, PlayerId = player.Id, AgePhase = 1, SlotIndex = 1 });
            await db.SaveChangesAsync();
            return (player.Id, first, second);
        }

        private async Task<long> PieceAsync(long player, string baseItemId, Guid? wearer = null)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var piece = new EquipmentInstance { PlayerId = player, BaseItemId = baseItemId, QualityTier = 0, AffixPayload = "{}" };
            db.EquipmentInstances.Add(piece);
            await db.SaveChangesAsync();
            if (wearer.HasValue) await WearAsync(wearer.Value, EquipmentSlotEngine.ResolveSlotIndex(baseItemId), piece.Id);
            return piece.Id;
        }

        private async Task WearAsync(Guid person, int slot, long? item)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var row = await db.CharacterRecords.SingleAsync(c => c.Id == person);
            EquipmentSlotEngine.WriteSlot(row, slot, item);
            await db.SaveChangesAsync();
        }

        private async Task<long?> WornAsync(Guid person, int slot)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            return EquipmentSlotEngine.ReadSlot(await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == person), slot);
        }

        private Task<BuildPresetView?> SaveAsync(long player, Guid? gearOf)
            => Presets.SaveAsync(player, 1, "Boss", 200, 200, 200, 200, gearOf);

        private static string StateOf(BuildGearResult r, int slot) => r.Gear!.Pieces.Single(p => p.Slot == slot).State;

        [Fact]
        public async Task UsingTheBuild_PutsTheSavedPiecesBack_AndLeavesOtherSlotsAlone()
        {
            var (player, first, _) = await SeedAsync();
            long hood = await PieceAsync(player, Hood, first);
            var saved = await SaveAsync(player, first);
            Assert.Equal("Worn", Assert.Single(saved!.Gear!.Pieces).State);

            long otherHood = await PieceAsync(player, Hood);
            await WearAsync(first, Helmet, otherHood);
            long boots = await PieceAsync(player, Boots, first);
            Assert.Equal("Ready", Assert.Single((await Presets.ListAsync(player))[0].Gear!.Pieces).State);

            var result = await Gear.ApplyAsync(player, 1);

            Assert.Null(result.Reason);
            Assert.Equal(1, result.PutOn);
            Assert.Equal(hood, await WornAsync(first, Helmet));
            Assert.Equal(boots, await WornAsync(first, Feet));
            // The tick hears it once; the command feed hears nothing.
            Assert.True(_registry.EquipmentSlotUpdateQueue.TryDequeue(out var update));
            Assert.Equal(hood, update.EquippedHelmetId);
            Assert.False(_registry.EquipmentSlotUpdateQueue.TryDequeue(out _));
            Assert.False(_registry.CommandResultQueue.TryDequeue(out _));

            Assert.Equal(0, (await Gear.ApplyAsync(player, 1)).PutOn);
            Assert.False(_registry.EquipmentSlotUpdateQueue.TryDequeue(out _));
        }

        [Fact]
        public async Task APieceThatIsGone_OrWornByAnother_IsNamed_AndTheRestGoesOn()
        {
            var (player, first, second) = await SeedAsync();
            long hood = await PieceAsync(player, Hood, first);
            long boots = await PieceAsync(player, Boots, first);
            await SaveAsync(player, first);
            await WearAsync(first, Helmet, null);
            await WearAsync(first, Feet, null);

            await WearAsync(second, Helmet, hood);
            var result = await Gear.ApplyAsync(player, 1);
            Assert.Equal("WornBySomeoneElse", StateOf(result, Helmet));
            Assert.Equal(boots, await WornAsync(first, Feet));
            Assert.Null(await WornAsync(first, Helmet));
            Assert.Equal(hood, await WornAsync(second, Helmet));

            await WearAsync(second, Helmet, null);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                await db.EquipmentInstances.Where(i => i.Id == hood).ExecuteDeleteAsync();
            result = await Gear.ApplyAsync(player, 1);
            Assert.Equal("Gone", StateOf(result, Helmet));
            Assert.Equal("Worn", StateOf(result, Feet));
        }

        [Fact]
        public async Task TheOrdinaryEquipRulesStillHold()
        {
            var (player, first, _) = await SeedAsync();
            // Worn already, as after a rebirth reset the bosses.
            long helm = await PieceAsync(player, HelmRegion2, first);
            long boots = await PieceAsync(player, Boots, first);
            await SaveAsync(player, first);
            await WearAsync(first, Helmet, null);
            await WearAsync(first, Feet, null);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                await db.EquipmentInstances.Where(i => i.Id == boots).ExecuteUpdateAsync(u => u.SetProperty(i => i.VaultLockRegion, 5));

            var result = await Gear.ApplyAsync(player, 1);

            Assert.Equal("RegionLocked", StateOf(result, Helmet));
            Assert.Equal("VaultLocked", StateOf(result, Feet));
            Assert.Equal(0, result.PutOn);
            Assert.Null(await WornAsync(first, Helmet));
            Assert.NotEqual(0, helm);
        }

        [Fact]
        public async Task AForeignPieceInTheRow_IsNeverPutOn()
        {
            var (player, first, _) = await SeedAsync();
            var (stranger, _, _) = await SeedAsync();
            long theirs = await PieceAsync(stranger, Hood);
            await SaveAsync(player, first);
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
                await db.BuildPresets.Where(p => p.PlayerId == player).ExecuteUpdateAsync(u => u.SetProperty(p => p.GearItems, $"{Helmet}:{theirs}"));

            var result = await Gear.ApplyAsync(player, 1);

            Assert.Equal("Gone", StateOf(result, Helmet));
            Assert.Equal(string.Empty, result.Gear!.Pieces[0].BaseItemId);
            Assert.Null(await WornAsync(first, Helmet));
        }

        [Fact]
        public async Task PetsComeAlong_ButNotFromSomebodyElse()
        {
            var (player, first, second) = await SeedAsync();
            string pet = PetRegistry.All[0].Id;
            await using (var db = await _fixture.DbContextFactory.CreateDbContextAsync())
            {
                await Domain.Progression.PetEngine.GrantAsync(db, player, pet, DateTime.UtcNow);
                await Domain.Progression.PetEngine.AssignAsync(db, player, pet, first);
            }
            Assert.Equal("Following", Assert.Single((await SaveAsync(player, first))!.Gear!.Pets).State);

            async Task MoveAsync(Guid? to)
            {
                await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
                await Domain.Progression.PetEngine.AssignAsync(db, player, pet, to);
            }

            await MoveAsync(null);
            Assert.Equal("Following", Assert.Single((await Gear.ApplyAsync(player, 1)).Gear!.Pets).State);
            await MoveAsync(second);
            Assert.Equal("WithSomeoneElse", Assert.Single((await Gear.ApplyAsync(player, 1)).Gear!.Pets).State);
        }

        [Fact]
        public async Task ABuildWithoutGear_TouchesNone_AndSavingAnewReplacesWhatWasSaved()
        {
            var (player, first, second) = await SeedAsync();
            long hood = await PieceAsync(player, Hood, second);
            // A template, an older client and a build from before the columns all save none.
            Assert.Null((await SaveAsync(player, null))!.Gear);
            var result = await Gear.ApplyAsync(player, 1);
            Assert.Null(result.Reason);
            Assert.Null(result.Gear);

            var saved = await SaveAsync(player, second);
            Assert.Equal(1, saved!.Gear!.Position);
            Assert.Equal(second, saved.Gear.CharacterId);
            Assert.Equal(hood, saved.Gear.Pieces[0].ItemId);
            Assert.Null((await SaveAsync(player, null))!.Gear);
            // Nobody else's character can be saved from.
            Assert.Null((await SaveAsync(player, Guid.NewGuid()))!.Gear);
            Assert.NotEqual(first, second);
        }
    }
}
