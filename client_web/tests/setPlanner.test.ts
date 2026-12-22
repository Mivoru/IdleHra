import { describe, it, expect } from 'vitest';
import { planSet, planAll, defaultSetId, wearableFromBag, stepLine, stepBonusText, familyLabel, goalSummary, goalRest, goalAriaLabel, type PlannerItem } from '../src/lib/ui/setPlanner';
import type { SetSources } from '../src/lib/ui/setSources';

const LINEN: SetSources = {
  SetId: 1,
  Family: 'linen',
  Region: 1,
  Offensive: false,
  TierPieces: [2, 3, 5],
  Pieces: [
    { BaseItemId: 'eq_linen_hood', Slot: 1, MonsterIds: [91] },
    { BaseItemId: 'eq_linen_shroud', Slot: 2, MonsterIds: [92] },
    { BaseItemId: 'eq_linen_mitts', Slot: 3, MonsterIds: [93] },
    { BaseItemId: 'eq_linen_trousers', Slot: 4, MonsterIds: [94, 95] },
    { BaseItemId: 'eq_linen_sandals', Slot: 5, MonsterIds: [] },
  ],
};
const DOOM: SetSources = { ...LINEN, SetId: 9, Family: 'doom', Region: 5, Pieces: LINEN.Pieces.map((p) => ({ ...p, BaseItemId: p.BaseItemId.replace('linen', 'doom') })) };

let nextId = 1;
function item(base: string, tier: number, wornBy = -1, slot = -1): PlannerItem {
  return { Id: nextId++, BaseItemId: base, QualityTier: tier, EquippedByCharacterSlot: wornBy, EquippedInSlotIndex: slot };
}

describe('planSet: every piece of a set, for one character', () => {
  it('tells worn, in the bag, worn by someone else and missing apart', () => {
    const hood = item('eq_linen_hood', 3, 0, 1);
    const shroud = item('eq_linen_shroud', 2);
    const mitts = item('eq_linen_mitts', 4, 1, 3);
    const ironChest = item('eq_iron_chest', 5, 0, 2);
    const plan = planSet(LINEN, [hood, shroud, mitts, ironChest], 0);
    expect(plan.pieces.map((p) => p.state)).toEqual(['worn', 'bag', 'elsewhere', 'missing', 'missing']);
    expect(plan.pieces[0].item).toBe(hood);
    expect(plan.pieces[1].item).toBe(shroud);
    // Wearing the shroud takes the iron chest off.
    expect(plan.pieces[1].replaces).toBe(ironChest);
    expect(plan.pieces[2].ownerSlot).toBe(1);
    expect(plan.pieces[2].replaces).toBeNull();
    expect([plan.worn, plan.bag, plan.elsewhere, plan.missing]).toEqual([1, 1, 1, 2]);
  });

  it('the same pieces read differently for the person who wears them', () => {
    const mitts = item('eq_linen_mitts', 4, 1, 3);
    expect(planSet(LINEN, [mitts], 1).pieces[2].state).toBe('worn');
    expect(planSet(LINEN, [mitts], 0).pieces[2].state).toBe('elsewhere');
  });

  it('a loose copy wins over a worn one, and the best usable copy is the one put on', () => {
    const worn = item('eq_linen_hood', 9, 2, 1);
    const low = item('eq_linen_hood', 2);
    const high = item('eq_linen_hood', 6);
    const lockedHigher = item('eq_linen_hood', 8);
    const plan = planSet(LINEN, [worn, low, high, lockedHigher], 0, (e) => e.Id !== lockedHigher.Id);
    expect(plan.pieces[0].state).toBe('bag');
    expect(plan.pieces[0].item).toBe(high);
    // Only locked copies left: still named, so the screen can say why.
    expect(planSet(LINEN, [lockedHigher], 0, () => false).pieces[0].item).toBe(lockedHigher);
  });

  it('the bonus steps come from the server catalogue', () => {
    const none = planSet(LINEN, [], 0);
    expect(none.nextStep).toBe(2);
    expect(stepLine(none)).toBe('2 more pieces worn for the first bonus (2 of 5).');
    const two = planSet(LINEN, [item('eq_linen_hood', 1, 0, 1), item('eq_linen_shroud', 1, 0, 2)], 0);
    expect([two.stepsReached, two.nextStep]).toEqual([1, 3]);
    expect(stepLine(two)).toBe('1 more piece worn for the next bonus step (3 of 5).');
    const full = planSet(LINEN, LINEN.Pieces.map((p) => item(p.BaseItemId, 1, 0, p.Slot)), 0);
    expect([full.worn, full.stepsReached, full.nextStep]).toEqual([5, 3, null]);
    expect(stepLine(full)).toBe('Full set: every bonus step is active.');
    // What the step pays comes from the server, one entry per step.
    const pay = (ArmourPct: number, top = false) => ({ DamagePct: 0, ArmourPct, Burn: false, Thorns: top, Bulwark: top });
    const priced = { ...LINEN, StepBonuses: [pay(10), pay(18), pay(32, true)] };
    expect(stepLine({ ...two, set: priced })).toBe('1 more piece worn for the next bonus step (3 of 5): +18% armour with Rare pieces, more with better ones.');
    expect(stepBonusText(priced.StepBonuses[2])).toBe('+32% armour, thorns and bulwark');
    expect(stepBonusText({ DamagePct: 26, ArmourPct: 0, Burn: true, Thorns: false, Bulwark: false })).toBe('+26% damage and burn');
    // An older server without the field: no step is invented.
    expect(planSet({ ...LINEN, TierPieces: undefined }, [], 0).nextStep).toBeNull();
  });
});

describe('the planner around the plan', () => {
  it('opens on the set the character is furthest into, else the first', () => {
    expect(defaultSetId(planAll([LINEN, DOOM], [], 0))).toBe(1);
    const doomHood = item('eq_doom_hood', 1, 0, 1);
    expect(defaultSetId(planAll([LINEN, DOOM], [doomHood], 0))).toBe(9);
    // Owned but not worn still counts, the higher region on a tie.
    expect(defaultSetId(planAll([LINEN, DOOM], [item('eq_linen_hood', 1), item('eq_doom_mitts', 1)], 0))).toBe(9);
    expect(defaultSetId([])).toBeNull();
  });

  it('"wear all from the bag" lists only bag pieces the character can wear', () => {
    const shroud = item('eq_linen_shroud', 2);
    const trousers = item('eq_linen_trousers', 2);
    const elsewhere = item('eq_linen_mitts', 2, 1, 3);
    const plan = planSet(LINEN, [shroud, trousers, elsewhere], 0);
    expect(wearableFromBag(plan, () => true)).toEqual([shroud, trousers]);
    expect(wearableFromBag(plan, (e) => e.Id !== trousers.Id)).toEqual([shroud]);
  });

  it('names a family the way the set line does', () => {
    expect(familyLabel('linen')).toBe('Linen');
    expect(familyLabel('')).toBe('');
  });
});

describe('goalSummary: the goal badge on the Character header', () => {
  it('a goal with no piece owned: nothing worn, everything to find', () => {
    const s = goalSummary(planSet(DOOM, [], 0));
    expect(s).toEqual({ name: 'Doom', worn: 0, total: 5, owned: 0, toFind: 5, complete: false });
    expect(goalRest(s)).toBe('5 to find');
  });

  it('a set partly worn: worn, owned (bag or someone else) and to find add up to the set', () => {
    const plan = planSet(LINEN, [
      item('eq_linen_hood', 3, 0, 1),
      item('eq_linen_shroud', 2, 0, 2),
      item('eq_linen_mitts', 4),
      item('eq_linen_trousers', 1, 2, 4),
    ], 0);
    const s = goalSummary(plan);
    expect([s.worn, s.owned, s.toFind]).toEqual([2, 2, 1]);
    expect(s.worn + s.owned + s.toFind).toBe(s.total);
    expect(goalRest(s)).toBe('2 owned · 1 to find');
    expect(goalAriaLabel(s)).toBe('Set goal Linen: 2 of 5 pieces worn, 2 owned but not worn, 1 still to find. Open it in the set planner.');
  });

  it('every piece owned but not all worn: no "to find" part', () => {
    const plan = planSet(LINEN, LINEN.Pieces.map((p, i) => item(p.BaseItemId, 2, i < 3 ? 0 : -1, p.Slot)), 0);
    expect(goalRest(goalSummary(plan))).toBe('2 owned');
  });

  it('the full set worn reads complete', () => {
    const plan = planSet(LINEN, LINEN.Pieces.map((p) => item(p.BaseItemId, 2, 0, p.Slot)), 0);
    const s = goalSummary(plan);
    expect(s.complete).toBe(true);
    expect(goalRest(s)).toBe('complete');
    expect(goalAriaLabel(s)).toContain('5 of 5 pieces worn, complete');
  });

  it('counts for the person on screen only: the same gear is "owned" for another person', () => {
    const gear = LINEN.Pieces.map((p) => item(p.BaseItemId, 2, 0, p.Slot));
    expect(goalSummary(planSet(LINEN, gear, 0)).complete).toBe(true);
    const other = goalSummary(planSet(LINEN, gear, 1));
    expect([other.worn, other.owned, other.toFind, other.complete]).toEqual([0, 5, 0, false]);
  });
});
