import { describe, expect, it } from 'vitest';
import { describeMissing, missingPieces, setSwapNote, splitOwned, type SetSources } from '../src/lib/ui/setSources';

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

describe('setSwapNote', () => {
  const set = { ...doom, TierPieces: [2, 3, 5] };
  const all = set.Pieces.map((p) => p.BaseItemId);
  const other = 'eq_hunter_cowl_helmet_armor_slot_base';

  it('says when a swap weakens or ends a bonus', () => {
    expect(setSwapNote([set], all, all[0], other)).toEqual({ loses: true, text: 'Weakens your Doom set bonus (5 to 4 pieces).' });
    expect(setSwapNote([set], all.slice(0, 2), all[0], other)).toEqual({ loses: true, text: 'Ends your Doom set bonus.' });
  });

  it('says when a piece starts or raises one', () => {
    expect(setSwapNote([set], [all[1]], null, all[0])).toEqual({ loses: false, text: 'Starts your Doom set bonus (1 to 2 pieces).' });
    expect(setSwapNote([set], [other, ...all.slice(1)], other, all[0])?.loses).toBe(false);
  });

  it('is silent when no step is crossed, on a like-for-like swap, and without data', () => {
    expect(setSwapNote([set], all.slice(0, 4), all[0], other)).toBeNull();
    expect(setSwapNote([set], all, all[0], all[0])).toBeNull();
    expect(setSwapNote([], all, all[0], other)).toBeNull();
  });
});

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

// Review 2026-12-15: a piece in the bag was sent to the farm list; then a
// piece worn by someone else was called "in your bag".
describe('splitOwned', () => {
  it('names a loose missing piece as in the bag, not as one to find', () => {
    const missing = missingPieces([doom], 9, new Set(['eq_doom_crown_helmet_armor_slot_base']));
    const { inBag, wornElsewhere, toFind } = splitOwned(missing, new Set(['eq_doom_pauldrons_chest_armor_slot_base', 'eq_doom_crown_helmet_armor_slot_base']));
    expect(inBag.map((p) => p.Slot)).toEqual([2]);
    expect(wornElsewhere).toEqual([]);
    expect(toFind.map((p) => p.Slot)).toEqual([3, 4, 5]);
  });

  it('names a piece only another person wears as worn elsewhere, with who wears it', () => {
    const missing = missingPieces([doom], 9, new Set(['eq_doom_crown_helmet_armor_slot_base']));
    const { inBag, wornElsewhere, toFind } = splitOwned(missing, new Set(),
      new Map([['eq_doom_claws_gloves_armor_slot_base', 2]]));
    expect(inBag).toEqual([]);
    expect(wornElsewhere.map((w) => [w.piece.Slot, w.characterSlot])).toEqual([[3, 2]]);
    expect(toFind.map((p) => p.Slot)).toEqual([2, 4, 5]);
  });

  it('prefers a loose copy over one worn by someone else', () => {
    const missing = missingPieces([doom], 9, new Set());
    const { inBag, wornElsewhere } = splitOwned(missing, new Set(['eq_doom_claws_gloves_armor_slot_base']),
      new Map([['eq_doom_claws_gloves_armor_slot_base', 1]]));
    expect(inBag.map((p) => p.Slot)).toEqual([3]);
    expect(wornElsewhere).toEqual([]);
  });

  it('never lists a piece this person wears, in any group', () => {
    const worn = new Set(['eq_doom_crown_helmet_armor_slot_base']);
    const missing = missingPieces([doom], 9, worn);
    const { inBag, wornElsewhere, toFind } = splitOwned(missing, worn, new Map([['eq_doom_crown_helmet_armor_slot_base', 1]]));
    const all = [...inBag, ...wornElsewhere.map((w) => w.piece), ...toFind].map((p) => p.BaseItemId);
    expect(all).not.toContain('eq_doom_crown_helmet_armor_slot_base');
    expect(all).toHaveLength(4);
  });

  it('leaves every missing piece to find when nothing is owned', () => {
    const missing = missingPieces([doom], 9, new Set());
    const { inBag, wornElsewhere, toFind } = splitOwned(missing, new Set());
    expect(inBag).toEqual([]);
    expect(wornElsewhere).toEqual([]);
    expect(toFind).toEqual(missing);
  });
});
