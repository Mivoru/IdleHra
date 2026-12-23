import { describe, it, expect } from 'vitest';
import { harvestTicks, MIN_GATHER_TICKS } from '../src/lib/ui/gatherTicks';

describe('harvestTicks', () => {
  it('uses the fraction of a percent, so it lands on the server tick', () => {
    // 725 core x 115 extras = 733.75%: 100 ticks become 11, where 733% gave 12.
    expect(harvestTicks(100, 733.75)).toBe(11);
    expect(harvestTicks(100, 733)).toBe(12);
  });

  it('keeps exact divisions, no bonus and the floor', () => {
    expect(harvestTicks(30, 0)).toBe(30);
    expect(harvestTicks(100, 1150)).toBe(8);
    expect(harvestTicks(30, 5000)).toBe(MIN_GATHER_TICKS);
  });
});
