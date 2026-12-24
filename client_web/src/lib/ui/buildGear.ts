// Modul: THE GEAR AND PETS OF A SAVED BUILD, IN WORDS
// (docs/design/BUILD_MANAGER_PROPOSAL.md, step 2).
//
// The server decides what can go on; this file only says it. A saved piece is a
// wish: since it was saved it may have been sold, fused or put on someone else,
// and then it is named and skipped while the rest still goes on.
import type { BuildGear, BuildGearPiece } from '../net/rest';
import { prettifyBaseId } from '../net/content';
import { EQUIPMENT_SLOTS } from './slots';

export interface GearPlan {
  /** What "Use" will put on or call along. */
  puts: string[];
  /** What stays behind, each with its reason. */
  skips: string[];
}

const WHY: Record<string, string> = {
  Gone: 'no longer in your Chest',
  WornBySomeoneElse: 'worn by someone else',
  RegionLocked: 'its region is not open yet',
  NeedsAttribute: 'needs more attribute points',
  VaultLocked: 'locked until you fight in its region again',
  WithSomeoneElse: 'follows someone else',
  SlotLocked: 'its pet slot is not open yet',
};

const pieceName = (p: BuildGearPiece) =>
  p.BaseItemId ? prettifyBaseId(p.BaseItemId) : `The saved ${(EQUIPMENT_SLOTS.find((s) => s.index === p.Slot)?.label ?? 'piece').toLowerCase()}`;

/** Null when the build holds no gear: saved before gear was, or from a template. */
export function gearPlan(gear: BuildGear | null | undefined): GearPlan | null {
  if (!gear) return null;
  const all = [
    ...gear.Pieces.map((p) => ({ name: pieceName(p), state: p.State })),
    ...gear.Pets.map((p) => ({ name: p.Name, state: p.State })),
  ];
  // Nobody stands in the build's place: nothing can go on, so nothing is promised.
  if (!gear.CharacterId) return { puts: [], skips: [] };
  return {
    puts: all.filter((x) => x.state === 'Ready').map((x) => x.name),
    // An unknown state from a newer server is still a piece that stays behind.
    skips: all.filter((x) => !['Ready', 'Worn', 'PutOn', 'Following'].includes(x.state)).map((x) => `${x.name} (${WHY[x.state] ?? 'cannot be worn now'})`),
  };
}

/** Whether "Use" would still put anything on. */
export function gearWaits(gear: BuildGear | null | undefined): boolean {
  return (gearPlan(gear)?.puts.length ?? 0) > 0;
}

/** "3 names and 2 more", for a line that must stay short on a phone. */
export function shortList(names: readonly string[], most = 3): string {
  return names.length <= most ? names.join(', ') : `${names.slice(0, most).join(', ')} and ${names.length - most} more`;
}

export interface GearAnswer {
  Reason: string | null;
  Gear: BuildGear | null;
}

const RETRIES = 4;
const RETRY_MS = 700;

/**
 * Puts the gear on, and answers what stayed behind.
 *
 * Modul: IT ASKS AGAIN WHEN A PIECE "NEEDS ATTRIBUTES". The attributes were
 * placed a moment ago on the tick, and the server judges a piece by the saved
 * row, which follows a tick or two later. Asked at once, a piece the build was
 * made for would be refused for points the player already holds.
 */
export async function putGearOn(
  apply: () => Promise<GearAnswer>,
  promised: readonly string[],
  sleep: (ms: number) => Promise<void>,
): Promise<GearAnswer> {
  let answer = await apply();
  for (let i = 0; i < RETRIES; i++) {
    const late = answer.Gear?.Pieces.some((p) => p.State === 'NeedsAttribute' && promised.includes(pieceName(p)));
    if (!late) break;
    await sleep(RETRY_MS);
    answer = await apply();
  }
  return answer;
}
