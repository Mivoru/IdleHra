// Modul: rarity lookup. The 14 GDD quality tiers.
//
// Kept separate from the five-tier AFFIX rarity that drives magnitude - two
// different axes that this project has conflated before. A quality tier drives
// the affix COUNT and the display colour; affix rarity drives each affix's
// size. Nothing here touches the latter.
//
// THE NAMES WERE WRONG, and wrong in the way that is hardest to notice: they
// were plausible fantasy words in the right order, just not the game's own.
// This file said Fine/Rare/Superior for tiers 4-6 while the rest of the
// project says Rare/Ultra Rare/Epic - an off-by-one from tier 4 upward, so a
// player reading "Rare" was looking at what every other surface calls Ultra
// Rare, and any conversation about a drop threshold would have been between
// two people using the same word for different things.
//
// The canonical list is ClientAffixRegistry._rarityNames, which is also the
// order CombatLootEngine's own weight table is commented against - the two
// agree exactly, which is what makes them the source rather than this file.
//
// Note the indexing: the canonical array is 1-BASED (tier 1 is Normal), so the
// zeroth entry here exists only so a tier can index directly.
export const RARITY_TIER_NAMES: readonly string[] = [
  'None',
  'Normal',
  'Common',
  'Uncommon',
  'Rare',
  'Ultra Rare',
  'Epic',
  'Legendary',
  'Mythic',
  'Relic',
  'Ancient',
  'Divine',
  'Demonic',
  'Godly',
  'Transcendent',
];

export const MAX_QUALITY_TIER = 14;

/**
 * The drop weights CombatLootEngine rolls against, as a share of all drops.
 *
 * Published here because the loot log and the auto-keep threshold both need to
 * say how rare something actually is, and "Legendary" means nothing without a
 * number. Derived from `_explicitWeights` plus the implicit Normal weight of
 * 100, before any loot-luck multiplier - luck scales every tier above Normal,
 * so these are the floor rather than the exact live odds.
 */
export const RARITY_DROP_SHARE: readonly number[] = (() => {
  const weights = [0, 100, 50, 25, 12.5, 5, 2.5, 1, 0.5, 0.1, 0.05, 0.01, 0.005, 0.001, 0.0001];
  const total = weights.reduce((sum, w) => sum + w, 0);
  return weights.map((w) => w / total);
})();

export function rarityColor(qualityTier: number): string {
  if (qualityTier < 1 || qualityTier > MAX_QUALITY_TIER) return 'var(--text-dim)';
  return `var(--rarity-${qualityTier})`;
}

export function rarityName(qualityTier: number): string {
  return RARITY_TIER_NAMES[qualityTier] ?? `Tier ${qualityTier}`;
}

/**
 * RarityTier.TopTierPowerMultiplier (CombatLootEngine.cs): what a Transcendent
 * piece's base Attack/Defence is multiplied by. Pinned by serverMirrors.test.ts.
 */
export const TOP_TIER_POWER_MULTIPLIER = 2.12;

/**
 * RarityTier.PowerMultiplier, the one place the server scales an item's base
 * power by its quality. Geometric from 1.0 at Normal to the top multiplier.
 *
 * Modul: the item panels show a piece's AUTHORED base power, which is the same
 * number at every rarity - so a Legendary and a Normal of one sword read as
 * equal. A comparison that says "better" or "worse" must use what the server
 * actually adds up (EquipmentSlotEngine), or it is a lie with a sign on it.
 */
export function powerMultiplier(qualityTier: number): number {
  if (qualityTier <= 1) return 1;
  if (qualityTier >= MAX_QUALITY_TIER) return TOP_TIER_POWER_MULTIPLIER;
  return Math.pow(TOP_TIER_POWER_MULTIPLIER, (qualityTier - 1) / 13);
}

/**
 * Task 74: the hover/long-press text for a rarity name. Fourteen colours are
 * not fourteen distinguishable colours, and "Relic" says nothing about where
 * it sits or what it is worth - so the name carries its place on the ladder
 * and the base-power multiplier the server applies (powerMultiplier, pinned by
 * serverMirrors.test.ts).
 */
export function rarityTitle(qualityTier: number): string {
  if (qualityTier < 1 || qualityTier > MAX_QUALITY_TIER) return rarityName(qualityTier);
  return `${rarityName(qualityTier)} - tier ${qualityTier} of ${MAX_QUALITY_TIER}, base power x${powerMultiplier(qualityTier).toFixed(2)}`;
}

/** Only the top tiers glow, or the effect stops meaning anything. */
export function shouldGlow(qualityTier: number): boolean {
  return qualityTier >= 10;
}

/**
 * The frame band of a tier, 1-5, for the `.rarity-band-N` classes in app.css
 * (task 138): the second rarity channel, so a tier is told by line weight as
 * well as hue. 0 for "no rarity". Bands 4-5 are exactly the tiers shouldGlow()
 * lights, so the two can never disagree.
 */
export function rarityBand(qualityTier: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (qualityTier < 1 || qualityTier > MAX_QUALITY_TIER) return 0;
  if (qualityTier <= 3) return 1;
  if (qualityTier <= 6) return 2;
  if (qualityTier <= 9) return 3;
  if (qualityTier <= 12) return 4;
  return 5;
}

/**
 * Transcendent, the last tier, wears the prism (task 138 follow-up): an opal
 * frame with a passing glint on ItemIcon and `.rarity-prism` iridescent text
 * on its name. Plain white was the dullest colour on the ramp for the rarest
 * item in the game (owner, 2026-11-30).
 */
export function isPrism(qualityTier: number): boolean {
  return qualityTier === MAX_QUALITY_TIER;
}

/** One drop in how many is this tier or better. For "Ultra Rare - 1 in 21". */
/** CombatLootEngine.EquipmentDropChance - how often a kill drops gear at all. */
export const EQUIPMENT_DROP_CHANCE = 0.15;

/**
 * How many KILLS, on average, for one drop of this tier or better.
 *
 * Modul: THIS EXISTED AND NOTHING SHOWED IT.
 *
 * `rarityOdds` and `RARITY_DROP_SHARE` were written, exported and never
 * imported by any screen - found by an audit scan for dead client exports on
 * 2026-09-05, the same day a player asked why 24,198 Ice Bat kills had produced
 * nothing above Rare.
 *
 * The answer is arithmetic they had no way to see: gear drops on 15% of kills
 * and Legendary-or-better is 0.85% of those, so it is one kill in about
 * thirteen hundred. A player counting kills and seeing no Legendary is not
 * observing a bug, they are observing a number nobody told them.
 */
export function killsPerRarity(qualityTier: number): number {
  const perDrop = rarityOdds(qualityTier);
  return perDrop > 0 ? Math.round(perDrop / EQUIPMENT_DROP_CHANCE) : 0;
}

export function rarityOdds(qualityTier: number): number {
  let share = 0;
  for (let tier = qualityTier; tier <= MAX_QUALITY_TIER; tier++) {
    share += RARITY_DROP_SHARE[tier] ?? 0;
  }
  return share > 0 ? Math.round(1 / share) : 0;
}
