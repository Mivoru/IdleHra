using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Domain.Combat;
using FolkIdle.Server.Domain.Progression;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace FolkIdle.Server.Engine
{
    /// <summary>One saved piece as it stands now. BaseItemId is empty once the piece is gone.</summary>
    public sealed record BuildGearPiece(int Slot, long ItemId, string BaseItemId, int QualityTier, string State);

    /// <summary>One saved pet: Following (already with this person), Ready, WithSomeoneElse, SlotLocked or Gone.</summary>
    public sealed record BuildGearPet(int Slot, string PetId, string Name, string State);

    /// <param name="CharacterId">Who stands in the build's place now; null when nobody does.</param>
    public sealed record BuildGearView(int Position, Guid? CharacterId, List<BuildGearPiece> Pieces, List<BuildGearPet> Pets);

    public sealed record BuildGearResult(string? Reason, BuildGearView? Gear, int PutOn);

    /// <summary>
    /// The gear and pet half of a saved build (docs/design/BUILD_MANAGER_PROPOSAL.md,
    /// step 2): what to save, how it stands now, and putting it on through the
    /// same checks as a single equip (EquipmentSlotEngine.EquipLoadoutAsync).
    /// </summary>
    /// <remarks>
    /// Modul: ONLY THE EIGHT WORN SLOTS. Tools belong to gathering and potions
    /// and food are used up; a build that carried them would undo work the
    /// player did for another job.
    /// </remarks>
    public sealed class BuildGearEngine
    {
        private const int FieldedPlaces = 3;

        private readonly IServiceProvider _serviceProvider;
        private readonly PlayerSessionRegistry? _playerRegistry;

        public BuildGearEngine(IServiceProvider serviceProvider, PlayerSessionRegistry? playerRegistry)
        {
            _serviceProvider = serviceProvider;
            _playerRegistry = playerRegistry;
        }

        /// <summary>Writes the person's worn gear and pets into the row, or clears them for null or an unfielded person.</summary>
        internal static async Task CaptureAsync(FolkIdleDbContext db, BuildPreset row, Guid? characterId)
        {
            row.GearItems = null;
            row.PetIds = null;
            row.GearPosition = 0;
            if (characterId is not Guid id) return;

            var fielded = await FieldedAsync(db, row.PlayerId);
            int position = fielded.IndexOf(id);
            if (position < 0) return;

            var person = await db.CharacterRecords.AsNoTracking().SingleAsync(c => c.Id == id);
            var pieces = Enumerable.Range(0, EquipmentSlotEngine.LastGearSlot + 1)
                .Select(slot => (slot, item: EquipmentSlotEngine.ReadSlot(person, slot)))
                .Where(p => p.item.HasValue)
                .Select(p => $"{p.slot}:{p.item}");
            var pets = (await db.PlayerPets.AsNoTracking()
                .Where(p => p.PlayerId == row.PlayerId && p.CharacterId == id)
                .OrderBy(p => p.Slot).Select(p => new { p.Slot, p.PetId }).ToListAsync())
                .Select(p => $"{p.Slot}:{p.PetId}").ToList();

            row.GearPosition = position;
            row.GearItems = string.Join(',', pieces);
            row.PetIds = pets.Count > 0 ? string.Join(',', pets) : null;
        }

        /// <summary>
        /// How the saved gear and pets stand now, attributes judged by the ones
        /// the build itself asks for: they are placed before the gear goes on.
        /// </summary>
        internal static async Task<BuildGearView?> DescribeAsync(FolkIdleDbContext db, BuildPreset row)
        {
            if (row.GearItems == null) return null;
            var saved = Pieces(row.GearItems);
            var fielded = await FieldedAsync(db, row.PlayerId);
            Guid? person = row.GearPosition >= 0 && row.GearPosition < fielded.Count ? fielded[row.GearPosition] : null;

            var ids = saved.Values.ToList();
            var items = await db.EquipmentInstances.AsNoTracking()
                .Where(i => i.PlayerId == row.PlayerId && ids.Contains(i.Id)).ToDictionaryAsync(i => i.Id);
            var roster = await db.CharacterRecords.AsNoTracking().Where(c => c.PlayerId == row.PlayerId).ToListAsync();
            var bosses = await RegionUnlockGate.LoadDefeatedBossesAsync(db, row.PlayerId);
            int lifeRegion = await db.PlayerRecords.AsNoTracking().Where(p => p.Id == row.PlayerId).Select(p => p.LifeHighestRegion).SingleOrDefaultAsync();

            string StateOf(int slot, long itemId)
            {
                if (!items.TryGetValue(itemId, out var item) || EquipmentSlotEngine.ResolveSlotIndex(item.BaseItemId) != slot) return "Gone";
                var wearer = roster.FirstOrDefault(c => EquipmentSlotEngine.ReadSlot(c, slot) == itemId);
                if (wearer != null) return wearer.Id == person ? "Worn" : "WornBySomeoneElse";
                if (!RegionUnlockGate.CanWearItem(item.BaseItemId, bosses)) return "RegionLocked";
                if (!EquipmentAttributeGate.CanWear(item.BaseItemId, row.Strength, row.Dexterity, row.Constitution, row.Luck)) return "NeedsAttribute";
                if (item.VaultLockRegion > 0 && lifeRegion < item.VaultLockRegion) return "VaultLocked";
                return "Ready";
            }

            var pieces = saved.Select(p =>
            {
                items.TryGetValue(p.Value, out var item);
                return new BuildGearPiece(p.Key, p.Value, item?.BaseItemId ?? string.Empty, item?.QualityTier ?? 0, StateOf(p.Key, p.Value));
            }).ToList();

            var wanted = Pets(row.PetIds);
            var owned = await db.PlayerPets.AsNoTracking().Where(p => p.PlayerId == row.PlayerId)
                .ToDictionaryAsync(p => p.PetId, p => new { p.CharacterId, p.Slot });
            int rebirths = await db.PlayerRecords.AsNoTracking().Where(p => p.Id == row.PlayerId).Select(p => p.RebirthCount).SingleOrDefaultAsync();
            var living = roster.Select(c => c.Id).ToHashSet();
            var pets = wanted.Select(p =>
            {
                string state = !owned.TryGetValue(p.PetId, out var at) ? "Gone"
                    : person != null && at.CharacterId == person && at.Slot == p.Slot ? "Following"
                    : at.CharacterId is Guid g && g != person && living.Contains(g) ? "WithSomeoneElse"
                    : p.Slot == 1 && rebirths < RebirthRules.SecondPetSlotRebirths ? "SlotLocked"
                    : "Ready";
                return new BuildGearPet(p.Slot, p.PetId, PetRegistry.Find(p.PetId)?.Name ?? p.PetId, state);
            }).ToList();

            return new BuildGearView(row.GearPosition, person, pieces, pets);
        }

        /// <summary>
        /// Puts the saved gear on, then sends the saved pets along. The gear is
        /// one transaction. Each pet is its own, after it: a pet that cannot
        /// come must not undress anybody.
        /// </summary>
        public async Task<BuildGearResult> ApplyAsync(long playerId, int slot)
        {
            using var scope = _serviceProvider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<FolkIdleDbContext>();
            var row = await db.BuildPresets.AsNoTracking().FirstOrDefaultAsync(p => p.PlayerId == playerId && p.Slot == slot);
            if (row == null) return new BuildGearResult("That build is empty.", null, 0);
            var before = await DescribeAsync(db, row);
            if (before == null) return new BuildGearResult(null, null, 0);
            if (before.CharacterId is not Guid person) return new BuildGearResult("Nobody stands in this build's place now.", before, 0);

            var results = await new EquipmentSlotEngine(_serviceProvider, _playerRegistry).EquipLoadoutAsync(playerId, person, Pieces(row.GearItems));
            if (results == null) return new BuildGearResult("The gear could not be changed.", before, 0);

            foreach (var pet in before.Pets.Where(p => p.State == "Ready"))
            {
                var (result, updates) = await PetEngine.AssignAsync(db, playerId, pet.PetId, person, pet.Slot);
                if (result == PetAssignResult.Ok)
                    foreach (var update in updates) _playerRegistry?.EquipmentSlotUpdateQueue.Enqueue(update);
                db.ChangeTracker.Clear();
            }

            var after = (await DescribeAsync(db, row))!;
            // What the transaction itself said wins over the description: it was
            // judged by the attributes the account really held at that moment.
            var pieces = after.Pieces.Select(p =>
                results.TryGetValue(p.Slot, out var r) && r != EquipmentSlotEngine.LoadoutPiece.PutOn ? p with { State = r.ToString() } : p).ToList();
            return new BuildGearResult(null, after with { Pieces = pieces }, results.Count(r => r.Value == EquipmentSlotEngine.LoadoutPiece.PutOn));
        }

        private static async Task<List<Guid>> FieldedAsync(FolkIdleDbContext db, long playerId)
        {
            var fielded = new List<Guid>();
            for (int rank = 0; rank < FieldedPlaces; rank++)
            {
                var id = await EquipmentSlotEngine.FieldedCharacterIdAsync(db, playerId, rank);
                if (id == Guid.Empty) break;
                fielded.Add(id);
            }
            return fielded;
        }

        private static SortedDictionary<int, long> Pieces(string? encoded)
        {
            var pieces = new SortedDictionary<int, long>();
            foreach (var (key, value) in Pairs(encoded))
                if (key <= EquipmentSlotEngine.LastGearSlot && long.TryParse(value, out long id)) pieces[key] = id;
            return pieces;
        }

        private static List<(int Slot, string PetId)> Pets(string? encoded)
            => Pairs(encoded).Where(p => p.Key <= 1).Select(p => (p.Key, p.Value)).ToList();

        private static IEnumerable<(int Key, string Value)> Pairs(string? encoded)
        {
            foreach (var part in (encoded ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries))
            {
                int colon = part.IndexOf(':');
                if (colon > 0 && int.TryParse(part[..colon], out int key) && key >= 0) yield return (key, part[(colon + 1)..]);
            }
        }
    }
}
