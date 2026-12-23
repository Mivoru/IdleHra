import { describe, expect, it } from 'vitest';
import { marketSetTab, setFromTab, wantedPieces } from '../src/lib/ui/marketSet';
import { planSet } from '../src/lib/ui/setPlanner';

describe('the Market, for one set', () => {
  it('carries the set through the request tab', () => {
    expect(setFromTab(marketSetTab(12))).toBe(12);
    for (const other of [null, 'gear', 'set:', 'set:0', 'set:x']) expect(setFromTab(other)).toBeNull();
  });

  it('shops only for pieces nobody on the account owns', () => {
    const set = {
      SetId: 1, Family: 'linen', Region: 1, Offensive: false,
      Pieces: ['worn', 'bag', 'other', 'none'].map((BaseItemId, Slot) => ({ BaseItemId, Slot, MonsterIds: [] })),
    };
    const own = (Id: number, BaseItemId: string, EquippedByCharacterSlot: number) =>
      ({ Id, BaseItemId, QualityTier: 1, EquippedByCharacterSlot, EquippedInSlotIndex: EquippedByCharacterSlot < 0 ? -1 : Id });
    expect(wantedPieces(planSet(set, [own(0, 'worn', 0), own(1, 'bag', -1), own(2, 'other', 1)], 0))).toEqual(['none']);
    expect(wantedPieces(null)).toEqual([]);
  });
});
