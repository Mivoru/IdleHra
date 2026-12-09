import { describe, expect, it } from 'vitest';
import { multiply, nightAt, nightTint, NIGHT_TINT } from '../src/lib/village/night';

const at = (h: number, m = 0) => new Date(2026, 11, 10, h, m);

describe('nightAt', () => {
  it('is day at noon and night at midnight', () => {
    expect(nightAt(at(12))).toBe(0);
    expect(nightAt(at(0))).toBe(1);
    expect(nightAt(at(22))).toBe(1);
  });
  it('eases through dusk and dawn', () => {
    const dusk = nightAt(at(17, 15));
    expect(dusk).toBeGreaterThan(0.2);
    expect(dusk).toBeLessThan(0.8);
    expect(nightAt(at(16))).toBe(0);
    expect(nightAt(at(18, 30))).toBe(1);
    expect(nightAt(at(6))).toBe(1);
    expect(nightAt(at(8))).toBe(0);
  });
});

describe('colours', () => {
  it('multiply by white keeps a colour, by black clears it', () => {
    expect(multiply(0x7b6345, 0xffffff)).toBe(0x7b6345);
    expect(multiply(0x7b6345, 0x000000)).toBe(0);
  });
  it('the tint runs from white to the night colour', () => {
    expect(nightTint(0)).toBe(0xffffff);
    expect(nightTint(1)).toBe(NIGHT_TINT);
  });
});
