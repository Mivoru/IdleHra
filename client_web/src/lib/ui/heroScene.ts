// The hero in the Combat scene (docs/design/COMBAT_HERO_SCENE_PROPOSAL_2026_12.md).
//
// Modul: ONE SOURCE FOR WHAT HAPPENED IN A FIGHT. Both portraits move on the
// combat event feed (stores/combatLog.ts), keyed on the server's sequence
// number. The monster's flinch used to read a drop in the snapshot's health,
// which cannot see a fast fight (one value across 27 snapshots, measured) and
// could disagree with the hero beside it. Two readings of one fight is this
// codebase's dominant bug class, so the health inference is gone.
import { CombatEventFlag, CombatEventKind, type CombatLogLine } from '../stores/combatLog';

export type HeroMotion = 'lunge' | 'flinch' | 'guard' | null;
export type MonsterMotion = 'struck' | 'heavy' | 'lunge' | null;

export interface SceneBeat {
  hero: HeroMotion;
  monster: MonsterMotion;
}

/**
 * One blow, as the two portraits play it. The hero lunges when it swings (a
 * miss is still a swing), flinches when hit, and raises a guard when the hit
 * was blocked. The monster recoils from a hit that landed, further from a
 * critical one, and lunges when it swings - also when it misses. A kill plays
 * through killPulse (the death fade), lifesteal through the health bar.
 */
export function beatFor(kind: number, flags: number): SceneBeat {
  switch (kind) {
    case CombatEventKind.PlayerHit:
      return { hero: 'lunge', monster: (flags & CombatEventFlag.Crit) !== 0 ? 'heavy' : 'struck' };
    case CombatEventKind.PlayerMiss:
      return { hero: 'lunge', monster: null };
    case CombatEventKind.MonsterHit:
      return { hero: (flags & CombatEventFlag.Blocked) !== 0 ? 'guard' : 'flinch', monster: 'lunge' };
    case CombatEventKind.MonsterMiss:
      return { hero: null, monster: 'lunge' };
    default:
      return { hero: null, monster: null };
  }
}

/**
 * At most one motion per portrait per 140 ms, the rate the old flinch had: ten
 * blows a second must not strobe. Each portrait has its own clock, so a hero
 * lunge does not swallow the monster's recoil from the same blow.
 */
export const MIN_BEAT_MS = 140;

export interface BeatGate {
  /** The beat to play now: motions inside their portrait's quiet time are dropped. */
  pass(beat: SceneBeat, nowMs: number): SceneBeat;
}

export function createBeatGate(minMs = MIN_BEAT_MS): BeatGate {
  let heroAt = Number.NEGATIVE_INFINITY;
  let monsterAt = Number.NEGATIVE_INFINITY;
  return {
    pass(beat, nowMs) {
      let hero: HeroMotion = null;
      let monster: MonsterMotion = null;
      if (beat.hero && nowMs - heroAt >= minMs) {
        hero = beat.hero;
        heroAt = nowMs;
      }
      if (beat.monster && nowMs - monsterAt >= minMs) {
        monster = beat.monster;
        monsterAt = nowMs;
      }
      return { hero, monster };
    },
  };
}

/**
 * The newest line the scene has not played yet, or null. The log is newest
 * first, and several lines can arrive between two renders: only the newest is
 * played, because older blows are already in the past and the rate limit
 * would drop them anyway.
 */
export function unplayedLine(lines: readonly CombatLogLine[], lastPlayedId: number): CombatLogLine | null {
  const newest = lines[0];
  return newest && newest.id > lastPlayedId ? newest : null;
}
