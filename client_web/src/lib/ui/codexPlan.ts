// The Codex as advice: which monster grows the account's damage fastest, and
// how much fighting a region still asks. Every figure is the server's
// (/codex/plan and the combat projection); this side only chooses and words.
import type { CodexPlan, CodexPlanMonster, HuntingEstimate } from '../net/rest';
import { formatDecimal, formatNumber } from './format';

/** "x1.52": two decimals, as the character sheet writes the same multiplier. */
export function multiplierText(value: number): string {
  return `x${formatDecimal(value, 2)}`;
}

/**
 * Whether this character can collect kills here, off the server's estimate.
 *
 * Modul: WIDER THAN COMBAT'S BEST PICK, ON PURPOSE. That one asks for an hour
 * without a break. A new account's first monster empties the larder in minutes
 * and the starting order sends it fishing and back, which Combat shows as fine,
 * so "not one you can farm" under it would argue with the tutorial. An unbeaten
 * boss counts only once its first win is likely.
 */
export function farms(e: HuntingEstimate | undefined, open: (monsterId: number) => boolean, hasFood: boolean): boolean {
  if (!e || !e.CanDamage || !open(e.MonsterId)) return false;
  if (e.FirstWin === 'Unlikely' || e.FirstWin === 'FoodRunsOut') return false;
  const comesBack = e.FishesWhenFoodRunsOut === true && (e.FoodLastsSeconds ?? 0) > 0;
  return e.SurvivesWithoutFood || (hasFood && (e.SurvivesWithFood || comesBack));
}

/**
 * Monsters this close to the fastest count as equally fast. A strong character
 * kills most of the early regions at the speed of its own swing, and a few
 * kills an hour between them decide nothing.
 */
const AS_FAST_SHARE = 0.9;

/**
 * The monster to hunt for codex damage, or null when an hour changes nothing
 * the screen could show. Among the ones as fast as the fastest it prefers a
 * monster its region's completion still needs, then the most XP: the same hour
 * can pay for more than one thing.
 */
export function codexPick(
  plan: CodexPlan,
  estimates: ReadonlyMap<number, HuntingEstimate>,
  open: (monsterId: number) => boolean,
  hasFood: boolean,
): CodexPlanMonster | null {
  const now = plan.DamageMultiplier;
  const can = plan.Monsters.filter((m) => farms(estimates.get(m.MonsterId), open, hasFood));
  const most = Math.max(0, ...can.map((m) => m.DamageAfterHour - now));
  const pool = can.filter(
    (m) => m.DamageAfterHour - now >= most * AS_FAST_SHARE && multiplierText(m.DamageAfterHour) !== multiplierText(now),
  );
  const needed = (m: CodexPlanMonster) => (m.Kills < m.RequiredKills ? 1 : 0);
  const xp = (m: CodexPlanMonster) => estimates.get(m.MonsterId)?.XpPerHour ?? 0;
  pool.sort((a, b) => needed(b) - needed(a) || xp(b) - xp(a) || a.MonsterId - b.MonsterId);
  return pool[0] ?? null;
}

/**
 * What the pick costs, in XP: the other half of the choice. `best` is the
 * monster Combat marks as best XP (huntingEstimate.bestPick), null when it
 * marks none, and then there is nothing to compare with.
 */
export function codexTrade(
  pick: HuntingEstimate | undefined,
  best: HuntingEstimate | undefined,
  bestName: string,
): string | null {
  if (!pick || !best) return null;
  if (pick.MonsterId === best.MonsterId) return `Also your best XP, ${formatNumber(best.XpPerHour)} an hour`;
  return `${formatNumber(pick.XpPerHour)} XP an hour, ${bestName} gives ${formatNumber(best.XpPerHour)}`;
}

/** "25 min", "3 h", "1 h 40 min": fighting time, rounded to what a player plans by. */
export function fightingTime(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  if (hours >= 10) return `${Math.round(hours)} h`;
  const tens = Math.round(minutes / 10) * 10;
  const rest = tens % 60;
  return `${Math.floor(tens / 60)} h${rest > 0 ? ` ${rest} min` : ''}`;
}

export interface RegionGoal {
  done: number;
  of: number;
  /** Fighting time over the unfinished monsters this character can farm. */
  seconds: number;
  /** Unfinished monsters it cannot farm yet. */
  tooStrong: number;
}

export function regionGoal(monsters: readonly CodexPlanMonster[], canFarm: (monsterId: number) => boolean): RegionGoal {
  const left = monsters.filter((m) => m.Kills < m.RequiredKills);
  const ready = left.filter((m) => canFarm(m.MonsterId));
  return {
    done: monsters.length - left.length,
    of: monsters.length,
    seconds: ready.reduce((sum, m) => sum + m.SecondsToRequired, 0),
    tooStrong: left.length - ready.length,
  };
}

/** What a region's heading says: how many are done and what the rest costs. */
export function regionGoalText(goal: RegionGoal, known: boolean): string {
  const parts = [`${goal.done} of ${goal.of} monsters done`];
  if (known && goal.seconds > 0) parts.push(`about ${fightingTime(goal.seconds)} of fighting left`);
  if (known && goal.tooStrong > 0) parts.push(`${goal.tooStrong} you cannot farm now`);
  return parts.join(' · ');
}
