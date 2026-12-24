// Modul: WHAT A MATERIAL IS FOR (2026-12-23), the other half of
// materialSources.ts. The Chest offered "Sell all" on 3,000 Malachite Ore and
// said nowhere that a rare tool or a commission asks for it.
//
// NOTHING IS WRITTEN DOWN HERE. Every line is read off the price list the
// server answers for that screen - recipes, building quotes, commissions,
// Great Works - so a retuned price cannot leave this behind.
import { BUILDINGS } from '../net/commands';
import { prettifyBaseId } from '../net/content';
import type { GreatWork } from '../net/greatWorks';
import type { CraftingRecipe, VillageQuoteBuilding, WorkshopView } from '../net/rest';
import { locationName } from './locations';

export interface MaterialUse {
  key: string;
  /** The screen that charges it. */
  screen: 'village' | 'crafting';
  what: string;
  need: number;
  held: number;
  /** Several things in one line, each at this price. */
  each: boolean;
  /** Why it cannot be bought yet, apart from the materials. '' when it can. */
  locked: string;
}

export interface PriceLists {
  recipes: readonly CraftingRecipe[];
  playerLevel: number;
  buildings: readonly VillageQuoteBuilding[];
  workshop: Pick<WorkshopView, 'WorkshopLevel' | 'Regions'>;
  works: readonly GreatWork[];
}

/** Everything that charges `baseId`: what can be bought now first, in the order of the lists. */
export function materialUses(baseId: string, lists: PriceLists): MaterialUse[] {
  const uses: MaterialUse[] = [];

  for (const b of lists.buildings) {
    const line = b.Lines.find((l) => l.ItemId === baseId);
    if (!line || b.CurrentLevel >= b.AbsoluteMaxLevel) continue;
    const name = BUILDINGS.find((x) => x.id === b.BuildingId)?.name;
    if (!name) continue;
    uses.push({
      key: `building-${b.BuildingId}`,
      screen: 'village',
      what: b.CurrentLevel === 0 ? `Build the ${name}` : `${name} to level ${b.CurrentLevel + 1}`,
      need: line.Quantity,
      held: line.Held,
      each: false,
      locked: b.CurrentLevel >= b.MaxLevel ? 'needs a higher Town Hall' : '',
    });
  }

  // An axe, a pickaxe and a rod of one kind cost the same and open together:
  // one line, not three.
  const recipes = new Map<string, MaterialUse & { names: string[] }>();
  for (const r of lists.recipes) {
    const slot = r.Mat1Id !== 0 && r.Mat1BaseItemId === baseId ? 1 : r.Mat2Id !== 0 && r.Mat2BaseItemId === baseId ? 2 : 0;
    if (slot === 0) continue;
    const need = slot === 1 ? r.Mat1Count : r.Mat2Count;
    const key = `recipe-${r.ProfessionType}-${r.RequiredLevel}-${need}`;
    const known = recipes.get(key);
    if (known) {
      known.names.push(prettifyBaseId(r.ResultBaseItemId));
      continue;
    }
    recipes.set(key, {
      key,
      screen: 'crafting',
      what: '',
      names: [prettifyBaseId(r.ResultBaseItemId)],
      need,
      held: slot === 1 ? r.Mat1CurrentStock : r.Mat2CurrentStock,
      each: false,
      locked: r.RequiredLevel > lists.playerLevel ? `from level ${r.RequiredLevel}` : '',
    });
  }
  for (const { names, ...use } of recipes.values()) {
    uses.push({ ...use, what: names.join(', '), each: names.length > 1 });
  }

  for (const region of lists.workshop.Regions) {
    const line = region.Cost.find((l) => l.ItemId === baseId);
    if (!line) continue;
    uses.push({
      key: `commission-${region.Region}`,
      screen: 'crafting',
      what: `Commission a piece of ${locationName(region.Region)} gear`,
      need: line.Quantity,
      held: line.Held,
      each: false,
      locked: lists.workshop.WorkshopLevel === 0 ? 'needs a Workshop' : region.Unlocked ? '' : 'region not open yet',
    });
  }

  for (const work of lists.works) {
    if (work.NextCost <= 0 || (work.LogItem !== baseId && work.OreItem !== baseId)) continue;
    uses.push({
      key: `work-${work.Region}`,
      screen: 'village',
      what: `Next stage of ${work.Name}`,
      need: Math.max(0, work.NextCost - work.Progress),
      held: work.LogItem === baseId ? work.HeldLog : work.HeldOre,
      each: false,
      locked: '',
    });
  }

  return [...uses.filter((u) => !u.locked), ...uses.filter((u) => u.locked)];
}
