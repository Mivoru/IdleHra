import { describe, expect, it } from 'vitest';
import { startWords } from '../src/lib/village/villageStart';
import type { VillageStartAdvice } from '../src/lib/net/rest';

const ADVICE: VillageStartAdvice = {
  BuildingId: 5,
  Item: 'birch_log',
  PerHour: 180,
  RareItem: 'golden_birch_log',
  RarePerHour: 20,
  Gather: [
    { ItemId: 'birch_log', Seconds: 200 },
    { ItemId: 'copper_ore', Seconds: 80 },
    { ItemId: 'gold', Seconds: 0 },
  ],
};
const costs = (log: number, ore: number, gold: number) => [
  { id: 'birch_log', held: log, need: 100 },
  { id: 'copper_ore', held: ore, need: 100 },
  { id: 'gold', held: gold, need: 500 },
];

describe('the first building of an empty village', () => {
  it('says nothing once the server names no building', () => {
    expect(startWords({ BuildingId: 0 }, costs(0, 0, 0))).toBeNull();
  });

  it('lists only what is missing, with its time and its common node', () => {
    const words = startWords(ADVICE, costs(0, 40, 20_000))!;
    expect(words.needs.map((n) => [n.text, n.time, n.node])).toEqual([
      ['Birch Log 0 / 100', 'about 3 minutes', 1001],
      ['Copper Ore 40 / 100', 'about 1 minute', 2001],
    ]);
    // 200 s + 80 s, added before rounding.
    expect(words.total).toContain('about 5 minutes');
    expect(words.makes).toContain('180 Birch Log and 20 Golden Birch Log an hour while you play');
  });

  it('gives gold no time and no place to gather it', () => {
    const words = startWords(ADVICE, costs(100, 100, 120))!;
    expect(words.needs).toEqual([{ id: 'gold', text: 'Gold 120 / 500', time: '', node: 0 }]);
    expect(words.total).toBe('');
  });

  it('has nothing left to ask when all of it is held', () => {
    expect(startWords(ADVICE, costs(100, 100, 500))!.needs).toEqual([]);
  });

  it('never prints "0 minutes"', () => {
    const nearly = { ...ADVICE, Gather: [{ ItemId: 'birch_log', Seconds: 2 }] };
    expect(startWords(nearly, costs(99, 100, 500))!.needs[0].time).toBe('under a minute');
  });
});
