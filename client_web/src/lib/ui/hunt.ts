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
