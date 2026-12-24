import { describe, expect, it } from 'vitest';
import type { HuntingEstimate } from '../src/lib/net/rest';
import { bestChipText, bestGoldPick, GOLD_PER_HOUR_NOTE, paidBaseXp, paysLowXp } from '../src/lib/ui/regionPay';
import { productionNote, VILLAGE_BUILDINGS } from '../src/lib/ui/wikiData';

const row = (MonsterId: number, XpPerHour: number, GoldPerHour: number, more: Partial<HuntingEstimate> = {}): HuntingEstimate => ({
  MonsterId, CanDamage: true, SecondsPerKill: 9, SecondsPerKillLow: 8, SecondsPerKillHigh: 10, XpPerHour, GoldPerHour,
  SurvivesWithFood: true, SurvivesWithoutFood: true, KillsBeforeDeathWithoutFood: 0, FoodPerHour: 0, ...more,
});
const all = () => true;

describe('regionPay', () => {
  it('halves XP two regions back, not one', () => {
    expect([1, 2, 3].map((r) => paysLowXp(r, 3))).toEqual([true, false, false]);
    expect(paysLowXp(1, 2)).toBe(false);
    // Whole numbers, cut down as the server's integer division does.
    expect(paidBaseXp(15, 1, 3)).toBe(7);
    expect(paidBaseXp(15, 2, 3)).toBe(15);
  });

  it('picks the most gold among open fights that hold', () => {
    const rows = [row(95, 10, 500), row(101, 90, 300), row(102, 5, 900, { SurvivesWithoutFood: false }), row(106, 1, 999)];
    expect(bestGoldPick(rows, (id) => id < 106, false, 101)).toBe(95);
    expect(bestGoldPick(rows, (id) => id < 106, true, 101)).toBe(102);
    expect(bestGoldPick(rows, () => false, true, null)).toBeNull();
  });

  it('gives a tie to the XP pick, so one row carries both', () => {
    expect(bestGoldPick([row(95, 10, 500), row(101, 90, 500)], all, false, 101)).toBe(101);
    expect(bestChipText(true, true)).toBe('best XP + gold/h');
    expect(bestChipText(false, true)).toBe('best gold/h');
    expect(bestChipText(false, false)).toBeNull();
    // The server's figure has no sold drops in it, and the row says so.
    expect(GOLD_PER_HOUR_NOTE).toMatch(/coins from kills only/);
  });
});

describe('what the Lumberjack and the Mine make', () => {
  it('says the product now and the one that replaces it', () => {
    expect(productionNote(5, 0)).toBe('At level 1 it starts making Birch Log.');
    expect(productionNote(5, 4)).toBe('Makes Birch Log. From level 5 it makes Willow Log instead.');
    expect(productionNote(7, 15)).toBe('Makes Silver Ore. From level 20 it makes Darksteel Ore instead.');
    expect(productionNote(7, 20)).toBe('Makes Darksteel Ore.');
    expect(productionNote(8, 5)).toBeNull();
  });

  it('lists every step on the Wiki', () => {
    const effect = VILLAGE_BUILDINGS.find((b) => b.id === 5)!.effect;
    expect(effect).toContain('levels 1-4 make Birch Log, 5-9 Willow Log, 10-14 Acacia Log, 15-19 Frostpine Log, 20 Ebon Log');
  });
});
