import { describe, expect, it } from 'vitest';
import type { ContentRegistry } from '../src/lib/net/content';
import {
  boughtPiece, gainers, gearFromTab, gearTab, nameList, regionToShop, setLoss, slotDroppers, suggestPiece, type OwnedPiece,
} from '../src/lib/ui/gearPath';
import { bossRegionOf, regionBossId } from '../src/lib/ui/victories';

const HOOD = 'eq_linen_hood_helmet_armor_slot_base';
const HELM = 'eq_steel_helm_helmet_armor_slot_base';
const CHEST = 'eq_steel_harness_chest_armor_slot_base';
const SWORD = 'eq_steel_claymore_melee_weapon_slot_base';
const BOW = 'eq_ash_shortbow_range_weapon_slot_base';

const item = (BaseId: string, RegionTier: number, FlatDefenseRating: number) => [BaseId, { BaseId, RegionTier, FlatDefenseRating, FlatAttackPower: 0 }] as const;
const registry = {
  itemsByBaseId: new Map([item(HOOD, 1, 5), item(HELM, 1, 10), item(CHEST, 1, 10)]),
  regions: [[{ Id: 91 }, { Id: 92 }, { Id: 95 }]],
} as unknown as ContentRegistry;
const own = (Id: number, BaseItemId: string, QualityTier: number, who = -1, slot = -1, Affixes = {}): OwnedPiece =>
  ({ Id, BaseItemId, QualityTier, EquippedByCharacterSlot: who, EquippedInSlotIndex: slot, Affixes });
const set = (SetId: number, Family: string, ids: string[]) => ({
  SetId, Family, Region: 1, Offensive: false, TierPieces: [2],
  Pieces: ids.map((BaseItemId, Slot) => ({ BaseItemId, Slot, MonsterIds: [] })),
});

describe('the way from a gear slot to a better piece', () => {
  it('carries the slot, the region and the boss through the request tab', () => {
    const trip = { slot: 1, region: 2, bossId: 100 };
    expect(gearFromTab(gearTab(trip))).toEqual(trip);
    const wanted = { ...trip, piece: 'eq_linen_hood_helmet_armor_slot_base' };
    expect(gearFromTab(gearTab(wanted))).toEqual(wanted);
    expect(gearFromTab(`${gearTab(wanted)}:9`)).toBeNull();
    for (const other of [null, 'gear', 'set:3', 'gear:', 'gear:1:2', 'gear:11:1:0', 'gear:1:6:0', 'gear:x:1:0', 'gear::1:0']) {
      expect(gearFromTab(other), String(other)).toBeNull();
    }
  });

  it('shops in the deepest open region, and in none for a tool', () => {
    expect(regionToShop(1, 3)).toBe(3);
    expect(regionToShop(1, 0)).toBe(1);
    expect(regionToShop(8, 3)).toBe(0);
  });

  it('names a boss for each region, the one bossRegionOf reads back', () => {
    for (let r = 1; r <= 5; r++) expect(bossRegionOf(regionBossId(r))).toBe(r);
    expect(regionBossId(0)).toBe(0);
  });

  it('says for whom a piece is better: each against their own', () => {
    const worn = [own(1, HELM, 9, 0, 1), own(2, HOOD, 1, 1, 1)];
    const people = [{ slot: 1 }, { slot: 2 }, { slot: 3 }];
    expect(gainers(registry, { BaseItemId: HELM, QualityTier: 4 }, worn, people).map((p) => p.slot)).toEqual([2, 3]);
    expect(nameList(['Anna', 'Bo', 'Cyr'])).toBe('Anna, Bo and Cyr');
  });

  it('warns when the piece would end a set bonus', () => {
    const sets = [set(1, 'linen', [HOOD, 'eq_linen_shroud_chest_armor_slot_base'])];
    const worn = [own(1, HOOD, 1, 0, 1), own(2, 'eq_linen_shroud_chest_armor_slot_base', 1, 0, 2)];
    expect(setLoss(sets, worn, 1, HELM)).toMatch(/ends your Linen set bonus/i);
    expect(setLoss(sets, worn, 2, HELM)).toBeNull();
  });

  it('finds the bought piece by what is new, not by a twin already owned', () => {
    const purchase = { piece: { BaseItemId: HELM, QualityTier: 4, Affixes: { 'a@1': 2, 'b@1': 3 } }, ownedBefore: new Set([1]) };
    const twin = own(1, HELM, 4, -1, -1, { 'a@1': 2, 'b@1': 3 });
    expect(boughtPiece([twin], purchase)).toBeNull();
    expect(boughtPiece([twin, own(2, HELM, 4, -1, -1, { 'a@1': 9 })], purchase)).toBeNull();
    expect(boughtPiece([twin, own(3, HELM, 4, -1, -1, { 'b@1': 3, 'a@1': 2 })], purchase)?.Id).toBe(3);
    expect(boughtPiece([twin], null)).toBeNull();
  });

  it('offers the goal set first, then the same kind of weapon, then the set worn most', () => {
    const pieces = [HOOD, HELM, CHEST, BOW, SWORD].map((BaseItemId) => ({ BaseItemId }));
    const sets = [set(1, 'linen', [HOOD]), set(2, 'steel', [HELM, CHEST])];
    expect(suggestPiece(pieces, 1, [CHEST], sets, 1)?.BaseItemId).toBe(HOOD);
    expect(suggestPiece(pieces, 1, [CHEST], sets, null)?.BaseItemId).toBe(HELM);
    expect(suggestPiece(pieces, 0, ['eq_hunter_dagger_melee_weapon_slot_base'], sets, null)?.BaseItemId).toBe(SWORD);
    expect(suggestPiece(pieces, 7, [], sets, null)).toBeNull();
  });

  it('names the monsters of a slot in map order, without other slots', () => {
    expect(slotDroppers({ [HOOD]: [95, 91], [HELM]: [91], [CHEST]: [92] }, registry, 1, 1)).toEqual([91, 95]);
    expect(slotDroppers({ [HOOD]: [91] }, registry, 1, 2)).toEqual([]);
  });
});
