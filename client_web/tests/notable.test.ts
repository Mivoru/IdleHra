import { describe, expect, it } from 'vitest';
import type { ContentRegistry, ItemDefinition } from '../src/lib/net/content';
import type { InventoryEquipment } from '../src/lib/net/rest';
import { notableUpgrades } from '../src/lib/ui/notable';
import { resolveSlotIndex } from '../src/lib/ui/slots';

const sword: ItemDefinition = { Id: 1, BaseId: 'eq_r1_iron_melee_weapon_slot_sword', RegionTier: 1, BaseValueGold: 1, FlatAttackPower: 20, FlatDefenseRating: 0 };
const helm: ItemDefinition = { Id: 2, BaseId: 'eq_r1_iron_helmet_armor_slot_base', RegionTier: 1, BaseValueGold: 1, FlatAttackPower: 0, FlatDefenseRating: 10 };
const sword3: ItemDefinition = { Id: 3, BaseId: 'eq_r3_steel_melee_weapon_slot_sword', RegionTier: 3, BaseValueGold: 1, FlatAttackPower: 80, FlatDefenseRating: 0 };
const birchAxe: ItemDefinition = { Id: 408, BaseId: 'birch_axe_tool', RegionTier: 1, BaseValueGold: 60, FlatAttackPower: 0, FlatDefenseRating: 0 };
const voidAxe: ItemDefinition = { Id: 433, BaseId: 'voidbark_axe_tool', RegionTier: 5, BaseValueGold: 15360, FlatAttackPower: 0, FlatDefenseRating: 0 };
const all = [sword, helm, sword3, birchAxe, voidAxe];
const registry = {
  items: new Map(all.map((d) => [d.Id, d])),
  itemsByBaseId: new Map(all.map((d) => [d.BaseId, d])),
} as unknown as ContentRegistry;

let next = 100;
function piece(base: ItemDefinition, tier: number, wornBy = -1, extra: Partial<InventoryEquipment> = {}): InventoryEquipment {
  return {
    Id: next++,
    BaseItemId: base.BaseId,
    QualityTier: tier,
    IsEquipped: wornBy >= 0,
    EquippedByCharacterSlot: wornBy,
    EquippedInSlotIndex: wornBy >= 0 ? resolveSlotIndex(base.BaseId) : -1,
    Affixes: {},
    IsAffixLocked: false,
    ...extra,
  } as InventoryEquipment;
}

describe('notable drops (masterplan P1-4 part A)', () => {
  it('marks only the best upgrade per slot, not every piece that beats the worn one', () => {
    const worn = piece(sword, 2, 0);
    const better = piece(sword, 5);
    const best = piece(sword, 9);
    const worse = piece(sword, 1);
    const map = notableUpgrades(registry, [worn, better, best, worse], [1]);
    expect([...map.keys()]).toEqual([best.Id]);
    expect(map.get(best.Id)).toEqual([1]);
  });

  it('judges each character against its own gear', () => {
    const mainSword = piece(sword, 9, 0);
    const secondSword = piece(sword, 2, 1);
    const secondHelm = piece(helm, 3, 1);
    const mid = piece(sword, 5);
    const map = notableUpgrades(registry, [mainSword, secondSword, secondHelm, mid], [1, 2]);
    expect(map.get(mid.Id)).toEqual([2]);
  });

  it('counts an empty slot on a dressed character, but skips a character who wears nothing', () => {
    const mainSword = piece(sword, 3, 0);
    const looseHelm = piece(helm, 1);
    const map = notableUpgrades(registry, [mainSword, looseHelm], [1, 2]);
    expect(map.get(looseHelm.Id)).toEqual([1]);
  });

  it('does not mark a piece that is vault-locked or already worn', () => {
    const mainSword = piece(sword, 2, 0);
    const locked = piece(sword, 9, -1, { VaultLockRegion: 3 });
    const map = notableUpgrades(registry, [mainSword, locked], [1]);
    expect(map.size).toBe(0);
  });

  it('ranks tools by their wood, not their rarity', () => {
    const mainSword = piece(sword, 2, 0);
    const wornAxe = piece(birchAxe, 1, 0);
    const rareBirch = piece(birchAxe, 6);
    const commonVoid = piece(voidAxe, 1);
    const alone = notableUpgrades(registry, [mainSword, wornAxe, rareBirch], [1]);
    expect(alone.has(rareBirch.Id)).toBe(true); // same wood, rarer: an upgrade on its own
    const withVoidWorn = notableUpgrades(registry, [mainSword, piece(voidAxe, 1, 0), rareBirch], [1]);
    expect(withVoidWorn.size).toBe(0); // a Rare Birch is not an upgrade over a Voidbark
    const both = notableUpgrades(registry, [mainSword, wornAxe, rareBirch, commonVoid], [1]);
    expect([...both.keys()].filter((id) => id === rareBirch.Id || id === commonVoid.Id)).toEqual([commonVoid.Id]);
  });

  it('does not mark a piece whose attribute minimum is not met yet', () => {
    const mainSword = piece(sword, 2, 0);
    const strong = piece(sword3, 1);
    expect(notableUpgrades(registry, [mainSword, strong], [1], { STR: 0 }).size).toBe(0);
    expect(notableUpgrades(registry, [mainSword, strong], [1], { STR: 50 }).get(strong.Id)).toEqual([1]);
  });

  it('follows a change of gear: taking a piece off makes it a candidate again', () => {
    const helmOn = piece(helm, 4, 0);
    const mainSword = piece(sword, 2, 0);
    const looseHelm = piece(helm, 2);
    expect(notableUpgrades(registry, [mainSword, helmOn, looseHelm], [1]).size).toBe(0);
    const helmOff = { ...helmOn, IsEquipped: false, EquippedByCharacterSlot: -1, EquippedInSlotIndex: -1 };
    const map = notableUpgrades(registry, [mainSword, helmOff, looseHelm], [1]);
    expect([...map.keys()]).toEqual([helmOff.Id]); // the better of the two loose helmets
  });

  it('marks one piece per slot and character in a full chest', () => {
    const gear = [piece(sword, 1, 0), piece(helm, 1, 0), piece(sword, 1, 1), piece(helm, 1, 1), piece(sword, 1, 2), piece(helm, 1, 2)];
    const loose = Array.from({ length: 600 }, (_, i) => piece(i % 2 ? sword : helm, 2 + (i % 7)));
    const map = notableUpgrades(registry, [...gear, ...loose], [1, 2, 3]);
    expect(map.size).toBe(2); // the best sword and the best helmet, shared by all three
    for (const slots of map.values()) expect(slots).toEqual([1, 2, 3]);
  });
});

