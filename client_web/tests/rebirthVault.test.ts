import { describe, it, expect } from 'vitest';
import { keepAll, unkeptRare, VAULT_WARN_TIER } from '../src/lib/ui/rebirthVault';
import { RARITY_TIER_NAMES } from '../src/lib/ui/rarity';

const price = (tier: number) => [0, 1, 2, 3, 4, 5, 6, 5_000_000, 10_000_000, 20_000_000, 40_000_000, 60_000_000, 80_000_000, 100_000_000, 100_000_000][tier];

describe('unkeptRare: the gear a rebirth would take that is worth naming', () => {
  it('starts at Legendary', () => {
    expect(RARITY_TIER_NAMES[VAULT_WARN_TIER]).toBe('Legendary');
  });

  it('names Legendary and above that is not kept, rarest first, and prices keeping them', () => {
    const gear = [
      { Id: 5, QualityTier: 6 },
      { Id: 1, QualityTier: 7 },
      { Id: 2, QualityTier: 12 },
      { Id: 3, QualityTier: 9 },
      { Id: 4, QualityTier: 9 },
    ];
    const r = unkeptRare(gear, [4], price);
    expect(r.ids).toEqual([2, 3, 1]);
    expect(r.bestTier).toBe(12);
    expect(r.price).toBe(80_000_000 + 20_000_000 + 5_000_000);
  });

  it('is empty when everything rare is kept or there is nothing rare', () => {
    expect(unkeptRare([{ Id: 1, QualityTier: 8 }], [1], price)).toEqual({ ids: [], bestTier: 0, price: 0 });
    expect(unkeptRare([{ Id: 1, QualityTier: 3 }], [], price)).toEqual({ ids: [], bestTier: 0, price: 0 });
  });
});

describe('keepAll: one tap keeps every at-risk piece once', () => {
  it('adds the new ids after the ones already chosen, never twice', () => {
    expect(keepAll([5, 9], [9, 12, 3])).toEqual([5, 9, 12, 3]);
    expect(keepAll(keepAll([], [1, 2]), [1, 2])).toEqual([1, 2]);
    expect(keepAll([4], [])).toEqual([4]);
  });
});
