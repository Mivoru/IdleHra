// Modul: ONE FAMILY OF CELEBRATIONS (visual direction 2026-12-22, section 5).
//
// A first boss win was a dialog, a finished set a corner toast, a legendary
// deed a spinning star over a dimmed page, and the best piece ever fused was
// nothing at all. They are one kind of card now (MomentCard.svelte), shown one
// at a time by Moments.svelte.
//
// The rule for what may enter here (owner, 2026-12-23): it happens ONCE. A
// kill, a drop, an ordinary level and a repeat boss win never do - farming a
// boss takes under a second, and words that keep coming are noise.
import { derived, writable } from 'svelte/store';
import { readPref, writePref } from '../net/prefs';
import { REVEAL_MIN_TIER } from '../ui/lootFeel';
import type { ClipName } from '../ui/audio';

export type Moment =
  | { kind: 'boss'; monsterId: number; durationSeconds: number; gold: number; xp: number }
  | { kind: 'set'; family: string; setId: number; characterSlot: number }
  | { kind: 'piece'; baseItemId: string; tier: number }
  | { kind: 'deed'; title: string; tierLabel: string; reward: string }
  | { kind: 'level'; level: number };

export interface QueuedMoment {
  id: number;
  moment: Moment;
}

/** How long each stays, in ms. 0 stays until the player closes it. */
export const MOMENT_MS: Record<Moment['kind'], number> = { boss: 0, set: 7000, piece: 6000, deed: 7000, level: 2600 };

/** Its one sound, played when the card appears rather than when it was earned. */
export const MOMENT_SOUND: Record<Moment['kind'], ClipName | null> = {
  boss: 'bossFirstClear',
  set: 'achievementUnlock',
  piece: 'lootLegendary',
  deed: 'lootLegendary',
  // The level-up itself has already sounded (LevelCheer).
  level: null,
};

/**
 * Adds a moment behind the one that is showing (the first in the list).
 *
 * - A level never waits: said late it is only an interruption.
 * - A better piece takes the place of a lesser one still waiting.
 * - A boss goes before anything else that waits, because it opens a region.
 */
export function enqueue(queue: readonly QueuedMoment[], entry: QueuedMoment): QueuedMoment[] {
  const { moment } = entry;
  if (queue.length === 0) return [entry];
  if (moment.kind === 'level') return [...queue];
  const [showing, ...waiting] = queue;
  if (moment.kind === 'boss') return [showing, entry, ...waiting];
  if (moment.kind === 'piece') {
    const at = waiting.findIndex((q) => q.moment.kind === 'piece');
    if (at >= 0) {
      const other = waiting[at].moment as Extract<Moment, { kind: 'piece' }>;
      return other.tier >= moment.tier ? [...queue] : [showing, ...waiting.map((q, i) => (i === at ? entry : q))];
    }
  }
  return [...queue, entry];
}

const queue = writable<QueuedMoment[]>([]);
let sequence = 0;

/** The moment whose turn it is. Moments.svelte decides when it may appear. */
export const nextMoment = derived(queue, (list) => list[0] ?? null);

/** The card on screen now, set by Moments.svelte; the back button and the loot card read it. */
export const shownMoment = writable<QueuedMoment | null>(null);

export function pushMoment(moment: Moment): void {
  queue.update((list) => enqueue(list, { id: ++sequence, moment }));
}

export function dismissMoment(id?: number): void {
  queue.update((list) => (id === undefined ? list.slice(1) : list.filter((q) => q.id !== id)));
}

/** Another session's moments are not this one's. */
export function clearMoments(): void {
  queue.set([]);
}

// --- what counts as "once" ---------------------------------------------------

export const LEVEL_STEP = 10;
/** Fast early levels share one cheer. */
export const LEVEL_CHEER_GAP_MS = 30_000;

export interface LevelNews {
  /** The chime and the flare beside the level. */
  cheer: boolean;
  /** A tenth level to say in words, or null. */
  milestone: number | null;
}

/**
 * Levels, kept light. A new account gains one every few seconds, so the chime
 * comes at most every 30 seconds, and only every tenth level is said in words -
 * once: a rebirth climbs the same levels again and says nothing.
 */
export class LevelCheer {
  private level = 0;
  private told = 0;
  private cheeredAt = Number.NEGATIVE_INFINITY;

  observe(playerId: number, level: number, nowMs: number): LevelNews {
    const before = this.level;
    this.level = level;
    const step = Math.floor(level / LEVEL_STEP) * LEVEL_STEP;
    const key = `folkidle.moment.level.${playerId}`;
    if (before <= 0) {
      this.told = Math.max(step, Number(readPref(key)) || 0);
      writePref(key, String(this.told));
      return { cheer: false, milestone: null };
    }
    if (level <= before) return { cheer: false, milestone: null };
    const milestone = step > this.told ? step : null;
    if (milestone !== null) {
      this.told = milestone;
      writePref(key, String(milestone));
    }
    const cheer = milestone !== null || nowMs - this.cheeredAt >= LEVEL_CHEER_GAP_MS;
    if (cheer) this.cheeredAt = nowMs;
    return { cheer, milestone };
  }

  reset(): void {
    this.level = 0;
  }
}

/**
 * A piece the player MADE, by fusion or at the Workshop, when it is rarer than
 * anything they own or have been congratulated for: at most once per rarity.
 */
export function celebratePiece(playerId: number, baseItemId: string, tier: number, bestOwned: number): boolean {
  const key = `folkidle.moment.piece.${playerId}`;
  if (tier < REVEAL_MIN_TIER || tier <= Math.max(bestOwned, Number(readPref(key)) || 0)) return false;
  writePref(key, String(tier));
  pushMoment({ kind: 'piece', baseItemId, tier });
  return true;
}
