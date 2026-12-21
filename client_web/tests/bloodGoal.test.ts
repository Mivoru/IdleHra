import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FamilySummary, TraitDefinition, TraitRarity, TraitSource } from '../src/lib/net/rest';
import {
  bloodCollection,
  bloodGoalFor,
  bloodGoalKey,
  bloodGoals,
  canBeGoal,
  carries,
  carriersOf,
  newTraitRoutes,
  parseBloodGoal,
  sourceLines,
  writeBloodGoal,
} from '../src/lib/ui/bloodGoal';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
  };
}

// A catalogue shaped like the served one (4 common, 4 rare, 3 legendary,
// 3 flaws at bit 16+), with made-up names: the real names live on the server.
const RARITY_OF: [number, TraitRarity][] = [
  [0, 'Common'], [1, 'Common'], [2, 'Common'], [3, 'Common'],
  [4, 'Rare'], [5, 'Rare'], [6, 'Rare'], [7, 'Rare'],
  [8, 'Legendary'], [9, 'Legendary'], [10, 'Legendary'],
  [16, 'Flaw'], [17, 'Flaw'], [18, 'Flaw'],
];
const catalogue: TraitDefinition[] = RARITY_OF.map(([id, rarity]) => ({
  Id: id, Key: `t${id}`, Name: `Trait ${id}`, Description: `effect ${id}`, Rarity: rarity, Effect: 'X', Value: 1,
}));
const sourceOf = (id: number, rarity: TraitRarity): TraitSource => ({
  TraitId: id,
  Parent: true,
  Mutation: rarity !== 'Flaw',
  EpicChild: rarity === 'Rare' || rarity === 'Legendary',
  Newcomer: true,
  NewcomerMinInnLevel: rarity === 'Legendary' ? 6 : 0,
  RelatedPair: rarity === 'Flaw',
});
const sources = RARITY_OF.map(([id, rarity]) => sourceOf(id, rarity));
const summaryOf = (extra: Partial<FamilySummary>): FamilySummary => ({
  Members: 3, DeepestGeneration: 1, UnknownAncestors: 0, Newcomers: 0, ByGeneration: [], ByRace: [], Founders: [], ...extra,
});
const trait = (id: number) => catalogue.find((t) => t.Id === id)!;

describe('blood goal: one goal per account, on this device', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
    bloodGoals.set(new Map());
  });

  it('parses a stored trait id, bit 0 included, and nothing else', () => {
    expect([parseBloodGoal('0'), parseBloodGoal('13'), parseBloodGoal('18')]).toEqual([0, 13, 18]);
    expect([parseBloodGoal(null), parseBloodGoal(''), parseBloodGoal(' '), parseBloodGoal('-1'), parseBloodGoal('2.5'), parseBloodGoal('x'), parseBloodGoal('53')])
      .toEqual([null, null, null, null, null, null, null]);
  });

  it('keeps accounts apart: one account never reads or overwrites another', () => {
    expect(writeBloodGoal('acc-a', trait(4))).toBe(true);
    expect(writeBloodGoal('acc-b', trait(9))).toBe(true);
    expect(bloodGoalFor(get(bloodGoals), 'acc-a')).toBe(4);
    expect(bloodGoalFor(get(bloodGoals), 'acc-b')).toBe(9);
    writeBloodGoal('acc-a', null);
    expect(bloodGoalFor(get(bloodGoals), 'acc-a')).toBeNull();
    expect(bloodGoalFor(get(bloodGoals), 'acc-b')).toBe(9);
    expect(localStorage.getItem(bloodGoalKey('acc-b'))).toBe('9');
  });

  it('survives a reload: a fresh visit reads the stored goal', () => {
    writeBloodGoal('acc-a', trait(0));
    bloodGoals.set(new Map()); // the next visit starts with an empty mirror
    expect(bloodGoalFor(get(bloodGoals), 'acc-a')).toBe(0);
  });

  it('holds one goal: a new pick replaces the old one', () => {
    writeBloodGoal('acc-a', trait(1));
    writeBloodGoal('acc-a', trait(8));
    expect(bloodGoalFor(get(bloodGoals), 'acc-a')).toBe(8);
  });

  it('refuses a flaw and a device with no account', () => {
    expect(canBeGoal(trait(16))).toBe(false);
    expect(canBeGoal(trait(8))).toBe(true);
    expect(writeBloodGoal('acc-a', trait(17))).toBe(false);
    expect(bloodGoalFor(get(bloodGoals), 'acc-a')).toBeNull();
    expect(writeBloodGoal(null, trait(4))).toBe(false);
    expect(bloodGoalFor(get(bloodGoals), null)).toBeNull();
  });

  it('a write is seen at once by every reader', () => {
    const seen: (number | null)[] = [];
    const stop = bloodGoals.subscribe((goals) => seen.push(bloodGoalFor(goals, 'acc-a')));
    writeBloodGoal('acc-a', trait(5));
    writeBloodGoal('acc-a', null);
    stop();
    expect(seen).toEqual([null, 5, null]);
  });
});

describe('blood collection: what the family tree carried', () => {
  it('reads the mask arithmetically, past 32 bits', () => {
    expect(carries(2 ** 16, 16)).toBe(true);
    expect(carries(2 ** 40 + 1, 40)).toBe(true);
    expect(carries(2 ** 40 + 1, 0)).toBe(true);
    expect(carries(2 ** 40, 8)).toBe(false);
    expect(carries(undefined, 0)).toBe(false);
  });

  it('marks all fourteen traits carried or missing, flaws apart from the count', () => {
    const c = bloodCollection(summaryOf({ CarriedTraitMask: 2 ** 0 + 2 ** 5 + 2 ** 9 + 2 ** 16, CarriedEpic: true, TraitSources: sources }), catalogue);
    expect(c.known).toBe(true);
    expect(c.entries).toHaveLength(14);
    expect(c.entries.filter((e) => e.state === 'carried').map((e) => e.trait.Id)).toEqual([0, 5, 9, 16]);
    expect(c.entries.filter((e) => e.state === 'missing')).toHaveLength(10);
    expect(c.carriedCount).toBe(3);
    expect(c.goalable).toBe(11);
    expect(c.epic).toBe('carried');
    expect(c.entries.map((e) => e.trait.Rarity)).toEqual(RARITY_OF.map(([, r]) => r));
    expect(c.entries.every((e) => e.source !== null)).toBe(true);
  });

  it('an empty family tree shows every trait as a silhouette, not as unknown', () => {
    const c = bloodCollection(summaryOf({ Members: 0, CarriedTraitMask: 0, CarriedEpic: false, TraitSources: sources }), catalogue);
    expect(c.entries.every((e) => e.state === 'missing')).toBe(true);
    expect(c.carriedCount).toBe(0);
    expect(c.epic).toBe('missing');
  });

  it('an older server (no new fields) is "not known yet", never "none"', () => {
    const c = bloodCollection(summaryOf({}), catalogue);
    expect(c.known).toBe(false);
    expect(c.entries.every((e) => e.state === 'unknown')).toBe(true);
    expect(c.carriedCount).toBeNull();
    expect(c.epic).toBe('unknown');
    expect(c.entries.every((e) => e.source === null)).toBe(true);
    expect(bloodCollection(undefined, catalogue).known).toBe(false);
  });

  it('a summary with the mask but no sources still knows what is carried', () => {
    const c = bloodCollection(summaryOf({ CarriedTraitMask: 2 ** 4 }), catalogue);
    expect(c.known).toBe(true);
    expect(c.entries.find((e) => e.trait.Id === 4)?.state).toBe('carried');
    expect(c.entries.every((e) => e.source === null)).toBe(true);
    expect(c.epic).toBe('unknown');
  });
});

describe('sources: the server\'s rules, read not rewritten', () => {
  it('names every route without a percentage', () => {
    for (const [id, rarity] of RARITY_OF) {
      for (const line of sourceLines(sourceOf(id, rarity))) expect(line).not.toMatch(/%|\d+\s*percent/i);
    }
  });

  it('a legendary newcomer names the Inn level the server sends', () => {
    expect(sourceLines(sourceOf(8, 'Legendary'))).toContain('A newcomer at the Inn can bring it, from Inn level 6+.');
    expect(sourceLines({ ...sourceOf(8, 'Legendary'), NewcomerMinInnLevel: 9 })).toContain('A newcomer at the Inn can bring it, from Inn level 9+.');
    expect(sourceLines(sourceOf(0, 'Common'))).toContain('A newcomer at the Inn can bring it.');
  });

  it('epic children only where the server says, flaws from related pairs', () => {
    expect(sourceLines(sourceOf(0, 'Common')).some((l) => /epic/.test(l))).toBe(false);
    expect(sourceLines(sourceOf(4, 'Rare')).some((l) => /epic/.test(l))).toBe(true);
    expect(sourceLines(sourceOf(16, 'Flaw'))).toContain('A child of a related pair can be born with it.');
    expect(sourceLines(sourceOf(16, 'Flaw')).some((l) => /mutation/.test(l))).toBe(false);
    expect(sourceLines(null)).toEqual([]);
  });

  it('routes for a trait neither parent carries', () => {
    expect(newTraitRoutes(sourceOf(0, 'Common'))).toEqual(['a mutation']);
    expect(newTraitRoutes(sourceOf(8, 'Legendary'))).toEqual(['a mutation', 'an epic child']);
    expect(newTraitRoutes(sourceOf(16, 'Flaw'))).toEqual([]);
    expect(newTraitRoutes(null)).toEqual([]);
  });

  // Modul: the client keeps no copy of BreedingTraits. No Inn level, weight or
  // pass rate may be written into the blood goal code.
  it('keeps no breeding constant in the client', () => {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'ui', 'bloodGoal.ts'), 'utf8')
      .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(src).not.toMatch(/Inn level 6|\b(50|90|70|25|80|20|60|32|15)\b/);
  });
});

describe('carriers: who in a list carries the goal', () => {
  const people = [{ Name: 'A', TraitMask: 2 ** 4 }, { Name: 'B', TraitMask: 0 }, { Name: 'C', TraitMask: 2 ** 4 + 2 ** 16 }];
  it('marks exactly the carriers, and nobody without a goal', () => {
    expect(carriersOf(people, 4).map((p) => p.Name)).toEqual(['A', 'C']);
    expect(carriersOf(people, 16).map((p) => p.Name)).toEqual(['C']);
    expect(carriersOf(people, null)).toEqual([]);
  });
});
