import { describe, expect, it } from 'vitest';
import { layerOf, PATHS } from '../src/lib/ui/dustAway';

const COLUMNS = 96;
const STEPS = 10;
const all = Array.from({ length: COLUMNS * COLUMNS }, (_, i) => ({ gx: i % COLUMNS, gy: Math.floor(i / COLUMNS) }));

describe('a picture turning to dust', () => {
  it('gives every grain exactly one real layer, and leaves no layer empty', () => {
    const counts = new Array(STEPS * PATHS).fill(0);
    for (const { gx, gy } of all) counts[layerOf(gx, gy, COLUMNS, STEPS)]++;
    expect(counts.length).toBe(STEPS * PATHS);
    expect(Math.min(...counts)).toBeGreaterThan(0);
  });

  it('crumbles from the left to the right', () => {
    const mean = (from: number, to: number) => {
      const part = all.filter((g) => g.gx >= from && g.gx < to).map((g) => Math.floor(layerOf(g.gx, g.gy, COLUMNS, STEPS) / PATHS));
      return part.reduce((a, b) => a + b, 0) / part.length;
    };
    expect(mean(0, 32)).toBeLessThan(mean(32, 64));
    expect(mean(32, 64)).toBeLessThan(mean(64, 96));
  });

  it('is the same every time', () => {
    expect(all.map((g) => layerOf(g.gx, g.gy, COLUMNS, STEPS))).toEqual(all.map((g) => layerOf(g.gx, g.gy, COLUMNS, STEPS)));
  });
});
