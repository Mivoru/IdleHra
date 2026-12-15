import { describe, it, expect } from 'vitest';
import { setScaleNote, SET_FULL_TIER } from '../src/lib/ui/setScale';
import { RARITY_TIER_NAMES } from '../src/lib/ui/rarity';

// SetBonusEngine.QualityScaleOf, written out: average / 4, clamped 0.4..2.0, as a float.
function serverScale(tiers: number[]): number {
  const s = Math.fround(tiers.reduce((a, b) => a + b, 0) / tiers.length / 4);
  return Math.min(2, Math.max(0.4, s));
}

describe('setScaleNote: the distance to a set at full strength', () => {
  it('is full at an average of Mythic', () => {
    expect(RARITY_TIER_NAMES[SET_FULL_TIER]).toBe('Mythic');
    expect(setScaleNote(serverScale([8, 8, 8]), 3)).toEqual({ full: true, stepsLeft: 0 });
    expect(setScaleNote(serverScale([14, 2]), 2)).toEqual({ full: true, stepsLeft: 0 });
  });

  it('reads back the rarity steps left from the float scale, for every set of 2-5 pieces', () => {
    for (let pieces = 2; pieces <= 5; pieces++) {
      for (let sum = 2 * pieces; sum < 8 * pieces; sum++) {
        const tiers = Array.from({ length: pieces }, (_, i) => Math.floor(sum / pieces) + (i < sum % pieces ? 1 : 0));
        const note = setScaleNote(serverScale(tiers), pieces);
        expect(note.full).toBe(false);
        expect(note.stepsLeft).toBe(8 * pieces - sum);
      }
    }
  });

  it('says nothing exact on the floor, where the sum is lost', () => {
    expect(setScaleNote(serverScale([1, 1, 1]), 3)).toEqual({ full: false, stepsLeft: null });
  });
});
