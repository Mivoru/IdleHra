import { describe, expect, it } from 'vitest';
import type { HuntingEstimate } from '../src/lib/net/rest';
import type { SetSources } from '../src/lib/ui/setSources';
import { bossAdvice, bossPrep, bossTrouble, slotsAt, type AdviceState, type PrepBag, type PrepWorn } from '../src/lib/ui/bossPrep';
import { bossGearProgress } from '../src/lib/ui/victories';

const regionOf = (id: string) => Number(id.split('_')[0].slice(1));
const worn = (SlotIndex: number, region: number, QualityTier: number, AffixRarities: number[] = [1]): PrepWorn => ({
  InstanceId: 100 + SlotIndex, SlotIndex, QualityTier, BaseItemId: `r${region}_x`, AffixRarities,
});
const bag = (Id: number, id: string, QualityTier: number, more: Partial<PrepBag> = {}): PrepBag => ({
  Id, BaseItemId: id, QualityTier, EquippedByCharacterSlot: -1, ...more,
});
const stepOf = (prep: ReturnType<typeof bossPrep>, slot: number) => prep.slots.find((s) => s.slot === slot);

describe('bossPrep', () => {
  // Region 2 asks for rarity 8 of its own region.
  it('names one step per slot', () => {
    const prep = bossPrep(
      2,
      [worn(0, 2, 8), worn(1, 1, 14), worn(2, 2, 5), worn(3, 2, 4)],
      [bag(1, 'r2_helmet_', 9), bag(2, 'r2_gloves_', 6), bag(3, 'r1_boots_', 14)],
      regionOf,
    );
    expect(stepOf(prep, 0)).toMatchObject({ step: 'ready', pieceId: 100 });
    expect(stepOf(prep, 1)).toMatchObject({ step: 'wear', pieceId: 1, tier: 9 });
    expect(stepOf(prep, 2)).toMatchObject({ step: 'fuse', pieceId: 102, tier: 5 });
    expect(stepOf(prep, 3)).toMatchObject({ step: 'fuse', pieceId: 2, tier: 6 });
    // A region 1 piece is no answer to the region 2 boss, however rare.
    expect(stepOf(prep, 5)).toMatchObject({ step: 'find', pieceId: 0 });
    expect(prep.ready).toBe(1);
    expect(prep.of).toBe(8);
  });

  it('does not offer a piece another character wears, or one still locked', () => {
    const prep = bossPrep(2, [], [
      bag(1, 'r2_helmet_', 9, { EquippedByCharacterSlot: 1 }),
      bag(2, 'r2_boots_', 9, { VaultLockRegion: 2 }),
    ], regionOf);
    expect(slotsAt(prep, 'find')).toHaveLength(8);
  });

  it('asks for affixes only on a piece that is otherwise right', () => {
    // Region 4 wants Epic (4) affixes at rarity 10.
    const prep = bossPrep(4, [worn(0, 4, 10, [4, 3]), worn(1, 4, 10, [4, 5]), worn(2, 4, 9, [1])], [], regionOf);
    expect(slotsAt(prep, 'affix').map((s) => s.slot)).toEqual([0]);
    expect(prep.ready).toBe(2);
  });

  it('counts a ready slot exactly as the region wall does', () => {
    for (const region of [1, 2, 3, 4, 5]) {
      const pieces = Array.from({ length: 11 }, (_, slot) => worn(slot, 1 + (slot % 5), 3 + slot, [1 + (slot % 5)]));
      expect(bossPrep(region, pieces, [], regionOf).ready).toBe(bossGearProgress(region, pieces, regionOf).meets);
    }
  });
});

describe('bossTrouble', () => {
  const e = (more: Partial<HuntingEstimate>): HuntingEstimate => ({
    MonsterId: 100, CanDamage: true, SecondsPerKill: 60, SecondsPerKillLow: 50, SecondsPerKillHigh: 70,
    XpPerHour: 1, GoldPerHour: 1, SurvivesWithFood: false, SurvivesWithoutFood: false,
    KillsBeforeDeathWithoutFood: 0, FoodPerHour: 0, FirstWin: 'Unlikely', ...more,
  });

  it('names what fails, and nothing when nothing does', () => {
    expect(bossTrouble(e({}), 2)).toBe('survival');
    expect(bossTrouble(e({ FirstWin: 'FoodRunsOut' }), 2)).toBe('food');
    expect(bossTrouble(e({ CanDamage: false, FirstWin: 'None' }), 2)).toBe('harmless');
    expect(bossTrouble(e({ FirstWin: 'Likely' }), 2)).toBeNull();
    // An older server says nothing, so neither does the card.
    expect(bossTrouble(e({ FirstWin: undefined }), 2)).toBeNull();
  });

  it('blames the time only when the character outlives the hour', () => {
    // Region 2: four times the health for the first win.
    expect(bossTrouble(e({ SecondsPerKill: 1000, SurvivesWithFood: true }), 2)).toBe('slow');
    expect(bossTrouble(e({ SecondsPerKill: 1000 }), 2)).toBe('survival');
    expect(bossTrouble(e({ SurvivesWithFood: true }), 2)).toBe('survival');
  });
});

describe('bossAdvice', () => {
  const set = (SetId: number, Offensive: boolean): SetSources => ({
    SetId, Family: Offensive ? 'light' : 'heavy', Region: 2, Offensive, TierPieces: [2, 3, 5],
    Pieces: ['helmet', 'chest', 'gloves', 'leggings', 'boots'].map((n, i) => ({
      BaseItemId: `r2_${Offensive ? 'light' : 'heavy'}_${n}_`, Slot: i + 1, MonsterIds: [96],
    })),
  });
  const state = (more: Partial<AdviceState> = {}): AdviceState => {
    const s = {
      region: 2, worn: [], bag: [], sets: [set(3, true), set(4, false)], forgeLevel: 1,
      potionsOwned: [], activePotion: null, recipes: [], playerLevel: 30, unmet: () => null, ...more,
    };
    return { ...s, prep: bossPrep(2, s.worn, s.bag, regionOf) };
  };
  const ironbark = 'ironbark_brew_defensive_potion_consumable';
  const recipes = [{ ResultBaseItemId: ironbark, RequiredLevel: 20 }];

  it('gives one main step and at most two others, levels last', () => {
    const all = bossAdvice('survival', state({
      worn: [worn(2, 2, 4)], bag: [bag(1, 'r2_heavy_helmet_', 9), bag(2, 'r2_heavy_boots_', 5)], potionsOwned: [ironbark], recipes, forgeLevel: 8,
    }));
    expect(all).toHaveLength(3);
    expect(all[0]).toMatchObject({ kind: 'set', setId: 4 });
    expect(all[2].kind).toBe('levels');
  });

  it('puts what is owned before what must be found', () => {
    const owned = bossAdvice('survival', state({ potionsOwned: [`strong_${ironbark}`] }));
    expect(owned.map((s) => s.kind)).toEqual(['potion', 'set', 'levels']);
    expect(owned[0].text).toMatch(/^Drink Ironbark Brew/);
    const none = bossAdvice('survival', state({ recipes }));
    expect(none.map((s) => s.kind)).toEqual(['set', 'potion', 'levels']);
    expect(none[1].text).toMatch(/^Brew/);
  });

  it('leaves out a potion at work, and one too high to brew', () => {
    const kinds = (more: Partial<AdviceState>) => bossAdvice('survival', state(more)).map((s) => s.kind);
    expect(kinds({ potionsOwned: [ironbark], activePotion: ironbark })).not.toContain('potion');
    expect(kinds({ recipes, playerLevel: 19 })).not.toContain('potion');
  });

  it('counts only pieces this character can put on', () => {
    const [first] = bossAdvice('survival', state({
      bag: [bag(1, 'r2_heavy_helmet_', 5, { EquippedByCharacterSlot: 1 }), bag(2, 'r2_heavy_boots_', 5, { VaultLockRegion: 2 })],
    }));
    expect(first.text).toContain('You own 0');
  });

  // Seen on the screen: "You own enough" led to two greyed-out Wear buttons.
  it('says what a piece still needs instead of telling the player to wear it', () => {
    const steps = bossAdvice('survival', state({
      bag: [bag(1, 'r2_heavy_helmet_', 9), bag(2, 'r2_heavy_boots_', 9)], unmet: () => 'needs 25 Vigour',
    }));
    expect(steps.map((s) => s.kind)).toEqual(['set', 'levels']);
    expect(steps[0].text).toContain('needs 25 Vigour');
  });

  it('stops naming a set at its top step', () => {
    const full = set(4, false).Pieces.map((p) => ({ ...worn(p.Slot, 2, 8), BaseItemId: p.BaseItemId }));
    expect(bossAdvice('survival', state({ worn: full })).map((s) => s.kind)).toEqual(['levels']);
  });

  it('offers no armour when survival is not what fails', () => {
    const slow = bossAdvice('slow', state({ potionsOwned: [ironbark, 'swiftroot_tea_defensive_potion_consumable'] }));
    expect(slow.map((s) => s.kind)).toEqual(['potion', 'set', 'levels']);
    expect(slow[0].text).toContain('Swiftroot');
    expect(slow[1]).toMatchObject({ setId: 3 });
    expect(bossAdvice('harmless', state({ potionsOwned: ['swiftroot_tea_defensive_potion_consumable'] })).map((s) => s.kind)).toEqual(['set', 'levels']);
    expect(bossAdvice('food', state()).map((s) => s.kind)).toEqual(['larder', 'fish']);
  });
});
