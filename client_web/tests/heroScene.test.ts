import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CombatEventFlag, CombatEventKind, type CombatLogLine } from '../src/lib/stores/combatLog';
import {
  beatFor, BOSS_DEATH_MS, BOSS_FANFARE_MS, createBeatGate, createDeathGate, MIN_BEAT_MS, MIN_DEATH_MS, newsSince,
} from '../src/lib/ui/heroScene';
import { arrival } from '../src/lib/ui/sceneMotion';

const line = (id: number, kind: number, flags = 0): CombatLogLine => ({
  id, kind, flags, amount: 1, monsterId: 91, monsterHpAfter: 1, atMs: 0,
});

describe('a blow, as the two portraits play it', () => {
  it('the hero swings at a hit and at a miss; the monster recoils from a hit, further from a critical one', () => {
    expect(beatFor(CombatEventKind.PlayerHit, 0)).toEqual({ hero: 'lunge', monster: 'struck' });
    expect(beatFor(CombatEventKind.PlayerHit, CombatEventFlag.Crit)).toEqual({ hero: 'lunge', monster: 'heavy' });
    expect(beatFor(CombatEventKind.PlayerMiss, 0)).toEqual({ hero: 'lunge', monster: null });
  });

  it('the hero flinches when hit, and guards when the hit was blocked', () => {
    expect(beatFor(CombatEventKind.MonsterHit, 0)).toEqual({ hero: 'flinch', monster: 'lunge' });
    expect(beatFor(CombatEventKind.MonsterHit, CombatEventFlag.Blocked)).toEqual({ hero: 'guard', monster: 'lunge' });
    expect(beatFor(CombatEventKind.MonsterMiss, 0)).toEqual({ hero: null, monster: 'lunge' });
  });

  it('a bleed tick moves nobody, and thorns move only the monster: no weapon was swung', () => {
    expect(beatFor(CombatEventKind.PlayerHit, CombatEventFlag.Bleed)).toEqual({ hero: null, monster: null });
    expect(beatFor(CombatEventKind.PlayerHit, CombatEventFlag.Thorns)).toEqual({ hero: null, monster: 'struck' });
  });

  it('lifesteal and a kill move neither portrait here', () => {
    for (const kind of [CombatEventKind.Lifesteal, CombatEventKind.Kill, 99]) {
      expect(beatFor(kind, 0)).toEqual({ hero: null, monster: null });
    }
  });
});

describe('the rate limit', () => {
  it('drops a second motion of one portrait inside 140 ms, per portrait', () => {
    const gate = createBeatGate();
    expect(gate.pass({ hero: 'lunge', monster: 'struck' }, 1000)).toEqual({ hero: 'lunge', monster: 'struck' });
    expect(gate.pass({ hero: 'flinch', monster: null }, 1000 + MIN_BEAT_MS - 1)).toEqual({ hero: null, monster: null });
    expect(gate.pass({ hero: 'flinch', monster: null }, 1000 + MIN_BEAT_MS)).toEqual({ hero: 'flinch', monster: null });
    // The monster's clock did not move with the hero's.
    expect(gate.pass({ hero: null, monster: 'struck' }, 1000 + MIN_BEAT_MS + 1)).toEqual({ hero: null, monster: 'struck' });
  });

  it('ten blows a second play at most eight motions a portrait', () => {
    const gate = createBeatGate();
    let heroes = 0;
    for (let t = 0; t < 1000; t += 100) if (gate.pass({ hero: 'lunge', monster: null }, t).hero) heroes++;
    expect(heroes).toBeLessThanOrEqual(Math.ceil(1000 / MIN_BEAT_MS));
  });
});

describe('what the feed said since the last look', () => {
  it('folds a hit, its lifesteal and the kill into a swing and a death', () => {
    const lines = [line(13, CombatEventKind.Kill), line(12, CombatEventKind.Lifesteal), line(11, CombatEventKind.PlayerHit, CombatEventFlag.Crit)];
    const news = newsSince(lines, 10)!;
    expect(news).toMatchObject({ hero: 'lunge', monster: 'heavy', playedId: 13 });
    expect(news.killed?.id).toBe(13);
  });

  it("the player's swing outranks a reply in the same tick, whichever came last", () => {
    const hit = CombatEventKind.PlayerHit;
    const reply = CombatEventKind.MonsterHit;
    expect(newsSince([line(12, reply), line(11, hit)], 10)).toMatchObject({ hero: 'lunge', monster: 'struck' });
    expect(newsSince([line(12, hit), line(11, reply)], 10)).toMatchObject({ hero: 'lunge', monster: 'struck' });
    expect(newsSince([line(12, reply)], 11)).toMatchObject({ hero: 'flinch', monster: 'lunge' });
  });

  it('never plays a line twice, and has nothing to say about an empty log', () => {
    const lines = [line(12, CombatEventKind.MonsterHit), line(11, CombatEventKind.Kill)];
    expect(newsSince(lines, 11)!.killed).toBeNull();
    expect(newsSince(lines, 12)).toBeNull();
    expect(newsSince([], -1)).toBeNull();
  });
});

describe('which deaths are played', () => {
  const MOUSE = 91;
  const WOLF = 95;

  it('drops a kill inside the last one, and never plays it later', () => {
    const gate = createDeathGate();
    expect(gate.pass(MOUSE, 0)).toBe('kill');
    expect(gate.pass(MOUSE, MIN_DEATH_MS - 1)).toBeNull();
    expect(gate.pass(MOUSE, MIN_DEATH_MS)).toBe('kill');
  });

  it('a boss gets its own ending at once, and an ordinary kill does not cut it short', () => {
    const gate = createDeathGate();
    gate.pass(MOUSE, 0);
    expect(gate.pass(WOLF, 1)).toBe('boss');
    expect(gate.pass(MOUSE, BOSS_DEATH_MS)).toBeNull();
    expect(gate.pass(MOUSE, 1 + BOSS_DEATH_MS)).toBe('kill');
  });

  it('farming a boss celebrates once in a while, not every time', () => {
    const gate = createDeathGate();
    expect(gate.pass(WOLF, 0)).toBe('boss');
    expect(gate.pass(WOLF, 5000)).toBe('kill');
    expect(gate.pass(WOLF, BOSS_FANFARE_MS)).toBe('boss');
  });
});

describe('the Combat screen', () => {
  const combat = readFileSync(resolve(__dirname, '..', 'src', 'routes', 'Combat.svelte'), 'utf8');

  // Two readings of one fight is this codebase's dominant bug class: the
  // flinch must not come back as a health difference beside the feed.
  it('no longer infers a hit from a drop in the monster health', () => {
    expect(combat).not.toMatch(/lastServerMonsterHp/);
    expect(combat).toContain('newsSince(');
  });

  it('turns every motion off under reduced motion', () => {
    expect(combat).toMatch(/prefers-reduced-motion: reduce\)[^}]*\{[^}]*\.hero-wrap/s);
    const motion = readFileSync(resolve(__dirname, '..', 'src', 'lib', 'ui', 'sceneMotion.ts'), 'utf8');
    expect(motion).toContain('prefersReducedMotion.current ? motion.calm : motion.frames');
    const calm = arrival(200).calm!;
    expect(calm.some((frame) => 'transform' in frame)).toBe(false);
  });

  // A keyed remount per blow is what cost a fast fight its frame rate.
  it('does not rebuild the portraits on every blow', () => {
    expect(combat).not.toMatch(/\{#key (monster|hero)Beat\}/);
  });
});
