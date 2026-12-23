import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CombatEventFlag, CombatEventKind, type CombatLogLine } from '../src/lib/stores/combatLog';
import { beatFor, createBeatGate, MIN_BEAT_MS, unplayedLine } from '../src/lib/ui/heroScene';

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

describe('which line plays', () => {
  it('only the newest unplayed line, by sequence number', () => {
    const lines = [line(12, CombatEventKind.MonsterHit), line(11, CombatEventKind.PlayerHit)];
    expect(unplayedLine(lines, 10)?.id).toBe(12);
    expect(unplayedLine(lines, 12)).toBeNull();
    expect(unplayedLine([], 0)).toBeNull();
  });
});

describe('the Combat screen', () => {
  const combat = readFileSync(resolve(__dirname, '..', 'src', 'routes', 'Combat.svelte'), 'utf8');

  // Two readings of one fight is this codebase's dominant bug class: the
  // flinch must not come back as a health difference beside the feed.
  it('no longer infers a hit from a drop in the monster health', () => {
    expect(combat).not.toMatch(/lastServerMonsterHp/);
    expect(combat).toContain('unplayedLine(');
  });

  it('turns every hero motion off under reduced motion', () => {
    expect(combat).toMatch(/prefers-reduced-motion: reduce\)[^}]*\{[^}]*\.hero-art/s);
  });
});
