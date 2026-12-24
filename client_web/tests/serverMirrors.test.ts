import { describe, it, expect } from 'vitest';
import * as wiki from '../src/lib/ui/wikiData';
import {
  APTITUDE_MILESTONE_AT,
  APTITUDE_MILESTONES,
  aptitudeBonusPercent,
  APTITUDE_MAX,
  APTITUDE_VILLAGE_CEILING,
  EXPEDITION_THIRD_SLOT_GROUNDS,
  EXPEDITION_MAX_BOUGHT_SLOTS,
  EXPEDITION_SILVER_AT_8H_PCT,
  EXPEDITION_GOLD_AT_12H_PCT,
  EXPEDITION_APTITUDE_BONUS_MAX,
  EXPEDITION_PROVISION_PCT,
  GUARANTEED_GROWTH,
  CATCH_UP_GAP,
} from '../src/lib/net/commands';
import { MAX_MARKET_PRICE, MAX_FORGE_LEVEL } from '../src/lib/net/commands';
import { SET_REFERENCE_TIER, SET_MAX_SCALE, SET_MIN_SCALE } from '../src/lib/ui/setScale';
import { refineCost, REFINE_OPERATION } from '../src/lib/net/commands';
import { KNOWN_AFFIX_IDS, RETIRED_AFFIX_IDS } from '../src/lib/ui/affixes';
import { SKILL_PROC, SKILL_CALLOUTS } from '../src/lib/ui/skillProcs';
import { LANGUAGES } from '../src/lib/ui/i18n';
import {
  FIRST_CLEAR_HP_MULTIPLIERS,
  FIRST_CLEAR_TROPHY_TIER,
  firstClearChest,
  FIRST_CLEAR_ATTACK_MULTIPLIERS,
  BOSS_REQUIRED_AFFIX_RARITY,
  BOSS_REQUIRED_QUALITY_TIER,
} from '../src/lib/ui/victories';
import { LOW_XP_PAID_PCT, LOW_XP_REGIONS_BELOW } from '../src/lib/ui/regionPay';
import { TIER_STYLES } from '../src/lib/ui/leaderboardTiers';
import { GUILD_JOIN_MIN_LEVEL, BLOODLINE_NEAR_LEVEL } from '../src/lib/ui/unlocks';
import { FOOD_HEAL_PCT_PER_TIER } from '../src/lib/net/content';
import { LEVEL_CURVE_BASE, LEVEL_CURVE_GROWTH, LEVEL_CURVE_OPENING_LOG, LEVEL_CURVE_OPENING_TAU, xpToNextLevel } from '../src/lib/ui/levelCurve';
import { nextBossMonday, nextStrikeRefill } from '../src/lib/net/commands';
import {
  VILLAGE_UPGRADE_BASE_SECONDS,
  VILLAGE_UPGRADE_GROWTH,
  VILLAGE_UPGRADE_MAX_SECONDS,
  villageUpgradeDurationSeconds,
} from '../src/lib/net/commands';
import { ATTRIBUTE_MILESTONES, ATTRIBUTE_THRESHOLDS, ATTRIBUTE_CURVES, EQUIP_REQUIREMENT_PER_REGION_TIER, equipRequirement } from '../src/lib/net/commands';
import {
  selectableAptitudeCount,
  clampSelectionMask,
  upMutationPercent,
  bestVillagerAptitudeFor,
  SELECTION_UNLOCK_LEVELS,
  APTITUDES,
} from '../src/lib/net/commands';
import { APTITUDE_LABELS } from '../src/lib/ui/aptitudes';
import { AFFIX_RARITY_NAMES } from '../src/lib/ui/affixes';
import { RARITY_TIER_NAMES, RARITY_DROP_SHARE, MAX_QUALITY_TIER } from '../src/lib/ui/rarity';
import { readFileSync } from 'node:fs';
import { ROSTER_SLOTS } from '../src/lib/ui/familyNext';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Modul: THE CLIENT COPIES NINE OF THE SERVER'S NUMBERS BY HAND, and nothing
// held them together.
//
// Screens have to show a price before the player commits to it, and a rate
// before they choose a node - so the reroll fee, the fusion fee, the village
// cost, the gathering speed curve and the first-clear multiplier all exist
// twice: once as the rule, once as the preview. That is a legitimate design
// (the wire carries state, not formulas) with one failure mode, and it is
// silent: change the rule, and the preview keeps confidently quoting the old
// answer.
//
// It has already happened twice in one week. Mastery became a percentage and
// the gathering screen went on subtracting ticks, so every rate it printed was
// wrong. The fusion fee dropped fivefold and the forge kept quoting the old
// one. Neither broke a test, because every test checked each side against
// itself.
//
// This reads the C# and compares. It is deliberately a REGEX over source
// rather than anything cleverer: the constants are one-liners, the failure it
// prevents is a number changing in one place, and a test that needs a build
// step to run is a test that gets skipped.
const here = dirname(fileURLToPath(import.meta.url));
const serverRoot = join(here, '..', '..', 'server', 'FolkIdle.Server');
const clientRoot = join(here, '..', 'src');

const read = (...parts: string[]) => readFileSync(join(...parts), 'utf8');

/** The first capture of `pattern`, as a number. Fails loudly if absent. */
function num(source: string, pattern: RegExp, what: string): number {
  const match = source.match(pattern);
  if (!match) throw new Error(`could not find ${what} - the pattern needs updating, not deleting`);
  // Digit separators (5_000_000) are legal in both languages; Number() reads them as NaN.
  const value = Number(match[1].replace(/_/g, ''));
  if (Number.isNaN(value)) throw new Error(`${what} is not a number: ${match[1]}`);
  return value;
}

/** The source from `marker` onward, so a pattern cannot match a different
 *  switch elsewhere in the same file. */
function after(source: string, marker: string, what: string): string {
  const at = source.indexOf(marker);
  if (at < 0) throw new Error(`could not find ${what} - the pattern needs updating, not deleting`);
  return source.slice(at, at + 1200);
}

/**
 * The numbers out of a C# array initialiser - `{ 3.0f, 4.0f, ... }` - so a
 * client table can be compared element by element against the server's own
 * source. Same reasoning as `num` above: a regex over a one-line initialiser
 * needs no build step, and a test that needs one gets skipped.
 */
function floatArray(source: string, pattern: RegExp, label: string): number[] {
  const match = source.match(pattern);
  if (!match) throw new Error(`${label}: no match for ${pattern}`);
  return match[1]
    .split(',')
    .map((part) => part.trim().replace(/f$/, ''))
    .filter((part) => part.length > 0)
    .map((part) => Number(part));
}

describe('the numbers the client mirrors still match the server', () => {
  // Modul: THIS TEST USED TO GUARD A FORMULA NEITHER SIDE HAD ANY MORE.
  //
  // It compared a client `REROLL_BASE_FEE`/`REROLL_FEE_GROWTH` pair against the
  // server's `RerollGoldBase`/`RerollGoldItemTierGrowth`, i.e. the old
  // `100 * 1.35^(itemTier-1)` curve. That curve is gone: the server charges a
  // flat per-REGION table now, and the client had already followed it. So the
  // client constants did not exist, the test threw its own "pattern needs
  // updating" error on every run, and the two server constants sat unreferenced
  // - a guard that fails constantly guards nothing, because the failure stops
  // being information.
  //
  // The repair is to compare what both sides ACTUALLY use: the five-entry
  // region table, entry by entry. Note the two are keyed on regionTier (1-5,
  // via AffixRerollEngine.ResolveRegionTier), NOT on the fourteen-step item
  // rarity - the names in the old constants were the misleading part.
  // Modul: THE FORGE NO LONGER MIRRORS THE PRICE (2026-11-03). Its copy of
  // the region table was deleted when the server started sending each piece's
  // price (AffixRerollEngine.GoldCostFor); the region table's remaining copy is
  // the Wiki's, compared in wiki.test.ts. The rarity factor is new and is
  // compared here, entry by entry.
  it('the roster slots a newborn fills before the bench', () => {
    const slots = read(serverRoot, 'Domain', 'Combat', 'CharacterSlotEngine.cs');
    expect(ROSTER_SLOTS).toBe(num(slots, /MaxCharacterSlots = (\d+);/, 'MaxCharacterSlots'));
  });

  it('expeditions: the third slot level and the bought-slot cap', () => {
    const rules = read(serverRoot, 'Engine', 'ExpeditionRules.cs');
    expect(EXPEDITION_THIRD_SLOT_GROUNDS).toBe(num(rules, /ThirdSlotGroundsLevel = (\d+);/, 'ThirdSlotGroundsLevel'));
    expect(EXPEDITION_MAX_BOUGHT_SLOTS).toBe(num(rules, /MaxBoughtSlots = (\d+);/, 'MaxBoughtSlots'));
    expect(EXPEDITION_GOLD_AT_12H_PCT).toBe(num(rules, />= 12 => roll0To99 < (\d+) \+ bonus/, '12 h Gold odds'));
    expect(EXPEDITION_SILVER_AT_8H_PCT).toBe(num(rules, />= 8 => roll0To99 < (\d+) \+ bonus/, '8 h Silver odds'));
    expect(EXPEDITION_APTITUDE_BONUS_MAX).toBe(num(rules, /\(aptitudeTotal - 16\) \* (\d+) \//, 'aptitude bonus max'));
    expect(EXPEDITION_PROVISION_PCT).toBe(num(rules, /ProvisionUpgradePct = (\d+);/, 'ProvisionUpgradePct'));
  });

  it('lineage: sure growth and its catch-up gap', () => {
    const b = read(serverRoot, 'Engine', 'BreedingAptitudes.cs');
    expect(GUARANTEED_GROWTH).toBe(num(b, /GuaranteedGrowth = (\d+);/, 'GuaranteedGrowth'));
    expect(CATCH_UP_GAP).toBe(num(b, /CatchUpGap = (\d+);/, 'CatchUpGap'));
  });

  it('lineage: the aptitude milestones', () => {
    const server = read(serverRoot, 'Engine', 'AptitudeMilestones.cs');
    const at = server.match(/Thresholds = \{ ([\d, ]+) \}/)![1].split(',').map((x) => Number(x.trim()));
    expect([...APTITUDE_MILESTONE_AT]).toEqual(at);
    const arrays: Record<string, string> = { crit: 'Aptitude_Strength', yield: 'Aptitude_Skill', block: 'Aptitude_Endurance', gold: 'Aptitude_Fortune' };
    for (const [name, field] of Object.entries(arrays)) {
      const m = server.match(new RegExp(`string\\[\\] ${name} = \\{ ([^}]+) \\}`))!;
      const effects = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
      expect(APTITUDE_MILESTONES[field].effects, field).toEqual(effects);
    }
    for (const [field, label] of Object.entries({ Aptitude_Strength: 'Strength', Aptitude_Skill: 'Skill', Aptitude_Endurance: 'Endurance', Aptitude_Fortune: 'Fortune' })) {
      const named = server.match(new RegExp(`BreedingAptitudes\\.${label}, Thresholds\\[i\\], "([^"]+)"`))![1];
      expect(APTITUDE_MILESTONES[field].name, field).toBe(named);
    }
  });

  it('reroll: the item-rarity factor', () => {
    const affixes = read(serverRoot, 'Engine', 'AffixRegistry.cs');
    const body = after(affixes, 'public static readonly int[] RerollRarityFactor', 'server rarity factor');
    const array = body.slice(body.indexOf('{') + 1, body.indexOf('};'));
    const server = [...array.replace(/\/\/.*$/gm, '').matchAll(/\d+/g)].map((m) => Number(m[0]));
    expect(server.length).toBe(15);
    expect([...wiki.REROLL_RARITY_FACTOR]).toEqual(server);
  });

  it('fusion: base fee and growth per quality tier', () => {
    const splicing = read(serverRoot, 'Domain', 'Economy', 'ForgeSplicingEngine.cs');
    const forge = read(clientRoot, 'lib', 'ui', 'fusionRows.ts');

    expect(num(forge, /FORGE_BASE_FEE = (\d+)/, 'client fusion base')).toBe(
      num(splicing, /BaseGoldCost = (\d+)/, 'server fusion base'),
    );
    expect(num(forge, /FORGE_FEE_GROWTH = ([\d.]+)/, 'client fusion growth')).toBe(
      num(splicing, /Math\.Ceiling\(BaseGoldCost \* Math\.Pow\(([\d.]+),/, 'server fusion growth'),
    );
  });

  // Modul: the Forge's progress bar values a piece as the product of
  // piecesFor below it, so a drift here would put the bar's 100% where no
  // fusion lands. Pinned to the server's own switch.
  it('fusion: pieces per fusion (3, 4 out of Demonic, 5 from Godly)', () => {
    const splicing = read(serverRoot, 'Domain', 'Economy', 'ForgeSplicingEngine.cs');
    const forge = read(clientRoot, 'lib', 'ui', 'fusionRows.ts');
    const server = after(splicing, 'public static int PiecesFor(int fromTier)', 'server PiecesFor');
    const body = server.slice(0, server.indexOf('};'));
    expect(num(body, /RarityTier\.Demonic => (\d+)/, 'server Demonic pieces')).toBe(4);
    expect(num(body, />= RarityTier\.Godly => (\d+)/, 'server Godly pieces')).toBe(5);
    expect(num(body, /_ => (\d+)/, 'server default pieces')).toBe(3);
    expect(num(forge, /fromTier === DEMONIC_TIER\) return (\d+)/, 'client Demonic pieces')).toBe(4);
    expect(num(forge, /fromTier > DEMONIC_TIER\) return (\d+)/, 'client Godly pieces')).toBe(5);
    expect(num(forge, /DEMONIC_TIER = (\d+)/, 'client Demonic tier')).toBe(
      num(read(serverRoot, 'Engine', 'CombatLootEngine.cs'), /Demonic = (\d+)/, 'server Demonic tier'),
    );
  });

  it('sets: the rarity scale (reference Rare, 0.4 to 2.0)', () => {
    const sets = read(serverRoot, 'Domain', 'Combat', 'SetBonusEngine.cs');
    expect(num(sets, /ReferenceQualityTier = (\d+)/, 'server set reference')).toBe(SET_REFERENCE_TIER);
    expect(num(sets, /MaxQualityScale = ([\d.]+)f/, 'server set max')).toBe(SET_MAX_SCALE);
    expect(num(sets, /MinQualityScale = ([\d.]+)f/, 'server set min')).toBe(SET_MIN_SCALE);
  });

  it('fusion: the rarity ceiling', () => {
    const splicing = read(serverRoot, 'Domain', 'Economy', 'ForgeSplicingEngine.cs');
    const rarity = read(clientRoot, 'lib', 'ui', 'rarity.ts');

    expect(num(rarity, /MAX_QUALITY_TIER = (\d+)/, 'client max tier')).toBe(
      num(splicing, /MaxQualityTier = (\d+)/, 'server max tier'),
    );
  });

  it('village: gold cost base and growth', () => {
    const village = read(serverRoot, 'Domain', 'Progression', 'VillageManagementEngine.cs');
    const commands = read(clientRoot, 'lib', 'net', 'commands.ts');

    expect(num(commands, /Math\.ceil\((\d+) \* Math\.pow/, 'client village base')).toBe(
      num(village, /BaseUpgradeCost = (\d+)L/, 'server village base'),
    );
    expect(num(commands, /Math\.ceil\(\d+ \* Math\.pow\(([\d.]+),/, 'client village growth')).toBe(
      num(village, /BaseUpgradeCost \* Math\.Pow\(([\d.]+),/, 'server village growth'),
    );
  });

  // Village 2 (2026-11-21): the caps and the endgame price live in both places.
  it('village 2: caps and endgame prices', () => {
    const village = read(serverRoot, 'Domain', 'Progression', 'VillageManagementEngine.cs');
    const commands = read(clientRoot, 'lib', 'net', 'commands.ts');
    const pairs: [RegExp, RegExp, string][] = [
      [/MAX_STRUCTURAL_BUILDING_LEVEL = (\d+)/, /MaxStructuralBuildingLevel = (\d+)/, 'structural cap'],
      [/MAX_BUILDING_LEVEL = (\d+)/, /MaxBuildingLevel = (\d+)/, 'building cap'],
      [/MAX_FORGE_LEVEL = (\d+)/, /MaxForgeLevel = (\d+)/, 'forge cap'],
      [/LEGACY_STRUCTURAL_CAP = (\d+)/, /LegacyStructuralCap = (\d+)/, 'legacy structural cap'],
      [/LEGACY_BUILDING_CAP = (\d+)/, /LegacyBuildingCap = (\d+)/, 'legacy building cap'],
      [/SHRINE_BUILDING_ID = (\d+)/, /ShrineBuildingId = (\d+)/, 'shrine id'],
      [/WAREHOUSE_BUILDING_ID = (\d+)/, /WarehouseBuildingId = (\d+)/, 'warehouse id'],
      [/SHRINE_TOWN_HALL_LEVEL = (\d+)/, /ShrineTownHallLevel = (\d+)/, 'shrine town hall'],
      [/SHRINE_PCT_PER_LEVEL = (\d+)/, /ShrinePctPerLevel = (\d+)/, 'shrine pct'],
      [/MAX_SHRINE_LEVEL = (\d+)/, /MaxShrineLevel = (\d+)/, 'shrine cap'],
      [/SHRINE_MATERIAL_PER_LEVEL = ([\d_]+)/, /ShrineMaterialPerLevel = ([\d_]+)L/, 'shrine materials'],
      [/Math\.ceil\(([\d_]+) \* Math\.pow\(1\.5, Math\.max\(0, currentLevel\)\)\)/, /ShrineGoldBase = ([\d_]+)L/, 'shrine gold'],
    ];
    for (const [client, server, what] of pairs) {
      expect(num(commands, client, `client ${what}`)).toBe(num(village, server, `server ${what}`));
    }
    expect(num(commands, /return step < 0 \? 0 : ([\d_]+) \* Math\.pow\(2/, 'client endgame gold')).toBe(
      num(village, /EndgameGoldBase = ([\d_]+)L/, 'server endgame gold'),
    );
    expect(num(commands, /Math\.ceil\(([\d_]+) \* Math\.pow\(1\.5, step\)/, 'client endgame materials')).toBe(
      num(village, /EndgameMaterialBase = ([\d_]+)L/, 'server endgame materials'),
    );
  });

  // Auto-Eat prints "heals about N%" per fish from this share (task 109).
  it('food: the heal share of max HP per tier', () => {
    const food = read(serverRoot, 'Engine', 'FoodRegistry.cs');
    expect(FOOD_HEAL_PCT_PER_TIER).toBe(
      num(food, /const int HealPercentOfMaxHpPerTier = (\d+);/, 'server food heal share'),
    );
  });

  // The Guild screen greys Join below this level; drifting from the server's
  // floor would bring back an active Join that the server refuses.
  it('guilds: the level floor under every join', () => {
    const guilds = read(serverRoot, 'Domain', 'Social', 'GuildManagementEngine.cs');
    expect(GUILD_JOIN_MIN_LEVEL).toBe(
      num(guilds, /const int MinGuildInteractionLevel = (\d+);/, 'server guild level floor'),
    );
  });

  // Modul: the tool speed curve and the village percentage were mirrored here
  // for Gathering.svelte's own copy of the speed formula. That copy is gone
  // (TASK_BOARD 121): the screen reads the stat sheet's gather_speed_N row,
  // which is the server's figure, so there is nothing left to mirror.

  // Modul: THE AFFIX ORDER IS A WIRE FORMAT.
  //
  // Auto-reroll's "stop on stat" travels as a 1-based INDEX into
  // AffixRegistry.Definitions, because ClientCommandPacket is fixed-layout and
  // cannot carry a string. So the client's KNOWN_AFFIX_IDS is not a display
  // list - it is the same ordering written down a second time, and it had
  // drifted for ten of its twelve entries. Picking "crit chance" sent the index
  // the server reads as `range_dmg_pct`, which is weapon-only, so on any other
  // slot the run was refused before it rolled once.
  it('refine: a quarter of the reroll price, rounded up, and operation 3', () => {
    const engine = read(serverRoot, 'Engine', 'AffixRerollEngine.cs');
    expect(engine).toContain('RefineCost(long rerollCost) => Math.Max(1L, (rerollCost + 3L) / 4L)');
    expect(engine).toMatch(/Refine = 3,/);
    expect(REFINE_OPERATION).toBe(3);
    expect([1, 4, 5, 1000, 10001].map(refineCost)).toEqual([1, 1, 2, 250, 2501]);
  });

  it('affixes: the registry order, which auto-reroll sends as an index', () => {
    const registry = read(serverRoot, 'Engine', 'AffixRegistry.cs');
    const serverOrder = [...registry.matchAll(/new AffixDefinition\("([a-z_]+)"/g)].map((m) => m[1]);

    expect(serverOrder.length).toBeGreaterThan(10);
    expect(KNOWN_AFFIX_IDS.length).toBe(serverOrder.length);
    // Element by element, not as a set: the INDEX is what goes on the wire.
    expect([...KNOWN_AFFIX_IDS]).toEqual(serverOrder);

    // The retired ids: out of new rolls on the server, out of the Forge's
    // stop-on-stat picker here. Two copies of one list, so compared.
    const retired = [...registry.matchAll(/new AffixDefinition\("([a-z_]+)"[^;]*?retired: true/g)].map((m) => m[1]);
    expect([...RETIRED_AFFIX_IDS].sort()).toEqual(retired.sort());
  });

  // Modul: THE MILESTONE TABLE IS A MIRROR, and a long one.
  //
  // Twenty rows of thresholds, names and magnitudes live in AttributeRegistry
  // and again in commands.ts, because they are a static table the server never
  // changes at runtime and StateUpdatePacket is a fixed-layout struct with a
  // size guard. A mirror is the right call there - but only with this test
  // under it, because a track that promises "Sunder at 60" and delivers
  // something else at 60 is worse than no track at all.
  it('attributes: the milestone table and the curves', () => {
    const registry = read(serverRoot, 'Engine', 'AttributeRegistry.cs');

    const thresholds = JSON.parse(
      '[' + /Thresholds = \{([^}]+)\}/.exec(registry)![1].replace(/,\s*$/, '') + ']',
    ) as number[];
    expect([...ATTRIBUTE_THRESHOLDS]).toEqual(thresholds);

    // `new(attribute, threshold, "Name", MilestoneEffect.Thing, magnitude)`
    const serverRows = [...registry.matchAll(
      /new\((\w+),\s*(\d+),\s*"([^"]+)",\s*MilestoneEffect\.(\w+),\s*([\d.]+)f\)/g,
    )].map((m) => ({ attribute: m[1], threshold: Number(m[2]), name: m[3] }));

    expect(serverRows.length).toBe(ATTRIBUTE_MILESTONES.length);

    const attributeIndex: Record<string, number> = { Might: 0, Finesse: 1, Vigour: 2, Fortune: 3 };
    serverRows.forEach((row, i) => {
      const client = ATTRIBUTE_MILESTONES[i];
      expect(attributeIndex[row.attribute], `row ${i} attribute`).toBe(client.attribute);
      expect(row.threshold, `row ${i} threshold`).toBe(client.threshold);
      expect(row.name, `row ${i} name`).toBe(client.name);
    });

    // And the curves, so a card's preview cannot promise a different number
    // from the one the server grants.
    expect(ATTRIBUTE_CURVES.critChancePerRootPoint).toBe(
      num(registry, /CritChancePerRootPoint = ([\d.]+)f/, 'crit chance per root point'),
    );
    expect(ATTRIBUTE_CURVES.attackSpeedPerRootPoint).toBe(
      num(registry, /AttackSpeedPerRootPoint = ([\d.]+)f/, 'attack speed per root point'),
    );
    expect(ATTRIBUTE_CURVES.lootLuckPerRootPoint).toBe(
      num(registry, /LootLuckPerRootPoint = ([\d.]+)f/, 'loot luck per root point'),
    );
    expect(ATTRIBUTE_CURVES.rarityElevationPerRootPoint).toBe(
      num(registry, /RarityElevationPerRootPoint = ([\d.]+)f/, 'rarity elevation per root point'),
    );
  });

  // Modul: gear asks for attributes now, and the client shows the requirement
  // BEFORE the player presses Wear - which means it computes it, which means it
  // is a mirror. Derived on both sides from the slot and the region tier rather
  // than authored per item, so what has to match is the constant and the
  // slot mapping.
  it('equipment: the attribute requirement per region tier', () => {
    const gate = read(serverRoot, 'Domain', 'Combat', 'EquipmentAttributeGate.cs');

    expect(EQUIP_REQUIREMENT_PER_REGION_TIER).toBe(
      num(gate, /RequirementPerRegionTier = (\d+)/, 'requirement per region tier'),
    );

    // Slot -> attribute, checked against the server's own switch. The client
    // indexes by slot INDEX and the server by slot KIND, so the pairs are
    // compared by name rather than by position.
    const serverPairs = [...gate.matchAll(/EquipmentSlotKind\.(\w+) => AttributeRegistry\.(\w+),/g)]
      .map((m) => [m[1], m[2]] as const);
    expect(serverPairs.length).toBe(8);

    const attributeName = ['Might', 'Finesse', 'Vigour', 'Fortune'];
    const clientBySlotName: Record<string, number> = {
      Weapon: 0, Helmet: 1, Chest: 2, Gloves: 3, Leggings: 4, Boots: 5, Amulet: 6, Ring: 7,
    };

    for (const [slotName, attribute] of serverPairs) {
      const slotIndex = clientBySlotName[slotName];
      expect(slotIndex, `${slotName} is missing from the client slot map`).toBeDefined();
      const clientRequirement = equipRequirement(slotIndex, 3);
      expect(clientRequirement, `${slotName} should have a requirement`).toBeTruthy();
      expect(attributeName[clientRequirement!.attribute], `${slotName}`).toBe(attribute);
    }

    // The CURVE, not only the constant: region 1 asks nothing and each tier
    // after it adds one step. The client used to charge region 1 too.
    expect(gate).toMatch(/if \(regionTier < 2\) return 0;/);
    expect(gate).toMatch(/RequirementPerRegionTier \* \(regionTier - 1\)/);
    expect(equipRequirement(0, 1)).toBeNull();
    expect(equipRequirement(0, 2)?.minimum).toBe(EQUIP_REQUIREMENT_PER_REGION_TIER);
    expect(equipRequirement(0, 5)?.minimum).toBe(EQUIP_REQUIREMENT_PER_REGION_TIER * 4);

    // The three tool slots ask for nothing - gathering is not gated by a combat
    // stat, and a player who cannot equip an axe cannot craft their way out.
    for (const toolSlot of [8, 9, 10]) {
      expect(equipRequirement(toolSlot, 5)).toBeNull();
    }
  });

  it('gathering: the mastery percentage the screen prints', () => {
    const tools = read(serverRoot, 'Domain', 'Shared', 'GatheringToolEngine.cs');
    const gathering = read(clientRoot, 'routes', 'Gathering.svelte');

    // Modul: mastery is a CURVE now - 40 * sqrt(level) - because a flat 10%
    // a level with no ceiling reached +1270% and drowned the tool curve beside
    // it. Both sides must agree on the constant and on the square root; a
    // client that mirrored only the constant would draw a straight line and be
    // wrong at every level but the first.
    expect(num(gathering, /MASTERY_SPEED_PCT_AT_LEVEL_ONE = (\d+)/, 'client mastery pct')).toBe(
      num(tools, /MasterySpeedPctAtLevelOne = (\d+)/, 'server mastery pct'),
    );
    expect(gathering).toMatch(/Math\.sqrt\(level\)/);
    expect(tools).toMatch(/Math\.Sqrt\(masteryLevel\)/);
  });

  it('breeding: the aptitude cap, the village ceiling and the whole curve', () => {
    const apt = read(serverRoot, 'Engine', 'BreedingAptitudes.cs');
    // The CLIENT side is the real exported function, not a re-parse of its
    // source: a test that reimplements the thing it is checking passes for the
    // wrong reason the moment either copy moves.
    const commands = read(clientRoot, 'lib', 'net', 'commands.ts');

    expect(num(commands, /APTITUDE_MAX = (\d+)/, 'client cap')).toBe(
      num(apt, /MaxValue = (\d+)/, 'server cap'),
    );
    expect(num(commands, /APTITUDE_VILLAGE_CEILING = (\d+)/, 'client village ceiling')).toBe(
      num(apt, /VillagerCeiling = (\d+)/, 'server village ceiling'),
    );
    expect(APTITUDE_MAX).toBe(num(apt, /MaxValue = (\d+)/, 'server cap'));
    expect(APTITUDE_VILLAGE_CEILING).toBe(num(apt, /VillagerCeiling = (\d+)/, 'server ceiling'));

    // And the curve itself, band by band, at every boundary that matters.
    const bandOneEnd = num(apt, /BandOneEnd = (\d+)/, 'band one end');
    const bandTwoEnd = num(apt, /BandTwoEnd = (\d+)/, 'band two end');
    const one = Number(apt.match(/BandOnePerPoint = ([\d.]+)f/)![1]);
    const two = Number(apt.match(/BandTwoPerPoint = ([\d.]+)f/)![1]);
    const three = Number(apt.match(/BandThreePerPoint = ([\d.]+)f/)![1]);
    const cap = num(apt, /MaxValue = (\d+)/, 'cap');

    const serverCurve = (points: number) => {
      if (points <= 0) return 0;
      const p = Math.min(points, cap);
      let total = Math.min(p, bandOneEnd) * one;
      if (p > bandOneEnd) total += (Math.min(p, bandTwoEnd) - bandOneEnd) * two;
      if (p > bandTwoEnd) total += (p - bandTwoEnd) * three;
      return total;
    };

    for (const points of [0, 1, 19, 20, 21, 34, 35, 36, 49, 50, 60]) {
      expect(aptitudeBonusPercent(points), `${points} points`).toBeCloseTo(
        serverCurve(points),
        4,
      );
    }
  });

  // Task 98: the Combat strip's XP bar has a denominator now, and it is this
  // curve. The wire carries only the XP inside the current level.
  it('progression: the level curve the XP bar divides by', () => {
    const engine = read(serverRoot, 'Engine', 'ProgressionEngine.cs');
    expect(LEVEL_CURVE_BASE).toBe(num(engine, /const double LevelCurveBase\s*=\s*([\d.]+)/, 'LevelCurveBase'));
    expect(LEVEL_CURVE_GROWTH).toBe(num(engine, /const double LevelCurveGrowth\s*=\s*([\d.]+)/, 'LevelCurveGrowth'));
    expect(LEVEL_CURVE_OPENING_LOG).toBe(num(engine, /const double LevelCurveOpeningLog\s*=\s*([\d.]+)/, 'LevelCurveOpeningLog'));
    expect(LEVEL_CURVE_OPENING_TAU).toBe(num(engine, /const double LevelCurveOpeningTau\s*=\s*([\d.]+)/, 'LevelCurveOpeningTau'));
    expect(engine).toMatch(/Math\.Ceiling\(LevelCurveBase \* Math\.Pow\(LevelCurveGrowth, currentLevel\) \* opening\)/);
    expect(engine).toMatch(/Math\.Exp\(LevelCurveOpeningLog \* \(1\.0 - Math\.Exp\(-currentLevel \/ LevelCurveOpeningTau\)\)\)/);
    // Pinned from the C# (level 1 = 220 * 1.114 * exp(4.4 * (1 - exp(-1/6)))).
    expect(xpToNextLevel(1)).toBe(482);
    expect(xpToNextLevel(0)).toBe(0);
  });

  // Modul: THE WALL IS A TABLE NOW, and this test used to compare against a
  // constant that had stopped deciding anything.
  //
  // It read `FirstClearHpMultiplier = (\d+)`, which was the flat 5x every boss
  // carried. That flat figure is why a full set of region-4 gear could beat
  // Malakor, and when the wall became per-region the constant stayed behind as a
  // vestigial fallback - so this assertion would have gone on passing while
  // comparing the client's table to a number nothing reads. A mirror test
  // pointed at a retired constant is worse than no mirror test: it reports
  // agreement it never checked.
  it('combat: the per-region first-clear boss multipliers', () => {
    const rules = read(serverRoot, 'Domain', 'Combat', 'BossFirstClearRules.cs');

    const serverHp = floatArray(rules, /_hpMultiplierByRegion\s*=\s*\{([^}]*)\}/, 'server first-clear hp');
    const serverAttack = floatArray(rules, /_attackMultiplierByRegion\s*=\s*\{([^}]*)\}/, 'server first-clear attack');
    const serverRequired = floatArray(rules, /_requiredQualityTierByRegion\s*=\s*\{([^}]*)\}/, 'server required quality');

    expect(serverHp).toHaveLength(5);
    expect(serverAttack).toHaveLength(5);
    expect(serverRequired).toHaveLength(5);

    expect(FIRST_CLEAR_HP_MULTIPLIERS).toEqual(serverHp);
    expect(FIRST_CLEAR_ATTACK_MULTIPLIERS).toEqual(serverAttack);
    expect(BOSS_REQUIRED_QUALITY_TIER).toEqual(serverRequired);

    // The affix rarity each boss expects, by the enum's names.
    const affix = /_requiredAffixRarityByRegion\s*=\s*\{([^}]*)\}/.exec(rules)?.[1] ?? '';
    const names = [...affix.matchAll(/AffixRarity\.(\w+)/g)].map((m) => m[1]);
    expect(names).toHaveLength(5);
    expect(BOSS_REQUIRED_AFFIX_RARITY.map((r) => AFFIX_RARITY_NAMES[r])).toEqual(names);
  });

  it('combat: what the first boss win pays', () => {
    const trophy = read(serverRoot, 'Domain', 'Combat', 'BossFirstClearTrophy.cs');
    expect(trophy).toMatch(/const int QualityTier = RarityTier\.Demonic;/);
    expect(RARITY_TIER_NAMES[FIRST_CLEAR_TROPHY_TIER]).toBe('Demonic');
    const chests = read(serverRoot, 'Domain', 'Economy', 'LootChestEngine.cs');
    expect(chests).toMatch(/region >= 5 \? LootChestTier\.Gold : LootChestTier\.Silver/);
    expect([1, 4, 5].map(firstClearChest)).toEqual(['Silver', 'Silver', 'Gold']);
  });

  // Modul: the world boss rework of 2026-09-05 added SIX hand-mirrored numbers
  // in one commit - the plate count, the weak-point multiplier, the hidden
  // sentinel, the session cap, and it inherited an attempt cap that had never
  // been guarded at all. Every one of them decides something the screen says
  // out loud BEFORE the player commits, which is exactly the case this file
  // exists for: change the rule, and the preview goes on confidently quoting
  // the old answer.
  it('world boss: the armour, its multiplier and the hidden sentinel', () => {
    const engine = read(serverRoot, 'Engine', 'WorldBossEngine.cs');
    const commands = read(clientRoot, 'lib', 'net', 'commands.ts');

    expect(num(commands, /BOSS_PLATE_COUNT = (\d+)/, 'client plate count')).toBe(
      num(engine, /PlateCount = (\d+)/, 'server plate count'),
    );
    expect(num(commands, /BOSS_WEAK_PLATE_MULTIPLIER = (\d+)/, 'client weak multiplier')).toBe(
      num(engine, /WeakPlateDamageMultiplier = ([\d.]+)/, 'server weak multiplier'),
    );
    // The sentinel is not a balance number, but a mismatch would make every
    // client believe the weak point had been found on plate 255.
    expect(num(commands, /BOSS_WEAK_PLATE_HIDDEN = (\d+)/, 'client hidden sentinel')).toBe(
      num(engine, /WeakPlateHidden = (\d+)/, 'server hidden sentinel'),
    );
  });

  it('world boss: the daily strike budget', () => {
    const calendar = read(serverRoot, 'Engine', 'WorldBossCalendar.cs');
    const commands = read(clientRoot, 'lib', 'net', 'commands.ts');

    // One strike a day since 2026-09-25 (owner). The screen counts pips
    // against this number, so the two halves have to agree or a pip lies.
    // The 300-second battle session this also pinned is GONE - nothing on
    // either side may bring a number for it back.
    expect(num(commands, /MAX_BOSS_ATTEMPTS = (\d+)/, 'client strike budget')).toBe(
      num(calendar, /StrikesPerDay = (\d+)/, 'server strike budget'),
    );
    expect(commands).not.toContain('BOSS_SESSION_CAP_SECONDS');
    expect(read(serverRoot, 'Engine', 'WorldBossEngine.cs')).not.toContain('BattleSessionCapSeconds');
  });
  it('wiki: the world boss page quotes the rules the server enforces', () => {
    // Modul: THE WIKI TAUGHT A MECHANIC THE GAME NO LONGER HAD.
    //
    // Before 2026-09-05 the page quoted a 100,000,000 damage CEILING - the
    // clamp on the damage figure the client used to compute about itself. The
    // client stopped sending one, so the ceiling stopped existing, and the page
    // would have gone on explaining it. This project has already shipped a wiki
    // that taught the wrong thing once: its core loop described the old,
    // pre-2026-09-02 order and said the FOURTH monster kills an unfed
    // character.
    const engine = read(serverRoot, 'Engine', 'WorldBossEngine.cs');
    const calendar = read(serverRoot, 'Engine', 'WorldBossCalendar.cs');
    const wiki = read(clientRoot, 'lib', 'ui', 'wikiData.ts');

    expect(num(wiki, /WORLD_BOSS_PLATES = (\d+)/, 'wiki plate count')).toBe(
      num(engine, /PlateCount = (\d+)/, 'server plate count'),
    );
    expect(num(wiki, /WORLD_BOSS_WEAK_MULTIPLIER = (\d+)/, 'wiki weak multiplier')).toBe(
      num(engine, /WeakPlateDamageMultiplier = ([\d.]+)/, 'server weak multiplier'),
    );
    expect(num(wiki, /WORLD_BOSS_ATTEMPTS = (\d+)/, 'wiki strikes per day')).toBe(
      num(calendar, /StrikesPerDay = (\d+)/, 'server strikes per day'),
    );
    // The session the page used to explain is gone, and so is its number.
    expect(wiki).not.toContain('WORLD_BOSS_SESSION_MINUTES');

    // And the retired ceiling must not come back as a number nobody enforces.
    expect(wiki).not.toContain('WORLD_BOSS_DAMAGE_CEILING =');
  });

  it('loot: the equipment drop chance the odds line quotes', () => {
    // The Loot drops panel tells the player "Legendary+ about 1 in N kills",
    // and N is rarityOdds() divided by this. If the server changed the drop
    // rate the panel would go on quoting the old number with total confidence,
    // which is exactly the failure this file exists for.
    const loot = read(serverRoot, 'Engine', 'CombatLootEngine.cs');
    const rarity = read(clientRoot, 'lib', 'ui', 'rarity.ts');

    expect(num(rarity, /EQUIPMENT_DROP_CHANCE = ([\d.]+)/, 'client drop chance')).toBe(
      num(loot, /EquipmentDropChance = ([\d.]+)/, 'server drop chance'),
    );
  });

  it('loot: the rarity power multiplier the Wear comparison scales by', () => {
    // Task 49: the loot row says "+12 ATK" by scaling base power exactly as
    // EquipmentSlotEngine does. A different top multiplier would put a wrong
    // sign on the line.
    const loot = read(serverRoot, 'Engine', 'CombatLootEngine.cs');
    const rarity = read(clientRoot, 'lib', 'ui', 'rarity.ts');
    expect(num(rarity, /TOP_TIER_POWER_MULTIPLIER = ([\d.]+)/, 'client multiplier')).toBe(
      num(loot, /TopTierPowerMultiplier = ([\d.]+)/, 'server multiplier'),
    );
    expect(loot).toMatch(/Math\.Pow\(TopTierPowerMultiplier, \(tier - 1\) \/ 13\.0\)/);
  });

  it('combat log: the event kinds and flags the server actually sends', () => {
    // The fight log decodes a numeric EventKind and a Flags bitmask into the
    // words a player reads. A mismatch here does not throw - it silently
    // relabels every line, which is worse: "You miss" where the server said
    // "Critical".
    const packet = read(serverRoot, 'Network', 'ResponseCombatEventPacket.cs');
    const store = read(clientRoot, 'lib', 'stores', 'combatLog.ts');

    const kinds: [string, string][] = [
      ['PlayerHit', 'KindPlayerHit'],
      ['PlayerMiss', 'KindPlayerMiss'],
      ['MonsterHit', 'KindMonsterHit'],
      ['MonsterMiss', 'KindMonsterMiss'],
      ['Lifesteal', 'KindLifesteal'],
      ['Kill', 'KindKill'],
    ];
    for (const [clientName, serverName] of kinds) {
      expect(
        num(store, new RegExp(`${clientName}: (\\d+)`), `client ${clientName}`),
      ).toBe(num(packet, new RegExp(`${serverName} = (\\d+)`), `server ${serverName}`));
    }

    // The flags are written as shifts server-side, so they are compared as the
    // shift rather than the value.
    const flags: [string, string, number][] = [
      ['Crit', 'FlagCrit', 0],
      ['Blocked', 'FlagBlocked', 1],
      ['Burn', 'FlagBurn', 2],
      ['Thorns', 'FlagThorns', 3],
      ['DoubleStrike', 'FlagDoubleStrike', 4],
      ['Bleed', 'FlagBleed', 5],
    ];
    for (const [clientName, serverName, shift] of flags) {
      expect(num(store, new RegExp(`${clientName}: (\\d+)`), `client ${clientName}`)).toBe(
        1 << num(packet, new RegExp(`${serverName} = 1 << (\\d+)`), `server ${serverName}`),
      );
      expect(num(packet, new RegExp(`${serverName} = 1 << (\\d+)`), `server ${serverName}`)).toBe(shift);
    }
  });

  // Modul: THE WIRE LANGUAGE BOUND HAD NO CROSS-CHECK.
  //
  // language.test.ts asserted LANGUAGES' wireIds are [1..6] under a comment
  // claiming those are "the wire ids the server actually accepts" - but it
  // never read the server, and HardenedEngineIntegrationTests separately
  // pinned ValidateLanguageSwitchRequest to 1-6 without ever reading the
  // client. Two guards that never look at each other are not a guard against
  // drift between them, and this one is not cosmetic: SimulationEngine calls
  // TerminateSessionForSecurity when ValidateLanguageSwitchRequest returns
  // false, so a client sending a wire id past the server's bound gets
  // forcibly disconnected rather than shown an error.
  it('language: the wire bound the server actually enforces', () => {
    const validator = read(serverRoot, 'Engine', 'ClientCommandValidator.cs');

    expect(
      num(
        validator,
        /TargetLanguageId == 0 \|\| packet\.TargetLanguageId > (\d+)/,
        'server language bound',
      ),
    ).toBe(Math.max(...LANGUAGES.map((l) => l.wireId)));
  });
});

// Modul: THE LEADERBOARD TIER LADDER, which the client mirrors BY INDEX.
//
// LeaderboardTierRegistry.Tiers is the server's table: rank threshold, name and
// weekly diamond payout. The client carries only the colours - but it carries
// them in an array indexed by TierId, and the server sends TierId down with
// every board row. So a rung inserted, removed or reordered on one side
// recolours the whole board on the other, silently and plausibly.
//
// That is precisely how KNOWN_AFFIX_IDS drifted into ten wrong entries out of
// twelve, which is asserted a few blocks above this one. Same shape, same
// guard.
describe('the leaderboard tier ladder', () => {
  const server = read(serverRoot, 'Engine', 'LeaderboardTierRegistry.cs');

  /** Every `new Tier { Id = N, Name = "...", MaxRank = N, WeeklyDiamonds = N }`. */
  const serverTiers = [...server.matchAll(
    /new Tier\s*\{\s*Id\s*=\s*(\d+),\s*Name\s*=\s*"([^"]+)",\s*MaxRank\s*=\s*([\d_]+),\s*WeeklyDiamonds\s*=\s*(\d+)\s*\}/g,
  )].map((m) => ({
    id: Number(m[1]),
    name: m[2],
    maxRank: Number(m[3].replace(/_/g, '')),
    diamonds: Number(m[4]),
  }));

  it('is parsed at all - a zero-length mirror proves nothing', () => {
    expect(serverTiers.length).toBeGreaterThan(0);
  });

  it('has the same number of rungs on both sides', () => {
    expect(TIER_STYLES.length).toBe(serverTiers.length);
  });

  it('agrees rung by rung, on id and on name', () => {
    for (let i = 0; i < serverTiers.length; i++) {
      expect(TIER_STYLES[i].id, `tier ${i} id`).toBe(serverTiers[i].id);
      expect(TIER_STYLES[i].name, `tier ${i} name`).toBe(serverTiers[i].name);
    }
  });

  it('keeps ids positional, because the client indexes by them', () => {
    for (let i = 0; i < TIER_STYLES.length; i++) expect(TIER_STYLES[i].id).toBe(i);
  });

  it('gives every rung a distinct colour', () => {
    // Two rungs the same colour is a ladder that does not rank anything.
    const colors = new Set(TIER_STYLES.map((t) => t.color.toLowerCase()));
    expect(colors.size).toBe(TIER_STYLES.length);
    const lightColors = new Set(TIER_STYLES.map((t) => t.lightColor.toLowerCase()));
    expect(lightColors.size).toBe(TIER_STYLES.length);
  });

  it('dims the glow as the rungs widen', () => {
    for (let i = 1; i < TIER_STYLES.length; i++) {
      expect(TIER_STYLES[i].glow, `tier ${i} glows harder than ${i - 1}`)
        .toBeLessThanOrEqual(TIER_STYLES[i - 1].glow);
    }
  });
});

// Modul: THE WORLD BOSS WINDOW CALENDAR.
//
// WorldBossCalendar decides when the boss is awake: one encounter a week,
// Monday 00:00 to Sunday 23:59:59 UTC, back to back (owner, 2026-09-25; it was
// the 1st-7th and 15th-22nd). The client mirrors the week purely so the screen
// can say WHEN a fallen boss is replaced and when today's strike refills - "the
// next scheduled window" is not an answer anybody can plan around, which is
// why a correct "0 attempts" was once reported as a broken feature.
describe('the world boss week', () => {
  const calendar = read(serverRoot, 'Engine', 'WorldBossCalendar.cs');

  it('starts the week on Monday, the way the server does', () => {
    // `int sinceMonday = ((int)utc.DayOfWeek + 6) % 7; // Monday = 0 ...`
    expect(calendar).toMatch(/DayOfWeek\s*\+\s*6\)\s*%\s*7/);
    expect(calendar).toContain('WeekStart(now).AddDays(7).AddSeconds(-1)');
  });

  it('names next Monday from every day of a week', () => {
    // 2026-09-07 is a Monday; every day of that week points at 2026-09-14.
    for (let d = 7; d <= 13; d++) {
      const next = nextBossMonday(new Date(Date.UTC(2026, 8, d, 15, 30)));
      expect(next.toISOString(), `from 2026-09-${d}`).toBe('2026-09-14T00:00:00.000Z');
    }
    // A Monday's "next Monday" is the following week, never itself.
    expect(nextBossMonday(new Date(Date.UTC(2026, 8, 14, 0, 0, 1))).toISOString()).toBe('2026-09-21T00:00:00.000Z');
    // Across a month end.
    expect(nextBossMonday(new Date(Date.UTC(2026, 8, 30, 12))).toISOString()).toBe('2026-10-05T00:00:00.000Z');
  });

  it('refills the strike at the next UTC midnight', () => {
    expect(nextStrikeRefill(new Date(Date.UTC(2026, 8, 25, 23, 59, 59))).toISOString()).toBe('2026-09-26T00:00:00.000Z');
    expect(nextStrikeRefill(new Date(Date.UTC(2026, 8, 30, 0, 0, 0))).toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });
});
// Modul: THE VILLAGE UPGRADE DURATION CURVE.
//
// The wire carries only the COMPLETION epoch, so the screen's progress bar has
// to derive the start as `completesAt - duration(level)`. That makes the curve
// a second copy of a server rule, which is exactly the thing this file exists
// to hold together - a bar describing a different curve from the one being
// waited on would creep at the wrong speed and finish at the wrong moment.
describe('the village upgrade duration curve', () => {
  const server = read(serverRoot, 'Domain', 'Progression', 'VillageManagementEngine.cs');

  it('agrees on the base, the growth and the ceiling', () => {
    expect(num(server, /MinUpgradeDurationSeconds\s*=\s*(\d+)L/, 'base duration')).toBe(
      VILLAGE_UPGRADE_BASE_SECONDS,
    );
    expect(num(server, /UpgradeDurationGrowth\s*=\s*([\d.]+)/, 'duration growth')).toBe(
      VILLAGE_UPGRADE_GROWTH,
    );
    // `6L * 60L * 60L`
    const cap = server.match(/MaxUpgradeDurationSeconds\s*=\s*(\d+)L\s*\*\s*(\d+)L\s*\*\s*(\d+)L/);
    expect(cap, 'could not find the duration cap').not.toBeNull();
    expect(Number(cap![1]) * Number(cap![2]) * Number(cap![3])).toBe(VILLAGE_UPGRADE_MAX_SECONDS);
  });

  it('produces the same seconds the server would, level by level', () => {
    // The C# is `max(base, ceil(base * growth^level))`, clamped at the cap.
    for (let level = 0; level <= 20; level++) {
      const scaled = VILLAGE_UPGRADE_BASE_SECONDS * Math.pow(VILLAGE_UPGRADE_GROWTH, level);
      const expected =
        scaled >= VILLAGE_UPGRADE_MAX_SECONDS
          ? VILLAGE_UPGRADE_MAX_SECONDS
          : Math.max(VILLAGE_UPGRADE_BASE_SECONDS, Math.ceil(scaled));
      expect(villageUpgradeDurationSeconds(level), `level ${level}`).toBe(expected);
    }
  });

  it('never shortens as the level rises - the defect this replaced', () => {
    // The old formula took the COST, which resets on `level % 5`, so a
    // twelfth-level upgrade finished as fast as the first.
    for (let level = 1; level <= 20; level++) {
      expect(villageUpgradeDurationSeconds(level)).toBeGreaterThanOrEqual(
        villageUpgradeDurationSeconds(level - 1),
      );
    }
    expect(villageUpgradeDurationSeconds(10)).toBeGreaterThan(villageUpgradeDurationSeconds(5));
  });
});

// Modul: BREEDING SELECTION, the Breeding Grounds' first real job.
//
// The building was read in four places and every one tested `<= 0`, so
// upgrading it past level 1 changed no number in the game. It buys SELECTION
// now - the player names an aptitude and a selected one takes the better
// parent outright rather than InheritOne's weighted coin - and the screen has
// to draw the right number of checkboxes before any command is sent, so the
// table exists on both sides.
//
// The server CLAMPS an overreaching mask rather than refusing it, so drift
// here costs a player a checkbox rather than their gold. That is deliberate,
// and it is not a reason to skip the guard: the same reasoning applied to
// auto-reroll's affix index, where ten of twelve entries had drifted and the
// whole feature looked dead.
describe('the breeding selection table', () => {
  const server = read(serverRoot, 'Engine', 'BreedingAptitudes.cs');

  it('unlocks each extra selection at the level the server says', () => {
    const block = after(server, 'public static int SelectableCount', 'the selection table');
    const three = num(block, /groundsLevel >= (\d+)\) return 3/, 'the third selection level');
    const two = num(block, /groundsLevel >= (\d+)\) return 2/, 'the second selection level');
    const one = num(block, /groundsLevel >= (\d+)\) return 1/, 'the first selection level');

    expect([one, two, three]).toEqual([...SELECTION_UNLOCK_LEVELS]);
  });

  it('agrees with the server level by level', () => {
    for (let level = 0; level <= 20; level++) {
      const expected = level >= 7 ? 3 : level >= 4 ? 2 : level >= 1 ? 1 : 0;
      expect(selectableAptitudeCount(level), `Grounds ${level}`).toBe(expected);
    }
  });

  it('never lets a player select every aptitude', () => {
    // Selecting all four would delete inheritance from the game and replace it
    // with "take the max of both parents", which makes the choice of partner -
    // the entire point of the village - irrelevant.
    for (let level = 0; level <= 100; level++) {
      expect(selectableAptitudeCount(level)).toBeLessThan(APTITUDES.length);
    }
  });

  it('clamps a greedy mask the way ClampSelection does - lowest bits first', () => {
    expect(clampSelectionMask(0b1111, 0)).toBe(0b0000);
    expect(clampSelectionMask(0b1111, 1)).toBe(0b0001);
    expect(clampSelectionMask(0b1111, 4)).toBe(0b0011);
    expect(clampSelectionMask(0b1111, 12)).toBe(0b0111);

    // And keeps the bits that were actually asked for, not the first N.
    expect(clampSelectionMask(0b1000, 1)).toBe(0b1000);
    expect(clampSelectionMask(0b1100, 1)).toBe(0b0100);
  });

  it('quotes the same up-mutation chance the server rolls', () => {
    const block = after(server, 'public static int UpMutationPercentFor', 'the up-mutation formula');
    expect(block).toContain('MutationUpPercent + Math.Max(0, groundsLevel)');

    const base = num(server, /MutationUpPercent = (\d+)/, 'the base up-mutation chance');
    for (let level = 0; level <= 12; level++) {
      expect(upMutationPercent(level), `Grounds ${level}`).toBe(base + level);
    }
  });

  it('quotes the villager band the Inn actually rolls', () => {
    // `2 + rng.Next(reach + 1)` where reach is `innLevel * 3 / 2`. This used to
    // be plain innLevel, which capped villagers at 14 against a documented
    // ceiling of 20 the game could not produce.
    const block = after(server, 'public static int[] RollVillager', 'the villager roll');
    expect(block).toContain('Math.Max(0, innLevel) * 3 / 2');

    expect(bestVillagerAptitudeFor(0)).toBe(2);
    expect(bestVillagerAptitudeFor(5)).toBe(9);
    expect(bestVillagerAptitudeFor(12)).toBe(APTITUDE_VILLAGE_CEILING);
  });

  it('has a village ceiling the maxed Inn can actually reach', () => {
    // The Town Hall maxes at 5 and every other building is capped at
    // 2 + TownHallLevel*2, so the Inn's own ceiling is 12. If the reach
    // formula ever stops reaching the aptitude ceiling at that level, the
    // second half of the climb becomes unreachable again.
    expect(bestVillagerAptitudeFor(12)).toBeGreaterThanOrEqual(APTITUDE_VILLAGE_CEILING);
  });
});

// Modul: NO SCREEN MAY ASK FOR A LEVEL TO BREED.
//
// The gate was `characters.Level >= 50` against a column whose only writer was
// the dev fixture, so it refused every real player on every attempt since
// launch. Deleting the gate was the easy half; SIX separate pieces of player-
// facing copy went on telling people to go and find a level-50 hero, and they
// were spread across the Village panel, the child preview, the Hall, the Wiki,
// a building description and the Wiki's own search keywords.
//
// The reporting player did exactly what the screen told him and could not find
// such a character, because none could exist. This fails if any of it returns.
describe('no screen asks for a level to breed', () => {
  const sources = [
    ['commands.ts', join(clientRoot, 'lib', 'net', 'commands.ts')],
    ['ChildPreview.svelte', join(clientRoot, 'lib', 'ui', 'ChildPreview.svelte')],
    ['VillageFolk.svelte', join(clientRoot, 'lib', 'ui', 'VillageFolk.svelte')],
    ['wikiData.ts', join(clientRoot, 'lib', 'ui', 'wikiData.ts')],
    ['Ancestors.svelte', join(clientRoot, 'routes', 'Ancestors.svelte')],
    ['Breeding.svelte', join(clientRoot, 'routes', 'Breeding.svelte')],
  ] as const;

  // COMMENTS ARE EXEMPT, and deliberately. Several of these files carry a
  // paragraph explaining that the gate is gone and why, which is exactly the
  // history this codebase keeps - a guard that forbade the explanation would
  // push the next reader into deleting the record instead. What a PLAYER sees
  // is the thing being guarded, so the comments come out before matching.
  const withoutComments = (text: string) =>
    text
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');

  it.each(sources)('%s never quotes a breeding level', (_label, path) => {
    const text = withoutComments(read(path));
    expect(text).not.toMatch(/level[\s-]?50/i);
    expect(text).not.toMatch(/needs 50/i);
  });

  // The Wiki is allowed ONE mention, and only the one that explains the gate is
  // gone. Anything else there is the old instruction coming back.
  it('the Wiki mentions level 50 only to say it no longer applies', () => {
    const wiki = withoutComments(read(join(clientRoot, 'routes', 'Wiki.svelte')));
    const hits = wiki.match(/level[\s-]?50/gi) ?? [];
    expect(hits).toHaveLength(1);
    expect(wiki).toMatch(/There is no level requirement/i);
  });

  // And the server carries no such gate either - BreedingGateTests asserts the
  // same thing from the other side, but this is the half a client dev reads.
  it('the gate the client mirrors has no level in it', () => {
    // The C# doc comment records the deleted gate, so strip it the same way.
    const gate = withoutComments(read(join(serverRoot, 'Engine', 'BreedingGateRules.cs')))
      .replace(/^\s*\/\/\/.*$/gm, '');
    expect(gate).not.toMatch(/Level\s*[<>=]/);
  });
});

// Modul: two more numbers the client states twice (owner quick fixes, 2026-10-07).
describe('market price ceiling and Forge cap', () => {
  it('MAX_MARKET_PRICE equals the server listing ceiling', () => {
    const engine = read(serverRoot, 'Domain', 'Economy', 'MarketEscrowEngine.cs');
    const m = engine.match(/MaxListingPrice\s*=\s*([\d_]+)L?\s*;/);
    expect(m).not.toBeNull();
    expect(Number(m![1].replace(/_/g, ''))).toBe(MAX_MARKET_PRICE);
  });

  it('MAX_FORGE_LEVEL is the server Forge cap, and the Forge cap is the top rarity', () => {
    // Village 2: the Forge has its own cap now, the highest rarity fusion makes.
    const village = read(serverRoot, 'Domain', 'Progression', 'VillageManagementEngine.cs');
    const splicing = read(serverRoot, 'Domain', 'Economy', 'ForgeSplicingEngine.cs');
    expect(Number(village.match(/MaxForgeLevel\s*=\s*(\d+)/)![1])).toBe(MAX_FORGE_LEVEL);
    expect(Number(splicing.match(/MaxQualityTier\s*=\s*(\d+)/)![1])).toBe(MAX_FORGE_LEVEL);
  });
});

// Task 114: the Wiki's rebirth numbers against RebirthRules.cs.
describe('the Wiki rebirth tables mirror RebirthRules', () => {
  const rules = read(serverRoot, 'Engine', 'RebirthRules.cs');
  const constant = (name: string) => {
    const m = rules.match(new RegExp(`const (?:int|long) ${name} = ([0-9_]+)L?;`));
    if (!m) throw new Error(`no ${name} in RebirthRules.cs`);
    return Number(m[1].replace(/_/g, ''));
  };

  it('has the same cap, points, bonus, slot and Vault bounds', () => {
    expect(wiki.REBIRTH_MAX).toBe(constant('BloodlineRebirths'));
    expect(wiki.REBIRTH_REWARDED).toBe(constant('RewardedRebirths'));
    expect(wiki.REBIRTH_SKILL_POINTS_EACH).toBe(constant('SkillPointsPerRebirth'));
    expect(wiki.REBIRTH_XP_BONUS_PCT).toBe(constant('ReLevelXpBonusPct'));
    expect(wiki.REBIRTH_SECOND_PET_SLOT_AT).toBe(constant('SecondPetSlotRebirths'));
    expect(wiki.REBIRTH_VAULT_FLOOR).toBe(constant('KeepPriceFloor'));
    expect(wiki.REBIRTH_VAULT_CEILING).toBe(constant('KeepPriceCeiling'));
    expect(constant('TopQualityTier')).toBe(14);
  });

  // 2026-10-14: the bloodline ceiling, BreedingAptitudes.CeilingFor, rebirth by rebirth.
  it('draws the bloodline ceiling from the same three constants as the server', () => {
    const aptitudes = read(serverRoot, 'Engine', 'BreedingAptitudes.cs');
    const apt = (name: string) => Number(aptitudes.match(new RegExp(`const int ${name} = (\\d+);`))![1]);
    expect(wiki.BLOODLINE_CEILING_START).toBe(apt('VillagerCeiling'));
    expect(wiki.BLOODLINE_CEILING_END).toBe(apt('MaxValue'));
    expect(aptitudes).toMatch(/return VillagerCeiling \+ span \* rebirths \/ RebirthRules\.BloodlineRebirths;/);
    expect(wiki.bloodlineCeilingFor(0)).toBe(apt('VillagerCeiling'));
    expect(wiki.bloodlineCeilingFor(wiki.REBIRTH_MAX)).toBe(apt('MaxValue'));
    for (const row of wiki.REBIRTH_ROADMAP.filter((r) => r.rebirth <= wiki.REBIRTH_MAX)) {
      expect(row.rewards).toContain(`bloodline ceiling ${wiki.bloodlineCeilingFor(row.rebirth)}`);
    }
  });

  it('surfaces the bloodline at the quest line level', () => {
    const quests = read(serverRoot, 'Domain', 'Progression', 'QuestLineRegistry.cs');
    const offset = Number(quests.match(/BloodlineNearLevel = RebirthRules\.RenownLevel - (\d+);/)![1]);
    expect(BLOODLINE_NEAR_LEVEL).toBe(constant('RenownLevel') - offset);
  });

  it('lists one roadmap row per rebirth, with the avatars where the server grants them', () => {
    // 1..BloodlineRebirths, then each title milestone past it (RebirthRoadmap.Build).
    const titleSteps = [...rules.matchAll(/new TitleMilestone\((\d+), "[^"]+", "([^"]+)"\)/g)];
    const pastTwenty = titleSteps.map((m) => Number(m[1])).filter((n) => n > wiki.REBIRTH_MAX);
    expect(wiki.REBIRTH_ROADMAP.map((r) => r.rebirth)).toEqual([
      ...Array.from({ length: wiki.REBIRTH_MAX }, (_, i) => i + 1),
      ...pastTwenty,
    ]);
    for (const [, n, name] of rules.matchAll(/new AvatarMilestone\((\d+), "[^"]+", "([^"]+)"/g)) {
      expect(wiki.REBIRTH_ROADMAP.find((r) => r.rebirth === Number(n))?.rewards).toContain(name);
    }
    for (const [, n, name] of titleSteps) {
      expect(wiki.REBIRTH_ROADMAP.find((r) => r.rebirth === Number(n))?.rewards).toContain(name);
    }
  });

  // 2026-10-29: the skill callouts. Proc crosses the wire as a number, so the
  // client's names for those numbers are compared with the server's.
  it('names every skill proc the server can send, by the same number', () => {
    const packet = read(serverRoot, 'Network', 'ResponseCombatEventPacket.cs');
    const block = packet.slice(packet.indexOf('public static class SkillProc'));
    const server = Object.fromEntries(
      [...block.matchAll(/public const byte (\w+) = (\d+);/g)].map(([, name, n]) => [name, Number(n)]),
    );
    expect(server).toEqual(SKILL_PROC);
    for (const [name, id] of Object.entries(SKILL_PROC)) {
      if (id !== 0) expect(SKILL_CALLOUTS[id], `${name} has no callout`).toBeDefined();
    }
  });
});

// Modul: INHERITANCE OPTION B (2026-10-31). The screen prices every level from
// these four numbers; a server retune that left them behind would show a
// price the server refuses.
describe('inheritance mirrors InheritanceRegistry', () => {
  it('has the same ceiling, step and price curve', async () => {
    const { readFileSync } = await import('node:fs');
    const { join, dirname } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(here, '..', '..', 'server', 'FolkIdle.Server', 'Engine', 'InheritanceRegistry.cs'), 'utf8');
    const cmd = await import('../src/lib/net/commands');
    expect(cmd.INHERITANCE_MAX_LEVEL).toBe(Number(src.match(/MaxLevel = (\d+);/)?.[1]));
    expect(cmd.INHERITANCE_PCT_PER_LEVEL).toBe(Number(src.match(/PercentPerLevel = (\d+);/)?.[1]));
    expect(cmd.INHERITANCE_COST_BASE).toBe(Number(src.match(/CostBase = ([\d.]+);/)?.[1]));
    expect(cmd.INHERITANCE_COST_GROWTH).toBe(Number(src.match(/CostGrowth = ([\d.]+);/)?.[1]));
  });

  it('describes every milestone as InheritanceMilestones does, at its levels', async () => {
    const { readFileSync } = await import('node:fs');
    const { join, dirname } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(here, '..', '..', 'server', 'FolkIdle.Server', 'Engine', 'InheritanceMilestones.cs'), 'utf8');
    const cmd = await import('../src/lib/net/commands');
    expect(cmd.INHERITANCE_MILESTONE_LEVELS[0]).toBe(Number(src.match(/FirstLevel = (\d+);/)?.[1]));
    expect(cmd.INHERITANCE_MILESTONE_LEVELS[1]).toBe(Number(src.match(/SecondLevel = (\d+);/)?.[1]));
    const names = ['StatDamage', 'StatMaxHp', 'StatXpGain', 'StatGoldGain', 'StatGatheringYield', 'StatLootLuck'];
    for (const stat of cmd.INHERITANCE_STATS) {
      stat.milestones.forEach((line, i) => {
        const key = `(InheritanceRegistry.${names[stat.id]}, ${i === 0 ? 'false' : 'true'}) => "${line}",`;
        expect(src, key).toContain(key);
      });
    }
  });
});

// Gold ledger (2026-11-13): every spend category and income source the server
// records has a label on the Statistics tab. Five had none and showed as raw
// enum names (Respec, Refine, Expedition, LootChest, Dungeon).
describe('gold ledger labels', () => {
  const ledger = read(serverRoot, 'Engine', 'GoldLedger.cs');
  const panel = read(clientRoot, 'lib', 'ui', 'GoldLedgerPanel.svelte');
  const members = (enumName: string) => {
    // Not after(): its 1,200-character window cut GoldIncomeSource short of
    // its last members, so a missing label there went unseen.
    const at = ledger.indexOf(`enum ${enumName}`);
    if (at < 0) throw new Error(`could not find ${enumName}`);
    const body = ledger.slice(at, ledger.indexOf('}', at));
    return [...body.matchAll(/^\s+([A-Z][A-Za-z]+) = \d+,/gm)].map((m) => m[1]);
  };
  const labels = (constName: string) => {
    const at = panel.indexOf(constName);
    if (at < 0) throw new Error(`could not find ${constName}`);
    const body = panel.slice(at, panel.indexOf('};', at));
    return new Set([...body.matchAll(/^\s+([A-Z][A-Za-z]+):/gm)].map((m) => m[1]));
  };

  it('names every spend category', () => {
    const spend = labels('SPEND_LABELS');
    const all = members('GoldSpendCategory');
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter((m) => !spend.has(m))).toEqual([]);
  });

  it('names every income source', () => {
    const income = labels('INCOME_LABELS');
    const all = members('GoldIncomeSource');
    expect(all.length).toBeGreaterThan(10);
    expect(all.filter((m) => !income.has(m))).toEqual([]);
  });
});

// Modul: THE EVENT ID -> KEY MAP (Yule, 2026-12-08). The wire carries only
// SeasonalEventId and the theme must go up before any REST answer, so
// seasonalEvent.ts keeps EVENT_KEYS. A key missing or mismatched there would
// show the wrong (or no) theme, loading art and lore for a whole event.
import { EVENT_KEYS } from '../src/lib/net/seasonalEvent';
import { EVENT_LORE } from '../src/lib/ui/eventContent';
describe('seasonal events mirror SeasonalEventRegistry', () => {
  it('EVENT_KEYS names every event id with its Key', () => {
    const registry = read(serverRoot, 'Domain', 'Progression', 'SeasonalEventRegistry.cs');
    const ids = new Map<string, number>();
    for (const m of registry.matchAll(/public const int (\w+Id) = (\d+);/g)) ids.set(m[1], Number(m[2]));
    const pairs: Array<[number, string]> = [];
    for (const m of registry.matchAll(/Id: (\w+Id),\s*Key: "([a-z_]+)"/g)) {
      const id = ids.get(m[1]);
      expect(id, `constant ${m[1]}`).toBeDefined();
      pairs.push([id!, m[2]]);
    }
    expect(pairs.length).toBeGreaterThanOrEqual(2);
    expect(Object.entries(EVENT_KEYS).map(([id, key]) => [Number(id), key]).sort()).toEqual(pairs.sort());
    for (const [, key] of pairs) expect(EVENT_LORE[key], `lore for ${key}`).toBeDefined();
  });
});

// Audit 2026-12-09: three lists the client wrote down by hand with nothing
// holding them to the server. Each was correct on the day it was checked;
// these keep it that way, element by element, as the affix ordering learned.
describe('display names and odds the client copies by hand', () => {
  it('aptitudes: the names a player reads, in BreedingAptitudes order', () => {
    const server = read(serverRoot, 'Engine', 'BreedingAptitudes.cs');
    const body = after(server, 'public static string NameOf(int aptitude)', 'BreedingAptitudes.NameOf');
    const names = ['Strength', 'Skill', 'Endurance', 'Fortune'].map((constant) => {
      const m = body.match(new RegExp(`\\b${constant} => "([^"]+)"`));
      if (!m) throw new Error(`NameOf has no arm for ${constant} - the pattern needs updating, not deleting`);
      return m[1];
    });
    expect(APTITUDE_LABELS.map((a) => a.name)).toEqual(names);
    expect(APTITUDES.map((a) => a.name)).toEqual(names);
    // The fourth aptitude must not wear the fourth attribute's name again.
    expect(names[3]).not.toBe('Fortune');
    expect(new Set(APTITUDE_LABELS.map((a) => a.short)).size).toBe(4);
  });

  it('rarity: the fourteen tier names, in CombatLootEngine order', () => {
    const server = read(serverRoot, 'Engine', 'CombatLootEngine.cs');
    const body = after(server, 'private static readonly string[] _tierNames', 'CombatLootEngine._tierNames');
    const list = body.slice(body.indexOf('{') + 1, body.indexOf('}'));
    const names = [...list.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
    expect(names.length).toBe(MAX_QUALITY_TIER + 1);
    // Index 0 is a placeholder on both sides ("" on the server, "None" here).
    expect(RARITY_TIER_NAMES.slice(1)).toEqual(names.slice(1));
  });

  it('rarity: the drop shares the loot log quotes are RollTier\'s', () => {
    const server = read(serverRoot, 'Engine', 'CombatLootEngine.cs');
    const body = after(server, 'private static readonly double[] _explicitWeights', 'CombatLootEngine._explicitWeights');
    const list = body.slice(body.indexOf('{') + 1, body.indexOf('}'));
    const weights = [...list.matchAll(/(\d+(?:\.\d+)?)\s*,?\s*\/\//g)].map((m) => Number(m[1]));
    expect(weights.length).toBe(MAX_QUALITY_TIER + 1);
    const normal = num(server, /const double normalBaseWeight = ([\d.]+);/, 'RollTier normalBaseWeight');
    weights[1] = normal;
    const total = weights.reduce((sum, w) => sum + w, 0);
    for (let tier = 1; tier <= MAX_QUALITY_TIER; tier++) {
      expect(RARITY_DROP_SHARE[tier], `tier ${tier} ${RARITY_TIER_NAMES[tier]}`).toBeCloseTo(weights[tier] / total, 12);
    }
  });

  it('half XP: which regions pay it, and how much, are LowRegionXp\'s', () => {
    const server = read(serverRoot, 'Domain', 'Combat', 'LowRegionXp.cs');
    expect(LOW_XP_REGIONS_BELOW).toBe(num(server, /const int RegionsBelow = (\d+);/, 'RegionsBelow'));
    expect(LOW_XP_PAID_PCT).toBe(num(server, /const int PaidPct = (\d+);/, 'PaidPct'));
    expect(server).toMatch(/GetMonsterRegionTier\(monsterId\) <= payload\.HighestUnlockedRegion - RegionsBelow/);
  });

  it('village: the Lumberjack and the Mine make the tier their level is in', () => {
    const server = read(serverRoot, 'Domain', 'Progression', 'VillageManagementEngine.cs');
    const grant = after(server, 'public static async Task<long> GrantProductionAsync(', 'GrantProductionAsync');
    expect(grant).toMatch(/lumberjackMats = GetTierMaterials\(lumberjackLevel\)/);
    expect(grant).toMatch(/mineMats = GetTierMaterials\(mineLevel\)/);
  });

  it('achievements: the Wiki quotes the diamonds the server pays', () => {
    const server = read(serverRoot, 'Engine', 'AchievementMilestones.cs');
    const paid = (table: string) => {
      const list = server.match(new RegExp(`int\\[\\] ${table}Rewards = \\{([^}]*)\\}`))?.[1];
      if (!list) throw new Error(`could not find ${table}Rewards - the pattern needs updating, not deleting`);
      return list
        .split(',')
        .map((tier) => num(server, new RegExp(`const int ${tier.trim()} = (\\d+);`), tier.trim()))
        .join(' / ');
    };
    const quoted = (name: string) => wiki.ACHIEVEMENTS.find((a) => a.name === name)?.rewards.split(' diamonds')[0];
    for (const [name, table] of [['Treasury', 'Treasury'], ['Master Smith', 'Forging'], ['Logistics', 'Logistics'], ['Alchemist', 'Alchemist']]) {
      expect(quoted(name), name).toBe(paid(table));
    }
  });
});
