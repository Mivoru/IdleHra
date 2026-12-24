import { describe, it, expect } from 'vitest';
import {
  buildFusionRows,
  fusionFeeCeiling,
  hiddenByPending,
  piecesFor,
  rarityProgress,
  copiesShort,
  formatProgressPct,
  unitsOf,
  rerollHint,
  settlePending,
  type FusionPiece,
} from '../src/lib/ui/fusionRows';

const AXE = 'eq_birch_axe_tool_slot_base';
const HELM = 'eq_sentry_helm_helmet_armor_slot_base';
const SWORD = 'eq_iron_sword_melee_weapon_slot_base';

let nextId = 1;
function piece(base: string, tier: number, extra: Partial<FusionPiece> = {}): FusionPiece {
  return { Id: nextId++, BaseItemId: base, QualityTier: tier, IsAffixLocked: false, Affixes: {}, ...extra };
}

describe('buildFusionRows (task 100)', () => {
  it('makes one row per item, offering the highest rarity that has three', () => {
    const owned = [piece(HELM, 1), piece(HELM, 1), piece(HELM, 1), piece(HELM, 4), piece(HELM, 4), piece(HELM, 4), piece(HELM, 4)];
    const rows = buildFusionRows(owned, new Set(), new Set(), 14);

    expect(rows).toHaveLength(1);
    expect(rows[0].counts).toEqual([
      { tier: 4, count: 4 },
      { tier: 1, count: 3 },
    ]);
    expect(rows[0].next?.tier).toBe(4);
    expect(rows[0].stack?.tier).toBe(1);
    expect(rows[0].total).toBe(7);
  });

  it('keeps the best-rolled piece as the target', () => {
    const plain = piece(HELM, 2);
    const rolled = piece(HELM, 2, { Affixes: { a: 1, b: 2 } });
    const other = piece(HELM, 2);
    const [row] = buildFusionRows([plain, rolled, other], new Set(), new Set(), 14);

    expect(row.next?.target).toBe(rolled.Id);
    expect(row.next?.sacrifices).toEqual([plain.Id, other.Id]);
  });

  it('never offers a worn or locked piece, and puts the worn line first even with nothing to fuse', () => {
    const worn = piece(SWORD, 6);
    const locked = [piece(AXE, 1, { IsAffixLocked: true }), piece(AXE, 1), piece(AXE, 1)];
    const helms = [piece(HELM, 1), piece(HELM, 1), piece(HELM, 1)];
    const rows = buildFusionRows([worn, ...locked, ...helms], new Set([worn.Id]), new Set(), 14);

    expect(rows.map((r) => r.baseItemId)).toEqual([SWORD, HELM]);
    expect(rows[0].worn).toBe(true);
    expect(rows[0].wornTier).toBe(6);
    expect(rows[0].next).toBeNull();
    // Two unlocked axes are not a fusion.
    expect(rows.find((r) => r.baseItemId === AXE)).toBeUndefined();
  });

  it('offers nothing at the top of the ladder', () => {
    const rows = buildFusionRows([piece(HELM, 14), piece(HELM, 14), piece(HELM, 14)], new Set(), new Set(), 14);
    expect(rows).toHaveLength(0);
  });

  it('skips pieces a fusion in flight has claimed', () => {
    const trio = [piece(HELM, 1), piece(HELM, 1), piece(HELM, 1)];
    const rest = [piece(HELM, 1), piece(HELM, 1)];
    const hidden = new Set(trio.map((p) => p.Id));
    const rows = buildFusionRows([...trio, ...rest], new Set(), hidden, 14);

    // Two left is not a fusion; the claimed three are never re-sent.
    expect(rows).toHaveLength(0);
  });
});

describe('the in-flight ledger: the quick second Fuse', () => {
  it('hides a sent fusion until the list stops holding its sacrifices', () => {
    const entry = { target: 1, sacrifices: [2, 3], expiresAt: 10_000 };

    expect([...hiddenByPending([entry], 0)].sort()).toEqual([1, 2, 3]);
    // The stale list (fetched before the commit) still holds them: kept.
    expect(settlePending([entry], new Set([1, 2, 3, 4]), 100)).toHaveLength(1);
    // The fresh list has the target (one rarity up) and not the sacrifices.
    expect(settlePending([entry], new Set([1, 4]), 200)).toHaveLength(0);
  });

  it('gives a refused fusion its pieces back when the entry expires', () => {
    const entry = { target: 1, sacrifices: [2, 3], expiresAt: 10_000 };
    expect(hiddenByPending([entry], 10_000).size).toBe(0);
    expect(settlePending([entry], new Set([1, 2, 3]), 10_001)).toHaveLength(0);
  });
});

describe('fusionFeeCeiling', () => {
  it('is BaseGoldCost * 2.5^tier, rounded up (10,000 and 2.5 since 2026-10-07)', () => {
    expect(fusionFeeCeiling(1)).toBe(25_000);
    expect(fusionFeeCeiling(8)).toBe(Math.ceil(10_000 * Math.pow(2.5, 8)));
  });
});

describe('rarityProgress: how far the spares are from the next rarity (Variant A)', () => {
  it('values a piece in Normal pieces along the 3, 3, ..., 4, 5 ladder', () => {
    expect([1, 2, 3, 7, 8, 12, 13, 14].map(unitsOf)).toEqual([1, 3, 9, 729, 2187, 177147, 708588, 3542940]);
  });

  // Greedy fusion by hand: carry upward, tier by tier, as the Forge does.
  function fusesTo(counts: Map<number, number>, target: number): boolean {
    const c = new Map(counts);
    for (let t = 1; t < target; t++) {
      const have = c.get(t) ?? 0;
      c.set(t + 1, (c.get(t + 1) ?? 0) + Math.floor(have / piecesFor(t)));
    }
    for (let t = target; t <= 14; t++) if ((c.get(t) ?? 0) > 0) return true;
    return false;
  }

  it('reaches 1 exactly when greedy fusion would make the target (random stacks)', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let n = 0; n < 2000; n++) {
      const counts = new Map<number, number>();
      const tiers = 1 + Math.floor(rnd() * 4);
      for (let i = 0; i < tiers; i++) {
        const t = 1 + Math.floor(rnd() * 13);
        counts.set(t, (counts.get(t) ?? 0) + Math.floor(rnd() * 7));
      }
      const list = [...counts.entries()].filter(([, k]) => k > 0).map(([tier, count]) => ({ tier, count }));
      if (list.length === 0) continue;
      const p = rarityProgress(list, 0, 14)!;
      expect(p.fraction >= 1).toBe(fusesTo(counts, p.target));
      // The target is the FIRST rarity out of reach: one below it is made
      // (or is the best piece already held).
      const best = Math.max(...list.map((c) => c.tier));
      if (p.target < 14) expect(fusesTo(counts, p.target)).toBe(false);
      if (p.target > best + 1) expect(fusesTo(counts, p.target - 1)).toBe(true);
    }
  });

  it('aims past what the stack already makes', () => {
    // Three Commons make an Uncommon (the Fuse says so); the bar is about the Rare: 9 of 27.
    expect(rarityProgress([{ tier: 2, count: 3 }], 0, 14)).toMatchObject({ target: 4, units: 9, needed: 27 });
    // Nine Normals are 9 units too: they make an Uncommon, a third of a Rare.
    expect(rarityProgress([{ tier: 1, count: 9 }], 0, 14)).toMatchObject({ target: 4, units: 9, needed: 27 });
  });

  it('aims one above the worn piece and counts the spares below it', () => {
    // Worn Legendary; spares 2 Legendary + 3 Epic = 2*729 + 3*243 of the 2,187 a Mythic costs.
    const p = rarityProgress([{ tier: 7, count: 1 }, { tier: 6, count: 3 }], 7, 14)!;
    expect(p.target).toBe(8);
    expect(p.units).toBe(729 + 3 * 243);
    expect(p.needed).toBe(2187);
    expect(p.fraction).toBeCloseTo(1458 / 2187, 5);
  });

  it('aims above the best piece owned, says ready at the ceiling, and stops there', () => {
    // A spare Relic above a worn Mythic: the next step is an Ancient, and the Relic is a third of one.
    expect(rarityProgress([{ tier: 9, count: 1 }], 8, 14)).toMatchObject({ target: 10, units: 6561, needed: 19683, ready: 0 });
    // The Forge's ceiling caps the target: a spare already there is ready,
    // and a stack that makes it is full.
    expect(rarityProgress([{ tier: 12, count: 1 }], 0, 12)).toMatchObject({ target: 12, ready: 1, fraction: 1 });
    expect(rarityProgress([{ tier: 11, count: 3 }], 0, 12)).toMatchObject({ target: 12, ready: 0, fraction: 1 });
    expect(rarityProgress([{ tier: 3, count: 1 }], 14, 14)).toBeNull();
    expect(rarityProgress([], 5, 14)).toBeNull();
    expect(rarityProgress([{ tier: 14, count: 2 }], 0, 14)).toMatchObject({ target: 14, ready: 2 });
  });

  it('is carried on every row buildFusionRows returns', () => {
    const owned = [
      { Id: 1, BaseItemId: 'eq_doom_crown_helmet_armor_slot_base', QualityTier: 6, IsAffixLocked: false },
      { Id: 2, BaseItemId: 'eq_doom_crown_helmet_armor_slot_base', QualityTier: 5, IsAffixLocked: false },
      { Id: 3, BaseItemId: 'eq_doom_crown_helmet_armor_slot_base', QualityTier: 7, IsAffixLocked: false },
    ];
    const rows = buildFusionRows(owned, new Set([3]), new Set(), 14);
    expect(rows).toHaveLength(1);
    expect(rows[0].progress).toMatchObject({ target: 8, units: 243 + 81, needed: 2187 });
  });
});

describe('formatProgressPct', () => {
  it('floors, never shows 100% short of a piece, and shows <1% for a start', () => {
    expect(formatProgressPct(0.999)).toBe('99%');
    expect(formatProgressPct(1)).toBe('100%');
    expect(formatProgressPct(0.004)).toBe('<1%');
    expect(formatProgressPct(0)).toBe('0%');
    expect(formatProgressPct(0.62)).toBe('62%');
  });
});

describe('copiesShort: the distance as a number of copies (signposts, 2026-12-16)', () => {
  it('Common spares toward a Rare: the copies of the bulk rarity that close the gap', () => {
    // 3 Common = 9 of the 27 a Rare costs; 6 more Common make 27.
    const counts = [{ tier: 2, count: 3 }];
    const p = rarityProgress(counts, 0, 14)!;
    expect(p.target).toBe(4);
    expect(copiesShort(p, counts)).toEqual({ tier: 2, copies: 6 });
  });

  it('a mixed stack is counted in its lowest rarity, rounded up', () => {
    // 1 Uncommon (9) + 1 Common (3) = 12 of 27 toward a Rare: 15 short = 5 Common.
    const counts = [{ tier: 3, count: 1 }, { tier: 2, count: 1 }];
    const p = rarityProgress(counts, 0, 14)!;
    expect(p.target).toBe(4);
    expect(copiesShort(p, counts)).toEqual({ tier: 2, copies: 5 });
    // 2 Normal toward the next rarity up, a Common (3): 1 more Normal.
    const normals = [{ tier: 1, count: 2 }];
    expect(rarityProgress(normals, 0, 14)!.target).toBe(2);
    expect(copiesShort(rarityProgress(normals, 0, 14), normals)).toEqual({ tier: 1, copies: 1 });
  });

  it('says nothing when the spares already make the target or there is nothing to count', () => {
    const atCap = [{ tier: 11, count: 3 }];
    expect(copiesShort(rarityProgress(atCap, 0, 12), atCap)).toBeNull();
    expect(copiesShort(null, [])).toBeNull();
  });

  it('adding the copies it names always reaches the target', () => {
    for (let tier = 1; tier <= 10; tier++) {
      for (let count = 1; count < 3; count++) {
        const counts = [{ tier, count }];
        const p = rarityProgress(counts, 0, 14)!;
        const short = copiesShort(p, counts)!;
        const after = [{ tier, count: count + short.copies }];
        const q = rarityProgress(after, 0, p.target)!;
        expect(q.units + q.ready * unitsOf(p.target)).toBeGreaterThanOrEqual(p.needed);
        const fewer = [{ tier, count: count + short.copies - 1 }];
        expect(rarityProgress(fewer, 0, p.target)!.units).toBeLessThan(p.needed);
      }
    }
  });
});

describe('rerollHint', () => {
  const rolled = { Affixes: { str: 3 }, RerollGoldCost: 10 };

  it('quotes both server prices when a fusion makes rerolls dearer', () => {
    const p = { ...piece(HELM, 4, rolled), RerollGoldCostAfterFusion: 30 };
    expect(rerollHint(p)).toEqual({ itemId: p.Id, baseItemId: HELM, now: 10, after: 30 });
  });

  it('says nothing without a dearer price, without affixes, or without a piece', () => {
    expect(rerollHint(piece(HELM, 4, rolled))).toBeNull();
    expect(rerollHint({ ...piece(HELM, 4, rolled), RerollGoldCostAfterFusion: 10 })).toBeNull();
    expect(rerollHint({ ...piece(HELM, 4, { ...rolled, Affixes: {} }), RerollGoldCostAfterFusion: 30 })).toBeNull();
    expect(rerollHint(null)).toBeNull();
  });
});
