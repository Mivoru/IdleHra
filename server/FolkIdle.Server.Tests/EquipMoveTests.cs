using System;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using FolkIdle.Server.Network;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace FolkIdle.Server.Tests
{
    /// <summary>
    /// "Move here" as ONE server transaction (2026-12-16).
    ///
    /// Modul: the Character screen used to move a worn piece with two commands -
    /// unequip it from its wearer, then equip it on the selected person 400 ms
    /// later. A refused or lost second command left the wearer undressed and the
    /// piece in the bag. EquipItemAsync(takeFromWearer: true) does both inside
    /// one transaction after every gate has passed. These tests pin that a
    /// refusal changes nothing, a success leaves the piece worn exactly once,
    /// and the wearer's tick register hears that it lost the piece.
    /// </summary>
    [Collection("Postgres collection")]
    public class EquipMoveTests
    {
        private const string HoodRegion1 = "eq_linen_hood_helmet_armor_slot_base";
        private const string HelmRegion2 = "eq_sentry_helm_helmet_armor_slot_base";
        private const string NotWearable = "eq_linen_buckler_helper_offhand_base";

        private readonly PostgresTestFixture _fixture;

        public EquipMoveTests(PostgresTestFixture fixture)
        {
            _fixture = fixture;
            ContentRegistry.Initialize();
        }

        private sealed record Roster(long PlayerId, Guid A, Guid B, Guid C);

        // Three fielded characters. No boss is beaten, so only region 1 gear is
        // wearable - the same state a fresh account (and the dev fixture before
        // its boss seed) is in.
        private async Task<Roster> SeedRosterAsync(long playerId)
        {
            var a = Guid.NewGuid();
            var b = Guid.NewGuid();
            var c = Guid.NewGuid();
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            db.PlayerRecords.Add(new PlayerRecord { Id = playerId, PlayerGuid = a, AuthenticatorToken = Guid.NewGuid(), CurrentLevel = 40 });
            db.CharacterRecords.Add(new CharacterRecord { Id = a, PlayerId = playerId, AgePhase = 1, SlotIndex = 0 });
            db.CharacterRecords.Add(new CharacterRecord { Id = b, PlayerId = playerId, AgePhase = 1, SlotIndex = 1 });
            db.CharacterRecords.Add(new CharacterRecord { Id = c, PlayerId = playerId, AgePhase = 1, SlotIndex = 2 });
            await db.SaveChangesAsync();
            return new Roster(playerId, a, b, c);
        }

        // Puts a new piece straight onto a character's helmet slot (or into the
        // bag when wearer is null) - the state Move here starts from, written
        // directly so a region 2 piece can be "worn" without a boss kill, as it
        // is after a rebirth reset the codex or on a migrated account.
        private async Task<long> AddPieceAsync(long playerId, string baseItemId, Guid? wearer)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var piece = new EquipmentInstance { PlayerId = playerId, BaseItemId = baseItemId, QualityTier = 0, AffixPayload = "{}" };
            db.EquipmentInstances.Add(piece);
            await db.SaveChangesAsync();
            if (wearer.HasValue)
            {
                var character = await db.CharacterRecords.SingleAsync(c => c.Id == wearer.Value);
                character.EquippedHelmetId = piece.Id;
                await db.SaveChangesAsync();
            }
            return piece.Id;
        }

        private async Task<(long? A, long? B, long? C)> HelmetsAsync(Roster r)
        {
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            var rows = await db.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == r.PlayerId).ToListAsync();
            return (rows.Single(c => c.Id == r.A).EquippedHelmetId,
                    rows.Single(c => c.Id == r.B).EquippedHelmetId,
                    rows.Single(c => c.Id == r.C).EquippedHelmetId);
        }

        private static byte SingleResult(PlayerSessionRegistry registry)
        {
            Assert.True(registry.CommandResultQueue.TryDequeue(out var result));
            Assert.False(registry.CommandResultQueue.TryDequeue(out _));
            return result.ResultCode;
        }

        [Fact]
        public async Task Move_TakesThePieceOffItsWearer_AndBothTickRegistersHear()
        {
            var r = await SeedRosterAsync(970016001L);
            long hood = await AddPieceAsync(r.PlayerId, HoodRegion1, r.B);
            var registry = new PlayerSessionRegistry();
            var engine = new EquipmentSlotEngine(_fixture.ServiceProvider, registry);

            await engine.EquipItemAsync(r.PlayerId, hood, r.A, takeFromWearer: true);

            Assert.Equal((byte)CommandResultCode.Success, SingleResult(registry));
            var (a, b, _) = await HelmetsAsync(r);
            Assert.Equal(hood, a);
            Assert.Null(b);

            // The wearer first (it loses the stats), then the new wearer.
            Assert.True(registry.EquipmentSlotUpdateQueue.TryDequeue(out var first));
            Assert.True(registry.EquipmentSlotUpdateQueue.TryDequeue(out var second));
            Assert.False(registry.EquipmentSlotUpdateQueue.TryDequeue(out _));
            Assert.Equal(r.B, first.CharacterId);
            Assert.Equal(0L, first.EquippedHelmetId);
            Assert.Equal(r.A, second.CharacterId);
            Assert.Equal(hood, second.EquippedHelmetId);
        }

        [Fact]
        public async Task Move_RefusedByTheRegionGate_LeavesTheWearerDressed()
        {
            var r = await SeedRosterAsync(970016002L);
            long helm = await AddPieceAsync(r.PlayerId, HelmRegion2, r.B);
            var registry = new PlayerSessionRegistry();
            var engine = new EquipmentSlotEngine(_fixture.ServiceProvider, registry);

            await engine.EquipItemAsync(r.PlayerId, helm, r.A, takeFromWearer: true);

            // The exact failure the two-command move turned into an undressed
            // character: now nothing moves at all.
            Assert.Equal((byte)CommandResultCode.RegionLocked, SingleResult(registry));
            var (a, b, _) = await HelmetsAsync(r);
            Assert.Null(a);
            Assert.Equal(helm, b);
            Assert.False(registry.EquipmentSlotUpdateQueue.TryDequeue(out _));
        }

        [Fact]
        public async Task Move_IntoAnOccupiedSlot_PutsTheOldPieceInTheBag()
        {
            var r = await SeedRosterAsync(970016003L);
            long moving = await AddPieceAsync(r.PlayerId, HoodRegion1, r.B);
            long replaced = await AddPieceAsync(r.PlayerId, HoodRegion1, r.A);
            var registry = new PlayerSessionRegistry();
            var engine = new EquipmentSlotEngine(_fixture.ServiceProvider, registry);

            await engine.EquipItemAsync(r.PlayerId, moving, r.A, takeFromWearer: true);

            Assert.Equal((byte)CommandResultCode.Success, SingleResult(registry));
            var (a, b, _) = await HelmetsAsync(r);
            Assert.Equal(moving, a);
            Assert.Null(b);
            await using var db = await _fixture.DbContextFactory.CreateDbContextAsync();
            Assert.True(await db.EquipmentInstances.AnyAsync(e => e.Id == replaced && e.PlayerId == r.PlayerId));
            Assert.False(await EquipmentSlotEngine.IsEquippedAnywhereAsync(db, r.PlayerId, replaced));
        }

        [Fact]
        public async Task PlainEquip_OfAWornPiece_IsStillRefused()
        {
            // Every client before 2026-12-16 sends no flag: unchanged behaviour.
            var r = await SeedRosterAsync(970016004L);
            long hood = await AddPieceAsync(r.PlayerId, HoodRegion1, r.B);
            var registry = new PlayerSessionRegistry();
            var engine = new EquipmentSlotEngine(_fixture.ServiceProvider, registry);

            await engine.EquipItemAsync(r.PlayerId, hood, r.A);

            Assert.Equal((byte)CommandResultCode.ItemEquipped, SingleResult(registry));
            var (a, b, _) = await HelmetsAsync(r);
            Assert.Null(a);
            Assert.Equal(hood, b);
        }

        [Fact]
        public async Task Move_OfAPieceTheTargetAlreadyWears_ChangesNothing()
        {
            var r = await SeedRosterAsync(970016005L);
            long hood = await AddPieceAsync(r.PlayerId, HoodRegion1, r.A);
            var registry = new PlayerSessionRegistry();
            var engine = new EquipmentSlotEngine(_fixture.ServiceProvider, registry);

            await engine.EquipItemAsync(r.PlayerId, hood, r.A, takeFromWearer: true);

            Assert.Equal((byte)CommandResultCode.ItemEquipped, SingleResult(registry));
            var (a, b, c) = await HelmetsAsync(r);
            Assert.Equal(hood, a);
            Assert.Null(b);
            Assert.Null(c);
        }

        [Fact]
        public async Task Move_OfAPieceNoLongerOwned_OrNotWearable_IsRefused()
        {
            var r = await SeedRosterAsync(970016006L);
            var other = await SeedRosterAsync(970016016L);
            long foreign = await AddPieceAsync(other.PlayerId, HoodRegion1, other.B);
            long offhand = await AddPieceAsync(r.PlayerId, NotWearable, null);
            var registry = new PlayerSessionRegistry();
            var engine = new EquipmentSlotEngine(_fixture.ServiceProvider, registry);

            // Another account's piece: refused, and that account keeps it on.
            await engine.EquipItemAsync(r.PlayerId, foreign, r.A, takeFromWearer: true);
            Assert.Equal((byte)CommandResultCode.PieceNoLongerOwned, SingleResult(registry));
            Assert.Equal(foreign, (await HelmetsAsync(other)).B);

            // A piece with no slot (the retired offhand family): refused.
            await engine.EquipItemAsync(r.PlayerId, offhand, r.A, takeFromWearer: true);
            Assert.Equal((byte)CommandResultCode.GenericValidationFailure, SingleResult(registry));

            // A deleted piece (sold, fused) - the id no longer exists. The answer
            // says so, and is the same one another account's piece gets.
            await engine.EquipItemAsync(r.PlayerId, 9_999_999_999L, r.A, takeFromWearer: true);
            Assert.Equal((byte)CommandResultCode.PieceNoLongerOwned, SingleResult(registry));

            var (a, b, c) = await HelmetsAsync(r);
            Assert.Null(a);
            Assert.Null(b);
            Assert.Null(c);
            Assert.False(registry.EquipmentSlotUpdateQueue.TryDequeue(out _));
        }

        [Fact]
        public async Task TwoMovesAtOnce_LeaveThePieceWornExactlyOnce()
        {
            // Two taps (or two tabs) moving the same piece to two different
            // people: the roster lock serialises them, the second finds the
            // piece already moved and moves it again. Whatever the order, the
            // piece ends on exactly one character and nobody else holds its id.
            var r = await SeedRosterAsync(970016007L);
            long hood = await AddPieceAsync(r.PlayerId, HoodRegion1, r.B);
            var registry = new PlayerSessionRegistry();
            var engine = new EquipmentSlotEngine(_fixture.ServiceProvider, registry);

            await Task.WhenAll(
                engine.EquipItemAsync(r.PlayerId, hood, r.A, takeFromWearer: true),
                engine.EquipItemAsync(r.PlayerId, hood, r.C, takeFromWearer: true));

            var (a, b, c) = await HelmetsAsync(r);
            Assert.Null(b);
            Assert.Equal(1, new[] { a, b, c }.Count(id => id == hood));
            Assert.Equal(2, registry.CommandResultQueue.Count);

            // The same move twice: one success, one "already worn here".
            var registry2 = new PlayerSessionRegistry();
            var engine2 = new EquipmentSlotEngine(_fixture.ServiceProvider, registry2);
            Guid holder = a == hood ? r.A : r.C;
            Guid target = holder == r.A ? r.C : r.A;
            await Task.WhenAll(
                engine2.EquipItemAsync(r.PlayerId, hood, target, takeFromWearer: true),
                engine2.EquipItemAsync(r.PlayerId, hood, target, takeFromWearer: true));
            var codes = registry2.CommandResultQueue.Select(n => n.ResultCode).OrderBy(x => x).ToArray();
            Assert.Equal(new[] { (byte)CommandResultCode.Success, (byte)CommandResultCode.ItemEquipped }.OrderBy(x => x).ToArray(), codes);
            var after = await HelmetsAsync(r);
            Assert.Equal(1, new[] { after.A, after.B, after.C }.Count(id => id == hood));
            Assert.Equal(hood, target == r.A ? after.A : after.C);
        }
    }
}
