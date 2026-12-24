import { describe, it, expect } from 'vitest';
import { pickerRows, strongestFirst } from '../src/lib/ui/equipPicker';
import type { ContentRegistry } from '../src/lib/net/content';

const piece = (Id: number, over: Partial<{ BaseItemId: string; QualityTier: number; Affixes: Record<string, number>; IsAffixLocked: boolean }> = {}) => ({
  Id,
  BaseItemId: 'birch_axe',
  QualityTier: 0,
  Affixes: {},
  IsAffixLocked: false,
  ...over,
});

describe('equip picker rows', () => {
  it('collapses identical pieces into one row that still wears a real id', () => {
    // The dev fixture's 7,550 Normal Birch Axes are one row, not 7,550.
    const axes = Array.from({ length: 7550 }, (_, i) => piece(1000 + i));
    const { rows, hiddenRows } = pickerRows(axes);
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(7550);
    expect(rows[0].piece.Id).toBe(1000);
    expect(hiddenRows).toBe(0);
  });

  it('keeps pieces apart when anything a player could see differs', () => {
    const { rows } = pickerRows([
      piece(1),
      piece(2, { QualityTier: 3 }),
      piece(3, { Affixes: { crit_pct: 2 } }),
      piece(4, { Affixes: { crit_pct: 3 } }),
      piece(5, { IsAffixLocked: true }),
      piece(6, { BaseItemId: 'oak_axe' }),
    ]);
    expect(rows).toHaveLength(6);
  });

  it('treats affix maps with the same rolls in another order as identical', () => {
    const { rows } = pickerRows([
      piece(1, { Affixes: { a: 1, b: 2 } }),
      piece(2, { Affixes: { b: 2, a: 1 } }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(2);
  });

  it('caps the rows in input order and counts what it hid', () => {
    const many = Array.from({ length: 60 }, (_, i) => piece(i, { Affixes: { roll: i } }));
    const { rows, hiddenRows, hiddenPieces } = pickerRows(many, 50);
    expect(rows).toHaveLength(50);
    expect(rows[0].piece.Id).toBe(0);
    expect(hiddenRows).toBe(10);
    expect(hiddenPieces).toBe(10);
  });
});

describe('the order of the equip picker', () => {
  const registry = {
    itemsByBaseId: new Map([
      ['old_helm', { FlatDefenseRating: 10 }],
      ['new_helm', { FlatDefenseRating: 100 }],
    ]),
  } as unknown as ContentRegistry;
  const ids = (pieces: ReturnType<typeof piece>[], wearable = (_: ReturnType<typeof piece>) => true) =>
    strongestFirst(registry, pieces, wearable).map((p) => p.Id);

  it('puts a stronger common piece above a rarer weak one, rarity between equals', () => {
    expect(ids([
      piece(1, { BaseItemId: 'old_helm', QualityTier: 5 }),
      piece(2, { BaseItemId: 'new_helm', QualityTier: 1 }),
      piece(3, { BaseItemId: 'new_helm', QualityTier: 2 }),
      piece(4, { BaseItemId: 'unknown_helm', QualityTier: 1 }),
      piece(5, { BaseItemId: 'unknown_helm', QualityTier: 4 }),
    ])).toEqual([3, 2, 1, 5, 4]);
  });

  it('ranks a tool by its wood before its rarity', () => {
    expect(ids([
      piece(1, { BaseItemId: 'birch_axe_tool', QualityTier: 6 }),
      piece(2, { BaseItemId: 'willow_axe_tool', QualityTier: 1 }),
      piece(3, { BaseItemId: 'birch_axe_tool', QualityTier: 7 }),
    ])).toEqual([2, 3, 1]);
  });

  it('keeps what cannot be worn behind what can, and the row limit cuts after the sort', () => {
    const weak = Array.from({ length: 60 }, (_, i) => piece(i, { BaseItemId: 'old_helm', Affixes: { roll: i } }));
    const pieces = [...weak, piece(100, { BaseItemId: 'new_helm' }), piece(101, { BaseItemId: 'new_helm', QualityTier: 9 })];
    const { rows, hiddenRows } = pickerRows(strongestFirst(registry, pieces, (p) => p.Id !== 101), 50);
    expect(rows[0].piece.Id).toBe(100);
    expect(rows.some((r) => r.piece.Id === 101)).toBe(false);
    expect(hiddenRows).toBe(12);
  });
});
