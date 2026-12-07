import { describe, expect, it } from 'vitest';
import { depthOf, fits, stageOf, toGrid, toScreen, type Placement } from '../src/lib/village/iso';

const hall: Placement = { BuildingId: 9, X: 10, Y: 10, Size: 4 };
const forge: Placement = { BuildingId: 1, X: 6, Y: 10, Size: 3 };

describe('village iso geometry', () => {
  it('toGrid inverts toScreen', () => {
    for (const [gx, gy] of [
      [0, 0],
      [3, 7],
      [23, 1],
    ]) {
      const s = toScreen(gx, gy);
      const g = toGrid(s.x, s.y);
      expect(g.gx).toBeCloseTo(gx);
      expect(g.gy).toBeCloseTo(gy);
    }
  });

  it('fits refuses off the map and overlap, allows touching and itself', () => {
    const layout = [hall, forge];
    expect(fits(24, layout, { ...forge, X: 7 })).toBe(true); // ends at 10, where the hall starts
    expect(fits(24, layout, { ...forge, X: 8 })).toBe(false);
    expect(fits(24, layout, { ...forge, X: 22 })).toBe(false);
    expect(fits(24, layout, { ...forge, X: -1 })).toBe(false);
    expect(fits(24, layout, forge)).toBe(true);
  });

  it('a footprint in front draws later', () => {
    expect(depthOf({ ...forge, X: 14, Y: 14 })).toBeGreaterThan(depthOf(hall));
    expect(depthOf({ ...forge, X: 0, Y: 0 })).toBeLessThan(depthOf(hall));
  });

  it('four looks over the levels a building can reach, 0 is a plot', () => {
    expect(stageOf(0, 20)).toBe(0);
    expect(stageOf(1, 20)).toBe(1);
    expect(stageOf(5, 20)).toBe(1);
    expect(stageOf(6, 20)).toBe(2);
    expect(stageOf(20, 20)).toBe(4);
    expect(stageOf(10, 10)).toBe(4);
    expect(stageOf(3, 10)).toBe(2);
    expect(stageOf(25, 20)).toBe(4);
  });
});
