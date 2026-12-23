import { describe, expect, it } from 'vitest';
import { bossPrep, slotsAt, type PrepBag, type PrepWorn } from '../src/lib/ui/bossPrep';
import { bossGearProgress } from '../src/lib/ui/victories';

const regionOf = (id: string) => Number(id.split('_')[0].slice(1));
const worn = (SlotIndex: number, region: number, QualityTier: number, AffixRarities: number[] = [1]): PrepWorn => ({
  InstanceId: 100 + SlotIndex, SlotIndex, QualityTier, BaseItemId: `r${region}_x`, AffixRarities,
});
const bag = (Id: number, id: string, QualityTier: number, more: Partial<PrepBag> = {}): PrepBag => ({
  Id, BaseItemId: id, QualityTier, EquippedByCharacterSlot: -1, ...more,
});
const stepOf = (prep: ReturnType<typeof bossPrep>, slot: number) => prep.slots.find((s) => s.slot === slot);

describe('bossPrep', () => {
  // Region 2 asks for rarity 8 of its own region.
  it('names one step per slot', () => {
    const prep = bossPrep(
      2,
      [worn(0, 2, 8), worn(1, 1, 14), worn(2, 2, 5), worn(3, 2, 4)],
      [bag(1, 'r2_helmet_', 9), bag(2, 'r2_gloves_', 6), bag(3, 'r1_boots_', 14)],
      regionOf,
    );
    expect(stepOf(prep, 0)).toMatchObject({ step: 'ready', pieceId: 100 });
    expect(stepOf(prep, 1)).toMatchObject({ step: 'wear', pieceId: 1, tier: 9 });
    expect(stepOf(prep, 2)).toMatchObject({ step: 'fuse', pieceId: 102, tier: 5 });
    expect(stepOf(prep, 3)).toMatchObject({ step: 'fuse', pieceId: 2, tier: 6 });
    // A region 1 piece is no answer to the region 2 boss, however rare.
    expect(stepOf(prep, 5)).toMatchObject({ step: 'find', pieceId: 0 });
    expect(prep.ready).toBe(1);
    expect(prep.of).toBe(8);
  });

  it('does not offer a piece another character wears, or one still locked', () => {
    const prep = bossPrep(2, [], [
      bag(1, 'r2_helmet_', 9, { EquippedByCharacterSlot: 1 }),
      bag(2, 'r2_boots_', 9, { VaultLockRegion: 2 }),
    ], regionOf);
    expect(slotsAt(prep, 'find')).toHaveLength(8);
  });

  it('asks for affixes only on a piece that is otherwise right', () => {
    // Region 4 wants Epic (4) affixes at rarity 10.
    const prep = bossPrep(4, [worn(0, 4, 10, [4, 3]), worn(1, 4, 10, [4, 5]), worn(2, 4, 9, [1])], [], regionOf);
    expect(slotsAt(prep, 'affix').map((s) => s.slot)).toEqual([0]);
    expect(prep.ready).toBe(2);
  });

  it('counts a ready slot exactly as the region wall does', () => {
    for (const region of [1, 2, 3, 4, 5]) {
      const pieces = Array.from({ length: 11 }, (_, slot) => worn(slot, 1 + (slot % 5), 3 + slot, [1 + (slot % 5)]));
      expect(bossPrep(region, pieces, [], regionOf).ready).toBe(bossGearProgress(region, pieces, regionOf).meets);
    }
  });
});
