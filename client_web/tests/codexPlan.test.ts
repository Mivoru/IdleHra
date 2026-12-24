import { describe, expect, it } from 'vitest';
import type { CodexPlan, CodexPlanMonster, HuntingEstimate } from '../src/lib/net/rest';
import { codexPick, codexTrade, farms, fightingTime, multiplierText, regionGoal, regionGoalText } from '../src/lib/ui/codexPlan';

const mon = (MonsterId: number, DamageAfterHour: number, more: Partial<CodexPlanMonster> = {}): CodexPlanMonster => ({
  MonsterId, DamageAfterHour, Kills: 0, RequiredKills: 1000, KillsPerHour: 360, SecondsToRequired: 3600, YieldAfterHour: 1, ...more,
});
const plan = (now: number, Monsters: CodexPlanMonster[]): CodexPlan => ({
  LevelSum: 0, KillsPerLevel: 10, DamageMultiplier: now, YieldMultiplier: 1, MaxYieldMultiplier: 2, Monsters,
});
const est = (MonsterId: number, XpPerHour: number, more: Partial<HuntingEstimate> = {}): HuntingEstimate => ({
  MonsterId, CanDamage: true, SecondsPerKill: 9, SecondsPerKillLow: 8, SecondsPerKillHigh: 10, XpPerHour, GoldPerHour: 1,
  SurvivesWithFood: true, SurvivesWithoutFood: true, KillsBeforeDeathWithoutFood: 0, FoodPerHour: 0, ...more,
});
const by = (...rows: HuntingEstimate[]) => new Map(rows.map((e) => [e.MonsterId, e]));
const all = () => true;

describe('farms', () => {
  it("counts a new player's first monster, whose food runs out and who fishes and comes back", () => {
    const first = est(91, 10, { SurvivesWithoutFood: false, SurvivesWithFood: false, FoodLastsSeconds: 180, FishesWhenFoodRunsOut: true });
    expect(farms(first, all, true)).toBe(true);
    expect(farms(first, all, false)).toBe(false);
    expect(farms({ ...first, FishesWhenFoodRunsOut: false }, all, true)).toBe(false);
  });

  it('does not count a boss before its first win is likely', () => {
    expect(farms(est(95, 10, { FirstWin: 'Unlikely' }), all, true)).toBe(false);
    expect(farms(est(95, 10, { FirstWin: 'Likely' }), all, true)).toBe(true);
  });
});

describe('codexPick', () => {
  it('takes the fastest damage, not the best XP', () => {
    const p = plan(1.2, [mon(91, 1.3), mon(92, 1.24)]);
    expect(codexPick(p, by(est(91, 10), est(92, 900)), all, false)?.MonsterId).toBe(91);
  });

  it('never names a locked fight, or one that needs food the larder lacks', () => {
    const p = plan(1.2, [mon(91, 1.3), mon(92, 1.24), mon(96, 1.4)]);
    const rows = by(est(91, 10, { SurvivesWithoutFood: false }), est(92, 9), est(96, 99));
    const open = (id: number) => id < 96;
    expect(codexPick(p, rows, open, false)?.MonsterId).toBe(92);
    expect(codexPick(p, rows, open, true)?.MonsterId).toBe(91);
    expect(codexPick(p, by(), all, true)).toBeNull();
  });

  it('among equally fast ones prefers a monster its region needs, then XP', () => {
    const done = { Kills: 1000 };
    const rows = by(est(91, 50), est(92, 5), est(93, 8));
    expect(codexPick(plan(1.2, [mon(91, 1.3, done), mon(92, 1.298), mon(93, 1.297)]), rows, all, false)?.MonsterId).toBe(93);
    expect(codexPick(plan(1.2, [mon(91, 1.3, done), mon(92, 1.298, done)]), rows, all, false)?.MonsterId).toBe(91);
  });

  it('is silent when an hour would not change the figure shown', () => {
    expect(codexPick(plan(5.761, [mon(91, 5.763)]), by(est(91, 1)), all, false)).toBeNull();
  });
});

describe('codexTrade', () => {
  it('names the best XP monster and both figures', () => {
    expect(codexTrade(est(92, 93_000), est(101, 3_200_000), 'Desert Crab')).toMatch(/^93.* XP an hour, Desert Crab gives 3.2\sM$/);
  });

  it('leaves the comparison out when they are one monster, or Combat marks none', () => {
    expect(codexTrade(est(92, 500), est(92, 500), 'Horned Rabbit')).toBe('Also your best XP, 500 an hour');
    expect(codexTrade(est(92, 500), undefined, '')).toBeNull();
  });
});

describe('the region goal', () => {
  it('adds up the fighting left and names what cannot be farmed', () => {
    const five = [mon(91, 1, { Kills: 1200 }), mon(92, 1, { Kills: 500, SecondsToRequired: 1800 }), mon(93, 1), mon(95, 1)];
    const goal = regionGoal(five, (id) => id !== 95);
    expect(goal).toEqual({ done: 1, of: 4, seconds: 5400, tooStrong: 1 });
    expect(regionGoalText(goal, true)).toBe('1 of 4 monsters done · about 1 h 30 min of fighting left · 1 you cannot farm now');
    expect(regionGoalText(goal, false)).toBe('1 of 4 monsters done');
  });

  it('words time and multipliers plainly', () => {
    expect([5, 1500, 3570, 3600, 7140, 6000, 90_000].map(fightingTime)).toEqual(['1 min', '25 min', '1 h', '1 h', '2 h', '1 h 40 min', '25 h']);
    expect(multiplierText(1.5249)).toBe('x1.52');
    expect(multiplierText(1)).toBe('x1');
  });
});
