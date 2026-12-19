import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { goalDropLabel, missingDrops, recommendHunt, GOAL_LABEL_NAMES } from '../src/lib/ui/hunt';
import { goalFor, goalPlan, setGoals, writeGoal } from '../src/lib/ui/setGoal';
import type { PlannerItem } from '../src/lib/ui/setPlanner';
import type { SetSources } from '../src/lib/ui/setSources';

// Goal drop labels (Combat): which cards name which goal pieces. One set of
// five pieces dropped by one region's five monsters, as the live catalogue is:
// 101 drops three pieces, 102 two, 103 one, 104 none of this set.
const LINEN: SetSources = {
  SetId: 1,
  Family: 'linen',
  Region: 1,
  Offensive: false,
  TierPieces: [2, 4, 5],
  Pieces: [
    { BaseItemId: 'eq_linen_hat', Slot: 0, MonsterIds: [101, 102] },
    { BaseItemId: 'eq_linen_shirt', Slot: 1, MonsterIds: [101] },
    { BaseItemId: 'eq_linen_pants', Slot: 2, MonsterIds: [101, 105] },
    { BaseItemId: 'eq_linen_gloves', Slot: 3, MonsterIds: [102, 103] },
    { BaseItemId: 'eq_linen_sandals', Slot: 4, MonsterIds: [105] },
  ],
};
const OTHER: SetSources = { ...LINEN, SetId: 2, Family: 'wool', Pieces: LINEN.Pieces.map((p) => ({ ...p, BaseItemId: p.BaseItemId.replace('linen', 'wool'), MonsterIds: [104] })) };
const SOURCES = [LINEN, OTHER];
const regions = [[101, 102, 103, 104, 105].map((Id) => ({ Id }))];
const name = (id: string) => id.replace('eq_', '');

let nextId = 1;
function item(base: string, wornBy = -1, slot = -1): PlannerItem {
  return { Id: nextId++, BaseItemId: base, QualityTier: 1, EquippedByCharacterSlot: wornBy, EquippedInSlotIndex: slot };
}

/** The labels Combat draws for person `slot` (0-based) with goal `setId`. */
function labels(setId: number | null, equipment: PlannerItem[] | undefined, slot = 0) {
  const plan = goalPlan(setId, SOURCES, equipment, slot);
  return plan ? missingDrops(plan.pieces).drops : new Map<number, string[]>();
}

describe('goal drop labels', () => {
  it('no goal: no card is labelled', () => {
    expect(labels(null, []).size).toBe(0);
  });

  it('no inventory answer yet, or a set the catalogue does not know: nothing rather than a guess', () => {
    expect(labels(1, undefined).size).toBe(0);
    expect(labels(77, []).size).toBe(0);
    expect(goalPlan(1, undefined, [], 0)).toBeNull();
  });

  it('a goal with nothing owned labels every monster that drops a piece, with its pieces', () => {
    const drops = labels(1, []);
    expect(drops.get(101)).toEqual(['eq_linen_hat', 'eq_linen_shirt', 'eq_linen_pants']);
    expect(drops.get(102)).toEqual(['eq_linen_hat', 'eq_linen_gloves']);
    expect(drops.get(103)).toEqual(['eq_linen_gloves']);
    expect(drops.get(105)).toEqual(['eq_linen_pants', 'eq_linen_sandals']);
  });

  it('a monster that drops nothing of the goal set has no label', () => {
    expect(labels(1, []).has(104)).toBe(false);
  });

  it('a monster dropping one missing piece is named with that piece only', () => {
    expect(goalDropLabel(labels(1, []).get(103)!, name)).toEqual({ names: ['linen_gloves'], more: 0 });
  });

  it('a monster dropping more than two names two and counts the rest', () => {
    expect(GOAL_LABEL_NAMES).toBe(2);
    expect(goalDropLabel(labels(1, []).get(101)!, name)).toEqual({ names: ['linen_hat', 'linen_shirt'], more: 1 });
    expect(goalDropLabel(labels(1, []).get(102)!, name)).toEqual({ names: ['linen_hat', 'linen_gloves'], more: 0 });
  });

  it('a piece in the bag is owned: its label goes, other pieces keep theirs', () => {
    const drops = labels(1, [item('eq_linen_gloves')]);
    expect(drops.has(103)).toBe(false);
    expect(drops.get(102)).toEqual(['eq_linen_hat']);
  });

  it('a piece worn by another person is owned too', () => {
    const drops = labels(1, [item('eq_linen_sandals', 2, 4)]);
    expect(drops.get(105)).toEqual(['eq_linen_pants']);
  });

  it('a complete set labels nothing', () => {
    const all = LINEN.Pieces.map((p) => item(p.BaseItemId, 0, p.Slot));
    expect(labels(1, all).size).toBe(0);
  });

  it('a piece that drops (the inventory refetched) removes it at once', () => {
    const before = labels(1, []);
    const after = labels(1, [item('eq_linen_shirt')]);
    expect(before.get(101)).toContain('eq_linen_shirt');
    expect(after.get(101)).toEqual(['eq_linen_hat', 'eq_linen_pants']);
  });

  it('a change of goal re-labels for the new set', () => {
    expect([...labels(2, []).keys()]).toEqual([104]);
  });

  it('each person has their own goal, and a switch re-reads it', () => {
    writeGoal('person-a', 1);
    writeGoal('person-b', 2);
    const goals = get(setGoals);
    expect([...labels(goalFor(goals, 'person-a'), [], 0).keys()].sort()).toEqual([101, 102, 103, 105]);
    expect([...labels(goalFor(goals, 'person-b'), [], 1).keys()]).toEqual([104]);
  });

  it('the person matters: a piece one person wears is missing for nobody, but plans differ by who wears it', () => {
    // Slot 0 wears the hat. For slot 0 it is worn; for slot 1 it is elsewhere. Neither hunts it.
    const eq = [item('eq_linen_hat', 0, 0)];
    expect(labels(1, eq, 0).get(102)).toEqual(['eq_linen_gloves']);
    expect(labels(1, eq, 1).get(102)).toEqual(['eq_linen_gloves']);
  });

  it('agrees with Recommended Hunt: the pick is a labelled card with the most pieces', () => {
    const plan = goalPlan(1, SOURCES, [], 0)!;
    const pick = recommendHunt(plan.pieces, regions, 1)!;
    const drops = missingDrops(plan.pieces).drops;
    expect(drops.get(pick.monsterId)).toEqual(pick.pieces);
    expect(Math.max(...[...drops.values()].map((l) => l.length))).toBe(pick.pieces.length);
  });
});
