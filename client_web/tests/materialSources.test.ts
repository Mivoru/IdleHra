import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { get } from 'svelte/store';
import { goToNode, materialNodes, offersSource, takeNodeRequest } from '../src/lib/ui/materialSources';
import { recipeCosts } from '../src/lib/ui/craftingCards';
import { requestScreen, screenRequest } from '../src/lib/stores/navigation';
import type { CraftingRecipe } from '../src/lib/net/rest';

const server = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'server');
const read = (...path: string[]) => readFileSync(join(server, ...path), 'utf8');
const content = read('FolkIdle.Server', 'Engine', 'ContentRegistry.cs');
const items = JSON.parse(read('GameData', 'items.json')) as { Id: number; BaseId: string }[];
const nodes = JSON.parse(read('GameData', 'gathering_nodes.json')) as { ActivityId: number }[];
const baseIdOf = new Map(items.map((i) => [i.Id, i.BaseId]));

/** Material -> the nodes whose loot segment holds it, from the server's rows and items.json by ID. */
function serverNodes(): Map<string, { node: number; rare: boolean }[]> {
  const rows = new Map<number, { item: number; weight: number }>();
  for (const m of content.matchAll(/ItemId = (\d+), Weight = (\d+)[^}]*\},\s*\/\/ index (\d+):/g)) {
    rows.set(Number(m[3]), { item: Number(m[1]), weight: Number(m[2]) });
  }
  const found = new Map<string, { node: number; rare: boolean }[]>();
  for (const m of content.matchAll(/\{ ([1234]00[1-5]), \((\d+), (\d+)\) \}/g)) {
    for (let i = 0; i < Number(m[3]); i++) {
      const row = rows.get(Number(m[2]) + i)!;
      const baseId = baseIdOf.get(row.item)!;
      found.set(baseId, [...(found.get(baseId) ?? []), { node: Number(m[1]), rare: row.weight < 50 }]);
    }
  }
  return found;
}

describe('where a material comes from', () => {
  it('names exactly the nodes whose loot rows hold it', () => {
    const truth = serverNodes();
    expect(truth.size).toBe(40);
    for (const item of items) {
      const said = materialNodes(item.BaseId).map((n) => ({ node: n.activityId, rare: n.rare }));
      expect(said, item.BaseId).toEqual(truth.get(item.BaseId) ?? []);
    }
  });

  it('only sends the player to nodes the game has', () => {
    const real = new Set(nodes.map((n) => n.ActivityId));
    for (const item of items) for (const n of materialNodes(item.BaseId)) expect(real.has(n.activityId)).toBe(true);
  });

  it('knows a source for every ingredient of every recipe', () => {
    const ids = [...content.matchAll(/new RecipeDefinition \{[^}]*\}/g)].flatMap((r) =>
      [...r[0].matchAll(/Mat[12]Id = (\d+)/g)].map((m) => Number(m[1])),
    );
    expect(ids.length).toBeGreaterThan(50);
    expect(ids.filter((id) => materialNodes(baseIdOf.get(id) ?? '').length === 0)).toEqual([]);
  });

  it('knows a source for every material a building, commission, Great Work or guild buff charges', () => {
    for (const path of [['Domain', 'Progression', 'VillageManagementEngine.cs'], ['Engine', 'GuildContributionEngine.cs']]) {
      const tiers = [...read('FolkIdle.Server', ...path).matchAll(/\("(\w+)",\s*"(\w+)",\s*"(\w+)",\s*"(\w+)"\)/g)];
      expect(tiers.length, path.at(-1)).toBe(5);
      for (const tier of tiers) for (const id of tier.slice(1, 5)) expect(materialNodes(id).length, id).toBe(1);
    }
  });

  it('does not invent one for gold, monster parts or legacy slugs', () => {
    for (const id of ['gold', 'mat_wolf_hide', 'birch_twig', 'raw_log', 'copper_ore_crafting_material', '']) {
      expect(materialNodes(id), id).toEqual([]);
    }
  });
});

describe('which price lines can be pressed', () => {
  it('only the ones the player is short of and that have a source', () => {
    expect(offersSource({ id: 'birch_log', held: 3, need: 20 })).toBe(true);
    expect(offersSource({ id: 'birch_log', held: 20, need: 20 })).toBe(false);
    expect(offersSource({ id: 'gold', held: 0, need: 20 })).toBe(false);
  });

  it('a recipe asks for its batch, and an unused second slot is no line', () => {
    const recipe = {
      Mat1Id: 442, Mat1BaseItemId: 'yarrow', Mat1CurrentStock: 200, Mat1Count: 150,
      Mat2Id: 0, Mat2BaseItemId: '', Mat2CurrentStock: 0, Mat2Count: 0,
    } as unknown as CraftingRecipe;
    expect(recipeCosts(recipe, 1)).toEqual([{ id: 'yarrow', held: 200, need: 150 }]);
    expect(offersSource(recipeCosts(recipe, 1)[0])).toBe(false);
    expect(offersSource(recipeCosts(recipe, 10)[0])).toBe(true);
  });
});

describe('the way to the node', () => {
  it('opens Gathering on it, once per press', () => {
    goToNode(2003);
    const request = get(screenRequest);
    expect(request).toMatchObject({ screen: 'gathering', focusNodeId: 2003 });
    expect(takeNodeRequest(request)).toBe(2003);
    expect(takeNodeRequest(request)).toBe(0);
    goToNode(2003);
    expect(takeNodeRequest(get(screenRequest))).toBe(2003);
  });

  it('ignores requests for other screens and other parts of Gathering', () => {
    requestScreen('gathering', { tab: 'Mining' });
    expect(takeNodeRequest(get(screenRequest))).toBe(0);
    requestScreen('combat', { focusMonsterId: 91 });
    expect(takeNodeRequest(get(screenRequest))).toBe(0);
    expect(takeNodeRequest(null)).toBe(0);
  });
});
