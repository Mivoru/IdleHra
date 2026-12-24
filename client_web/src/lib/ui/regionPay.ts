// What a monster pays beside its XP an hour: the half-XP rule for regions left
// behind, and the best gold. The numbers are the server's own estimates
// (HuntingProjection); nothing here prices a fight.
import type { HuntingEstimate } from '../net/rest';
import { bestPick } from './huntingEstimate';

/** LowRegionXp.RegionsBelow / PaidPct, mirrored; serverMirrors.test.ts compares them. */
export const LOW_XP_REGIONS_BELOW = 2;
export const LOW_XP_PAID_PCT = 50;

/** LowRegionXp.Applies: two or more regions under the highest one opened. */
export function paysLowXp(region: number, highestOpen: number): boolean {
  return region <= highestOpen - LOW_XP_REGIONS_BELOW;
}

/** LowRegionXp.BaseXp: the XP one kill pays here, before the player's own bonuses. */
export function paidBaseXp(baseXp: number, region: number, highestOpen: number): number {
  return paysLowXp(region, highestOpen) ? Math.floor((baseXp * LOW_XP_PAID_PCT) / 100) : baseXp;
}

/**
 * The open monster with the most gold an hour, among the same fights bestPick
 * chooses from. The rule for "a fight this character holds" is bestPick's own,
 * asked with gold in the place of XP. On a tie the XP pick wins, so one row
 * carries both.
 */
export function bestGoldPick(
  estimates: Iterable<HuntingEstimate>,
  open: (monsterId: number) => boolean,
  hasFood: boolean,
  bestXpId: number | null,
): number | null {
  const all = [...estimates];
  const id = bestPick(all.map((e) => ({ ...e, XpPerHour: e.GoldPerHour })), open, hasFood);
  const gold = (monsterId: number | null) => all.find((e) => e.MonsterId === monsterId)?.GoldPerHour;
  return id !== null && bestXpId !== null && gold(bestXpId) === gold(id) ? bestXpId : id;
}

/**
 * What the gold figure counts, said in the opened row. HuntingProjection prices
 * a kill with CombatGoldReward.PerKill alone, so a player who sells or salvages
 * drops earns more than the figure, and the best-gold mark ranks coins only.
 */
export const GOLD_PER_HOUR_NOTE =
  'Gold per hour counts coins from kills only. Selling or salvaging drops adds to it.';

/** One chip for a row (or a folded region): both titles share it when both apply. */
export function bestChipText(xp: boolean, gold: boolean): string | null {
  if (xp && gold) return 'best XP + gold/h';
  if (xp) return 'best XP/h';
  return gold ? 'best gold/h' : null;
}
