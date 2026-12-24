import { describe, expect, it } from 'vitest';
import { materialUses, type PriceLists } from '../src/lib/ui/materialUses';
import type { CraftingRecipe, VillageQuoteBuilding, WorkshopView } from '../src/lib/net/rest';
import { GUILD_BUFF_COST_PER_MATERIAL } from '../src/lib/ui/wikiData';
import type { GreatWork } from '../src/lib/net/greatWorks';

const recipe = (result: string, level: number, m1: [string, number, number], m2: [string, number, number] | null = null) =>
  ({
    ResultBaseItemId: result, ProfessionType: 3, RequiredLevel: level,
    Mat1Id: 1, Mat1BaseItemId: m1[0], Mat1Count: m1[1], Mat1CurrentStock: m1[2],
    Mat2Id: m2 ? 2 : 0, Mat2BaseItemId: m2?.[0] ?? '', Mat2Count: m2?.[1] ?? 0, Mat2CurrentStock: m2?.[2] ?? 0,
  }) as CraftingRecipe;
const building = (id: number, level: number, max: number, need: number, held: number) =>
  ({ BuildingId: id, CurrentLevel: level, MaxLevel: max, AbsoluteMaxLevel: 12, UpgradeSeconds: 1, Lines: [{ ItemId: 'birch_log', Quantity: need, Held: held }] }) as VillageQuoteBuilding;
const region = (n: number, unlocked: boolean) =>
  ({ Region: n, Unlocked: unlocked, Cost: [{ ItemId: 'birch_log', Quantity: 3000, Held: 50 }] }) as WorkshopView['Regions'][number];
const work = (progress: number, next: number) =>
  ({ Region: 1, Name: 'Birchwood Cairn', NextCost: next, Progress: progress, LogItem: 'birch_log', OreItem: 'copper_ore', HeldLog: 50, HeldOre: 9 }) as GreatWork;

const lists = (over: Partial<PriceLists> = {}): PriceLists => ({
  recipes: [], playerLevel: 10, buildings: [], workshop: { WorkshopLevel: 1, Regions: [] }, works: [], guild: null, ...over,
});

describe('what a material is for', () => {
  it('joins the tools that cost the same into one line, and keeps a dearer one apart', () => {
    const uses = materialUses('birch_log', lists({
      recipes: [
        recipe('birch_axe_tool', 1, ['birch_log', 20, 50], ['copper_ore', 20, 9]),
        recipe('birch_pickaxe_tool', 1, ['birch_log', 20, 50], ['copper_ore', 20, 9]),
        recipe('big_axe_tool', 1, ['birch_log', 40, 50]),
      ],
    }));
    expect(uses.map((u) => [u.what, u.need, u.held, u.each])).toEqual([['Birch Axe, Birch Pickaxe', 20, 50, true], ['Big Axe', 40, 50, false]]);
  });

  it('reads the second material of a recipe with its own count and stock', () => {
    const [use] = materialUses('copper_ore', lists({ recipes: [recipe('birch_axe_tool', 1, ['birch_log', 20, 50], ['copper_ore', 7, 9])] }));
    expect([use.need, use.held]).toEqual([7, 9]);
  });

  it('puts what can be bought now before what is still locked, and says why', () => {
    const uses = materialUses('birch_log', lists({
      recipes: [recipe('late_axe_tool', 30, ['birch_log', 20, 50])],
      buildings: [building(1, 5, 5, 100, 50), building(3, 4, 5, 100, 50)],
      workshop: { WorkshopLevel: 1, Regions: [region(1, true), region(2, false)] },
      works: [work(400, 1000)],
    }));
    expect(uses.map((u) => [u.key, u.locked])).toEqual([
      ['building-3', ''], ['commission-1', ''], ['work-1', ''],
      ['building-1', 'needs a higher Town Hall'], ['recipe-3-30-20', 'from level 30'], ['commission-2', 'region not open yet'],
    ]);
    expect(uses.find((u) => u.key === 'work-1')!.need).toBe(600);
  });

  it('asks a guild member for what the depot still lacks of a buff', () => {
    const guild = (member: boolean, depot: Record<string, number>) => ({ member, depot, stock: { birch_log: 50 } });
    const ask = (id: string, g: PriceLists['guild']) => materialUses(id, lists({ guild: g })).map((u) => [u.what, u.need, u.held, u.locked]);
    const what = 'Donate for a tier 1 guild buff';
    const full = GUILD_BUFF_COST_PER_MATERIAL;
    expect(ask('birch_log', guild(true, { birch_log: 1000 }))).toEqual([[what, full - 1000, 50, '']]);
    expect(ask('birch_log', guild(true, { birch_log: full }))).toEqual([[what, full, 50, 'your guild has enough']]);
    expect(ask('birch_log', guild(false, {}))).toEqual([[what, full, 50, 'needs a guild']]);
    expect(ask('birch_log', null)).toEqual([]);
    expect(ask('stone', guild(true, {}))).toEqual([]);
  });

  it('leaves out what is finished, and answers nothing for a material nobody asks for', () => {
    expect(materialUses('birch_log', lists({ buildings: [building(3, 12, 12, 100, 50)], works: [work(0, 0)] }))).toEqual([]);
    expect(materialUses('stone', lists({ buildings: [building(3, 4, 5, 100, 50)], works: [work(0, 10)] }))).toEqual([]);
  });
});
