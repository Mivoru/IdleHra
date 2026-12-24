// Deciding WHEN an achievement toast should fire, and for WHICH deed.
//
// Pure and separate from the store that wires it up, because the interesting
// part is entirely edge-detection and edge-detection is where this kind of
// feature goes wrong: fire on the wrong edge and every player gets a wall of
// cards for things they earned months ago, the first time they log in.
//
// THE SIGNAL is StateUpdatePacket.AchievementTierTotal - the sum of the
// tiered achievements' current tiers (0-24 since 2026-10-31), computed live on the server from
// counters the tick payload already carries. It says THAT a tier moved, never
// which one; naming the deed needs the REST snapshot, which the card needs
// anyway to draw a title and a reward.
//
// TWO RULES, and both exist because of a real way this breaks:
//
//   1. THE FIRST VALUE OF A SESSION IS A BASELINE, never a trigger. A player
//      with eight tiers already earned would otherwise be greeted by eight
//      cards at every login. Same contract OfflineSummaryTick established.
//
//   2. ONLY A RISE ABOVE THE HIGH-WATER MARK COUNTS. The server computes the
//      total live, while the database's CompletedTier is a high-water mark -
//      so spending below a gold threshold drops the byte, and earning it back
//      raises it again. Without a high-water mark on this side, that second
//      crossing would toast a deed the player already owns.

/** One card's worth of content, resolved against the REST snapshot. */
export interface AchievementToast {
  id: number;
  achievementId: number;
  title: string;
  tier: number;
  /** Roman numeral for the tier, or '' for the untiered kill achievement. */
  tierLabel: string;
  reward: string;
  /** A Legendary tier (100 diamonds): a moment of its own, not the corner toast. */
  legendary?: boolean;
  /** Set for a new title (titleNews.ts): its own first line, and the Wardrobe behind the card. */
  news?: { eyebrow: string };
}

/** AchievementMilestones.LegendaryDiamonds - the top band of the one reward table. */
export const LEGENDARY_TIER_DIAMONDS = 100;

export function isLegendaryReward(diamonds: number): boolean {
  return diamonds >= LEGENDARY_TIER_DIAMONDS;
}

/** Up to this many cards stand in the corner; more become one. */
export const MAX_DEED_CARDS = 2;

/** A long absence can finish several deeds at once: one card names them all. */
export function mergeDeeds(cards: AchievementToast[]): AchievementToast[] {
  if (cards.length <= MAX_DEED_CARDS) return cards;
  return [{ ...cards[0], achievementId: 0, title: `${cards.length} deeds`, tier: 0, tierLabel: '', reward: cards.map((c) => c.title).join(', ') }];
}

/** The tracker's memory between packets. Serialisable on purpose. */
export interface ToastWatermark {
  /** Highest total ever seen this session; -1 means nothing seen yet. */
  highWater: number;
}

export function createWatermark(): ToastWatermark {
  return { highWater: -1 };
}

/**
 * Feeds the tracker the latest packet value.
 *
 * Returns true when this is a genuine new crossing worth toasting - which is
 * also the caller's cue to refetch the snapshot, since the packet cannot say
 * which deed moved.
 */
export function observeTierTotal(mark: ToastWatermark, total: number): boolean {
  if (!Number.isFinite(total) || total < 0) return false;

  // Rule 1: the first value seen is the baseline.
  if (mark.highWater < 0) {
    mark.highWater = total;
    return false;
  }

  // Rule 2: only a rise above everything seen so far.
  if (total > mark.highWater) {
    mark.highWater = total;
    return true;
  }

  return false;
}

// Up to VII since the one reward table (2026-10-31): Treasury has seven tiers.
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export function tierLabel(tier: number): string {
  return ROMAN[tier] ?? String(tier);
}

/** Mirrors AchievementMilestones' ids. */
export const ACHIEVEMENT_NAMES: Record<number, string> = {
  1: 'Monster Slayer',
  2: 'Treasury',
  3: 'Master Smith',
  4: 'Logistics',
  5: 'Alchemist',
};

export function achievementName(id: number): string {
  return ACHIEVEMENT_NAMES[id] ?? `Deed #${id}`;
}

/** A snapshot row, narrowed to what naming a card needs. */
export interface TierRow {
  AchievementId: number;
  CompletedTier: number;
}

/**
 * Which deeds advanced between two snapshots.
 *
 * Diffing snapshots rather than trusting the packet's total is what lets a
 * single packet tick produce two cards - crossing Treasury III and Logistics II
 * in the same checkpoint moves the total by two and must show both.
 */
export function diffTiers(before: TierRow[], after: TierRow[]): { achievementId: number; tier: number }[] {
  const previous = new Map(before.map((row) => [row.AchievementId, row.CompletedTier]));
  const crossed: { achievementId: number; tier: number }[] = [];

  for (const row of after) {
    const was = previous.get(row.AchievementId) ?? 0;
    // One card per deed, showing the tier LANDED ON. Two tiers crossed at once
    // is one card reading "III", not cards for II and III - the player did not
    // experience II, they flew past it.
    if (row.CompletedTier > was) {
      crossed.push({ achievementId: row.AchievementId, tier: row.CompletedTier });
    }
  }

  return crossed;
}

/** A snapshot row, narrowed to what pricing a card needs. */
export interface RewardRow extends TierRow {
  NextTierReward: number;
}

/**
 * The diamonds paid for the tier just LANDED ON, or 0 when this side cannot
 * know it.
 *
 * Modul: the reward comes from the snapshot BEFORE the crossing. The server's
 * NextTierReward is `rewardTable[CompletedTier]` - the reward for the tier
 * after the one already held - so the post-crossing row prices the NEXT deed.
 * The card used to read that row and announced "+500 diamonds" while 250 were
 * paid, and nothing at all on the final tier, where the next reward is 0.
 *
 * The before-row is only exact for a one-tier step. A jump of two tiers in one
 * checkpoint was paid for both, and the client holds one table entry, not the
 * other; the row is also absent for a deed the earlier snapshot did not list.
 * Both answer 0, which the card renders as no reward line - a missing figure
 * is better than a wrong one sitting next to the diamond counter.
 */
export function crossedTierReward(before: RewardRow | undefined, landedTier: number): number {
  if (!before || before.CompletedTier !== landedTier - 1) return 0;
  return before.NextTierReward > 0 ? before.NextTierReward : 0;
}
