import { describe, expect, it } from 'vitest';
import type { ContentRegistry, ItemDefinition } from '../src/lib/net/content';
import type { InventoryEquipment } from '../src/lib/net/rest';
import { notableUpgrades } from '../src/lib/ui/notable';
import { resolveSlotIndex } from '../src/lib/ui/slots';

const sword: ItemDefinition = { Id: 1, BaseId: 'eq_r1_iron_melee_weapon_slot_sword', RegionTier: 1, BaseValueGold: 1, FlatAttackPower: 20, FlatDefenseRating: 0 };
const helm: ItemDefinition = { Id: 2, BaseId: 'eq_r1_iron_helmet_armor_slot_base', RegionTier: 1, BaseValueGold: 1, FlatAttackPower: 0, FlatDefenseRating: 10 };
const registry = {
  items: new Map([[1, sword], [2, helm]]),
  itemsByBaseId: new Map([[sword.BaseId, sword], [helm.BaseId, helm]]),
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
});
