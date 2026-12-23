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
            var draft = DraftOf(character);
            foreach (var piece in pieces) Put(draft, piece.BaseItemId, piece.Id);
            return await EquipmentSlotEngine.ComputeEquippedTotalsAsync(db, draft);
        }

        /// <summary>
        /// The same for a piece still on the Market: null when the listing is
        /// no longer open to this player, or is not something worn in a fight.
        /// </summary>
        public static async Task<(EquippedAffixTotals Totals, EquippedSetIds SetIds)?> WearListedAsync(
            FolkIdleDbContext db, CharacterRecord character, long orderId, bool quarantined)
        {
            var listed = await (
                from order in db.MarketOrderRecords.AsNoTracking()
                join piece in db.MarketEquipmentInstances.AsNoTracking() on order.EquipmentInstanceId equals piece.Id
                where order.Id == orderId && order.Status == 0 && order.OrderType == "SELL" && order.IsQuarantined == quarantined
                select new { piece.BaseItemId, piece.QualityTier, piece.AffixPayload }).FirstOrDefaultAsync();
            if (listed == null || EquipmentSlotEngine.ResolveSlotIndex(listed.BaseItemId) is < 0 or > EquipmentSlotEngine.SlotRing) return null;

            var draft = DraftOf(character);
            Put(draft, listed.BaseItemId, null);
            return await EquipmentSlotEngine.ComputeEquippedTotalsAsync(db, draft, new EquipmentInstance
            {
                BaseItemId = listed.BaseItemId,
                QualityTier = listed.QualityTier,
                AffixPayload = listed.AffixPayload,
            });
        }

        private static CharacterRecord DraftOf(CharacterRecord character) => new()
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

        private static void Put(CharacterRecord draft, string baseItemId, long? id)
        {
            switch (EquipmentSlotEngine.ResolveSlotIndex(baseItemId))
            {
                case EquipmentSlotEngine.SlotWeapon: draft.EquippedWeaponId = id; break;
                case EquipmentSlotEngine.SlotHelmet: draft.EquippedHelmetId = id; break;
                case EquipmentSlotEngine.SlotChest: draft.EquippedChestId = id; break;
                case EquipmentSlotEngine.SlotGloves: draft.EquippedGlovesId = id; break;
                case EquipmentSlotEngine.SlotLeggings: draft.EquippedLeggingsId = id; break;
                case EquipmentSlotEngine.SlotBoots: draft.EquippedBootsId = id; break;
                case EquipmentSlotEngine.SlotAmulet: draft.EquippedAmuletId = id; break;
                case EquipmentSlotEngine.SlotRing: draft.EquippedRingId = id; break;
            }
        }
    }
}
