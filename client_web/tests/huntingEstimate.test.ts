import { describe, expect, it } from 'vitest';
import type { HuntingEstimate } from '../src/lib/net/rest';
import { bestPick, estimateLine, gearPick, killTimeText, quietFight, riskyFight, safety } from '../src/lib/ui/huntingEstimate';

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
    expect(killTimeText({ ...base, SecondsPerKillLow: 78, SecondsPerKillHigh: 120 })).toBe('78 s-2 min');
  });

  it('says what keeps the character alive', () => {
    expect(safety(base).tone).toBe('safe');
    expect(safety(base, true, 1).text).toBe('safe');
    expect(safety(base, true, 2).text).toBe('safe, but hungry: half pay');
    expect(safety(base, false, 2).text).toBe('safe');
    expect(safety({ ...base, SurvivesWithoutFood: false, FoodPerHour: 41.2 })).toEqual({
      tone: 'food',
      text: 'needs food (~42/h)',
    });
    expect(safety({ ...base, SurvivesWithoutFood: false, SurvivesWithFood: false }).tone).toBe('danger');
  });

  it('says when a losing fight ends, not only that it does', () => {
    const losing = { ...base, SurvivesWithoutFood: false, SurvivesWithFood: false };
    expect(safety({ ...losing, KillsBeforeDeathWithoutFood: 0 }, true).text).toBe('dies in the first fight');
    // With fish in the larder the unfed count is not what happens.
    expect(safety({ ...losing, KillsBeforeDeathWithoutFood: 0 }).text).toBe('can die even with food');
    // An empty larder: the server's unfed kill count is what will happen.
    expect(safety({ ...losing, KillsBeforeDeathWithoutFood: 3 }, true).text).toBe('dies after ~3 kills');
    expect(safety({ ...losing, KillsBeforeDeathWithoutFood: 1 }, true).text).toBe('dies after ~1 kill');
    // Food in it: the server says when it runs out, and what happens then.
    const short = { ...losing, FoodLastsSeconds: 180 };
    expect(safety(short).text).toBe('food lasts ~3 min, then it dies');
    expect(safety({ ...short, FishesWhenFoodRunsOut: true })).toEqual({
      tone: 'food',
      text: 'food lasts ~3 min, then fishes and comes back',
    });
    expect(safety({ ...short, FishesWhenFoodRunsOut: true }, true).tone).toBe('danger');
    expect(estimateLine({ ...losing, KillsBeforeDeathWithoutFood: 3 }, true).endsWith('dies after ~3 kills')).toBe(true);
    // A fight that ends in death stays red.
    for (const larder of [true, false]) expect(safety({ ...losing, KillsBeforeDeathWithoutFood: 3 }, larder).tone).toBe('danger');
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

describe('riskyFight (visual audit B1)', () => {
  it('keeps a safe fight in the action colour, larder or not', () => {
    expect(riskyFight('safe', false)).toBe(false);
    expect(riskyFight('safe', true)).toBe(false);
  });
  it('reds a fight the character would lose', () => {
    expect(riskyFight('danger', false)).toBe(true);
    expect(riskyFight('danger', true)).toBe(true);
  });
  it('reds a fight that needs food only while the larder is empty', () => {
    expect(riskyFight('food', false)).toBe(false);
    expect(riskyFight('food', true)).toBe(true);
  });
  it('has no opinion without an estimate', () => {
    expect(riskyFight(null, true)).toBe(false);
  });
  it('reads the same tone the row chip shows', () => {
    expect(riskyFight(safety({ ...base, SurvivesWithoutFood: true }).tone, false)).toBe(false);
    expect(riskyFight(safety({ ...base, SurvivesWithoutFood: false, SurvivesWithFood: false }).tone, false)).toBe(true);
  });
});

describe('the first win over a boss', () => {
  const hourLost = { ...base, MonsterId: 95, SurvivesWithoutFood: false, SurvivesWithFood: false, FoodLastsSeconds: 1206 };

  it('is answered apart from the hour, and the hour stays in the title', () => {
    const likely = { ...hourLost, FirstWin: 'Likely' as const, FirstWinSeconds: 95 };
    expect(safety(likely)).toEqual({ tone: 'food', text: 'enough food for the first win (about 2 min)' });
    expect(estimateLine(likely)).toContain('enough food for the first win');
    expect(estimateLine(likely)).toContain('food lasts ~20 min, then it dies');
  });

  it('does not call a win without food a risk', () => {
    const likely = { ...hourLost, FirstWin: 'Likely' as const, FirstWinSeconds: 40 };
    expect(riskyFight(safety(likely, true).tone, true)).toBe(false);
  });

  it('names what is missing: food or gear', () => {
    expect(safety({ ...hourLost, FirstWin: 'FoodRunsOut' }).text).toBe('needs more food for the first win');
    expect(safety({ ...hourLost, FirstWin: 'Unlikely' }).text).toBe('too strong for you yet');
  });

  it('keeps the hour for a beaten boss and for an older server', () => {
    expect(safety({ ...hourLost, FirstWin: 'None' }).text).toBe('food lasts ~20 min, then it dies');
    expect(safety(hourLost).text).toBe('food lasts ~20 min, then it dies');
  });
});

describe('gearPick', () => {
  // optimal1 at level 25, live on 2026-12-22.
  const est = (id: number, xp: number, more: Partial<HuntingEstimate> = {}): [number, HuntingEstimate] => [
    id,
    { ...base, MonsterId: id, XpPerHour: xp, SurvivesWithoutFood: false, ...more },
  ];
  const all = (boss: HuntingEstimate['FirstWin'], more: Partial<HuntingEstimate> = {}) =>
    new Map([
      est(92, 382_000, { SurvivesWithoutFood: true }),
      est(96, 264_500, more),
      est(97, 236_100, more),
      est(99, 300_000, { SurvivesWithFood: false }),
      est(100, 224_900, { SurvivesWithFood: false, FirstWin: boss }),
    ]);
  const region = { monsterIds: [96, 97, 98, 99, 100], bossId: 100 };
  const short = { meets: 1, of: 8 };

  it('names the region fight that holds, and leaves the XP pick alone', () => {
    expect(gearPick(all('Unlikely'), region, short, 92, true)).toBe(96);
    expect(bestPick(all('Unlikely').values(), () => true, true)).toBe(92);
  });

  it('is silent when the boss is ready, short of food only, beaten or unknown', () => {
    for (const boss of ['Likely', 'FoodRunsOut', 'None', undefined] as const) expect(gearPick(all(boss), region, short, 92, true)).toBeNull();
  });

  it('is silent when the gear is worn, unknown, or the XP pick is already here', () => {
    expect(gearPick(all('Unlikely'), region, { meets: 8, of: 8 }, 92, true)).toBeNull();
    expect(gearPick(all('Unlikely'), region, null, 92, true)).toBeNull();
    expect(gearPick(all('Unlikely'), region, short, 97, true)).toBeNull();
  });

  it('never sends a character into a fight it does not hold', () => {
    expect(gearPick(all('Unlikely'), region, short, 92, false)).toBeNull();
    const dies = { SurvivesWithFood: false, FoodLastsSeconds: 300 };
    expect(gearPick(all('Unlikely', dies), region, short, 92, true)).toBeNull();
    expect(gearPick(all('Unlikely', { ...dies, FoodLastsSeconds: 1800 }), region, short, 92, true)).toBe(96);
  });
});
