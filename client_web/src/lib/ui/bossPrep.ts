// What a region boss still asks of the character that will fight it, slot by
// slot, and what to do about each slot. Combat's boss card used to state the
// rule in one sentence and leave the player to compare eight pieces by hand.
//
// Modul: NO SECOND RULE. "Ready" is bossGearProgress's own reading (the boss's
// region or later, at its rarity or better), pinned together in
// bossPrep.test.ts; the rarities are mirrored from BossFirstClearRules
// (serverMirrors.test.ts). It is the gear the wall is CALIBRATED to, not a
// gate: the server lets anyone fight, and the first-win verdict on the card
// stays the server's.
import { BOSS_COMBAT_SLOTS, BOSS_REQUIRED_AFFIX_RARITY, BOSS_REQUIRED_QUALITY_TIER } from './victories';
import { EQUIPMENT_SLOTS, resolveSlotIndex } from './slots';

export interface PrepWorn {
  InstanceId: number;
  SlotIndex: number;
  QualityTier: number;
  BaseItemId: string;
  AffixRarities?: number[];
}

export interface PrepBag {
  Id: number;
  BaseItemId: string;
  QualityTier: number;
  EquippedByCharacterSlot: number;
  VaultLockRegion?: number;
}

/**
 * What a slot needs next:
 * - ready: nothing;
 * - affix: the piece is right, some of its affixes are too common;
 * - wear: a piece that meets the ask lies in the chest;
 * - fuse: the worn piece or one in the chest is of the right region, too low a rarity;
 * - find: nothing of that region is owned for this slot.
 */
export type PrepStep = 'ready' | 'affix' | 'wear' | 'fuse' | 'find';

export interface PrepSlot {
  slot: number;
  label: string;
  step: PrepStep;
  /** The piece the step is about, 0 when there is none. */
  pieceId: number;
  /** That piece's rarity, 0 when there is none. */
  tier: number;
}

export interface BossPrep {
  tier: number;
  affixRarity: number;
  slots: PrepSlot[];
  /** Slots whose piece meets region and rarity (their affixes may not). */
  ready: number;
  of: number;
}

export function bossPrep(
  region: number,
  worn: readonly PrepWorn[],
  bag: readonly PrepBag[],
  regionTierOf: (baseItemId: string) => number,
): BossPrep {
  const tier = BOSS_REQUIRED_QUALITY_TIER[region - 1] ?? BOSS_REQUIRED_QUALITY_TIER[0];
  const affixRarity = BOSS_REQUIRED_AFFIX_RARITY[region - 1] ?? BOSS_REQUIRED_AFFIX_RARITY[0];

  // The best loose piece of the boss's region or later, per slot. A piece kept
  // through a rebirth cannot be worn until its region is reached, so it is not
  // an answer here.
  const best = new Map<number, PrepBag>();
  for (const piece of bag) {
    if (piece.EquippedByCharacterSlot >= 0 || (piece.VaultLockRegion ?? 0) > 0) continue;
    const slot = resolveSlotIndex(piece.BaseItemId);
    if (slot < 0 || slot >= BOSS_COMBAT_SLOTS || regionTierOf(piece.BaseItemId) < region) continue;
    const held = best.get(slot);
    if (!held || piece.QualityTier > held.QualityTier) best.set(slot, piece);
  }

  const slots = EQUIPMENT_SLOTS.filter((s) => s.index < BOSS_COMBAT_SLOTS).map(({ index, label }): PrepSlot => {
    const on = worn.find((p) => p.SlotIndex === index);
    const onRegion = on !== undefined && regionTierOf(on.BaseItemId) >= region;
    if (on && onRegion && on.QualityTier >= tier) {
      const low = (on.AffixRarities ?? []).some((r) => r < affixRarity);
      return { slot: index, label, step: low ? 'affix' : 'ready', pieceId: on.InstanceId, tier: on.QualityTier };
    }
    const loose = best.get(index);
    if (loose && loose.QualityTier >= tier) return { slot: index, label, step: 'wear', pieceId: loose.Id, tier: loose.QualityTier };
    if (on && onRegion && on.QualityTier >= (loose?.QualityTier ?? 0)) {
      return { slot: index, label, step: 'fuse', pieceId: on.InstanceId, tier: on.QualityTier };
    }
    if (loose) return { slot: index, label, step: 'fuse', pieceId: loose.Id, tier: loose.QualityTier };
    return { slot: index, label, step: 'find', pieceId: 0, tier: 0 };
  });

  return { tier, affixRarity, slots, ready: slots.filter((s) => s.step === 'ready' || s.step === 'affix').length, of: slots.length };
}

/** The slots at one step, in slot order. */
export function slotsAt(prep: BossPrep, step: PrepStep): PrepSlot[] {
  return prep.slots.filter((s) => s.step === step);
}
