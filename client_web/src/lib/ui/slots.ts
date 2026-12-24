// Modul: equipment slots and activity classification.
//
// Both are wire contracts the server owns and the client must mirror exactly,
// so each one names its server-side source. Nothing here is inferred from a
// naming convention - this codebase already lost a whole region to an id-space
// collision that looked like a convention (see ActivityIdBands).

import type { StateUpdate } from '../net/protocol.generated';

// ---------------------------------------------------------------------------
// Equipment slots
// ---------------------------------------------------------------------------

/**
 * The seven slots the ACTIVE character's equipment occupies on StateUpdate.
 *
 * Slots 2 and 3 deliberately do not ship their equipment on the hot path -
 * gear changes on a button press, not at 10 Hz - so the roster reads the other
 * characters' loadouts from /api/v1/player/inventory instead. See
 * StateUpdatePacket's own comment on why that is 96 bytes a frame saved.
 */
export const SLOT_WEAPON = 0;
export const SLOT_HELMET = 1;
export const SLOT_CHEST = 2;
export const SLOT_GLOVES = 3;
export const SLOT_LEGGINGS = 4;
export const SLOT_BOOTS = 5;
// Modul: THERE IS NO OFFHAND. It was invented, along with five helper items to
// fill it, and neither was ever on the asset list. The design's slots are the
// weapon, the five armour pieces, an amulet and a ring - and the amulet and the
// ring were the two genuinely missing: one of each per tier has been in the
// catalogue all along, resolving to no slot, so a player could loot an amulet
// and never put it on. Mirrors EquipmentSlotEngine.
export const SLOT_AMULET = 6;
export const SLOT_RING = 7;

// Modul: tools are worn. They were stackable materials in the chest, which is
// why every axe of a given wood was identical to every other one - a stack has
// no room for a rarity or an affix. Three slots, because a character carries
// an axe, a pickaxe and a rod at once and each accelerates its own profession.
export const SLOT_AXE = 8;
export const SLOT_PICKAXE = 9;
export const SLOT_ROD = 10;

export interface EquipmentSlot {
  index: number;
  label: string;
  /** The StateUpdate field carrying this slot's EquipmentInstance id, where
   *  the wire carries one. The three tool slots deliberately do not: gear
   *  changes on a button press, not ten times a second, so the paper doll
   *  reads them from the inventory snapshot with everyone else's. */
  field?: keyof StateUpdate;
  /** Its affix-lock companion field, where one exists on the wire. */
  lockField?: keyof StateUpdate;
}

export const EQUIPMENT_SLOTS: readonly EquipmentSlot[] = [
  { index: SLOT_WEAPON, label: 'Weapon', field: 'EquippedWeaponId', lockField: 'EquippedWeaponAffixLocked' },
  { index: SLOT_HELMET, label: 'Helmet', field: 'EquippedHelmetId' },
  // EquippedArmorId became EquippedChestId: the old single "Armor" slot held
  // all four pieces, and chest is where the generic "_armor_slot_" fallback
  // still resolves - see resolveSlotIndex below.
  { index: SLOT_CHEST, label: 'Chest', field: 'EquippedChestId', lockField: 'EquippedArmorAffixLocked' },
  { index: SLOT_GLOVES, label: 'Gloves', field: 'EquippedGlovesId' },
  { index: SLOT_LEGGINGS, label: 'Leggings', field: 'EquippedLeggingsId', lockField: 'EquippedLeggingsAffixLocked' },
  { index: SLOT_BOOTS, label: 'Boots', field: 'EquippedBootsId' },
  { index: SLOT_AMULET, label: 'Amulet', field: 'EquippedAmuletId' },
  { index: SLOT_RING, label: 'Ring', field: 'EquippedRingId' },
  // The wire does not carry tool instance ids - the paper doll reads them from
  // /api/v1/player/inventory like it reads every other character's gear - so
  // these three have no `field`.
  { index: SLOT_AXE, label: 'Axe' },
  { index: SLOT_PICKAXE, label: 'Pickaxe' },
  { index: SLOT_ROD, label: 'Rod' },
];

/**
 * A faithful port of EquipmentSlotEngine.ResolveSlotIndex. Returns -1 for
 * anything not equippable - including "_helper_offhand_" ids, deliberately:
 * any surviving helper item is unequippable rather than filling a slot the
 * design does not have.
 *
 * THE ORDER OF THESE TESTS IS THE CONTRACT, not a style choice. Every armour
 * BaseId carries the generic "_armor_slot_" marker IN ADDITION to its specific
 * one - "transcendent_platelegs_leggings_armor_slot_base" matches both - so
 * every specific marker must be tested before the generic fallback. The server
 * comment records that it once had this bug in miniature. Sorting these tests
 * "tidily", or trusting a first-match-wins regex alternation, silently files
 * every helmet, glove, boot and legging into the chest slot.
 *
 * The jewellery tests must also precede the weapon and generic-armour tests,
 * for the same reason.
 */
export function resolveSlotIndex(baseItemId: string): number {
  if (!baseItemId) return -1;

  // Tools first. A "_tool" id carries none of the armour or weapon markers
  // below, so the order is not load-bearing - it just says plainly that a tool
  // is its own thing rather than a weapon that happens to chop.
  if (baseItemId.endsWith('_tool')) {
    if (baseItemId.includes('_pickaxe_')) return SLOT_PICKAXE;
    if (baseItemId.includes('_fishing_rod_')) return SLOT_ROD;
    if (baseItemId.includes('_axe_')) return SLOT_AXE;
  }

  if (baseItemId.includes('_helmet_')) return SLOT_HELMET;
  if (baseItemId.includes('_gloves_')) return SLOT_GLOVES;
  if (baseItemId.includes('_boots_')) return SLOT_BOOTS;
  if (baseItemId.includes('_leggings_')) return SLOT_LEGGINGS;
  if (baseItemId.includes('_chest_')) return SLOT_CHEST;
  // Jewellery, which used to fall through to -1 for ten authored items.
  if (baseItemId.includes('_amulet_')) return SLOT_AMULET;
  if (baseItemId.includes('_ring_')) return SLOT_RING;
  if (baseItemId.includes('_weapon_slot_')) return SLOT_WEAPON;
  // Unrecognised armour falls back to chest rather than becoming
  // unequippable, matching the server exactly.
  if (baseItemId.includes('_armor_slot_')) return SLOT_CHEST;

  return -1;
}

export function equippedIdFor(snapshot: StateUpdate, slot: EquipmentSlot): number {
  // A tool slot has no wire field - see EquipmentSlot.field.
  if (!slot.field) return 0;
  const value = snapshot[slot.field];
  return typeof value === 'number' ? value : 0;
}

export function isAffixLocked(snapshot: StateUpdate, slot: EquipmentSlot): boolean {
  if (!slot.lockField) return false;
  const value = snapshot[slot.lockField];
  return typeof value === 'number' && value !== 0;
}

// ---------------------------------------------------------------------------
// Activity id bands
// ---------------------------------------------------------------------------

// Mirrors server/FolkIdle.Server/Engine/ActivityIdBands.cs exactly.
//
// These bands exist because combat and gathering used to SHARE a numeric space
// and collided: Region 3's five monsters carried ids 101-105, which were also
// Woodcutting nodes 101-105, and the tick resolved gathering first - so Region
// 3 could not be fought at all and the race unlock behind its boss was
// unreachable. Gathering moved to thousand-bands. Any client that hardcodes
// the pre-move numbering (101-412) is talking about monsters.
export const ACTIVITY_BANDS = {
  combatFirst: 1,
  combatLast: 999,
  woodcutting: 1000,
  mining: 2000,
  fishing: 3000,
  herbalism: 4000,
  bandSize: 1000,
  worldBoss: 9999,
} as const;

export const GATHERING_FIRST = ACTIVITY_BANDS.woodcutting;
export const GATHERING_LAST = ACTIVITY_BANDS.herbalism + ACTIVITY_BANDS.bandSize - 1;

export function isCombatActivity(activityId: number): boolean {
  return activityId >= ACTIVITY_BANDS.combatFirst && activityId <= ACTIVITY_BANDS.combatLast;
}

export function isGatheringActivity(activityId: number): boolean {
  return activityId >= GATHERING_FIRST && activityId <= GATHERING_LAST;
}

/**
 * Modul: ONE CHARACTER PER KIND OF WORK (2026-10-08). CharacterSlotEngine
 * .ActivityCategory, mirrored: the server refuses a second fighter, woodcutter,
 * miner, fisher, herbalist or crafter with NodeOccupied, and the screens grey the choice
 * out first. 0 is idle. serverMirrors.test.ts pins the bands.
 */
export const WORK_KIND_NAMES: Record<number, string> = {
  1: 'fighting',
  2: 'woodcutting',
  3: 'mining',
  4: 'fishing',
  5: 'herbalism',
  6: 'crafting',
  7: 'the world boss',
};

export function kindOfWork(activityId: number): number {
  if (!(activityId > 0)) return 0;
  if (isCombatActivity(activityId)) return 1;
  if (activityId >= 5000 && activityId < 6000) return 6;
  if (activityId === ACTIVITY_BANDS.worldBoss) return 7;
  if (isGatheringActivity(activityId)) {
    const band = Math.floor(activityId / 1000);
    return band === 1 ? 2 : band === 2 ? 3 : band === 3 ? 4 : 5;
  }
  return 1000 + activityId;
}

export function isSameKindOfWork(left: number, right: number): boolean {
  const kind = kindOfWork(left);
  return kind !== 0 && kind === kindOfWork(right);
}

/** 0 Woodcutting, 1 Mining, 2 Fishing, 3 Herbalism - GatheringNodeDefinition's own numbering. */
export const PROFESSIONS: readonly { id: number; name: string; band: number }[] = [
  { id: 0, name: 'Woodcutting', band: ACTIVITY_BANDS.woodcutting },
  { id: 1, name: 'Mining', band: ACTIVITY_BANDS.mining },
  { id: 2, name: 'Fishing', band: ACTIVITY_BANDS.fishing },
  // Modul: Herbalism came back on 2026-10-30, one herb pair per region for
  // the potions. Picked by hand: it has no tool, the mastery is the speed.
  { id: 3, name: 'Herbalism', band: ACTIVITY_BANDS.herbalism },
];

export function professionName(professionType: number): string {
  return PROFESSIONS.find((p) => p.id === professionType)?.name ?? `Profession ${professionType}`;
}

// ---------------------------------------------------------------------------
// Crafting professions - A DIFFERENT ENUM FROM GATHERING'S
// ---------------------------------------------------------------------------

// Modul: `RecipeDefinition.ProfessionType` and `GatheringNodeDefinition.
// ProfessionType` share a field NAME and nothing else. Gathering runs
// 0 Woodcutting / 1 Mining / 2 Fishing / 3 Herbalism; crafting runs
// 2 Smelting / 3 Equipment / 4 Cooking / 5 Alchemy, and the authority for that
// is CraftingEngine.GrantCraftedOutputAsync, which routes the output by it -
// profession 3 becomes a real EquipmentInstance while the rest are stackables.
//
// The overlap is what makes this dangerous rather than merely untidy: values 2
// and 3 are valid in BOTH enums and mean different things, so reusing the
// gathering names labelled a Copper Bar recipe "Fishing" and an equipment
// recipe "Herbalism". Two enums that look alike is the same trap as two
// sources of truth, and it reads as plausible right up until someone notices.
export const CRAFTING_PROFESSIONS: Record<number, string> = {
  2: 'Smelting',
  3: 'Equipment',
  4: 'Cooking',
  5: 'Alchemy',
};

export function craftingProfessionName(professionType: number): string {
  return CRAFTING_PROFESSIONS[professionType] ?? `Profession ${professionType}`;
}

// ---------------------------------------------------------------------------
// Halt reasons
// ---------------------------------------------------------------------------

// Mirrors ActivityHaltReason. Naming the cause is the entire point of the
// field: every one of these states used to be indistinguishable from "idle by
// choice", which is what made a stopped character impossible to explain.
// Modul: REASON 3 SAID THE OPPOSITE OF WHAT HAPPENS, and the server's own
// comment is where the wrong version came from.
//
// SimulationEngine says, next to where it raises this reason, that "a full
// backpack does not stop the activity - it keeps running and throws every drop
// away". That is not what the code does. ProcessSubTick's first line is
// `if (payload.ActiveActivityId <= 0 || payload.InventorySpaceRemaining <= 0)
// return;`, so a full backpack returns before combat, before gathering, before
// XP - everything stops.
//
// Verified on the wire rather than by reading: with the dev fixture at 20/20,
// ChangeActivity sets ActiveActivityId to 91 and CurrentMonsterId never leaves
// 0, because no tick reaches the spawn.
//
// Telling a player they are "still running, still losing loot" while they earn
// nothing at all is worse than telling them nothing, because it is the one
// message that makes them NOT go and fix it. Whether the server should behave
// the way its comment claims is a gameplay decision; saying what it actually
// does is not.
// ActivityIdBands.CraftingBand. A crafting activity is the band plus the
// recipe's INDEX in ContentRegistry.Recipes - not its result item id, which
// would collide with the gathering bands.
export const CRAFTING_BAND = 5000;
export const CRAFTING_BAND_SIZE = 1000;

export function isCraftingActivity(activityId: number): boolean {
  return activityId >= CRAFTING_BAND && activityId < CRAFTING_BAND + CRAFTING_BAND_SIZE;
}

export function craftingActivityId(recipeIndex: number): number {
  return CRAFTING_BAND + recipeIndex;
}

export const HALT_REASONS: Record<number, string> = {
  0: '',
  1: 'Out of food - nothing left to heal with, and from region 2 a character without rations is hungry: kills pay half XP and gold. Fish the region you fight in.',
  2: 'Died and respawned. Combat activities stop on death; gathering does not.',
  // 3 was "backpack full". The backpack is gone - storage is one unlimited
  // village chest - and the server no longer sets this reason. Kept mapped so
  // an old queued packet cannot render "undefined".
  3: '',
  4: 'No eligible character - the only one may be lent out as an Academy mentor.',
  // Modul: the server returned from the tick silently on a quarantined
  // account, so the screen said "nothing is happening" and had nothing to add.
  5: 'This account is quarantined by the anti-cheat, so nothing will run. Contact support if you believe this is a mistake.',
  // Task 85: an automation rule ("Orders", on the Character screen) acted.
  // Modul: SAY WHAT BRINGS IT BACK. A fresh guest who skipped the tutorial was
  // still fishing six minutes later with no idea why, because this line said
  // what happened and not what comes next. The order goes back by itself now
  // (AutomationRules.FishingStintTicks, half an hour).
  6: 'The larder ran dry, so your order sent this character fishing. The catch goes into the larder, and after half an hour it goes back to the fight by itself.',
  7: 'Died - your order sent this character one monster down the ladder.',
  8: 'Fishing on by order: no fight is safe enough to go back to yet, or the catch would not last five minutes there. Better gear, better food or an easier monster changes that. It looks again every half hour.',
  9: 'Back from fishing, but against an easier monster: the one you chose would kill this character now. It tries your choice again after the next fishing trip.',
};

/**
 * Task 85: the reasons that report an automation rule acting, not a stop.
 * Mirrors the server's `ActivityHaltReason.IsStandingNote`, less OutOfFood.
 * The character is still earning, so these do not buzz or dot the tab.
 */
export function isAutomationNote(reason: number): boolean {
  return reason >= 6 && reason <= 9;
}

/** Sent to the water by the order, not by the player: FishingTrip.svelte says the rest. */
export function isFishingByOrder(reason: number): boolean {
  return reason === 6 || reason === 8;
}

/** The Town Hall level each character slot opens at (slot 1 is always open). */
export const SLOT_UNLOCK_TOWN_HALL: readonly number[] = [0, 3, 5];

export const HALT_REASON_SHORT: Record<number, string> = {
  0: '',
  1: 'Out of food',
  2: 'Died',
  3: '',
  4: 'No character',
  5: 'Quarantined',
  6: 'Order: fishing',
  7: 'Order: stepped down',
  8: 'Order: still fishing',
  9: 'Order: easier fight',
};

// ---------------------------------------------------------------------------
// Age phases
// ---------------------------------------------------------------------------

/** ProcessAgeSlot's thresholds: 36000 / 72000 / 108000 AgeTicks. */
export const AGE_PHASES = ['Child', 'Adult', 'Veteran', 'Elder'];

export function agePhaseName(phase: number): string {
  return AGE_PHASES[phase] ?? `Phase ${phase}`;
}
