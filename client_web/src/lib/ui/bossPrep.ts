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
import type { CraftingRecipe, HuntingEstimate } from '../net/rest';
import { potionInfo } from './potions';
import { familyLabel } from './setPlanner';
import type { SetSources } from './setSources';
import { BOSS_COMBAT_SLOTS, BOSS_REQUIRED_AFFIX_RARITY, BOSS_REQUIRED_QUALITY_TIER, firstClearHpMultiplier } from './victories';
import { EQUIPMENT_SLOTS, resolveSlotIndex, SLOT_BOOTS, SLOT_HELMET, SLOT_WEAPON } from './slots';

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

/**
 * What loses the first fight, read off the server's estimate; null when it is
 * won, or when the server did not say.
 * - food: the same fight is won on a full larder;
 * - harmless: no swing hurts it;
 * - slow: the character lives through the hour the projection runs, and the
 *   first-clear health would take longer than that;
 * - survival: everything else, which is nearly always the case (measured,
 *   docs/design/PROGRESSION_GRAPH.md section 4).
 */
export type BossTrouble = 'food' | 'harmless' | 'slow' | 'survival';

const PROJECTION_SECONDS = 3600;

export function bossTrouble(e: HuntingEstimate, region: number): BossTrouble | null {
  if (!e.CanDamage) return 'harmless';
  if (e.FirstWin === 'FoodRunsOut') return 'food';
  if (e.FirstWin !== 'Unlikely') return null;
  // SecondsPerKill is the farmed boss; the first fight has this many times the
  // health. Only a verdict of "outlives the hour" makes slowness the reason.
  const firstFight = e.SecondsPerKill * firstClearHpMultiplier(region);
  return e.SurvivesWithFood && firstFight > PROJECTION_SECONDS ? 'slow' : 'survival';
}

export type AdviceStep =
  | { kind: 'larder' | 'fish' | 'wear' | 'levels'; text: string }
  | { kind: 'fuse'; text: string; pieceId: number }
  | { kind: 'set'; text: string; setId: number }
  | { kind: 'potion'; text: string; owned: boolean };

export interface AdviceState {
  region: number;
  prep: BossPrep;
  worn: readonly PrepWorn[];
  bag: readonly PrepBag[];
  sets: readonly SetSources[];
  forgeLevel: number;
  /** BaseIds of potions in the chest or on the combat shelf. */
  potionsOwned: readonly string[];
  /** BaseId of the combat potion at work, null when there is none. */
  activePotion: string | null;
  recipes: readonly Pick<CraftingRecipe, 'ResultBaseItemId' | 'RequiredLevel'>[];
  playerLevel: number;
  /** What keeps this character from wearing a piece ("needs 50 Vigour"); null when nothing does. */
  unmet: (baseItemId: string) => string | null;
}

/** A step and whether everything it needs is already owned. */
interface Candidate {
  step: AdviceStep;
  inHand: boolean;
}

/** The next bonus step of the boss region's set of this kind, or null at the top (or unknown). */
function setStep(s: AdviceState, offensive: boolean): Candidate | null {
  const set = s.sets.find((x) => x.Region === s.region && x.Offensive === offensive);
  if (!set) return null;
  const on = new Set(s.worn.map((p) => p.BaseItemId));
  const loose = new Set(
    s.bag.filter((p) => p.EquippedByCharacterSlot < 0 && !((p.VaultLockRegion ?? 0) > 0)).map((p) => p.BaseItemId),
  );
  const wearing = set.Pieces.filter((p) => on.has(p.BaseItemId)).length;
  const owned = set.Pieces.filter((p) => !on.has(p.BaseItemId) && loose.has(p.BaseItemId));
  const blocked = owned.filter((p) => s.unmet(p.BaseItemId) !== null);
  const spare = owned.length;
  const next = (set.TierPieces ?? []).find((n) => n > wearing);
  if (next === undefined) return null;
  const enough = wearing + spare >= next;
  const inHand = wearing + spare - blocked.length >= next;
  const gives = offensive ? 'damage' : 'armour';
  const name = `${familyLabel(set.Family)} set`;
  return {
    inHand,
    step: {
      kind: 'set',
      setId: set.SetId,
      text: inHand
        ? `Wear ${next} pieces of the ${name} for more ${gives}. You own enough.`
        : enough
          ? `Wear ${next} pieces of the ${name} for more ${gives}. You own enough, but your next piece ${s.unmet(blocked[0].BaseItemId)}.`
          : `Collect ${next} pieces of the ${name} for more ${gives}. You own ${wearing + spare}.`,
    },
  };
}

/** The first of these potions that is owned, else the first the player can brew; null while one is at work. */
function potionStep(s: AdviceState, stems: readonly string[]): Candidate | null {
  const stemOf = (baseId: string | null) => potionInfo(baseId)?.row.stem ?? '';
  if (stems.includes(stemOf(s.activePotion))) return null;
  const owned = stems.find((stem) => s.potionsOwned.some((id) => stemOf(id) === stem));
  const stem =
    owned ??
    stems.find((x) => s.recipes.some((r) => stemOf(r.ResultBaseItemId) === x && r.RequiredLevel <= s.playerLevel));
  if (!stem) return null;
  const info = potionInfo(`${stem}_defensive_potion_consumable`);
  if (!info) return null;
  return {
    inHand: owned !== undefined,
    step: {
      kind: 'potion',
      owned: owned !== undefined,
      text: `${owned ? 'Drink' : 'Brew'} ${info.row.name}: ${info.summary}${owned ? '' : ' or more'}.`,
    },
  };
}

/** Better pieces for these slots: from the chest first, else by fusing what is there. */
function gearStep(s: AdviceState, from: number, to: number, what: string): Candidate | null {
  const slots = s.prep.slots.filter((x) => x.slot >= from && x.slot <= to);
  const wearable = (x: PrepSlot) => {
    const piece = s.bag.find((p) => p.Id === x.pieceId);
    return piece !== undefined && s.unmet(piece.BaseItemId) === null;
  };
  if (slots.some((x) => x.step === 'wear' && wearable(x))) {
    return { inHand: true, step: { kind: 'wear', text: `Put on the better ${what} from your chest.` } };
  }
  // Fusing makes the next rarity, and the Forge's level is its ceiling.
  const fuse = slots.find((x) => x.step === 'fuse' && x.tier < s.forgeLevel);
  if (!fuse) return null;
  return { inHand: false, step: { kind: 'fuse', pieceId: fuse.pieceId, text: `Fuse your ${what} to a higher rarity.` } };
}

/**
 * The main step first, then at most two alternatives.
 *
 * Modul: WHAT WAS MEASURED, IN THE STATE THE PLAYER IS IN (2026-12-23). The
 * walls ask for survival: armour, two pieces of a defence set or an Ironbark
 * brew each turned a lost verdict, double damage did not. So armour is named
 * only when survival is what fails. What the player already owns comes before
 * what must be found, and levels close the list because they always work.
 */
export function bossAdvice(trouble: BossTrouble, s: AdviceState): AdviceStep[] {
  if (trouble === 'food') {
    return [
      { kind: 'larder', text: 'Put more food in your larder.' },
      { kind: 'fish', text: 'Catch more fish.' },
    ];
  }
  const candidates =
    trouble === 'survival'
      ? [setStep(s, false), gearStep(s, SLOT_HELMET, SLOT_BOOTS, 'armour'), potionStep(s, ['ironbark_brew'])]
      : [
          gearStep(s, SLOT_WEAPON, SLOT_WEAPON, 'weapon'),
          setStep(s, true),
          // A share of no damage is no damage.
          trouble === 'slow' ? potionStep(s, ['bossbane_philtre', 'swiftroot_tea']) : null,
        ];
  const known = candidates.filter((c): c is Candidate => c !== null);
  const ordered = [...known.filter((c) => c.inHand), ...known.filter((c) => !c.inHand)];
  return [
    ...ordered.slice(0, 2).map((c) => c.step),
    { kind: 'levels', text: 'Gain levels. Each one makes you stronger, whatever you wear.' },
  ];
}
