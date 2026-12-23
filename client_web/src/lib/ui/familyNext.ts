// Modul: THE FAMILY'S NEXT STEP (2026-12-23). Breeding, the Hall and
// Expeditions each answered "what can I do" only for a player who already had
// a full bench: Breeding lit "1 Marry" with no Breeding Grounds built, with
// every adult resting and with a stronger child already grown, and Expeditions
// told a family of two to "bench someone in the Hall", which swaps two people
// and so benches nobody. The decisions live here, pure, over the server's own
// answers; no odds, prices or times are computed.
import type { BreedingCandidate, ExpeditionBoard, HallMember } from '../net/rest';
import { restingMinutesLeft } from './breedingPicker';
import { aptitudeTotal } from './hallSections';
import { raceName } from './races';

/** CharacterSlotEngine.MaxCharacterSlots (serverMirrors.test.ts). */
export const ROSTER_SLOTS = 3;

/** How much stronger somebody has to be before the screens suggest playing them. */
export const BENCH_NUDGE_GAP = 8;

/** AGE_PHASES in ui/slots.ts: 0 is Child. */
const CHILD = 0;

export function memberName(m: { Name: string; RaceId: number; IsFemale: boolean }): string {
  return m.Name || `${raceName(m.RaceId)} ${m.IsFemale ? 'woman' : 'man'}`;
}

/**
 * The strongest grown member, when they clearly beat whoever stands in slot 1;
 * null otherwise. Nobody away on an expedition: the server refuses to field
 * them until they are back.
 */
export function betterThanPlayed(members: readonly HallMember[]): { best: HallMember; playing: HallMember } | null {
  const playing = members.find((m) => m.PlayableSlot === 0);
  const grown = members.filter((m) => m.AgePhase > CHILD && !m.IsAway);
  if (!playing || grown.length === 0) return null;
  const best = grown.reduce((a, b) => (aptitudeTotal(b) > aptitudeTotal(a) ? b : a));
  if (best.CharacterId === playing.CharacterId) return null;
  return aptitudeTotal(best) - aptitudeTotal(playing) >= BENCH_NUDGE_GAP ? { best, playing } : null;
}

/** The open slots a member could be moved into: every unlocked one but their own. */
export function slotsToMoveTo(m: Pick<HallMember, 'PlayableSlot'>, playableSlots: number): number[] {
  return Array.from({ length: Math.max(0, playableSlots) }, (_, slot) => slot).filter((slot) => slot !== m.PlayableSlot);
}

export type FamilyStep =
  /** No Breeding Grounds: nothing on the Breeding screen can be pressed. */
  | { kind: 'build' }
  /** Somebody grown beats slot 1. */
  | { kind: 'field'; best: HallMember; playing: HallMember }
  /** Every adult is resting or away; who is free first, and in how many minutes. */
  | { kind: 'rest'; name: string; minutes: number }
  | { kind: 'marry' };

export function familyStep(
  breedingLevel: number,
  members: readonly HallMember[],
  roster: readonly BreedingCandidate[],
  nowSeconds: number,
): FamilyStep {
  const better = betterThanPlayed(members);
  if (better) return { kind: 'field', ...better };
  if (breedingLevel <= 0) return { kind: 'build' };

  const waits = roster
    .filter((c) => c.AgePhase > CHILD)
    .map((c) => ({
      name: memberName({ Name: c.Name, RaceId: c.LocusRaceDominant, IsFemale: c.IsFemale }),
      minutes: restingMinutesLeft(c.BreedingCooldownEndEpoch, nowSeconds),
    }))
    .sort((a, b) => a.minutes - b.minutes);
  return waits.length > 0 && waits[0].minutes > 0 ? { kind: 'rest', ...waits[0] } : { kind: 'marry' };
}

/** Whole minutes as a player reads them: "42 min", "3 h", "3 h 5 min". */
export function minutesLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export type NobodyToSend =
  /** A child on the bench will be able to go. */
  | { kind: 'growing'; names: string[] }
  /** The bench is out already. */
  | { kind: 'away' }
  /** Nobody stands outside the roster slots. */
  | { kind: 'no-bench' }
  /** The Hall has not answered, or the one on the bench cannot go for another reason. */
  | { kind: 'unknown' };

/** Why the expedition board offers nobody, for a board with a free slot and no candidates. */
export function nobodyToSend(board: Pick<ExpeditionBoard, 'Active'>, members: readonly HallMember[] | undefined): NobodyToSend {
  if (!members) return { kind: 'unknown' };
  const bench = members.filter((m) => m.PlayableSlot < 0);
  const growing = bench.filter((m) => m.AgePhase === CHILD);
  if (growing.length > 0) return { kind: 'growing', names: growing.map(memberName) };
  if (bench.length === 0) return { kind: 'no-bench' };
  return board.Active.length > 0 && bench.every((m) => m.IsAway) ? { kind: 'away' } : { kind: 'unknown' };
}

/** When the next expedition still on the road returns, or null when none is. */
export function nextReturnEpoch(board: Pick<ExpeditionBoard, 'Active'>, nowSeconds: number): number | null {
  const ahead = board.Active.map((e) => e.ReturnsAtEpoch).filter((at) => at > nowSeconds);
  return ahead.length > 0 ? Math.min(...ahead) : null;
}
