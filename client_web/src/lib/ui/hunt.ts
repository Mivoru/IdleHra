// Modul: HUNT THIS PIECE (2026-12-18). The set planner named the monsters
// that drop a missing piece as plain text, so going to fight one meant
// remembering the name, opening Combat, unfolding the right region and
// finding the card among twenty-five. A name is a button now: it opens Combat
// on that monster's card, with its drop table open, and STARTS NOTHING - the
// player still presses Fight. That is the difference from the death card's
// refight, which sends the fight command at once: a planner is for looking,
// and a tap there must not pull a character off whatever it was doing.
//
// It rides the existing cross-screen request (requestScreen's payload, the
// same road the Forge and Gathering focus links use) rather than a store of
// its own. Combat decides where the monster is from the content registry's
// own region lists - never from arithmetic on the id - because a set's
// sources can name a monster the Combat map does not list at all.
import { requestScreen, type ScreenRequest } from '../stores/navigation';
import { locationName } from './locations';

/** Where a monster stands on the Combat map, for one account. */
export type HuntPlace =
  /** In a region the account has opened: the card can be shown and fought. */
  | { kind: 'open'; region: number }
  /** In the next region: Combat lists it, but Fight is disabled. */
  | { kind: 'locked'; region: number }
  /** In a region further on: Combat does not list it at all. */
  | { kind: 'unlisted'; region: number }
  /** Not on the Combat map (an unknown id, or a monster of no region). */
  | { kind: 'unknown' };

export function huntPlace(
  regions: readonly (readonly { Id: number }[])[],
  monsterId: number,
  unlockedRegion: number,
): HuntPlace {
  if (!Number.isInteger(monsterId) || monsterId <= 0) return { kind: 'unknown' };
  const index = regions.findIndex((region) => region.some((m) => m.Id === monsterId));
  if (index < 0) return { kind: 'unknown' };
  const region = index + 1;
  if (region <= unlockedRegion) return { kind: 'open', region };
  if (region === unlockedRegion + 1) return { kind: 'locked', region };
  return { kind: 'unlisted', region };
}

/**
 * What Combat says when it cannot simply show the card, or null when it can.
 * `name` is the monster's name as the planner showed it.
 */
export function huntNotice(place: HuntPlace, name: string, unlockedRegion: number): string | null {
  switch (place.kind) {
    case 'open':
      return null;
    case 'locked':
      return `${name} lives in ${locationName(place.region)}, which opens when the ${locationName(place.region - 1)} boss falls.`;
    case 'unlisted':
      return `${name} lives in ${locationName(place.region)}, still locked. Beat the ${locationName(unlockedRegion)} boss first.`;
    case 'unknown':
      return `${name} is not on the Combat map.`;
  }
}

/** Open Combat on one monster, remembering which planner set sent the player. */
export function huntMonster(monsterId: number, fromSetId: number): void {
  requestScreen('combat', { focusMonsterId: monsterId, returnToSet: fromSetId });
}

export interface HuntRequest {
  monsterId: number;
  returnToSet: number;
}

// The screen request store keeps its last value, and Combat mounts afresh on
// every visit, so a request must be taken once: without this a player who
// hunted once and came back to Combat an hour later would be scrolled to the
// same card again. Module state, because the component does not outlive a visit.
let takenNonce = 0;

/** The hunt in `request`, the first time this request is seen; otherwise null. */
export function takeHuntRequest(request: ScreenRequest | null): HuntRequest | null {
  if (!request || request.screen !== 'combat' || !request.focusMonsterId) return null;
  if (request.nonce === takenNonce) return null;
  takenNonce = request.nonce;
  return { monsterId: request.focusMonsterId, returnToSet: request.returnToSet ?? 0 };
}

// Modul: RECOMMENDED HUNT (2026-12-19). The goal badge says how far a set is;
// this picks the ONE monster to hunt next for it, so the player does not have
// to weigh five names in the planner. It decides nothing about drops: it
// reads the planner's own plan (which pieces nobody owns - no second
// ownership rule here) and the set catalogue's MonsterIds, and counts.
//
// Measured on the live catalogue (2026-12-19): every set is dropped by the
// five monsters of one region, each drops 2 or 3 of its 5 pieces, and over
// all 310 combinations of missing pieces the highest count is NEVER held by
// one monster alone. So the tie-break always decides, and the badge must say
// so rather than present the pick as "the best". The order, as the owner set
// it: most distinct missing pieces, then the earliest card on the Combat map
// (region, then position - inside a region the cards climb in MaxHp, so this
// is the easiest kill that does the job), then the lower id. Nothing here
// claims odds or speed: the drop chance is not part of the rule.

/** The parts of a planned piece the pick reads (setPlanner.PlannedPiece). */
export interface HuntablePiece {
  state: string;
  piece: { BaseItemId: string; MonsterIds: readonly number[] };
}

export interface HuntPick {
  monsterId: number;
  /** The distinct missing pieces (base ids) this monster drops, in plan order. */
  pieces: string[];
  /** Distinct pieces nobody owns, whether or not a monster drops them. */
  toFind: number;
  place: Exclude<HuntPlace, { kind: 'unknown' }>;
  /** How many monsters on the map drop as many missing pieces (the pick included). */
  tiedCount: number;
}

/**
 * The goal's missing pieces, and for each monster the distinct missing
 * pieces it drops (base ids, plan order). The one reading of "which monster
 * helps this goal": Recommended Hunt picks from it and Combat's goal labels
 * show it, so the two can never disagree about a card.
 */
export function missingDrops(pieces: readonly HuntablePiece[]): { toFind: number; drops: Map<number, string[]> } {
  const missing: HuntablePiece['piece'][] = [];
  const seen = new Set<string>();
  for (const p of pieces) {
    if (p.state !== 'missing' || seen.has(p.piece.BaseItemId)) continue;
    seen.add(p.piece.BaseItemId);
    missing.push(p.piece);
  }
  const drops = new Map<number, string[]>();
  for (const piece of missing) {
    for (const id of new Set(piece.MonsterIds)) {
      const list = drops.get(id) ?? [];
      list.push(piece.BaseItemId);
      drops.set(id, list);
    }
  }
  return { toFind: missing.length, drops };
}

/**
 * The one monster to hunt for a goal's missing pieces, or null when nothing
 * is to be found by hunting (complete, owned, or no listed monster drops it).
 * Monsters off the Combat map are left out: the badge could not open them.
 */
export function recommendHunt(
  pieces: readonly HuntablePiece[],
  regions: readonly (readonly { Id: number }[])[],
  unlockedRegion: number,
): HuntPick | null {
  const { toFind, drops } = missingDrops(pieces);
  if (toFind === 0) return null;

  const candidates: { id: number; pieces: string[]; place: HuntPick['place']; order: number }[] = [];
  for (const [id, list] of drops) {
    const place = huntPlace(regions, id, unlockedRegion);
    if (place.kind === 'unknown') continue;
    const order = place.region * 1000 + regions[place.region - 1].findIndex((m) => m.Id === id);
    candidates.push({ id, pieces: list, place, order });
  }
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.pieces.length - a.pieces.length || a.order - b.order || a.id - b.id);
  const best = candidates[0];
  return {
    monsterId: best.id,
    pieces: best.pieces,
    toFind,
    place: best.place,
    tiedCount: candidates.filter((c) => c.pieces.length === best.pieces.length).length,
  };
}

/** "can drop 2 of 3 missing pieces" - counts only, never a chance or a speed. */
export function huntReason(pick: HuntPick): string {
  const n = pick.pieces.length;
  if (n === pick.toFind) return n === 1 ? 'can drop the missing piece' : `can drop all ${n} missing pieces`;
  return `can drop ${n} of ${pick.toFind} missing pieces`;
}

/** Why this one among equals, or null when it is the only monster with that count. */
export function huntTieNote(pick: HuntPick): string | null {
  return pick.tiedCount > 1 ? `First on the Combat map of ${pick.tiedCount} that drop as many` : null;
}

// Modul: GOAL DROP LABELS (2026-12-19). Combat marks each card whose monster
// drops a piece of the person's goal set that nobody owns, by name. A card is
// narrow on a phone and a monster drops up to three of a set's pieces, so the
// label names at most two and counts the rest ("+1") - the full list is in
// the card's accessible name and in its drop table.
export const GOAL_LABEL_NAMES = 2;

/** The names a card's goal label shows, and how many more it only counts. */
export function goalDropLabel(baseIds: readonly string[], name: (baseId: string) => string): { names: string[]; more: number } {
  return { names: baseIds.slice(0, GOAL_LABEL_NAMES).map(name), more: Math.max(0, baseIds.length - GOAL_LABEL_NAMES) };
}
