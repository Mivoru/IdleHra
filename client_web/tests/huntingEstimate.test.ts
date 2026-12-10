import { describe, expect, it } from 'vitest';
import type { HuntingEstimate } from '../src/lib/net/rest';
import { bestPick, estimateLine, killTimeText, quietFight, riskyFight, safety } from '../src/lib/ui/huntingEstimate';

const base: HuntingEstimate = {
  MonsterId: 91,
  CanDamage: true,
  SecondsPerKill: 9.3,
  SecondsPerKillLow: 7.5,
  SecondsPerKillHigh: 12,
  XpPerHour: 12_300,
  GoldPerHour: 4_100,
  SurvivesWithFood: true,
  SurvivesWithoutFood: true,
  KillsBeforeDeathWithoutFood: 0,
  FoodPerHour: 0,
};

describe('huntingEstimate', () => {
  it('shows the kill time as a band', () => {
    expect(killTimeText(base)).toBe('7.5-12 s');
    expect(killTimeText({ ...base, SecondsPerKillLow: 4, SecondsPerKillHigh: 4 })).toBe('4.0 s');
    expect(killTimeText({ ...base, SecondsPerKillLow: 120, SecondsPerKillHigh: 300 })).toBe('2-5 min');
  });

  it('says what keeps the character alive', () => {
    expect(safety(base).tone).toBe('safe');
    expect(safety({ ...base, SurvivesWithoutFood: false, FoodPerHour: 41.2 })).toEqual({
      tone: 'food',
      text: 'needs food (~42/h)',
    });
    expect(safety({ ...base, SurvivesWithoutFood: false, SurvivesWithFood: false }).tone).toBe('danger');
  });

  it('reads "Estimate" - it is a projection, not a promise', () => {
    expect(estimateLine(base).startsWith('Estimate: ')).toBe(true);
    expect(estimateLine({ ...base, CanDamage: false })).toBe('Estimate: you cannot hurt it yet');
  });

  it('recommends the most XP an hour among open monsters farmed without food', () => {
    const rows: HuntingEstimate[] = [
      { ...base, MonsterId: 91, XpPerHour: 100 },
      { ...base, MonsterId: 92, XpPerHour: 300 },
      { ...base, MonsterId: 93, XpPerHour: 900, SurvivesWithoutFood: false },
      { ...base, MonsterId: 94, XpPerHour: 800, CanDamage: false },
      { ...base, MonsterId: 96, XpPerHour: 700 },
    ];
    expect(bestPick(rows, (id) => id < 95)).toBe(92);
    expect(bestPick(rows, () => true)).toBe(96);
    expect(bestPick([{ ...base, MonsterId: 91 }, { ...base, MonsterId: 92 }], () => true)).toBe(91);
    expect(bestPick(rows, () => false)).toBeNull();
  });

  it('counts a food fight as best only while the larder holds food', () => {
    const rows: HuntingEstimate[] = [
      { ...base, MonsterId: 91, XpPerHour: 100 },
      { ...base, MonsterId: 92, XpPerHour: 900, SurvivesWithoutFood: false, SurvivesWithFood: true },
      { ...base, MonsterId: 93, XpPerHour: 950, SurvivesWithoutFood: false, SurvivesWithFood: false },
    ];
    expect(bestPick(rows, () => true, false)).toBe(91);
    expect(bestPick(rows, () => true, true)).toBe(92);
  });
});

// Proposal B (release sprint 2026-12-10, audit D1): with the larder empty, a
// fight the character would not hold is never the filled button.
describe('quietFight', () => {
  it('keeps the old rule: a recommended fight exists and this is not it', () => {
    expect(quietFight(true, false, false, 'safe')).toBe(true);
    expect(quietFight(true, true, false, 'safe')).toBe(false);
  });
  it('quiets a lethal or food-dependent fight while the larder is empty', () => {
    expect(quietFight(false, false, true, 'danger')).toBe(true);
    expect(quietFight(false, false, true, 'food')).toBe(true);
    expect(quietFight(true, true, true, 'danger')).toBe(true);
  });
  it('leaves a safe fight, a stocked larder, or a row without an estimate alone', () => {
    expect(quietFight(false, false, true, 'safe')).toBe(false);
    expect(quietFight(false, false, false, 'danger')).toBe(false);
    expect(quietFight(false, false, true, null)).toBe(false);
  });
});

// Sprint 1 (2026-12-10, visual audit B1): red marks a risky fight, never a safe one.
describe('riskyFight', () => {
  it('never paints a safe fight, or one still loading, in the danger colour', () => {
    expect(riskyFight(false, 'safe')).toBe(false);
    expect(riskyFight(true, 'safe')).toBe(false);
    expect(riskyFight(true, null)).toBe(false);
  });
  it('paints a fight the character would not survive', () => {
    expect(riskyFight(false, 'danger')).toBe(true);
    expect(riskyFight(true, 'danger')).toBe(true);
  });
  it('paints a food fight only while the larder is empty', () => {
    expect(riskyFight(false, 'food')).toBe(false);
    expect(riskyFight(true, 'food')).toBe(true);
  });
  it('reads the same tone the row chip shows', () => {
    expect(riskyFight(false, safety({ ...base, SurvivesWithoutFood: true }).tone)).toBe(false);
    expect(riskyFight(false, safety({ ...base, SurvivesWithoutFood: false, SurvivesWithFood: false }).tone)).toBe(true);
  });
});
