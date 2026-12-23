// The hero in the Combat scene (docs/design/COMBAT_HERO_SCENE_PROPOSAL_2026_12.md).
//
// Modul: ONE SOURCE FOR WHAT HAPPENED IN A FIGHT. Both portraits move on the
// combat event feed (stores/combatLog.ts), keyed on the server's sequence
// number. The monster's flinch used to read a drop in the snapshot's health,
// which cannot see a fast fight (one value across 27 snapshots, measured) and
// could disagree with the hero beside it. Two readings of one fight is this
// codebase's dominant bug class, so the health inference is gone.
import { CombatEventFlag, CombatEventKind, type CombatLogLine } from '../stores/combatLog';
import { bossRegionOf } from './victories';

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
 * critical one, and lunges when it swings - also when it misses. A bleed tick
 * and a thorns reflection are PlayerHit too, but no weapon moved, so the hero
 * stands still. A kill is SceneNews.killed, lifesteal is the health bar.
 */
export function beatFor(kind: number, flags: number): SceneBeat {
  switch (kind) {
    case CombatEventKind.PlayerHit:
      if ((flags & CombatEventFlag.Bleed) !== 0) return { hero: null, monster: null };
      if ((flags & CombatEventFlag.Thorns) !== 0) return { hero: null, monster: 'struck' };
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

/**
 * The white flash is slower than the recoil it goes with: a large area that
 * flashes more than three times a second is a seizure risk (WCAG 2.3.1).
 */
export const MIN_FLASH_MS = 400;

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

export interface SceneNews extends SceneBeat {
  /** The newest kill among the new lines. */
  killed: CombatLogLine | null;
  /** Pass it back as `lastPlayedId`. */
  playedId: number;
}

const MONSTER_WEIGHT = { lunge: 1, struck: 2, heavy: 3 } as const;

/**
 * Everything the feed said since the scene last looked, folded into one beat.
 *
 * Modul: THE NEWEST LINE ALONE LOST THE BLOW THAT KILLED. A hit, its lifesteal
 * and the kill can arrive together, and the newest of them moves nobody - so
 * the better the character, the more often its winning swing was not played.
 * The lines are folded instead: the player's own swing outranks the reply, and
 * the heaviest recoil wins. Nothing is kept for later, so the scene never
 * falls behind the fight. Null when there is nothing new.
 */
export function newsSince(lines: readonly CombatLogLine[], lastPlayedId: number): SceneNews | null {
  if (lines.length === 0 || lines[0].id <= lastPlayedId) return null;
  const news: SceneNews = { hero: null, monster: null, killed: null, playedId: lines[0].id };
  for (const line of lines) {
    if (line.id <= lastPlayedId) break;
    if (line.kind === CombatEventKind.Kill) news.killed ??= line;
    const beat = beatFor(line.kind, line.flags);
    if (beat.hero === 'lunge') news.hero = 'lunge';
    else news.hero ??= beat.hero;
    if (beat.monster && (!news.monster || MONSTER_WEIGHT[beat.monster] > MONSTER_WEIGHT[news.monster])) {
      news.monster = beat.monster;
    }
  }
  return news;
}

export type DeathKind = 'kill' | 'boss';

/**
 * A geared character kills several times a second. One death at a time, with
 * the next monster whole for a moment in between.
 */
export const MIN_DEATH_MS = 600;
/** How long a boss's fall stays special. Farming one must not turn it into noise. */
export const BOSS_FANFARE_MS = 20_000;
/** A boss's ending, which the next ordinary kill may not cut short. */
export const BOSS_DEATH_MS = 1400;

/**
 * Which kills the scene plays, and how loudly. A kill inside another's quiet
 * time is dropped, not queued. A boss gets its own ending, unless one fell a
 * moment ago: then it dies like anything else.
 */
export function createDeathGate(): { pass(monsterId: number, nowMs: number): DeathKind | null } {
  let quietUntil = Number.NEGATIVE_INFINITY;
  let fanfareAt = Number.NEGATIVE_INFINITY;
  return {
    pass(monsterId, nowMs) {
      const boss = bossRegionOf(monsterId) > 0 && nowMs - fanfareAt >= BOSS_FANFARE_MS;
      if (!boss && nowMs < quietUntil) return null;
      if (boss) fanfareAt = nowMs;
      quietUntil = nowMs + (boss ? BOSS_DEATH_MS : MIN_DEATH_MS);
      return boss ? 'boss' : 'kill';
    },
  };
}
