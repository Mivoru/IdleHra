import { describe, it, expect } from 'vitest';
import { regionLockReason } from '../src/lib/ui/regionLock';

describe('regionLockReason: the equip region gate, said before the press', () => {
  it('lets a piece from an open region through', () => {
    expect(regionLockReason(1, 1)).toBeNull();
    expect(regionLockReason(2, 2)).toBeNull();
    expect(regionLockReason(3, 5)).toBeNull();
  });

  it('names the boss that opens a closed region', () => {
    expect(regionLockReason(2, 1)).toBe("region 2 locked: beat region 1's boss");
    expect(regionLockReason(5, 3)).toBe("region 5 locked: beat region 4's boss");
  });

  it('treats a missing unlock as region 1, as the server starts', () => {
    expect(regionLockReason(1, 0)).toBeNull();
    expect(regionLockReason(2, 0)).not.toBeNull();
  });

  it('does not judge tiers the server gates differently, nor unknown pieces', () => {
    // Legacy 6-10 needs every boss down; HighestUnlockedRegion cannot say that.
    expect(regionLockReason(7, 5)).toBeNull();
    expect(regionLockReason(0, 1)).toBeNull();
    expect(regionLockReason(Number.NaN, 1)).toBeNull();
  });
});
