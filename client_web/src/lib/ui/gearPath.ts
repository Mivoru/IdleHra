// Modul: THE WAY FROM A GEAR SLOT TO A BETTER PIECE (2026-12-23). The Market,
// the Workshop's commissions, the monsters' drops and the boss card each knew
// their own part, and none of them could be opened "for this slot": a player
// with a weak helmet set the filters by hand, bought, and then looked for the
// piece in the Chest. A trip is the question carried between those screens -
// which slot, which region's gear, and the boss it is for, if any. It travels
// as the request's tab ("gear:1:2:100"), like every other cross-screen link.
import type { ContentRegistry } from '../net/content';
import { compareCandidate, isUpgrade } from './lootCompare';
import { EQUIPMENT_SLOTS, resolveSlotIndex } from './slots';
import { setSwapNote, type SetSources } from './setSources';
import { FIRST_REGION, LAST_REGION } from './regionLock';

export interface GearTrip {
  /** Equipment slot, 0-10. */
  slot: number;
  /** Whose region's gear, 1-5; 0 for a tool, which belongs to no region's boss. */
  region: number;
  /** The boss this gear is for, 0 when the trip began at the slot itself. */
  bossId: number;
  /** The one piece wanted (a base item id), when a set is missing it. */
  piece?: string;
}

const PREFIX = 'gear:';

export const gearTab = (trip: GearTrip) => `${PREFIX}${trip.slot}:${trip.region}:${trip.bossId}${trip.piece ? `:${trip.piece}` : ''}`;

/** The trip a request carries, or null when the tab is something else. */
export function gearFromTab(tab: string | null): GearTrip | null {
  if (!tab?.startsWith(PREFIX)) return null;
  const [slotText, regionText, bossText, piece, ...rest] = tab.slice(PREFIX.length).split(':');
  const parts = [slotText, regionText, bossText];
  if (rest.length > 0 || parts.some((p) => !/^\d+$/.test(p ?? ''))) return null;
  const [slot, region, bossId] = parts.map(Number);
  if (!EQUIPMENT_SLOTS.some((s) => s.index === slot) || region > LAST_REGION) return null;
  return piece ? { slot, region, bossId, piece } : { slot, region, bossId };
}

/** Slots 0-7 are fought in and have region gear; 8-10 are tools. */
export const isCombatSlot = (slot: number) => slot >= 0 && slot < 8;

/** The gear worth looking for: that of the deepest region the player has opened. */
export function regionToShop(slot: number, highestUnlockedRegion: number): number {
  if (!isCombatSlot(slot)) return 0;
  return Math.min(LAST_REGION, Math.max(FIRST_REGION, Math.floor(highestUnlockedRegion || FIRST_REGION)));
}

export interface OwnedPiece {
  Id: number;
  BaseItemId: string;
  QualityTier: number;
  EquippedByCharacterSlot: number;
  EquippedInSlotIndex: number;
  Affixes?: Record<string, unknown> | null;
}

/** What one character (1-based slot) wears in one equipment slot. */
export function wornIn<T extends OwnedPiece>(equipment: readonly T[], characterSlot: number, slot: number): T | null {
  return equipment.find((e) => e.EquippedByCharacterSlot === characterSlot - 1 && e.EquippedInSlotIndex === slot) ?? null;
}

/**
 * The people a piece is better for, by the measure every other gear line uses
 * (lootCompare: base stats, then rarity; affixes are not weighed).
 */
export function gainers<W extends { slot: number }>(
  registry: ContentRegistry | null,
  piece: { BaseItemId: string; QualityTier: number },
  equipment: readonly OwnedPiece[],
  people: readonly W[],
): W[] {
  const slot = resolveSlotIndex(piece.BaseItemId);
  if (slot < 0 || !registry) return [];
  return people.filter((p) => {
    const versus = compareCandidate(registry, piece, wornIn(equipment, p.slot, slot), slot);
    return versus !== null && isUpgrade(versus);
  });
}

/** What putting a piece on would cost one character in set bonuses, or null when it costs nothing. */
export function setLoss(
  sets: readonly SetSources[],
  equipment: readonly OwnedPiece[],
  characterSlot: number,
  baseItemId: string,
): string | null {
  const slot = resolveSlotIndex(baseItemId);
  if (!isCombatSlot(slot)) return null;
  const wears = equipment.filter((e) => e.EquippedByCharacterSlot === characterSlot - 1).map((e) => e.BaseItemId);
  const note = setSwapNote(sets, wears, wornIn(equipment, characterSlot, slot)?.BaseItemId ?? null, baseItemId);
  return note?.loses ? note.text : null;
}

/** "Anna", "Anna and Bo", "Anna, Bo and Cyr". */
export function nameList(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const affixKey = (affixes: Record<string, unknown> | null | undefined) =>
  Object.entries(affixes ?? {}).map(([k, v]) => `${k}=${v}`).sort().join(',');

/** A purchase sent to the server, and what was owned when it was sent. */
export interface Purchase {
  piece: { BaseItemId: string; QualityTier: number; Affixes?: Record<string, unknown> | null };
  ownedBefore: ReadonlySet<number>;
}

/**
 * The bought piece, once it is in the inventory. A trade gives the piece a new
 * id and the answer to the command does not name it, so it is the one that was
 * not there before and is the listing in every other respect.
 */
export function boughtPiece<T extends OwnedPiece>(equipment: readonly T[], purchase: Purchase | null): T | null {
  if (!purchase) return null;
  const { piece, ownedBefore } = purchase;
  return equipment.find((e) =>
    !ownedBefore.has(e.Id) &&
    e.BaseItemId === piece.BaseItemId &&
    e.QualityTier === piece.QualityTier &&
    affixKey(e.Affixes) === affixKey(piece.Affixes)) ?? null;
}

const weaponKind = (baseItemId: string) => /_(melee|range|magic)_weapon_/.exec(baseItemId)?.[1] ?? null;

/**
 * Which of a region's pieces for a slot to offer first: the one this
 * character's goal set lacks, then the same kind of weapon as the worn one,
 * then the set they already wear most of. Otherwise the first listed - it is
 * only a preselection, and the others stand beside it.
 */
export function suggestPiece<P extends { BaseItemId: string }>(
  pieces: readonly P[],
  slot: number,
  wornBaseIds: readonly string[],
  sets: readonly { SetId: number; Pieces: readonly { BaseItemId: string }[] }[],
  goalSetId: number | null,
): P | null {
  const fits = pieces.filter((p) => resolveSlotIndex(p.BaseItemId) === slot);
  if (fits.length < 2) return fits[0] ?? null;
  const setOf = (p: P) => sets.find((s) => s.Pieces.some((x) => x.BaseItemId === p.BaseItemId));
  const goal = goalSetId === null ? undefined : fits.find((p) => setOf(p)?.SetId === goalSetId);
  if (goal) return goal;
  const wornWeapon = wornBaseIds.find((id) => resolveSlotIndex(id) === slot && weaponKind(id) !== null);
  const sameKind = wornWeapon ? fits.find((p) => weaponKind(p.BaseItemId) === weaponKind(wornWeapon)) : undefined;
  if (sameKind) return sameKind;
  const wornOfSet = (p: P) => setOf(p)?.Pieces.filter((x) => wornBaseIds.includes(x.BaseItemId)).length ?? 0;
  return fits.reduce((best, p) => (wornOfSet(p) > wornOfSet(best) ? p : best));
}

/** The monsters that drop any piece for a slot of one region, in Combat map order. */
export function slotDroppers(
  sources: Readonly<Record<string, readonly number[]>>,
  registry: ContentRegistry | null,
  slot: number,
  region: number,
): number[] {
  if (!registry) return [];
  const ids = new Set<number>();
  for (const [baseId, monsters] of Object.entries(sources)) {
    if (resolveSlotIndex(baseId) !== slot || Number(registry.itemsByBaseId.get(baseId)?.RegionTier ?? 0) !== region) continue;
    for (const id of monsters) ids.add(id);
  }
  return (registry.regions[region - 1] ?? []).map((m) => m.Id).filter((id) => ids.has(id));
}
