import { describe, expect, it } from 'vitest';
import { fullSets } from '../src/lib/ui/setComplete';

const set = (SetId: number, ...ids: string[]) => ({
  SetId, Family: `f${SetId}`, Region: 1, Offensive: false,
  Pieces: ids.map((BaseItemId, Slot) => ({ BaseItemId, Slot, MonsterIds: [] })),
});
let next = 1;
const piece = (BaseItemId: string, EquippedByCharacterSlot: number) =>
  ({ Id: next++, BaseItemId, QualityTier: 1, EquippedByCharacterSlot, EquippedInSlotIndex: EquippedByCharacterSlot < 0 ? -1 : 1 });

describe('full sets', () => {
  it('needs every piece on the same person', () => {
    const sources = [set(1, 'a', 'b')];
    expect(fullSets(sources, [piece('a', 0), piece('b', 0)])).toEqual([{ setId: 1, family: 'f1', characterSlot: 0 }]);
    expect(fullSets(sources, [piece('a', 0), piece('b', 1)])).toEqual([]);
    expect(fullSets(sources, [piece('a', 0), piece('b', -1)])).toEqual([]);
  });

  it('finds one for each person who wears one, and no empty set', () => {
    const found = fullSets([set(1, 'a'), set(2, 'c'), set(3)], [piece('a', 0), piece('c', 1)]);
    expect(found.map((f) => [f.setId, f.characterSlot])).toEqual([[1, 0], [2, 1]]);
  });
});
