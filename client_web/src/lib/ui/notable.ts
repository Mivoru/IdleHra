// Modul: NOTABLE DROPS (masterplan P1-4 part A, 2026-12-11). Display only: it
// moves no item and changes no gold.
//
// A piece is notable when it is the BEST unworn piece that beats what one of
// the household's characters wears in that slot. "Beats" is the equip
// advice's own answer - compareDrop + isUpgrade from lootCompare.ts - so the
// mark and the loot row's green line cannot disagree (the plan's risk: two
// sources of truth).
//
// Deviation from the plan's wording ("an upgrade for any of the three
// characters"), on purpose: only the best candidate per character and slot.
// Every piece that beats a Common helmet is "an upgrade", so a chest of two
// hundred Rare helmets would carry two hundred marks - the firehose this is
// meant to end. At most eleven marks per character, one per slot.
//
// A character who wears nothing at all is skipped: against an empty doll
// every piece is an upgrade. Tools (slots 8-10) count like any slot - the
// eleven slots rule. A vault-locked piece cannot be worn yet, so it is not
// marked; nor is a piece whose attribute minimum the household has not met
// (dropRequirement - the loot row disables its Wear button for the same
// piece). A tool ranks by its tool tier first (lootCompare.toolTierStep): its
// ATK and DEF are always zero, so power alone ranked a Rare Birch axe over a
// Common Voidbark one.
import type { ContentRegistry } from '../net/content';
import type { InventoryEquipment, WornPiece } from '../net/rest';
import { compareDrop, dropRequirement, isUpgrade } from './lootCompare';

/** Instance id -> the 1-based character slots it is the best upgrade for. */
export type NotableMap = Map<number, number[]>;

export function notableUpgrades(
  registry: ContentRegistry | null,
  equipment: readonly InventoryEquipment[],
  characterSlots: readonly number[],
  attributes: Partial<Record<'STR' | 'DEX' | 'CON' | 'LCK', number>> = {},
): NotableMap {
  const out: NotableMap = new Map();
  const loose = equipment.filter(
    (e) =>
      !e.IsEquipped &&
      !(e.VaultLockRegion && e.VaultLockRegion > 0) &&
      dropRequirement(registry, e.BaseItemId, attributes)?.met !== false,
  );

  for (const slot of characterSlots) {
    const worn: WornPiece[] = equipment
      .filter((e) => e.IsEquipped && e.EquippedByCharacterSlot === slot - 1 && e.EquippedInSlotIndex >= 0)
      .map((e) => ({ InstanceId: e.Id, BaseItemId: e.BaseItemId, QualityTier: e.QualityTier, SlotIndex: e.EquippedInSlotIndex }));
    if (worn.length === 0) continue;

    const best = new Map<number, { id: number; tool: number; power: number; tier: number }>();
    for (const piece of loose) {
      const cmp = compareDrop(registry, piece.BaseItemId, piece.QualityTier, worn);
      if (!cmp || !isUpgrade(cmp)) continue;
      const tool = cmp.toolTierStep ?? 0;
      const power = cmp.attackDelta + cmp.defenseDelta;
      const held = best.get(cmp.slotIndex);
      const better =
        !held ||
        tool > held.tool ||
        (tool === held.tool && (power > held.power || (power === held.power && piece.QualityTier > held.tier)));
      if (better) best.set(cmp.slotIndex, { id: piece.Id, tool, power, tier: piece.QualityTier });
    }
    for (const { id } of best.values()) out.set(id, [...(out.get(id) ?? []), slot]);
  }
  return out;
}
