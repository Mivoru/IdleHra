// Task 78: the one line a Combat row shows under a monster. Only wording lives
// here. The numbers are the server's (HuntingProjection) and nothing on this
// side recomputes them - a client-side kill time would be the third damage
// model this codebase has had to delete.

import type { HuntingEstimate } from '../net/rest';
import { formatGold, formatNumber } from './format';

function seconds(s: number): string {
  if (s >= 90) return `${Math.round(s / 60)} min`;
  return s >= 10 ? `${Math.round(s)} s` : `${s.toFixed(1)} s`;
}

/** Whether an unbeaten boss is beaten once from here, in words; null when that is not the question. */
export function firstWinText(e: HuntingEstimate, larderEmpty = false): { tone: SafetyTone; text: string } | null {
  switch (e.FirstWin) {
    case 'Likely': {
      const minutes = Math.max(1, Math.ceil((e.FirstWinSeconds ?? 0) / 60));
      const within = `about ${minutes} min`;
      // An empty larder that still wins needs no food, so it is no risk either.
      return larderEmpty
        ? { tone: 'safe', text: `ready for the first win (${within})` }
        : { tone: 'food', text: `enough food for the first win (${within})` };
    }
    case 'FoodRunsOut':
      return { tone: 'danger', text: 'needs more food for the first win' };
    case 'Unlikely':
      return { tone: 'danger', text: 'too strong for you yet' };
    default:
      return null;
  }
}

/** "8-11 s", or one figure when the band has collapsed onto it. */
export function killTimeText(e: HuntingEstimate): string {
  const low = seconds(e.SecondsPerKillLow);
  const high = seconds(e.SecondsPerKillHigh);
  if (low === high) return low;
  // One unit is said once; two are both said ("78-2 min" was 78 s to 2 min).
  const unit = / (s|min)$/.exec(high)?.[0] ?? '';
  return `${low.endsWith(unit) ? low.slice(0, low.length - unit.length) : low}-${high}`;
}

export type SafetyTone = 'safe' | 'food' | 'danger';

/**
 * Whether farming it holds, in the player's terms.
 *
 * Modul: SAY WHEN, NOT ONLY THAT (Další krok, 2026-12-21). The projection is
 * an hour of back-to-back fights, so "you would die" was true of a Field Mouse
 * a new player was beating at that moment: forty fish last a few minutes, not
 * an hour. The verdict now names its horizon. With an empty larder the server's
 * own KillsBeforeDeathWithoutFood is what will happen; with food in it the
 * server says how long the food lasts (see below). The best pick reads the
 * Survives flags, not this, and is unchanged.
 */
export function safety(e: HuntingEstimate, larderEmpty = false, region = 1): { tone: SafetyTone; text: string } {
  // Modul: A BOSS IS BEATEN ONCE BEFORE IT IS FARMED (2026-12-22). The hour
  // below is the wrong question for a boss that still guards a region: test
  // characters stood before one they beat in a minute because their food did
  // not last an hour. The hour stays in the row's title (estimateLine).
  return firstWinText(e, larderEmpty) ?? hourSafety(e, larderEmpty, region);
}

/** The hour of back-to-back fights, whatever the monster. */
export function hourSafety(e: HuntingEstimate, larderEmpty = false, region = 1): { tone: SafetyTone; text: string } {
  if (e.SurvivesWithoutFood) {
    // From region 2 a fight eats rations, and a hungry character is paid half
    // (FoodRegistry.RationIntervalTicks / HungryRewardPct). Safe, but say so.
    return { tone: 'safe', text: larderEmpty && region >= 2 ? 'safe, but hungry: half pay' : 'safe' };
  }
  if (e.SurvivesWithFood) {
    const bites = Math.ceil(e.FoodPerHour);
    return { tone: 'food', text: `needs food (~${formatNumber(bites)}/h)` };
  }
  // The unfed count describes what happens only when the larder IS empty.
  // Read with fish in it, it told a fresh guest "dies in the first fight"
  // about the Field Mouse it was beating on that fish (measured 2026-12-21).
  if (!larderEmpty) {
    // Modul: WHAT ENDS THE HOUR (2026-12-22). A fresh guest read "dies within
    // the hour" under the mouse it was beating; three minutes later its food
    // ran out and its starting order sent it fishing, alive. The server now
    // says when the larder empties and whether that order is on. What is left
    // is a fight lost with food still in it, or one a crit decides.
    const lasts = e.FoodLastsSeconds ?? 0;
    if (lasts <= 0) return { tone: 'danger', text: 'can die even with food' };
    return e.FishesWhenFoodRunsOut
      ? { tone: 'food', text: `food lasts ~${seconds(lasts)}, then fishes and comes back` }
      : { tone: 'danger', text: `food lasts ~${seconds(lasts)}, then it dies` };
  }
  const kills = e.KillsBeforeDeathWithoutFood;
  if (kills <= 0) return { tone: 'danger', text: 'dies in the first fight' };
  return { tone: 'danger', text: `dies after ~${formatNumber(kills)} ${kills === 1 ? 'kill' : 'kills'}` };
}

/**
 * Whether a monster row's Fight button is drawn quiet (outlined) instead of
 * filled.
 *
 * Modul: PROPOSAL B, APPROVED BY THE OWNER 2026-12-10 (release sprint, audit
 * item D1). Quiet already meant "not the recommended fight". It now also means
 * "a fight this character would not hold with the larder empty": a level-1
 * player who skipped the tutorial saw a filled Fight beside "you would die"
 * and died in eighteen seconds. Advice, not a gate - the button still works,
 * and the larder warning's "Stock the larder" becomes the filled action.
 */
export function quietFight(
  bestExists: boolean,
  isBest: boolean,
  larderEmpty: boolean,
  tone: SafetyTone | string | null,
): boolean {
  if (bestExists && !isBest) return true;
  return larderEmpty && tone !== null && tone !== 'safe';
}

/**
 * Whether a monster row's Fight button is drawn in the danger colour.
 *
 * Modul: RED MEANS RISK, NOT COMBAT (visual audit B1, 2026-12-11). Every
 * Fight was drawn in Combat's ember, so the button beside a green "safe" chip
 * was the danger colour too, and the colour said nothing. Fight is the action
 * colour now; red is kept for a fight this character would lose - "you would
 * die", "cannot hurt it" - and for one that needs food while the larder is
 * empty. Proposal B (quietFight) answered the empty-larder case with a quiet
 * button; this is the same reading, generalised to the colour.
 */
export function riskyFight(tone: SafetyTone | string | null, larderEmpty: boolean): boolean {
  if (tone === 'danger') return true;
  return tone === 'food' && larderEmpty;
}

/** The whole line, for a title attribute and for tests. */
export function estimateLine(e: HuntingEstimate, larderEmpty = false, region = 1): string {
  if (!e.CanDamage) return 'Estimate: you cannot hurt it yet';
  const once = firstWinText(e, larderEmpty);
  const firstWin = once ? `${once.text} · farming it: ` : '';
  return `Estimate: ${killTimeText(e)} a kill · ${formatNumber(e.XpPerHour)} XP/h · ${formatGold(e.GoldPerHour)}/h · ${firstWin}${hourSafety(e, larderEmpty, region).text}`;
}

/**
 * The one monster the Combat screen recommends: the most XP an hour among the
 * open monsters this character farms WITHOUT food - or, when `hasFood` (the
 * larder holds something), among those it farms with food too. Null when none
 * qualifies.
 *
 * Modul: FOOD COUNTS WHEN THERE IS FOOD (owner, 2026-10-28). A stocked larder
 * is what the larder is for, and leaving food fights out recommended Frost
 * Titan at 100M XP/h over Malakor at 131M for a player with a full one. An
 * empty larder keeps the old rule, so "best" still never sends a player into
 * a fight they cannot hold.
 *
 * Modul: ONE MAIN ACTION PER SCREEN (design wave 2, 2026-10-14). Fifteen
 * filled Fight buttons are fifteen equal answers to "what should I do", and
 * the server already sends the numbers that answer it. Food-dependent fights
 * are left out on purpose - "best" has to mean "go and leave it running",
 * and a fight that empties the larder is not that. Ties keep the earlier
 * (easier) monster, so the pick does not flicker between two equal rows.
 */
export function bestPick(
  estimates: Iterable<HuntingEstimate>,
  open: (monsterId: number) => boolean,
  hasFood = false,
): number | null {
  let best: HuntingEstimate | null = null;
  for (const e of estimates) {
    const holds = e.SurvivesWithoutFood || (hasFood && e.SurvivesWithFood);
    if (!e.CanDamage || !holds || !open(e.MonsterId)) continue;
    if (best === null || e.XpPerHour > best.XpPerHour) best = e;
  }
  return best?.MonsterId ?? null;
}

/** Food for a quarter of an hour is enough to go and hunt on. */
const HUNT_FOOD_SECONDS = 900;

/**
 * The fight for the GEAR the next boss asks for, beside bestPick's XP - or
 * null when there is nothing to add to it.
 *
 * Modul: THE BEST XP CAN BE THE WRONG REGION (2026-12-22). Region 1 pays more
 * XP for each point of health than region 2, so at level 25 the one
 * recommendation on this screen sent the character back to region 1, while the
 * boss in front of it wants region 2 gear (victories.ts bossGearProgress).
 * Five test characters followed it for hours. XP stays "best XP/h"; this is
 * the other goal, named for what it is.
 *
 * It says something only while the newest region's boss is unbeaten and out of
 * reach, the worn gear falls short of what that boss asks, the XP pick is in
 * an older region, and one of the region's own monsters is a fight this
 * character holds. Every monster of a region drops that region's gear, so the
 * pick among them is the most XP. An older server sends no FirstWin: null.
 */
export function gearPick(
  estimates: ReadonlyMap<number, HuntingEstimate>,
  region: { monsterIds: readonly number[]; bossId: number },
  gear: { meets: number; of: number } | null,
  bestId: number | null,
  hasFood = false,
): number | null {
  const outlook = estimates.get(region.bossId)?.FirstWin;
  if (outlook !== 'Unlikely') return null;
  if (!gear || gear.meets >= gear.of) return null;
  if (bestId !== null && region.monsterIds.includes(bestId)) return null;
  let pick: HuntingEstimate | null = null;
  for (const id of region.monsterIds) {
    const e = estimates.get(id);
    if (!e || id === region.bossId || !e.CanDamage) continue;
    const holds =
      e.SurvivesWithoutFood || (hasFood && (e.SurvivesWithFood || (e.FoodLastsSeconds ?? 0) >= HUNT_FOOD_SECONDS));
    if (holds && (pick === null || e.XpPerHour > pick.XpPerHour)) pick = e;
  }
  return pick?.MonsterId ?? null;
}
