// Modul: the Wiki's facts, in one place, and the ledger that says what is
// documented at all.
//
// Two rules govern everything in this file.
//
// FIRST: nothing here is invented. Every number and every table is either
// imported from a module that already mirrors the server (commands.ts), read
// live from an endpoint by a component, or copied from a named server file and
// GUARDED BY tests/wiki.test.ts, which reads the C# and compares. A wiki that
// quietly disagrees with the game is worse than no wiki, because a player
// trusts it and then loses an evening to a price that changed.
//
// The guard is not theoretical. `commands.ts` carried a `villageCostLabel` with
// a display copy of VillageManagementEngine.TierMaterials' ore column that was
// WRONG for tiers 1, 2 and 4 - it named malachite / hematite / cobalt, the RARE
// ores, where the server charges copper / iron / silver. Nothing held them
// together, so nothing said so (deleted 2026-09-28). VILLAGE_TIER_MATERIALS below is the server's
// own table and the test compares it entry by entry.
//
// SECOND: the coverage ledger at the bottom names every screen the game has.
// A screen is either documented, with the tab that documents it, or explicitly
// marked as not needing a page, with a reason. The test asserts the ledger and
// `src/routes/*.svelte` are the same set, so a new screen cannot ship
// undocumented and unnoticed.

import { prettifyBaseId } from '../net/content';
import {
  villageGoldCost,
  villageMaterialCost,
  villageEndgameGoldCost,
  villageEndgameMaterialCost,
  villageUpgradeDurationSeconds,
  villageDurationLevelFor,
  shrineGoldCost,
  SHRINE_BUILDING_ID,
  SHRINE_MATERIAL_PER_LEVEL,
  maxBuildingLevelCeiling,
  MAX_STRUCTURAL_BUILDING_LEVEL,
  LEGACY_STRUCTURAL_CAP,
  LEGACY_BUILDING_CAP,
} from '../net/commands';
import { RAW_FISH_BASE_IDS } from '../net/content';

// ---------------------------------------------------------------------------
// Village
// ---------------------------------------------------------------------------

/**
 * VillageManagementEngine.TierMaterials, exactly.
 *
 * ONE PAIR PER REGION, COMMON AND RARE. The commons (copper, iron, sulfur,
 * silver, darksteel) are what mining pays out and what every upgrade is priced
 * in; the rares (malachite, hematite, obsidian, cobalt, astralite) are the 10%
 * share, and the Crafting Workshop's extra cost.
 *
 * The ore art is drawn as ingots on purpose - there is no smelting step in this
 * game, so an "ore" and a "bar" are the same object.
 */
export const VILLAGE_TIER_MATERIALS: readonly {
  /** Building levels this tier covers, inclusive. */
  levels: string;
  log: string;
  ore: string;
  rareLog: string;
  rareOre: string;
}[] = [
  { levels: '0-4',   log: 'birch_log',     ore: 'copper_ore',    rareLog: 'golden_birch_log',     rareOre: 'malachite_ore' },
  { levels: '5-9',   log: 'willow_log',    ore: 'iron_ore',      rareLog: 'golden_willow_log',    rareOre: 'hematite_ore' },
  { levels: '10-14', log: 'acacia_log',    ore: 'sulfur_ore',    rareLog: 'golden_acacia_log',    rareOre: 'obsidian_ore' },
  { levels: '15-19', log: 'frostpine_log', ore: 'silver_ore',    rareLog: 'golden_frostpine_log', rareOre: 'cobalt_ore' },
  { levels: '20+',   log: 'ebon_log',      ore: 'darksteel_ore', rareLog: 'golden_ebon_log',      rareOre: 'astralite_ore' },
];

/**
 * VillageManagementEngine.IsRareMaterial, mirrored: the golden logs and rare
 * ores of the table above, and the rare catch (every second fish). The herbs'
 * rare half joins it with the herbalism nodes.
 */
export function isRareMaterial(baseItemId: string): boolean {
  if (VILLAGE_TIER_MATERIALS.some((t) => t.rareLog === baseItemId || t.rareOre === baseItemId)) return true;
  return RAW_FISH_BASE_IDS.some((fish, i) => i % 2 === 1 && fish === baseItemId);
}

/** GetTierMaterials: `level / 5`, clamped to the last band. */
export function villageTierIndex(currentLevel: number): number {
  return Math.min(Math.max(Math.floor(currentLevel / 5), 0), VILLAGE_TIER_MATERIALS.length - 1);
}

/** VillageManagementEngine.GetMaxBuildingLevelCeiling. */
export function townHallCeiling(townHallLevel: number): number {
  return maxBuildingLevelCeiling(townHallLevel);
}

/** VillageManagementEngine.GetTownHallGoldRatePerHour. */
export function townHallGoldPerHour(townHallLevel: number): number {
  const rates = [50, 50, 150, 450, 1200, 3000, 6000, 10000, 15000, 22000, 30000];
  return rates[Math.min(Math.max(0, townHallLevel), rates.length - 1)];
}

/** CalculateWarehouseMaxStorage - 1,000 per level, per material. */
export const WAREHOUSE_PER_LEVEL = 1000;

/** VillageManagementEngine.MaxStructuralBuildingLevel. */
export const STRUCTURAL_MAX_LEVEL = MAX_STRUCTURAL_BUILDING_LEVEL;

/** CharacterSlotEngine: slot 2 at Town Hall 3, slot 3 at Town Hall 5. */
export const SLOT2_TOWN_HALL = 3;
export const SLOT3_TOWN_HALL = 5;

/** VillageManagementEngine.RareYieldPercent. */
export const VILLAGE_RARE_YIELD_PCT = 10;

export type VillageCostKind = 'service' | 'production' | 'structural' | 'shrine';

/**
 * What each building is, what its level actually changes, and how it is paid
 * for. Sourced building by building rather than restated from the Village
 * screen's own blurbs, two of which describe rules the server does not have.
 */
export const VILLAGE_BUILDINGS: readonly {
  id: number;
  name: string;
  costKind: VillageCostKind;
  cap: number | null;
  /** What raising it changes, and where that is enforced. */
  effect: string;
  source: string;
}[] = [
  {
    id: 9,
    name: 'Town Hall',
    costKind: 'structural',
    cap: STRUCTURAL_MAX_LEVEL,
    effect:
      'Sets the level ceiling every other building may reach (2 + 2 per level, so 2 at level 0, 12 at level 5 and the cap of 20 at level 9), unlocks the second character slot at level 3 and the third at level 5, and trickles gold on its own: 50/h up to level 1, rising to 3,000 at level 5 and 30,000 at level 10. Caps at 10; levels 6-10 cost gold (20 M, doubling) and region 3-5 materials.',
    source: 'GetMaxBuildingLevelCeiling, CharacterSlotEngine, GetTownHallGoldRatePerHour',
  },
  {
    id: 10,
    name: 'Crafting Workshop',
    costKind: 'structural',
    cap: STRUCTURAL_MAX_LEVEL,
    effect:
      'The only building that also costs rare logs - a tenth of the material price, minimum one. Levels 1-5 raise the rarity floor of Workshop commissions (Common to Epic); levels 6-10 cut commission time by 10% each, to half at level 10. Caps at 10.',
    source: 'VillageManagementEngine, CraftingEngine.GrantCraftedOutputAsync',
  },
  {
    id: 1,
    name: 'Forge',
    costKind: 'service',
    cap: null,
    effect:
      'Its level is the rarity ceiling for fusion. A level 5 Forge fuses up to rarity 5 and refuses anything above, which is the single most common reason a fusion is turned down. A level 1 Forge cannot fuse anything: the smallest fusion makes rarity 2. Caps at 14, the highest rarity: levels 13 and 14 open the last two. Four Demonic make a Godly and five Godly a Transcendent, each at double the usual fee.',
    source: 'ForgeSplicingEngine, ClientCommandValidator.ValidateForgeSplicingRequest',
  },
  {
    id: 2,
    name: 'Inn',
    costKind: 'service',
    cap: null,
    effect:
      'The whole of your gene pool. Newcomers arrive every 48h minus 2h per level (floor 24h), the village holds 6 + level of them (cap 16), and their aptitudes roll 2 + up to 1.5 x the Inn level (ceiling 20). Past level 12 every level raises the lowest roll by one, to 10 at level 20.',
    source: 'VillagerArrivalRules, BreedingAptitudes.RollVillager',
  },
  {
    id: 3,
    name: 'Breeding Grounds',
    costKind: 'service',
    cap: null,
    effect:
      // Task 80: this used to say "nothing above level 1 has an additional
      // effect today", which had stopped being true when the breeding rework
      // wired the level into the mutation rolls and the aptitude selection.
      // The board task that quoted it was about to add a cooldown cut to a
      // building that already paid for its levels.
      'Level 1 is required to breed at all. Every level adds 1% to each aptitude\'s chance to come out one higher (base 25%) and 1% to a child\'s chance of a brand-new trait (base 4%). At levels 1, 4 and 7 you choose 1, 2 or 3 aptitudes that take the better parent\'s value and always grow, up to your bloodline ceiling.',
    source: 'BreedingEngine, BreedingAptitudes.UpMutationPercentFor / SelectableCount, BreedingTraits.MutationPercentFor',
  },
  {
    id: 5,
    name: 'Lumberjack',
    costKind: 'production',
    cap: null,
    effect:
      `Produces (level + 1) x 100 logs an hour, and speeds up your own woodcutting by 5% a level. A tenth of the output arrives as the tier's rare log. ${productionLadder('log')}`,
    source: 'OfflineSimulationEngine.GrantVillagePassiveProductionAsync, GatheringToolEngine',
  },
  {
    id: 7,
    name: 'Mine',
    costKind: 'production',
    cap: null,
    effect:
      `The same, for ore: (level + 1) x 100 an hour, +5% mining speed a level, a tenth of it the tier's rare ore. ${productionLadder('ore')}`,
    source: 'OfflineSimulationEngine.GrantVillagePassiveProductionAsync, GatheringToolEngine',
  },
  {
    id: 8,
    name: 'Warehouse',
    costKind: 'production',
    cap: null,
    effect:
      'Stores what the Lumberjack and the Mine make while you are away: 1,000 per level of each material, emptied into the chest when you return (what the chest already holds does not count). At level 0 they bank nothing away. Each level also adds 5% to their output, online and away.',
    source: 'CalculateWarehouseMaxStorage, WarehouseBonusPermille',
  },
  {
    id: 11,
    name: 'Shrine',
    costKind: 'shrine',
    cap: null,
    effect:
      'The last building of Village 2: opens at Town Hall 10, and each level adds 2% damage and 2% max health to every character, online and away. It costs 1 billion gold for the first level and x1.5 each level after, plus region 5 logs and ore, so the price is the cap.',
    source: 'VillageManagementEngine.ShrineBonusPct, SimulationEngine.EffectiveMilliAttackFor / EffectiveMaxMilliHpFor',
  },
];

const PRODUCER_MATERIAL: Readonly<Record<number, 'log' | 'ore'>> = { 5: 'log', 7: 'ore' };

/**
 * What the Lumberjack or the Mine makes at this level, and where that changes;
 * null for every other building. Modul: SAID BEFORE THE UPGRADE (2026-12-23).
 * GetTierMaterials(level) is what the building PRODUCES as well as what it
 * costs, so level 5 ends birch and starts willow, and nothing said so.
 */
export function productionNote(buildingId: number, level: number): string | null {
  const kind = PRODUCER_MATERIAL[buildingId];
  if (!kind) return null;
  const tier = villageTierIndex(level);
  const now = prettifyBaseId(VILLAGE_TIER_MATERIALS[tier][kind]);
  const next = VILLAGE_TIER_MATERIALS[tier + 1];
  if (level < 1) return `At level 1 it starts making ${now}.`;
  if (!next) return `Makes ${now}.`;
  return `Makes ${now}. From level ${(tier + 1) * 5} it makes ${prettifyBaseId(next[kind])} instead.`;
}

/** "Levels 1-4 make Birch Log, 5-9 Willow Log, ..." for the Wiki. */
function productionLadder(kind: 'log' | 'ore'): string {
  const steps = VILLAGE_TIER_MATERIALS.map(
    (t, i) => `${i === 0 ? '1-4 make' : t.levels.replace('+', '')} ${prettifyBaseId(t[kind])}`,
  );
  return `Each step replaces the one before: levels ${steps.join(', ')}.`;
}

/**
 * VillageManagementEngine.QuoteUpgrade, one row. Every building costs logs and
 * ore; structural ones pay no gold below level 5, and every level past the old
 * caps (structural 5, the rest 12) pays the Village 2 gold price.
 */
export function villageCostRow(costKind: VillageCostKind, currentLevel: number) {
  if (costKind === 'shrine') {
    // VillageManagementEngine's Shrine branch of QuoteUpgrade.
    const top = VILLAGE_TIER_MATERIALS[VILLAGE_TIER_MATERIALS.length - 1];
    return {
      level: `${currentLevel} → ${currentLevel + 1}`,
      gold: shrineGoldCost(currentLevel),
      materials: SHRINE_MATERIAL_PER_LEVEL * (currentLevel + 1),
      log: top.log,
      ore: top.ore,
      rareLog: 0,
      rareLogId: top.rareLog,
      seconds: villageUpgradeDurationSeconds(villageDurationLevelFor(SHRINE_BUILDING_ID, currentLevel)),
    };
  }
  const structural = costKind === 'structural';
  const step = currentLevel - (structural ? LEGACY_STRUCTURAL_CAP : LEGACY_BUILDING_CAP);
  const endgame = step >= 0;
  const materials = endgame ? villageEndgameMaterialCost(step) : villageMaterialCost(currentLevel);
  const tier = VILLAGE_TIER_MATERIALS[villageTierIndex(structural ? Math.floor(currentLevel / 2) * 5 : currentLevel)];
  const durationLevel = structural && endgame ? LEGACY_BUILDING_CAP + step : currentLevel;
  return {
    level: `${currentLevel} → ${currentLevel + 1}`,
    gold: endgame ? villageEndgameGoldCost(step) : structural ? 0 : villageGoldCost(currentLevel),
    materials,
    log: tier.log,
    ore: tier.ore,
    // Only the Crafting Workshop pays rare logs; the table shows it on the structural row.
    rareLog: structural ? Math.max(1, Math.floor(materials / 10)) : 0,
    rareLogId: tier.rareLog,
    seconds: villageUpgradeDurationSeconds(durationLevel),
  };
}

// ---------------------------------------------------------------------------
// The Forge, and rerolling
// ---------------------------------------------------------------------------

/**
 * AffixRegistry.CalculateRerollGoldCost - a FLAT PER-REGION table, indexed by
 * the item's own RegionTier (1-5), not by its fourteen-step rarity.
 *
 * There used to be a `100 * 1.35^tier` item-tier curve with a 1.35 streak
 * multiplier on top; both are gone, and any document still describing them is
 * stale. Measured at item tier 7 the streak multiplier made twenty consecutive
 * attempts cost 13.5 million gold against roughly 564,000 earned across a whole
 * levels 1-100 playthrough, which priced its own headline outcome out of the
 * game.
 */
export const REROLL_GOLD_BY_REGION: readonly number[] = [0, 1000, 2000, 4000, 5000, 10000];

/**
 * AffixRegistry.RerollRarityFactor (2026-11-03): the region price is
 * multiplied by the ITEM's rarity - indexed by the 14 quality tiers, 1-based.
 * The Forge shows the server's own price per piece; this copy is the Wiki's,
 * and serverMirrors.test.ts compares it element by element.
 */
export const REROLL_RARITY_FACTOR: readonly number[] = [1, 1, 1, 1, 2, 3, 4, 8, 20, 50, 50, 50, 50, 50, 50];

/** AffixRegistry.MaxAffixCount, and RarityTier.GetAffixCount's bands. */
export const AFFIX_COUNT_BANDS: readonly { tiers: string; count: number }[] = [
  { tiers: 'T1-T3', count: 1 },
  { tiers: 'T4-T6', count: 2 },
  { tiers: 'T7-T9', count: 3 },
  { tiers: 'T10-T12', count: 4 },
  { tiers: 'T13-T14', count: 5 },
];

/**
 * The five-step AFFIX rarity, which is a different axis from the fourteen-step
 * item rarity - the item's tier decides HOW MANY affixes it carries, the
 * affix's own rarity decides how BIG each one is.
 *
 * Weights are AffixRegistry._rarityWeightsPerMille; the multiplier is
 * 1.6^(rarity-1); the upgrade price is CalculateRarityUpgradeDiamondCost,
 * `5 * 3.4^(step-1)` floored.
 */
export const AFFIX_RARITIES: readonly {
  rarity: number;
  name: string;
  weightPerMille: number;
  /** Magnitude multiplier against a Common roll. */
  multiplier: number;
  /** Diamonds to step UP from this rarity, or 0 at the top. */
  upgradeDiamonds: number;
}[] = [
  { rarity: 1, name: 'Common', weightPerMille: 520, multiplier: 1, upgradeDiamonds: 5 },
  { rarity: 2, name: 'Uncommon', weightPerMille: 280, multiplier: 1.6, upgradeDiamonds: 17 },
  { rarity: 3, name: 'Rare', weightPerMille: 150, multiplier: 2.56, upgradeDiamonds: 57 },
  { rarity: 4, name: 'Epic', weightPerMille: 40, multiplier: 4.096, upgradeDiamonds: 196 },
  { rarity: 5, name: 'Legendary', weightPerMille: 10, multiplier: 6.5536, upgradeDiamonds: 0 },
];

/** AffixRegistry's definition table, by the slots each affix is legal on. */
export const AFFIX_POOL: readonly { id: string; label: string; slots: string }[] = [
  { id: 'flat_hp', label: 'Flat health', slots: 'Helmet, Chest, Leggings, Boots, Amulet' },
  { id: 'flat_armor', label: 'Flat armour', slots: 'Helmet, Chest, Leggings, Boots, Amulet' },
  { id: 'gather_speed_pct', label: 'Gathering speed', slots: 'Tools only' },
  { id: 'gather_yield_pct', label: 'Gathering yield', slots: 'Tools only' },
  { id: 'gather_rare_find_pct', label: 'Rare find', slots: 'Tools only' },
  { id: 'melee_dmg_pct', label: 'Damage', slots: 'Weapon' },
  { id: 'range_dmg_pct', label: 'Damage (old items only; new weapons roll Damage once)', slots: 'Weapon' },
  { id: 'magic_dmg_pct', label: 'Damage (old items only; new weapons roll Damage once)', slots: 'Weapon' },
  { id: 'attack_speed_pct', label: 'Attack speed', slots: 'Weapon, Gloves, Boots' },
  { id: 'crit_chance_pct', label: 'Crit chance', slots: 'Weapon, Helmet' },
  { id: 'crit_dmg_pct', label: 'Crit damage', slots: 'Weapon' },
  { id: 'lifesteal_pct', label: 'Lifesteal', slots: 'Weapon' },
  { id: 'armor_pen_flat', label: 'Armour penetration', slots: 'Weapon, Gloves' },
  { id: 'dodge_chance_pct', label: 'Dodge chance', slots: 'Boots, Helmet, Leggings' },
  { id: 'block_chance_pct', label: 'Block chance', slots: 'Ring' },
  { id: 'boss_dmg_pct', label: 'World boss damage (not region bosses)', slots: 'Ring' },
  { id: 'loot_luck_pct', label: 'Loot luck', slots: 'Ring, Amulet' },
  { id: 'gold_find_pct', label: 'Gold from kills', slots: 'Ring, Amulet' },
  { id: 'crushing_blow_pct', label: 'Crushing blow (chance a hit lands for double)', slots: 'Gloves' },
  { id: 'thorns_pct', label: 'Thorns', slots: 'Chest' },
];

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

/**
 * GatheringToolEngine.GetToolSpeedBonusPct, tabulated on the server as
 * `100 * (1.35^tier - 1)` and mirrored on the Gathering screen already. The
 * wood names are ContentRegistry.ToolWoodsByTier.
 *
 * Two tiers per region band, so there is always a next tool worth going back to
 * the workshop for rather than one payoff at the end of the game.
 */
export const TOOL_TIERS: readonly {
  tier: number;
  wood: string;
  /** The token a tool's BaseId actually starts with - ContentRegistry
   *  .ToolWoodsByTier. Kept beside the readable name because they differ:
   *  "Voidbark" is one word in the catalogue and two in the design list, and a
   *  slug() of the display name would land on nothing. */
  slug: string;
  speedPct: number;
  band: string;
}[] = [
  { tier: 1, wood: 'Birch', slug: 'birch', speedPct: 35, band: 'Sunlit Plains' },
  { tier: 2, wood: 'Golden Birch', slug: 'golden_birch', speedPct: 82, band: 'Sunlit Plains' },
  { tier: 3, wood: 'Willow', slug: 'willow', speedPct: 146, band: 'Whispering Woods' },
  { tier: 4, wood: 'Whisper Willow', slug: 'whisper_willow', speedPct: 232, band: 'Whispering Woods' },
  { tier: 5, wood: 'Acacia', slug: 'acacia', speedPct: 348, band: 'Scorched Wasteland' },
  { tier: 6, wood: 'Ironwood', slug: 'ironwood', speedPct: 505, band: 'Scorched Wasteland' },
  { tier: 7, wood: 'Frostpine', slug: 'frostpine', speedPct: 717, band: 'Frozen Peaks' },
  { tier: 8, wood: 'Glacier Pine', slug: 'glacier_pine', speedPct: 1003, band: 'Frozen Peaks' },
  { tier: 9, wood: 'Ebon', slug: 'ebon', speedPct: 1390, band: 'Shadow Citadel' },
  { tier: 10, wood: 'Voidbark', slug: 'voidbark', speedPct: 1912, band: 'Shadow Citadel' },
];

/**
 * GatheringToolEngine.GetMasterySpeedBonusPct - `40 * sqrt(level)` percent.
 *
 * It was a flat 10% per level, linear and uncapped, which reached +1270% at
 * mastery 127 and drowned the tool curve it is supposed to sit beside. The
 * square root pays MORE for the first levels and bounds the top.
 */
export const MASTERY_SPEED_PCT_AT_LEVEL_ONE = 40;
export function masterySpeedPct(level: number): number {
  return level <= 0 ? 0 : Math.floor(MASTERY_SPEED_PCT_AT_LEVEL_ONE * Math.sqrt(level));
}
/** GatheringToolEngine.VillageYieldBonusPctPerLevel. */
export const VILLAGE_SPEED_PCT_PER_LEVEL = 5;
/** GatheringToolEngine.MinRequiredTicks - ten ticks is one second. */
export { MIN_GATHER_TICKS } from './gatherTicks';

// ---------------------------------------------------------------------------
// The Long Game
// ---------------------------------------------------------------------------

/** DeedRegistry.Chapters - the titles, the reward, and what each is about. */
export const DEED_CHAPTERS: readonly {
  index: number;
  title: string;
  reward: string;
  about: string;
}[] = [
  {
    index: 1,
    title: 'The Village Road',
    reward: 'A Seal, and a set of Common tools',
    about:
      'The tutorial, written as content: fill the larder, wear a weapon, win a fight, gather 100 wood, craft something, reach level 10. Done in order it has touched every loop the game has.',
  },
  {
    index: 2,
    title: 'Smiths',
    reward: 'A Seal',
    about:
      'Fifty fusions, a rarity 8 item, twenty affix rerolls, two pieces of one set, a level 5 Forge and ten crafts. The Forge is the system a new player is least likely to find alone.',
  },
  {
    index: 3,
    title: 'Hunters',
    reward: 'A Seal',
    about:
      'A hundred kills of every region 1 monster (the counter shows your weakest of the five), a boss, level 40, five thousand kills, region 3, and one region of the codex.',
  },
  {
    index: 4,
    title: 'Stewards',
    reward: 'A Seal',
    about:
      'Twenty village building levels, Warehouse 3, a hundred levels of gathering mastery, Inn 5, fifty crafts and one completed region. The half of the game a combat-first player never opens.',
  },
  {
    index: 5,
    title: 'The Ledger of Legends',
    reward: 'A Seal',
    about:
      'A renowned rebirth, five pieces of one set, level 100, Malakor down, a child raised and an epic child bred. Nobody finishes this in their first run.',
  },
  {
    index: 6,
    title: 'The Long Blood',
    reward: 'A Seal',
    about:
      'An aptitude at 30 and at 40, 50 in all four, every race at 30, a tenth generation and twenty rebirths. The endgame bloodline, opened when the Ledger is finished.',
  },
];

/** DeedRegistry.SkillPointsPerSeal. */
export const SKILL_POINTS_PER_SEAL = 2;

/** HallOfAncestorsRules. Ten base, four buyable, hard cap fourteen. */
export const HALL_BASE_SLOTS = 10;
export const HALL_MAX_SLOTS = 14;
/** NextSlotCostDiamonds - 250, doubling. */
export const HALL_SLOT_COSTS: readonly number[] = [250, 500, 1000, 2000];

/** HallOfAncestorsRules.ChooseSurvivors, in order. */
export const CULL_ORDER: readonly string[] = [
  'Your main character, always - their id is the account’s id, so culling them would break the account rather than lose a character.',
  'Whoever you marked Keep. Nothing outranks a mark but the rule above.',
  'Then the highest aptitude total.',
  'Then an epic mutation.',
  'Then the later generation, and finally a stable tiebreak so a rollover is reproducible.',
];

/**
 * SeasonalRotationEngine.ResetPlayersAsync - which a REBIRTH runs for one
 * player (task 88), so these two lists describe both.
 */
export const SEASON_CARRIES: readonly string[] = [
  'The Hall of Ancestors roster, up to its cap - aptitudes, genes, generation, epic marks and recorded parents.',
  'Village buildings, including the Inn and the Breeding Grounds.',
  'Race masteries and unlocked races.',
  'Diamonds, purchased Inheritance levels and purchased Hall slots.',
  'Seals, and the +2 permanent skill points each one pays every run.',
  'Shards, and the Legacy perks they bought.',
  'Gathering masteries, the monster codex and your deeds.',
  'Renown - the permanent damage bonus a renowned rebirth raises.',
  'Your best leaderboard placement, and any paid respec grants.',
  'Seasonal event currency (pumpkins, hearth embers) and everything bought in an event shop.',
  'Every pet, and the slot each one sits in.',
  'Any gear you paid to keep: 5 million gold for the commonest piece up to 100 million for the rarest, paid from the gold the rebirth takes. It waits in your chest, unworn, and can be worn again once the new life has killed a monster in its region.',
];

/**
 * Task 114 - RebirthRules. What a rebirth pays, the Vault's prices and the
 * road to twenty, written out for the Wiki. serverMirrors.test.ts holds each
 * number against RebirthRules.cs, so the two cannot drift apart quietly.
 */
/** RebirthRules.BloodlineRebirths: the rebirth that maxes the bloodline ceiling. Not a cap since 2026-11-13. */
export const REBIRTH_MAX = 20;
/** RebirthRules.RewardedRebirths: the points, Renown and milestones stop here. */
export const REBIRTH_REWARDED = 10;
/** BreedingAptitudes.VillagerCeiling and MaxValue: the bloodline ceiling's two ends. */
export const BLOODLINE_CEILING_START = 20;
export const BLOODLINE_CEILING_END = 50;

/** BreedingAptitudes.CeilingFor - the highest an aptitude can be bred after this many rebirths. */
export function bloodlineCeilingFor(rebirths: number): number {
  const n = Math.min(REBIRTH_MAX, Math.max(0, rebirths));
  return BLOODLINE_CEILING_START + Math.floor(((BLOODLINE_CEILING_END - BLOODLINE_CEILING_START) * n) / REBIRTH_MAX);
}
export const REBIRTH_SKILL_POINTS_EACH = 2;
export const REBIRTH_XP_BONUS_PCT = 50;
export const REBIRTH_SECOND_PET_SLOT_AT = 5;
export const REBIRTH_VAULT_FLOOR = 5_000_000;
export const REBIRTH_VAULT_CEILING = 100_000_000;

export const REBIRTH_PAYS: readonly string[] = [
  `Every rebirth raises the bloodline ceiling - the highest an aptitude can be bred - from ${BLOODLINE_CEILING_START} to ${BLOODLINE_CEILING_END} at rebirth ${REBIRTH_MAX}.`,
  `+${REBIRTH_SKILL_POINTS_EACH} skill points for good on each of the first ${REBIRTH_REWARDED} rebirths, on top of what levels and Seals pay - ${REBIRTH_REWARDED * REBIRTH_SKILL_POINTS_EACH} at the most.`,
  `+${REBIRTH_XP_BONUS_PCT}% combat XP on every level below the level your previous life reached, from your first rebirth on.`,
  `At ${REBIRTH_SECOND_PET_SLOT_AT} rebirths, a second pet slot on every character.`,
  'Avatars at rebirths 3, 5, 7 and 10: Jarilo, Vesna, Étaín and Morana.',
  'At 10: the Phoenix pet (+8% damage, health and XP), the title The Ever-Returning, and a gold badge and glowing name.',
  `Rebirths ${REBIRTH_REWARDED + 1} to ${REBIRTH_MAX} raise the bloodline ceiling - the long road for the bloodline.`,
  'Legacy Shards on every rebirth, by the level the life reached: half its square (a life ended at 90 pays 4,050, at 100 pays 5,000). Spend them on the Ancestral Boons on the Rebirth screen - +25% XP, +25% gold and +10% damage at the most, for good.',
  'There is no last rebirth. Past twenty they pay shards, and 20, 30 and 50 bring the titles Keeper of the Blood, The Undying and Wheel of Ages.',
  'Rebirth Trials: when you are reborn you may take a trial for the next life - Want (kills pay half the gold), the Slow Hand (40% less combat XP), Frailty (25% less health) or Iron (no Vault). The rebirth that ends that life finishes it, for +5% gold, +5% XP, +5% health or +2% damage for good, and a title. Each pays once.',
  'Your rebirth count is shown as a badge beside your name.',
  `Renown, if the rebirth is taken halfway to level 100 or later - counted for the first ${REBIRTH_REWARDED} rebirths.`,
];

/** The road to twenty, as the Rebirth screen draws it (RebirthRoadmap on the server). */
export const REBIRTH_ROADMAP: readonly { rebirth: number; rewards: string }[] = [
  { rebirth: 1, rewards: '+2 skill points, and +50% XP below the level your last life reached; bloodline ceiling 21' },
  { rebirth: 2, rewards: '+2 skill points (4 in all); bloodline ceiling 23' },
  { rebirth: 3, rewards: '+2 skill points, the avatar Jarilo; bloodline ceiling 24' },
  { rebirth: 4, rewards: '+2 skill points (8 in all); bloodline ceiling 26' },
  { rebirth: 5, rewards: '+2 skill points, a second pet slot on every character, the avatar Vesna; bloodline ceiling 27' },
  { rebirth: 6, rewards: '+2 skill points (12 in all); bloodline ceiling 29' },
  { rebirth: 7, rewards: '+2 skill points, the avatar Étaín; bloodline ceiling 30' },
  { rebirth: 8, rewards: '+2 skill points (16 in all); bloodline ceiling 32' },
  { rebirth: 9, rewards: '+2 skill points (18 in all); bloodline ceiling 33' },
  { rebirth: 10, rewards: '+2 skill points (20 in all), the avatar Morana, the Phoenix pet, the title The Ever-Returning, a gold badge and glowing name; bloodline ceiling 35' },
  { rebirth: 11, rewards: 'bloodline ceiling 36' },
  { rebirth: 12, rewards: 'bloodline ceiling 38' },
  { rebirth: 13, rewards: 'bloodline ceiling 39' },
  { rebirth: 14, rewards: 'bloodline ceiling 41' },
  { rebirth: 15, rewards: 'bloodline ceiling 42' },
  { rebirth: 16, rewards: 'bloodline ceiling 44' },
  { rebirth: 17, rewards: 'bloodline ceiling 45' },
  { rebirth: 18, rewards: 'bloodline ceiling 47' },
  { rebirth: 19, rewards: 'bloodline ceiling 48' },
  { rebirth: 20, rewards: 'bloodline ceiling 50 - the highest an aptitude can go; the title Keeper of the Blood' },
  { rebirth: 30, rewards: 'the title The Undying' },
  { rebirth: 50, rewards: 'the title Wheel of Ages' },
];

/**
 * The Vault: gold to keep one piece of gear through a rebirth, by its rarity
 * (quality tier 1 Normal .. 14 Transcendent). RebirthRules.KeepPrice, the same
 * geometric curve, rounded to the million.
 */
export function rebirthVaultPrice(qualityTier: number): number {
  const tier = Math.min(14, Math.max(1, qualityTier));
  const price = REBIRTH_VAULT_FLOOR * Math.pow(REBIRTH_VAULT_CEILING / REBIRTH_VAULT_FLOOR, (tier - 1) / 13);
  return Math.round(price / 1_000_000) * 1_000_000;
}

export const SEASON_LOST: readonly string[] = [
  'Every character’s level - everyone is reset to level 1 and to Adult.',
  'All gear you did not put in the Vault, all gold and every other material.',
  'Your market listings and the chronicle pass.',
  'Every point spent in the skill tree, and every attribute point.',
  'Every activity - all characters go idle.',
  'The entire gene pool - newcomers and elders alike, along with the arrival clock and the escalating feast price.',
];

// ---------------------------------------------------------------------------
// Guilds
// ---------------------------------------------------------------------------

/**
 * GuildContributionEngine.BuffTierMaterials. The same five pairs the village
 * and the gathering loot tables use - the guild is not a separate economy.
 */
export const GUILD_BUFF_TIERS: readonly {
  tier: number;
  region: string;
  commonWood: string;
  rareWood: string;
  commonOre: string;
  rareOre: string;
}[] = [
  { tier: 1, region: 'Sunlit Plains', commonWood: 'birch_log', rareWood: 'golden_birch_log', commonOre: 'copper_ore', rareOre: 'malachite_ore' },
  { tier: 2, region: 'Whispering Woods', commonWood: 'willow_log', rareWood: 'golden_willow_log', commonOre: 'iron_ore', rareOre: 'hematite_ore' },
  { tier: 3, region: 'Scorched Wasteland', commonWood: 'acacia_log', rareWood: 'golden_acacia_log', commonOre: 'sulfur_ore', rareOre: 'obsidian_ore' },
  { tier: 4, region: 'Frozen Peaks', commonWood: 'frostpine_log', rareWood: 'golden_frostpine_log', commonOre: 'silver_ore', rareOre: 'cobalt_ore' },
  { tier: 5, region: 'Shadow Citadel', commonWood: 'ebon_log', rareWood: 'golden_ebon_log', commonOre: 'darksteel_ore', rareOre: 'astralite_ore' },
];

/** GuildContributionEngine.BuffMaterialCostPerType - of EACH, so double this. */
export const GUILD_BUFF_COST_PER_MATERIAL = 25_000;

/** SimulationEngine reads each of these as `tier * 2` percent. */
export const GUILD_BUFF_TYPES: readonly { type: string; label: string; what: string }[] = [
  { type: 'Exp', label: 'Experience', what: '+2% experience per tier' },
  { type: 'Gold', label: 'Gold', what: '+2% gold from kills per tier' },
  { type: 'DropRate', label: 'Drop rate', what: '+2 points of loot luck per tier' },
  { type: 'Damage', label: 'Damage', what: '+2% damage per tier' },
];

/** GuildRecord.MinTaxRatePct / MaxTaxRatePct. */
export const GUILD_TAX_MIN_PCT = 5;
export const GUILD_TAX_MAX_PCT = 20;

// ---------------------------------------------------------------------------
// Market, mail, the world boss and the daily bonus
// ---------------------------------------------------------------------------

/** MarketEscrowEngine: the seller's fee bracket, by the gold they are holding. */
export const MARKET_FEE_BRACKETS: readonly { wealth: string; feePct: number }[] = [
  { wealth: 'under 500,000 gold', feePct: 5 },
  { wealth: '500,000 to 5,000,000', feePct: 8 },
  { wealth: 'over 5,000,000', feePct: 15 },
];

/**
 * The Deep (DelveRegistry): the stake as a percentage of the 7-day high, the
 * toll growth per floor, the door's floor, the lantern cap. Title floors come
 * from TitleRegistry - floors only, never names: the client keeps no list of
 * title names (tests/titles.test.ts).
 */
export const DEEP_STAKE_PCT = 0.2;
export const DEEP_TOLL_GROWTH_PCT = 25;
/** Diamonds a Deep floor pays when it is a new personal deepest floor of the week (DelveRegistry.DeepRecordDiamonds). */
export const DEEP_RECORD_DIAMONDS = 2;
/** The first and last Deep floors whose weekly record pays (DelveRegistry.FirstDiamondDeepFloor / LastDiamondDeepFloor). */
export const DEEP_FIRST_DIAMOND_FLOOR = 10;
export const DEEP_LAST_DIAMOND_FLOOR = 19;
/** The Deep's OWN weekly diamond ceiling (DelveRegistry.MaxDeepDiamondsPerWeek), apart from the Delve's. */
export const DEEP_WEEKLY_DIAMOND_CEILING = 20;
/** The Delve's weekly diamond ceiling (DelveRegistry.MaxDiamondsPerWeek). */
export const DELVE_WEEKLY_DIAMOND_CEILING = 80;
export const DEEP_MIN_DOOR_CHANCE_PCT = 25;
export const DEEP_MAX_LANTERNS = 8;
export const DEEP_TITLE_FLOORS: readonly number[] = [10, 15, 20, 30, 40, 50];

/** WorldBossEngine. WORLD_BOSS_ATTEMPTS is strikes per UTC day (WorldBossCalendar.StrikesPerDay) since 2026-09-25. */
export const WORLD_BOSS_ATTEMPTS = 1;

// Modul: CHERNOBOG'S WEEK (owner, 2026-10-13). There is no starting health
// any more: Monday and Tuesday are registration, and at Wednesday 00:00 UTC
// the health is revealed as each registered player's average daily damage
// times a hidden N in this range (WorldBossHpRules). Pinned by wiki.test.ts.
export const WORLD_BOSS_HP_FACTOR_MIN = 5.5;
export const WORLD_BOSS_HP_FACTOR_MAX = 7.0;
/** LeaderboardTierRegistry.MinimumRankedLevel - the level a strike must come from to register. */
export const WORLD_BOSS_REGISTRATION_LEVEL = 10;
export const WORLD_BOSS_DAMAGE_FLOOR = 1000;

// Modul: WORLD_BOSS_DAMAGE_CEILING is gone, and its absence is the point.
//
// It was 100,000,000 - the clamp on `clientPredictedDamage`, the figure the
// CLIENT used to compute about its own character and post. Since 2026-09-05 the
// client sends a PLATE INDEX and the server reads the player's real attack
// power, so there is no client-supplied quantity left to bound and no ceiling
// to document. A wiki that still quoted one would be teaching a mechanic the
// game no longer has.

/** WorldBossEngine.PlateCount - the armour a strike has to choose between. */
export const WORLD_BOSS_PLATES = 5;

/** WorldBossEngine.WeakPlateDamageMultiplier. */
export const WORLD_BOSS_WEAK_MULTIPLIER = 3;

/**
 * WorldBossRewards.Milestones - the weekly damage milestones, paid the moment
 * they are crossed (pinned by wiki.test.ts). Gold is MINUTES of the player's
 * own hourly income (GoldRewardScale), so it is shown as time, not a number.
 */
export const WORLD_BOSS_MILESTONES: readonly { damage: number; goldMinutes: number; diamonds: number; reward: string }[] = [
  { damage: 7_500, goldMinutes: 15, diamonds: 5, reward: '' },
  { damage: 20_000, goldMinutes: 30, diamonds: 5, reward: '' },
  { damage: 45_000, goldMinutes: 60, diamonds: 10, reward: 'Svarog avatar' },
  { damage: 110_000, goldMinutes: 120, diamonds: 10, reward: 'Black Serpent avatar, title "Serpent Bane"' },
  { damage: 300_000, goldMinutes: 180, diamonds: 15, reward: 'Chernobog avatar, title "Chainer of the Dark"' },
  { damage: 750_000, goldMinutes: 0, diamonds: 0, reward: 'the Black Serpent pet (+12% damage, +12% critical damage)' },
];
/**
 * The world boss duel's answers (BossDuelRules.cs), for the Wiki's table of
 * which answer is right for which build. Owner, 2026-11-15: "the wiki could
 * say, for each build, which answer is right". Pinned element by element
 * against the server's own switch arms by wiki.test.ts - an answer table
 * written down twice is the kind of copy this codebase has drifted before.
 */
export type DuelAnswer = 'Guard' | 'Strike' | 'Evade';
export type DuelBuild = 'Balanced' | 'Might' | 'Precision' | 'Guard';
export const DUEL_MOVES: readonly { move: string; name: string; serpentOnly: boolean }[] = [
  { move: 'CrushingBlow', name: 'Crushing Blow', serpentOnly: false },
  { move: 'BlackFlame', name: 'Black Flame', serpentOnly: false },
  { move: 'SerpentCoil', name: 'Serpent Coil', serpentOnly: false },
  { move: 'CurseOfNight', name: 'Curse of Night', serpentOnly: false },
  { move: 'SummonShade', name: 'Summon Shade', serpentOnly: false },
  { move: 'VenomSpit', name: 'Venom Spit', serpentOnly: true },
  { move: 'TailSweep', name: 'Tail Sweep', serpentOnly: true },
  { move: 'DeathCoil', name: 'Death Coil', serpentOnly: true },
];
/** BaseVerdict: the right and the fair answer for everyone, before build and omen. */
export const DUEL_BASE: readonly { move: string; answer: DuelAnswer; verdict: 'Right' | 'Fair' }[] = [
  { move: 'CrushingBlow', answer: 'Evade', verdict: 'Right' },
  { move: 'CrushingBlow', answer: 'Guard', verdict: 'Fair' },
  { move: 'BlackFlame', answer: 'Strike', verdict: 'Right' },
  { move: 'BlackFlame', answer: 'Evade', verdict: 'Fair' },
  { move: 'SerpentCoil', answer: 'Strike', verdict: 'Right' },
  { move: 'SerpentCoil', answer: 'Evade', verdict: 'Fair' },
  { move: 'CurseOfNight', answer: 'Evade', verdict: 'Right' },
  { move: 'CurseOfNight', answer: 'Guard', verdict: 'Fair' },
  { move: 'SummonShade', answer: 'Strike', verdict: 'Right' },
  { move: 'SummonShade', answer: 'Guard', verdict: 'Fair' },
  { move: 'VenomSpit', answer: 'Guard', verdict: 'Right' },
  { move: 'VenomSpit', answer: 'Evade', verdict: 'Fair' },
  { move: 'TailSweep', answer: 'Evade', verdict: 'Right' },
  { move: 'TailSweep', answer: 'Guard', verdict: 'Fair' },
  { move: 'DeathCoil', answer: 'Strike', verdict: 'Right' },
  { move: 'DeathCoil', answer: 'Guard', verdict: 'Fair' },
];
/** StanceVerdict: what each build turns right (or fair) for itself. */
export const DUEL_BUILD_ANSWERS: readonly { build: DuelBuild; move: string; answer: DuelAnswer; verdict: 'Right' | 'Fair' }[] = [
  { build: 'Might', move: 'CurseOfNight', answer: 'Strike', verdict: 'Right' },
  { build: 'Might', move: 'CrushingBlow', answer: 'Strike', verdict: 'Fair' },
  { build: 'Might', move: 'TailSweep', answer: 'Strike', verdict: 'Fair' },
  { build: 'Precision', move: 'BlackFlame', answer: 'Evade', verdict: 'Right' },
  { build: 'Precision', move: 'SerpentCoil', answer: 'Evade', verdict: 'Right' },
  { build: 'Precision', move: 'VenomSpit', answer: 'Evade', verdict: 'Right' },
  { build: 'Guard', move: 'CrushingBlow', answer: 'Guard', verdict: 'Right' },
  { build: 'Guard', move: 'SummonShade', answer: 'Guard', verdict: 'Right' },
  { build: 'Guard', move: 'SerpentCoil', answer: 'Guard', verdict: 'Fair' },
];
/** BossDuelRules.Omens, Monday = 0. */
export const DUEL_OMENS: readonly { day: number; name: string; move: string; answer: DuelAnswer }[] = [
  { day: 0, name: "Perun's Thunder", move: 'CrushingBlow', answer: 'Strike' },
  { day: 1, name: "Mokosh's Veil", move: 'CurseOfNight', answer: 'Guard' },
  { day: 2, name: "Svarog's Fire", move: 'BlackFlame', answer: 'Guard' },
  { day: 3, name: 'Veles in the Reeds', move: 'SummonShade', answer: 'Evade' },
  { day: 4, name: "Dazhbog's Dawn", move: 'SerpentCoil', answer: 'Evade' },
  { day: 5, name: "Stribog's Wind", move: 'VenomSpit', answer: 'Strike' },
  { day: 6, name: "Simargl's Wing", move: 'TailSweep', answer: 'Strike' },
];
export const DUEL_BUILDS: readonly DuelBuild[] = ['Balanced', 'Might', 'Precision', 'Guard'];

/** The right and fair answers to a move for a build, before the day's omen - BossDuelRules.Judge without the omen. */
export function duelAnswers(move: string, build: DuelBuild): { right: DuelAnswer[]; fair: DuelAnswer[] } {
  const right: DuelAnswer[] = [];
  const fair: DuelAnswer[] = [];
  for (const answer of ['Guard', 'Strike', 'Evade'] as DuelAnswer[]) {
    const own = DUEL_BUILD_ANSWERS.find((b) => b.build === build && b.move === move && b.answer === answer);
    const base = DUEL_BASE.find((b) => b.move === move && b.answer === answer);
    const verdict = own?.verdict ?? base?.verdict;
    if (verdict === 'Right') right.push(answer);
    else if (verdict === 'Fair') fair.push(answer);
  }
  return { right, fair };
}

/** WorldBossRewards.PlaceGoldHours / KillGoldHours / SandbaggerKillSharePct, and GoldRewardScale.FloorGold. */
export const WORLD_BOSS_PLACE_GOLD_HOURS: readonly number[] = [3, 2, 1];
export const WORLD_BOSS_KILL_GOLD_HOURS = 2;
export const WORLD_BOSS_SANDBAG_SHARE_PCT = 25;
export const SCALED_GOLD_FLOOR = 20_000;

/**
 * DailyLoginRewardEngine.Week, in order (2026-11-15). Gold is minutes of the
 * player's own earned income; chests are a loot chest tier or a wardrobe
 * chest rarity. wiki.test.ts compares this to the server's table row by row.
 */
export interface LoginWeekRow {
  day: number;
  goldMinutes: number;
  diamonds: number;
  lootChest: string;
  wardrobeChest: string;
  ticketsPerGate: number;
}
export const DAILY_LOGIN_WEEK: readonly LoginWeekRow[] = [
  { day: 1, goldMinutes: 60, diamonds: 0, lootChest: '', wardrobeChest: '', ticketsPerGate: 0 },
  { day: 2, goldMinutes: 30, diamonds: 0, lootChest: '', wardrobeChest: '', ticketsPerGate: 1 },
  { day: 3, goldMinutes: 120, diamonds: 20, lootChest: '', wardrobeChest: '', ticketsPerGate: 0 },
  { day: 4, goldMinutes: 30, diamonds: 0, lootChest: 'Gold', wardrobeChest: '', ticketsPerGate: 0 },
  { day: 5, goldMinutes: 120, diamonds: 0, lootChest: '', wardrobeChest: '', ticketsPerGate: 0 },
  { day: 6, goldMinutes: 30, diamonds: 0, lootChest: '', wardrobeChest: 'Epic', ticketsPerGate: 0 },
  { day: 7, goldMinutes: 210, diamonds: 100, lootChest: 'Ancient', wardrobeChest: '', ticketsPerGate: 0 },
];

/** The day-7 diamonds, quoted in the Diamonds section. */
export const DAILY_LOGIN_DAY7_DIAMONDS = DAILY_LOGIN_WEEK[6].diamonds;

/** AchievementMilestones.cs, held to its tables by serverMirrors.test.ts. */
export const ACHIEVEMENTS: readonly {
  name: string;
  metric: string;
  thresholds: string;
  rewards: string;
}[] = [
  {
    name: 'Monster Slayer',
    metric: 'Monsters killed',
    thresholds: '10,000',
    rewards: '100 diamonds, paid when the Book of Deeds next opens',
  },
  {
    name: 'Treasury',
    // Task 79: it counted gold HELD, which rewarded hoarding.
    metric: 'Gold spent, in total (tiers already paid stay paid)',
    thresholds: '100k / 1M / 5M / 25M / 100M / 500M / 2.5B',
    rewards: '5 / 15 / 15 / 40 / 40 / 100 / 100 diamonds',
  },
  {
    name: 'Master Smith',
    metric: 'Fusions, then the highest rarity ever fused',
    thresholds: '50 / 200 / 500 fusions, then rarity 10 / 12 / 14',
    rewards: '5 / 15 / 15 / 40 / 40 / 100 diamonds',
  },
  {
    name: 'Logistics',
    metric: 'Harvests completed, on any character, online or away',
    thresholds: '10k / 100k / 1M / 10M',
    rewards: '5 / 15 / 40 / 100 diamonds, and +1 / +2 / +4 / +8% gathering speed permanently',
  },
  {
    name: 'Alchemist',
    metric: 'Potions drunk, from the shelf or by auto-drink',
    thresholds: '1 / 10 / 50 / 250',
    rewards: '5 / 15 / 40 / 100 diamonds',
  },
];

// ---------------------------------------------------------------------------
// The coverage ledger
// ---------------------------------------------------------------------------

export type CoverageStatus = 'documented' | 'no-page-needed' | 'removed';

export interface ScreenCoverage {
  /** The file under src/routes, without the extension. */
  screen: string;
  label: string;
  status: CoverageStatus;
  /** The wiki tab that documents it, for `documented` rows. */
  tab?: string;
  note: string;
}

/**
 * Every screen the game has, and where it is written down.
 *
 * tests/wiki.test.ts asserts this is exactly the set of `src/routes/*.svelte`,
 * so adding a screen without deciding whether it needs a page fails the suite
 * rather than being noticed a season later.
 */
export const SCREEN_COVERAGE: readonly ScreenCoverage[] = [
  { screen: 'Hub', label: 'Home', status: 'no-page-needed', note: 'The menu itself. Documenting a list of links is documenting this wiki’s own table of contents.' },
  { screen: 'Login', label: 'Sign in', status: 'no-page-needed', note: 'Happens before the game; nothing about it is a rule a player can play around.' },
  { screen: 'Settings', label: 'Settings', status: 'no-page-needed', note: 'Volume, theme and account options. Every control says what it does on the screen.' },
  { screen: 'Wiki', label: 'Wiki', status: 'no-page-needed', note: 'This. A wiki page about the wiki would be a table of contents for the table of contents.' },
  { screen: 'EventShop', label: 'Event', status: 'documented', tab: 'events', note: 'Seasonal events, their shop, the rare and boss pets and the seasonal boss - read live from the server, so the page cannot go stale.' },

  { screen: 'Combat', label: 'Combat', status: 'documented', tab: 'combat', note: 'Attributes, the damage model, auto-eat, death and halt reasons.' },
  { screen: 'Larder', label: 'Auto-Eat', status: 'documented', tab: 'combat', note: 'Auto-eat and what counts as food.' },
  { screen: 'Character', label: 'Character', status: 'documented', tab: 'combat', note: 'The eleven equipment slots and armour set bonuses.' },
  { screen: 'Progression', label: 'Progression', status: 'documented', tab: 'skills', note: 'Skill points, the three rings, respec - and the Book of Deeds, which is on the Long Game page.' },
  { screen: 'Wardrobe', label: 'Wardrobe', status: 'documented', tab: 'items', note: 'Cosmetic chests, avatars and frames - how each is earned. Nothing there adds power.' },
  { screen: 'Chest', label: 'Chest', status: 'documented', tab: 'items', note: 'Storage, selling and discarding; the item database is here too.' },
  { screen: 'Forge', label: 'Forge', status: 'documented', tab: 'forge', note: 'Fusion, the Forge level ceiling, and affix rerolls with their per-region price.' },
  { screen: 'Codex', label: 'Codex', status: 'documented', tab: 'map', note: 'Per-monster kill records and region completion.' },
  { screen: 'Gathering', label: 'Gathering', status: 'documented', tab: 'gathering', note: 'Nodes, mastery, and the tools that accelerate them.' },
  { screen: 'Crafting', label: 'Crafting', status: 'documented', tab: 'crafting', note: 'The live recipe list, read from the same endpoint the screen uses.' },
  { screen: 'Village', label: 'Village', status: 'documented', tab: 'village', note: 'Every building, the Town Hall ceiling, the tier materials and the generated cost table.' },
  { screen: 'Breeding', label: 'Bloodline: Breeding', status: 'documented', tab: 'breeding', note: 'Aptitudes, genes, the two pairings and what a child inherits.' },
  { screen: 'Ancestors', label: 'Hall of Ancestors', status: 'documented', tab: 'longgame', note: 'The roster, the cap, fielding, and who survives the cull.' },
  { screen: 'Family', label: 'Family', status: 'no-page-needed', note: 'A read-only view of the births the chronicle recorded. Every card says who it is and how they came; there is no rule here to play around.' },
  { screen: 'Household', label: 'Household', status: 'no-page-needed', note: 'The Head and the heir. The tab states its own rules: who can take each role, why not, what the next rebirth does, and that neither role gives a bonus.' },
  { screen: 'FamilyHistory', label: 'Family history', status: 'no-page-needed', note: 'The family chronicle as one timeline, newest life first: births with both parents, departures from the Hall, heads, heirs and handovers, and the family in numbers. Read only.' },
  { screen: 'Rebirth', label: 'Rebirth', status: 'documented', tab: 'longgame', note: 'What each rebirth pays, the road to ten, the Vault and its prices.' },
  { screen: 'Inheritance', label: 'Inheritance', status: 'documented', tab: 'longgame', note: 'The six permanent bonuses diamonds buy, and their cost curve.' },
  { screen: 'Expeditions', label: 'Expeditions', status: 'documented', tab: 'longgame', note: 'Benched grown ancestors go away 4, 8 or 12 hours (2 slots, 3 from Breeding Grounds 8) and bring back a loot chest of your highest region: 4 h Bronze; 8 h Bronze, Silver at 25% plus up to 30% for aptitudes; 12 h Silver, Gold at 15% plus the same. Away means not fielded and not bred.' },
  { screen: 'Nav', label: 'The Descent into Nav', status: 'documented', tab: 'longgame', note: 'Opens when you beat Malakor. An endless ladder: one guardian a depth, 30 seconds to kill it, guardians 10% stronger each depth. Ten servants of Nav stand in turn, each with one ability (the Vampire heals, the Two-Hearted Hag rises again, the Nightmare takes 40% of your health, the Will-o’-wisp dodges a quarter of your swings, Lady Midday hits harder every blow, the Pale Maiden costs you health per hit, the Dog-Headed Giant blunts plain hits by 40%, the Spindle Hag stops crits, the Drowned One cuts healing, the Black Hound slows you); Veles guards every 25th depth for triple Souls. Depths pay Souls for the Nav Workshop (uncapped upgrades that count only in Nav); the Volkhv researches for gold. Depth 50 opens the next Circle (x5 guardians, x3 Souls). Every depth pays once, the first time it is cleared: gold (10 minutes of income x Circle) and a Bronze chest, every 5th a Gold chest, every 10th an Ancient chest, 10 diamonds x Circle and a ticket for each dungeon gate; depth 50 adds 50 diamonds. Titles: Veles’ Guest, Walker of Nav, Root-King, Lord of the Underworld, Deepest of the Week. Spirits: your best adults off the three slots (three, six with research) add damage, health, speed and Souls for every aptitude point above 20. Banes: a guardian that stops you opens its bane in the Workshop (-4% to its rule a level, up to 15 levels). Each week one guardian is restless (its rule x1.5, its depths x2 Souls). Research has nine lines; Veles’ bounty (combat gold), Memory of the dead (combat XP) and Mokosh’s thread (loot luck) open with Circles 2 and 3 and count in the whole game. The weekly board pays its top three a chest on Monday when two or more descended. Four frames of Nav cost Souls.' },
  { screen: 'Leaderboards', label: 'Leaderboards', status: 'documented', tab: 'longgame', note: 'Seasonal ranking and what a placement is worth.' },
  { screen: 'GuildOps', label: 'Guild', status: 'documented', tab: 'guilds', note: 'Roles, the depot, buff tiers and the guild tax.' },
  { screen: 'Social', label: 'Friends', status: 'documented', tab: 'guilds', note: 'Friends, blocking and profiles.' },
  { screen: 'Chat', label: 'Chat', status: 'documented', tab: 'guilds', note: 'The three channels and what each reaches.' },
  { screen: 'Market', label: 'Market', status: 'documented', tab: 'economy', note: 'Listings, the wealth-scaled seller fee and the region gate on buying.' },
  { screen: 'Mailbox', label: 'Mailbox', status: 'documented', tab: 'economy', note: 'Where world boss rewards and undeliverable market goods land.' },
  { screen: 'Store', label: 'Store', status: 'no-page-needed', note: 'Empty for now (owner, 2026-09-28): it says so. Diamonds themselves are on the Economy page.' },
  { screen: 'Dungeon', label: 'Dungeon', status: 'no-page-needed', note: 'The lobby prints every rule from the server - each stage, its reward, and the abilities of Baba Yaga with their numbers at that stage - so a wiki page would be a copy that goes stale.' },
  { screen: 'Delve', label: 'The Delve', status: 'documented', tab: 'economy', note: 'The gold sink: the fee per region, the floor ladder, what Fortune buys and the weekly diamond ceiling.' },
  { screen: 'WorldBoss', label: 'World boss', status: 'documented', tab: 'events', note: 'The shared encounter, the duel, one strike a day and the weekly payout by damage.' },
];

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface WikiSearchEntry {
  tab: string;
  /** The id of a heading inside that tab, for scrolling. */
  anchor: string;
  title: string;
  /** Extra words that should match, beyond the title. */
  keywords: string;
}

/**
 * What search looks through.
 *
 * A hand-kept index rather than a scan of the rendered page, because only the
 * active tab is in the DOM - searching what is rendered would only ever find
 * the section the player is already reading, which is the one thing they do
 * not need help finding.
 */
export const WIKI_SEARCH_INDEX: readonly WikiSearchEntry[] = [
  { tab: 'basics', anchor: 'the-loop', title: 'The core loop', keywords: 'start beginning new player what to do first idle offline' },
  { tab: 'basics', anchor: 'work', title: 'One character per kind of work', keywords: 'second third character slot same activity refused fighter woodcutter miner fisher crafter' },
  { tab: 'basics', anchor: 'offline', title: 'Offline progression', keywords: 'away logged out sleep twelve hours cap summary' },
  { tab: 'basics', anchor: 'halts', title: 'Why a character stopped', keywords: 'halt idle stuck nothing happening out of food died quarantine' },
  { tab: 'basics', anchor: 'currencies', title: 'Gold, diamonds and materials', keywords: 'currency premium money commodity' },

  { tab: 'combat', anchor: 'attributes', title: 'Might, Finesse, Vigour and Fortune', keywords: 'might finesse vigour fortune strength dexterity constitution luck str dex con lck stats attributes armour penetration accuracy' },
  { tab: 'combat', anchor: 'damage', title: 'How a hit is resolved', keywords: 'damage armour mitigation crit dodge block lifesteal' },
  { tab: 'combat', anchor: 'autoeat', title: 'Auto-eat and the larder', keywords: 'food fish heal threshold larder starve' },
  { tab: 'combat', anchor: 'ascension', title: 'Boss Ascension', keywords: 'ascension ladder steps boss again harder title frame cosmetic swift clock' },
  { tab: 'combat', anchor: 'orders', title: 'Orders', keywords: 'automation rules orders fish larder dry step down death auto fuse' },
  { tab: 'combat', anchor: 'slots', title: 'The eleven equipment slots', keywords: 'weapon helmet chest gloves leggings boots amulet ring axe pickaxe rod tools paper doll offhand shield' },
  { tab: 'combat', anchor: 'sets', title: 'Armour set bonuses', keywords: 'set family two three five pieces matching' },

  { tab: 'skills', anchor: 'rings', title: 'Roots, boughs and crowns', keywords: 'skill tree points respec exclusive branch' },
  { tab: 'skills', anchor: 'nodes', title: 'Every skill node', keywords: 'fortune giantslayer precision cruelty insight plenty rarity relentless bloodthirst harvest golden fleece' },

  { tab: 'items', anchor: 'rarity', title: 'The fourteen rarity tiers', keywords: 'normal common uncommon rare epic legendary mythic relic ancient divine demonic godly transcendent' },
  { tab: 'items', anchor: 'droprates', title: 'Drop chances and luck', keywords: 'drop rate luck lck calculator odds equipment 15%' },
  { tab: 'items', anchor: 'database', title: 'Item database', keywords: 'search items catalogue browse' },
  { tab: 'items', anchor: 'namespaces', title: 'Two kinds of material', keywords: 'commodity slug crafting material namespace copper ore stranded' },

  { tab: 'forge', anchor: 'fusion', title: 'Fusion', keywords: 'forge fuse combine sacrifice rarity ceiling level' },
  { tab: 'forge', anchor: 'reroll', title: 'Affix rerolls and what they cost', keywords: 'reroll affix price region gold 1000 2000 4000 5000 10000 lock' },
  { tab: 'forge', anchor: 'affixrarity', title: 'Affix rarity', keywords: 'common uncommon rare epic legendary magnitude multiplier diamonds upgrade' },
  { tab: 'forge', anchor: 'affixpool', title: 'Which affixes roll where', keywords: 'affix pool slots weapon armour tool stacking' },

  { tab: 'map', anchor: 'regions', title: 'The five regions', keywords: 'sunlit plains whispering woods scorched wasteland frozen peaks shadow citadel' },
  { tab: 'map', anchor: 'unlock', title: 'Unlocking a region', keywords: 'boss gate progression wear gear region tier equip refused' },
  { tab: 'map', anchor: 'races', title: 'Races: bonuses, mastery and which boss unlocks them', keywords: 'human fairy vila draugr leshy kobold vodyanoy vodnik bies moosleute race mastery bonus passive lifesteal attack speed dodge gold mining yield offline' },
  { tab: 'map', anchor: 'monsters', title: 'Every monster and its drops', keywords: 'monster drops loot table hp armour dodge codex' },

  { tab: 'gathering', anchor: 'professions', title: 'The gathering professions', keywords: 'woodcutting mining fishing herbalism node activity' },
  { tab: 'gathering', anchor: 'speed', title: 'What makes gathering faster', keywords: 'mastery tool village lumberjack mine speed ticks affix' },
  { tab: 'gathering', anchor: 'tools', title: 'Tools are equipment', keywords: 'axe pickaxe rod tool tier wood birch void bark slots 8 9 10' },
  { tab: 'gathering', anchor: 'nodes', title: 'Node list', keywords: 'nodes tick threshold location' },

  { tab: 'crafting', anchor: 'bench', title: 'How crafting works', keywords: 'craft recipe batch ten workshop rarity normal' },
  { tab: 'crafting', anchor: 'recipes', title: 'Every recipe', keywords: 'recipes materials tools smelting equipment cooking alchemy' },

  { tab: 'village', anchor: 'townhall', title: 'The Town Hall ceiling', keywords: 'town hall ceiling character slots gold per hour structural' },
  { tab: 'village', anchor: 'commissions', title: 'Workshop commissions', keywords: 'workshop commission order gear piece affix floor rarity craft' },
  { tab: 'village', anchor: 'greatworks', title: 'Great Works', keywords: 'monument great works stages yield offline cap frame ebon crown hall slot' },
  { tab: 'village', anchor: 'buildings', title: 'What each building does', keywords: 'forge inn breeding grounds lumberjack mine warehouse crafting workshop' },
  { tab: 'village', anchor: 'materials', title: 'Tier materials', keywords: 'logs ore copper iron sulfur silver darksteel malachite hematite obsidian cobalt astralite' },
  { tab: 'village', anchor: 'costs', title: 'Upgrade costs, level by level', keywords: 'cost gold materials price upgrade time duration' },

  { tab: 'breeding', anchor: 'words', title: 'The words breeding uses', keywords: 'aptitude bloodline gene copy ancestor cull elder gene pool fielding terminology' },
  { tab: 'breeding', anchor: 'requirements', title: 'What you need to breed', keywords: 'adult breeding grounds gold cooldown race sex no level requirement' },
  { tab: 'breeding', anchor: 'pairings', title: 'The two pairings', keywords: 'hero newcomer villager inbred related sibling' },
  { tab: 'breeding', anchor: 'inherits', title: 'What a child inherits', keywords: 'aptitude drift epic mutation genes dominant recessive band preview' },
  { tab: 'breeding', anchor: 'genepool', title: 'The Inn and the gene pool', keywords: 'newcomer arrival interval capacity feast elder marry' },

  { tab: 'longgame', anchor: 'endgame', title: 'The endgame: your long goals', keywords: 'endgame goals what to do expeditions dungeon delve ascension world boss breeding rebirth deeds late game' },
  { tab: 'longgame', anchor: 'rebirth-trials', title: 'Rebirth Trials and Ancestral Boons', keywords: 'trial want slow hand frailty iron boons shards legacy wisdom fortune fury life record fastest' },
  { tab: 'longgame', anchor: 'expeditions', title: 'Expeditions', keywords: 'expedition bench ancestor chest bronze silver gold slots hours pathfinder' },
  { tab: 'longgame', anchor: 'season', title: 'What a rebirth resets', keywords: 'rebirth prestige rollover reset carries lost season end wipe renown' },
  { tab: 'longgame', anchor: 'rebirth-pays', title: 'What a rebirth pays', keywords: 'rebirth skill points xp faster keep gear pet slot title cap ten' },
  { tab: 'longgame', anchor: 'rebirth-roadmap', title: 'The road to ten rebirths', keywords: 'rebirth roadmap milestones avatar phoenix jarilo vesna etain morana badge' },
  { tab: 'longgame', anchor: 'rebirth-vault', title: 'The Vault: keeping gear through a rebirth', keywords: 'rebirth vault keep gear equipment price gold rarity save treasury' },
  { tab: 'longgame', anchor: 'deeds', title: 'The Book of Deeds and Seals', keywords: 'deeds chapters seals skill points permanent' },
  { tab: 'longgame', anchor: 'hall', title: 'The Hall of Ancestors and the cull', keywords: 'ancestors slots keep mark cull survive field roster' },
  { tab: 'longgame', anchor: 'inheritance', title: 'Inheritance', keywords: 'diamonds permanent damage health experience gold gathering luck 4% 10 levels' },
  { tab: 'longgame', anchor: 'leaderboard', title: 'Leaderboard rank', keywords: 'leaderboard rank top fifty placement' },
  { tab: 'combat', anchor: 'pets', title: 'Pets', keywords: 'pet pets monster pet phoenix witch slot second duplicate diamonds hugin nisse' },

  { tab: 'guilds', anchor: 'roles', title: 'Roles', keywords: 'leader officer member kick promote demote application' },
  { tab: 'guilds', anchor: 'depot', title: 'The depot and donations', keywords: 'donate depot contribution logs ore guild tier' },
  { tab: 'guilds', anchor: 'buffs', title: 'Guild buffs', keywords: 'buff tier experience gold drop rate damage common rare 25000 duration' },
  { tab: 'guilds', anchor: 'tax', title: 'The guild tax', keywords: 'tax market sale cut treasury 5% 20%' },
  { tab: 'guilds', anchor: 'chat', title: 'Chat channels', keywords: 'world guild private whisper channel' },

  { tab: 'economy', anchor: 'market', title: 'The market', keywords: 'sell buy listing price fee bracket escrow region gate' },
  { tab: 'economy', anchor: 'mailbox', title: 'The mailbox', keywords: 'mail claim attachment full fifty lost reward' },
  { tab: 'economy', anchor: 'diamonds', title: 'Diamonds', keywords: 'premium currency store purchase inheritance hall slots affix rarity' },
  { tab: 'economy', anchor: 'delve', title: 'The Delve', keywords: 'gold sink minigame doors floors lantern charges bank push diamonds ceiling fortune embers' },
  { tab: 'economy', anchor: 'deep', title: 'The Deep', keywords: 'deep delve below floor eight stake toll lantern refill titles lamplighter deepest board weekly record' },

  { tab: 'events', anchor: 'worldboss', title: 'The world boss', keywords: 'chernobog svarog black serpent registration reveal milestone avatar title pet kill reward sandbag duel omen guard strike evade stance quick strike damage board' },
  { tab: 'events', anchor: 'worldboss-duel', title: 'Duel answers by build', keywords: 'duel answer right wrong fair build stance might precision guard balanced omen crushing blow black flame serpent coil curse shade venom tail death coil' },
  { tab: 'events', anchor: 'seasonal', title: 'Seasonal events', keywords: 'samhain halloween pumpkins yule christmas solstice hearth embers event currency shop avatar festival' },
  { tab: 'events', anchor: 'cailleach', title: 'The seasonal boss', keywords: 'cailleach karachun samhain yule boss tiers winter night first clear diamonds mini vampire rimeclaw' },
  { tab: 'events', anchor: 'pets', title: 'Pets', keywords: 'pet witch ghostie pixie skeleton dog black cat wolf pup mini vampire bonus slot rare drop monster kill hugin nisse cait cu sidhe ignis kikimora backahast llamhigyn ogham dagda cauldron duplicate diamonds' },
  { tab: 'events', anchor: 'daily', title: 'The daily bonus', keywords: 'login streak seven days gold diamonds utc midnight' },
  { tab: 'events', anchor: 'achievements', title: 'Achievements', keywords: 'treasury forging logistics tiers diamonds claim' },

  { tab: 'screens', anchor: 'ledger', title: 'Screen index', keywords: 'coverage every screen documented index where is' },
];
