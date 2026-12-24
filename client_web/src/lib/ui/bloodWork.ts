// Modul: WHAT A CHILD IS FOR (2026-12-24). Breeding ranked partners by the
// aptitude total only, and a birth showed four numbers and no answer to "is
// this child any use to me?". The player now says what the next child is for,
// and the birth and the Hall compare people at real work.
//
// Nothing is valued here. Score and Line are the server's (BloodWorth), built
// from the rules the tick applies; this file only finds who has the most.
import type { HallMember, WorkWorth } from '../net/rest';
import { aptitudeTotal } from './hallSections';

export type Work = 'fight' | 'gather';
export type Purpose = 'blood' | Work | 'trait';

export const WORKS: readonly { work: Work; who: string; of: (m: HallMember) => WorkWorth | null | undefined }[] = [
  { work: 'fight', who: 'fighter', of: (m) => m.Fight },
  { work: 'gather', who: 'gatherer', of: (m) => m.Gather },
];

export const PREF_BREEDING_PURPOSE = 'folkidle.breeding.purpose';

/** The remembered purpose; a trait needs a blood goal, or it falls back to the line in general. */
export function purposeFrom(stored: string | null, goalTraitId: number | null): Purpose {
  if (stored === 'fight' || stored === 'gather') return stored;
  return stored === 'trait' && goalTraitId !== null ? 'trait' : 'blood';
}

/** AGE_PHASES in ui/slots.ts: 0 is Child. */
const CHILD = 0;

const scoreOf = (m: HallMember, work: Work) => WORKS.find((w) => w.work === work)!.of(m)?.Score ?? null;

/** The grown member whose blood gives the most in this work. On a tie, whoever already plays, then the stronger blood. */
export function bestAt(members: readonly HallMember[], work: Work, except = ''): HallMember | null {
  const able = members.filter((m) => m.AgePhase > CHILD && m.CharacterId !== except && scoreOf(m, work) !== null);
  if (able.length === 0) return null;
  const inPlay = (m: HallMember) => (m.PlayableSlot >= 0 ? 1 : 0);
  return able.reduce((a, b) => {
    const more = scoreOf(b, work)! - scoreOf(a, work)!;
    return (more || inPlay(b) - inPlay(a) || aptitudeTotal(b) - aptitudeTotal(a)) > 0 ? b : a;
  });
}

/** Where to find somebody, in a few words. */
export function whereIs(m: HallMember, playableSlots: number): string {
  if (m.IsAway) return 'on an expedition';
  return m.PlayableSlot >= 0 && m.PlayableSlot < playableSlots ? `in slot ${m.PlayableSlot + 1}` : 'on the bench';
}

export interface WorkVerdict {
  work: Work;
  who: string;
  /** What the person's own blood gives. */
  line: string;
  /** The best of everybody else, or null when there is nobody grown. */
  rival: HallMember | null;
  rivalLine: string;
  /** Strictly more than everybody else. */
  best: boolean;
  /** Exactly as much as the rival. */
  equal: boolean;
}

/** One person against the rest of the family, work by work. Empty on a server that sends no worth. */
export function workVerdicts(person: HallMember, members: readonly HallMember[]): WorkVerdict[] {
  return WORKS.flatMap(({ work, who, of }) => {
    const own = of(person);
    if (!own) return [];
    const rival = bestAt(members, work, person.CharacterId);
    const theirs = rival ? of(rival)! : null;
    return [{ work, who, line: own.Line, rival, rivalLine: theirs?.Line ?? '', best: theirs === null || own.Score > theirs.Score, equal: own.Score === theirs?.Score }];
  });
}
