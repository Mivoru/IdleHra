import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import {
  celebratePiece,
  clearMoments,
  dismissMoment,
  enqueue,
  LEVEL_CHEER_GAP_MS,
  LevelCheer,
  nextMoment,
  pushMoment,
  type Moment,
  type QueuedMoment,
} from '../src/lib/stores/moments';
import { mergeDeeds, type AchievementToast } from '../src/lib/stores/achievementToasts';

const boss: Moment = { kind: 'boss', monsterId: 95, durationSeconds: 60, gold: 1, xp: 1 };
const set: Moment = { kind: 'set', family: 'Doom', setId: 5, characterSlot: 1 };
const piece = (tier: number): Moment => ({ kind: 'piece', baseItemId: 'doom_edge', tier });
const line = (...moments: Moment[]) =>
  moments.reduce<QueuedMoment[]>((q, moment, i) => enqueue(q, { id: i + 1, moment }), []).map((q) => q.moment);

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v) });
  clearMoments();
});

describe('the queue of moments', () => {
  it('shows one at a time, in order', () => {
    pushMoment(set);
    pushMoment(piece(8));
    expect(get(nextMoment)?.moment.kind).toBe('set');
    dismissMoment(get(nextMoment)?.id);
    expect(get(nextMoment)?.moment.kind).toBe('piece');
    dismissMoment();
    expect(get(nextMoment)).toBeNull();
  });

  it('lets a boss win pass what waits, never what is showing', () => {
    expect(line(set, piece(8), boss).map((m) => m.kind)).toEqual(['set', 'boss', 'piece']);
  });

  it('never makes a level wait', () => {
    expect(line(set, { kind: 'level', level: 20 })).toEqual([set]);
    expect(line({ kind: 'level', level: 20 })).toHaveLength(1);
  });

  it('keeps only the best of the pieces that wait', () => {
    expect(line(set, piece(8), piece(10), piece(9))).toEqual([set, piece(10)]);
  });
});

describe('levels are kept light', () => {
  it('takes the first packet as what was already so', () => {
    expect(new LevelCheer().observe(1, 40, 0)).toEqual({ cheer: false, milestone: null });
  });

  it('cheers a run of early levels once', () => {
    const watch = new LevelCheer();
    watch.observe(1, 1, 0);
    expect(watch.observe(1, 2, 1000).cheer).toBe(true);
    expect(watch.observe(1, 3, 4000).cheer).toBe(false);
    expect(watch.observe(1, 4, 1000 + LEVEL_CHEER_GAP_MS).cheer).toBe(true);
  });

  it('says each tenth level once, also across a rebirth and a new session', () => {
    const watch = new LevelCheer();
    watch.observe(1, 9, 0);
    expect(watch.observe(1, 11, 0).milestone).toBe(10);
    watch.observe(1, 1, 0);
    expect(watch.observe(1, 10, 0).milestone).toBeNull();
    const later = new LevelCheer();
    later.observe(1, 9, 0);
    expect(later.observe(1, 10, 0).milestone).toBeNull();
    expect(later.observe(1, 20, 0).milestone).toBe(20);
  });
});

describe('a piece worth a card', () => {
  it('is rarer than everything owned, and said once per rarity', () => {
    expect(celebratePiece(1, 'a', 6, 3)).toBe(false);
    expect(celebratePiece(1, 'a', 8, 8)).toBe(false);
    expect(celebratePiece(1, 'a', 8, 7)).toBe(true);
    // Sold and made again.
    expect(celebratePiece(1, 'a', 8, 7)).toBe(false);
    expect(celebratePiece(2, 'a', 8, 7)).toBe(true);
  });
});

describe('several deeds at once', () => {
  const card = (title: string) => ({ id: 1, achievementId: 1, title, tier: 1, tierLabel: 'I', reward: '' }) as AchievementToast;
  it('become one card that names them', () => {
    expect(mergeDeeds([card('A'), card('B')])).toHaveLength(2);
    const [one, ...rest] = mergeDeeds([card('A'), card('B'), card('C')]);
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ title: '3 deeds', reward: 'A, B, C' });
  });
});
