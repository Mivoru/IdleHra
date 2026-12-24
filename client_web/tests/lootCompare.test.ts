import { describe, it, expect } from 'vitest';
import { compareCandidate, compareDrop, comparisonLine, gonePieces, isUpgrade, pieceTotals, toolTierOf } from '../src/lib/ui/lootCompare';
import { powerMultiplier } from '../src/lib/ui/rarity';
import type { ContentRegistry, ItemDefinition } from '../src/lib/net/content';

const sword: ItemDefinition = { Id: 1, BaseId: 'eq_r1_iron_melee_weapon_slot_sword', RegionTier: 1, BaseValueGold: 1, FlatAttackPower: 20, FlatDefenseRating: 0 };
const helm: ItemDefinition = { Id: 2, BaseId: 'eq_r1_iron_helmet_armor_slot_base', RegionTier: 1, BaseValueGold: 1, FlatAttackPower: 0, FlatDefenseRating: 10 };
const birchAxe: ItemDefinition = { Id: 408, BaseId: 'birch_axe_tool', RegionTier: 1, BaseValueGold: 60, FlatAttackPower: 0, FlatDefenseRating: 0 };
const voidAxe: ItemDefinition = { Id: 433, BaseId: 'voidbark_axe_tool', RegionTier: 5, BaseValueGold: 15360, FlatAttackPower: 0, FlatDefenseRating: 0 };
const registry = {
  items: new Map([[1, sword], [2, helm], [408, birchAxe], [433, voidAxe]]),
  itemsByBaseId: new Map([[sword.BaseId, sword], [helm.BaseId, helm], [birchAxe.BaseId, birchAxe], [voidAxe.BaseId, voidAxe]]),
} as unknown as ContentRegistry;

describe('powerMultiplier mirrors RarityTier.PowerMultiplier', () => {
  it('is 1 at Normal, 2.12 at Transcendent and geometric between', () => {
    expect(powerMultiplier(1)).toBe(1);
    expect(powerMultiplier(14)).toBe(2.12);
    expect(powerMultiplier(7)).toBeCloseTo(Math.pow(2.12, 6 / 13), 10);
  });
});

describe('compareDrop', () => {
  it('scales both sides by rarity, so a rarer copy of the same sword is better', () => {
    const worn = [{ InstanceId: 9, BaseItemId: sword.BaseId, QualityTier: 1, SlotIndex: 0 }];
    const c = compareDrop(registry, sword.BaseId, 7, worn)!;
    expect(c.slotIndex).toBe(0);
    expect(c.attackDelta).toBe(pieceTotals(registry, sword.BaseId, 7).attack - 20);
    expect(c.attackDelta).toBeGreaterThan(0);
    expect(c.tierStep).toBe(6);
    expect(isUpgrade(c)).toBe(true);
    expect(comparisonLine(c)).toMatch(/^\+\d+ ATK · 6 tiers above your Normal$/);
  });

  it('compares against the SAME slot only', () => {
    const worn = [{ InstanceId: 9, BaseItemId: sword.BaseId, QualityTier: 14, SlotIndex: 0 }];
    const c = compareDrop(registry, helm.BaseId, 1, worn)!;
    expect(c.worn).toBeNull();
    expect(c.defenseDelta).toBe(10);
    expect(comparisonLine(c)).toBe('+10 DEF · helmet slot is empty');
  });

  it('says worse when it is worse', () => {
    const worn = [{ InstanceId: 9, BaseItemId: sword.BaseId, QualityTier: 10, SlotIndex: 0 }];
    const c = compareDrop(registry, sword.BaseId, 4, worn)!;
    expect(c.attackDelta).toBeLessThan(0);
    expect(isUpgrade(c)).toBe(false);
    expect(comparisonLine(c)).toContain('6 tiers below your');
  });

  it('sends a same-base, same-rarity copy to the affixes, and is no upgrade', () => {
    const worn = [{ InstanceId: 9, BaseItemId: sword.BaseId, QualityTier: 5, SlotIndex: 0 }];
    const c = compareDrop(registry, sword.BaseId, 5, worn)!;
    expect(comparisonLine(c)).toBe('same base stats - compare affixes');
    expect(isUpgrade(c)).toBe(false);
  });

  it('returns null for something with no slot', () => {
    expect(compareDrop(registry, 'raw_log', 1, [])).toBeNull();
  });
});

describe('compareCandidate (task 138, the slot picker)', () => {
  it('compares a candidate with the piece the slot holds, as a loot row would', () => {
    const worn = { Id: 9, BaseItemId: helm.BaseId, QualityTier: 1 };
    const c = compareCandidate(registry, { BaseItemId: helm.BaseId, QualityTier: 7 }, worn, 1)!;
    expect(c.worn?.InstanceId).toBe(9);
    expect(c.defenseDelta).toBeGreaterThan(0);
    expect(isUpgrade(c)).toBe(true);
    expect(comparisonLine(c)).toMatch(/^\+\d+ DEF · 6 tiers above your Normal$/);
  });

  it('tells two identical-looking candidates apart by rarity step', () => {
    const worn = { Id: 9, BaseItemId: helm.BaseId, QualityTier: 9 };
    const lower = compareCandidate(registry, { BaseItemId: helm.BaseId, QualityTier: 7 }, worn, 1)!;
    expect(isUpgrade(lower)).toBe(false);
    expect(comparisonLine(lower)).toContain('below your');
  });

  it('an empty slot is always an upgrade', () => {
    const c = compareCandidate(registry, { BaseItemId: helm.BaseId, QualityTier: 1 }, null, 1)!;
    expect(isUpgrade(c)).toBe(true);
  });
});

describe('tools compare by their wood (ContentRegistry.GetToolTier)', () => {
  const wornVoid = [{ InstanceId: 9, BaseItemId: voidAxe.BaseId, QualityTier: 1, SlotIndex: 8 }];
  const wornBirch = [{ InstanceId: 9, BaseItemId: birchAxe.BaseId, QualityTier: 6, SlotIndex: 8 }];

  it('reads the tier from the leading wood, longest first', () => {
    expect(toolTierOf('birch_axe_tool')).toBe(1);
    expect(toolTierOf('golden_birch_axe_tool')).toBe(2);
    expect(toolTierOf('whisper_willow_fishing_rod_tool')).toBe(4);
    expect(toolTierOf('voidbark_pickaxe_tool')).toBe(10);
    expect(toolTierOf('normal_axe_tool')).toBe(0);
    expect(toolTierOf(sword.BaseId)).toBeNull();
  });

  it('a rarer tool of a lower wood is not an upgrade', () => {
    const c = compareDrop(registry, birchAxe.BaseId, 6, wornVoid)!;
    expect(c.toolTierStep).toBe(-9);
    expect(isUpgrade(c)).toBe(false);
    expect(comparisonLine(c)).toContain('9 tool tiers below yours');
  });

  it('a common tool of a higher wood is an upgrade', () => {
    const c = compareDrop(registry, voidAxe.BaseId, 1, wornBirch)!;
    expect(c.toolTierStep).toBe(9);
    expect(isUpgrade(c)).toBe(true);
  });

  it('weapons and armour carry no tool step', () => {
    expect(compareDrop(registry, sword.BaseId, 2, [])!.toolTierStep).toBeNull();
  });
});


describe('gonePieces', () => {
  const owned = [{ Id: 5 }, { Id: 9 }];

  it('names the drops an older inventory no longer holds', () => {
    expect([...gonePieces([5, 7, 9], owned)]).toEqual([7]);
  });

  it('leaves a piece newer than the inventory alone, and guesses nothing without one', () => {
    expect(gonePieces([12], owned).size).toBe(0);
    expect(gonePieces([7], undefined).size).toBe(0);
    expect(gonePieces([7], []).size).toBe(0);
  });
});
