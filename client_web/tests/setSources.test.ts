import { describe, expect, it } from 'vitest';
import { describeMissing, missingPieces, splitOwned, type SetSources } from '../src/lib/ui/setSources';

// Shaped like GET /api/v1/sets/sources for set 9 (doom, region 5), from the
// server's own SetSourceCatalogTests output on 2026-12-15.
const doom: SetSources = {
  SetId: 9,
  Family: 'doom',
  Region: 5,
  Offensive: true,
  Pieces: [
    { BaseItemId: 'eq_doom_crown_helmet_armor_slot_base', Slot: 1, MonsterIds: [111, 113, 115] },
    { BaseItemId: 'eq_doom_pauldrons_chest_armor_slot_base', Slot: 2, MonsterIds: [112, 114] },
    { BaseItemId: 'eq_doom_claws_gloves_armor_slot_base', Slot: 3, MonsterIds: [111, 113, 115] },
    { BaseItemId: 'eq_doom_chausses_leggings_armor_slot_base', Slot: 4, MonsterIds: [112, 114] },
    { BaseItemId: 'eq_doom_sabatons_boots_armor_slot_base', Slot: 5, MonsterIds: [111, 113, 115] },
  ],
};

describe('missingPieces', () => {
  it('lists the pieces not worn, in slot order', () => {
    const worn = new Set(['eq_doom_crown_helmet_armor_slot_base', 'eq_doom_claws_gloves_armor_slot_base', 'eq_hunter_cowl_helmet_armor_slot_base']);
    expect(missingPieces([doom], 9, worn).map((p) => p.Slot)).toEqual([2, 4, 5]);
  });

  it('is empty for a full set and for a set the catalogue does not know', () => {
    const all = new Set(doom.Pieces.map((p) => p.BaseItemId));
    expect(missingPieces([doom], 9, all)).toEqual([]);
    expect(missingPieces([doom], 10, new Set())).toEqual([]);
    expect(missingPieces([], 9, new Set())).toEqual([]);
  });
});

describe('describeMissing', () => {
  const name = (id: string) => id.split('_')[2];
  const monster = (id: number) => `M${id}`;

  it('names each missing piece and the monsters that drop it', () => {
    const missing = missingPieces([doom], 9, new Set(['eq_doom_crown_helmet_armor_slot_base', 'eq_doom_claws_gloves_armor_slot_base', 'eq_doom_sabatons_boots_armor_slot_base']));
    expect(describeMissing(missing, name, monster)).toBe('pauldrons (M112, M114); chausses (M112, M114)');
  });

  it('says so when no monster drops a piece, instead of naming none', () => {
    expect(describeMissing([{ BaseItemId: 'eq_x_y_z', Slot: 1, MonsterIds: [] }], name, monster)).toBe('y (no monster drops it)');
  });
});

// Review 2026-12-15: a piece in the bag was sent to the farm list.
describe('splitOwned', () => {
  it('names a missing piece the player owns as owned, not as one to find', () => {
    const missing = missingPieces([doom], 9, new Set(['eq_doom_crown_helmet_armor_slot_base']));
    const { owned, toFind } = splitOwned(missing, new Set(['eq_doom_pauldrons_chest_armor_slot_base', 'eq_doom_crown_helmet_armor_slot_base']));
    expect(owned.map((p) => p.Slot)).toEqual([2]);
    expect(toFind.map((p) => p.Slot)).toEqual([3, 4, 5]);
  });

  it('leaves every missing piece to find when nothing is owned', () => {
    const missing = missingPieces([doom], 9, new Set());
    const { owned, toFind } = splitOwned(missing, new Set());
    expect(owned).toEqual([]);
    expect(toFind).toEqual(missing);
  });
});
