using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using FolkIdle.Server.Engine;
using FolkIdle.Server.Models;
using Microsoft.EntityFrameworkCore;

namespace FolkIdle.Server.Domain.Combat
{
    /// <summary>
    /// The combat totals a character WOULD have with other pieces on. Reads only.
    ///
    /// Modul: ONE ANSWER TO "IS THIS BETTER" (2026-12-23). The playtest bots
    /// chose gear with this from the start, while a player was shown base ATK +
    /// DEF and the rarity step - which calls a piece an upgrade when it ends a
    /// set bonus or trades lifesteal for nothing. Both ask here now: the totals
    /// come from ComputeEquippedTotalsAsync, the same call an equip makes.
    /// </summary>
    public static class GearPreview
    {
        /// <summary>The eight combat slots; more ids than that cannot all be worn.</summary>
        public const int MaxPieces = 8;

        /// <summary>
        /// Totals and sets with each of the player's own pieces put in its slot.
        /// An id that is not the player's is ignored, and so is a tool: neither
        /// changes a fight. The character record passed in is not modified.
        /// </summary>
        public static async Task<(EquippedAffixTotals Totals, EquippedSetIds SetIds)> WearAsync(
            FolkIdleDbContext db, CharacterRecord character, long playerId, IReadOnlyCollection<long> pieceIds)
        {
            var pieces = await db.EquipmentInstances.AsNoTracking()
                .Where(e => pieceIds.Contains(e.Id) && e.PlayerId == playerId)
                .Select(e => new { e.Id, e.BaseItemId })
                .ToListAsync();
            var draft = new CharacterRecord
            {
                Id = character.Id,
                EquippedWeaponId = character.EquippedWeaponId,
                EquippedHelmetId = character.EquippedHelmetId,
                EquippedChestId = character.EquippedChestId,
                EquippedGlovesId = character.EquippedGlovesId,
                EquippedLeggingsId = character.EquippedLeggingsId,
                EquippedBootsId = character.EquippedBootsId,
                EquippedAmuletId = character.EquippedAmuletId,
                EquippedRingId = character.EquippedRingId,
            };
            foreach (var piece in pieces)
            {
                switch (EquipmentSlotEngine.ResolveSlotIndex(piece.BaseItemId))
                {
                    case EquipmentSlotEngine.SlotWeapon: draft.EquippedWeaponId = piece.Id; break;
                    case EquipmentSlotEngine.SlotHelmet: draft.EquippedHelmetId = piece.Id; break;
                    case EquipmentSlotEngine.SlotChest: draft.EquippedChestId = piece.Id; break;
                    case EquipmentSlotEngine.SlotGloves: draft.EquippedGlovesId = piece.Id; break;
                    case EquipmentSlotEngine.SlotLeggings: draft.EquippedLeggingsId = piece.Id; break;
                    case EquipmentSlotEngine.SlotBoots: draft.EquippedBootsId = piece.Id; break;
                    case EquipmentSlotEngine.SlotAmulet: draft.EquippedAmuletId = piece.Id; break;
                    case EquipmentSlotEngine.SlotRing: draft.EquippedRingId = piece.Id; break;
                }
            }
            return await EquipmentSlotEngine.ComputeEquippedTotalsAsync(db, draft);
        }
    }
}
