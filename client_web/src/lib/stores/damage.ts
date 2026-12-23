// Modul: floating damage text. The descendant of UiFloatingDamageText plus
// CombatVfxPool, minus the pooling - a keyed Svelte each-block reuses DOM
// nodes on its own, which is what UIComponentPool existed to do by hand.
//
// THIS FILE USED TO INFER EVERY HIT FROM THE DIFFERENCE BETWEEN TWO SNAPSHOTS,
// because the wire carried no damage event. It carried none for a long time,
// and the inference had to be careful about the three ways a health difference
// can lie: the monster changing, a regeneration or respawn, and a reconnect gap
// collapsing thirty hits into one number.
//
// It was careful, and it was still wrong about the case that mattered most.
// Measured 2026-09-04: snapshots arrive every ~1090 ms and a geared character
// kills an early monster every ~1400 ms, so spawn and death both happen between
// two samples. `CurrentMonsterHp` took ONE value across 27 consecutive
// snapshots. The inference refuses to report when the monster changed - which
// is exactly what a one-hit kill looks like - so the player who most needed a
// number on screen got nothing at all.
//
// The server states each blow now (ResponseCombatEventPacket), so this reads a
// fact instead of deducing one. `inferDamage` and its snapshot plumbing are
// GONE rather than kept as a fallback: two sources for one truth is this
// codebase's dominant bug class, and a cosmetic number is not worth being the
// exception.

export interface DamageEvent {
  id: number;
  amount: number;
  /** Where it is drawn. One number per place at a time - see DamageFeed.place. */
  place: DamagePlace;
  atMs: number;

  /**
   * Whether the blow that caused this crit.
   *
   * Stated by the server, on the event itself. It used to be a guess from a
   * running median - the client was careful never to call it a crit - then
   * became `LastHitWasCrit` on the snapshot, which was true of the LAST swing
   * rather than of any particular number on screen. Now it belongs to the hit
   * it describes.
   */
  isCrit: boolean;

  /** The Precision crown's Double Strike doubled this crit (server flag). */
  isDoubleCrit: boolean;

  /** 0 melee, 1 ranged, 2 magic - which effect to draw. */
  weaponKind: number;

  /** The skill that fired on this hit (ui/skillProcs.ts SKILL_PROC), 0 for none. */
  proc: number;

  /**
   * Where the damage came from. 'hit' is a swing; 'bleed' is one second of a
   * Lacerate pool (FlagBleed); 'thorns' is a monster's blow reflected back
   * (FlagThorns); 'miss' is a swing that found nothing. 'taken' and 'evaded'
   * are the monster's reply, drawn at the hero. Each draws differently in
   * FloatingDamage.svelte.
   */
  source: DamageSource;

  /** A Chiming Steel burn was folded into this swing (FlagBurn). */
  isBurn: boolean;

  /** The hero's guard took part of this blow (FlagBlocked, 'taken' only). */
  isBlocked: boolean;
}

export type DamageSource = 'hit' | 'bleed' | 'thorns' | 'miss' | 'taken' | 'evaded';

/** The lanes over the monster that the player's own swings take in turn. */
export const HIT_LANES = ['lane0', 'lane1', 'lane2'] as const;
export type DamagePlace = (typeof HIT_LANES)[number] | 'miss' | 'bleed' | 'thorns' | 'hero';

export interface DamageExtras {
  isDoubleCrit?: boolean;
  proc?: number;
  source?: DamageSource;
  isBurn?: boolean;
  isBlocked?: boolean;
}

/** How long a number stays on screen. Matches the CSS animation duration. */
// Modul: 1900, not 1100 (owner, 2026-10-28): a number was gone before the eye
// got to it, and a crit's label under it needs a beat longer to be read.
export const DAMAGE_TEXT_LIFETIME_MS = 1900;

/** A crit keeps its lane this long while an ordinary hit could take another. */
export const CRIT_HOLD_MS = 900;

let sequence = 0;

export class DamageFeed {
  private events: DamageEvent[] = [];

  /**
   * One resolved blow, as the server reported it.
   *
   * `amount` is whole hit points and already final - post-armour, post-crit,
   * burn folded in. Nothing here recomputes or second-guesses it. Only a miss
   * may carry no amount.
   */
  push(amount: number, isCrit: boolean, weaponKind: number, atMs: number, extras: DamageExtras = {}): DamageEvent | null {
    const { isDoubleCrit = false, proc = 0, source = 'hit', isBurn = false, isBlocked = false } = extras;
    const missed = source === 'miss' || source === 'evaded';
    if (!missed && (!Number.isFinite(amount) || amount <= 0)) return null;

    const event: DamageEvent = {
      id: ++sequence,
      amount: missed ? 0 : amount,
      place: this.place(source, atMs),
      atMs,
      isCrit,
      isDoubleCrit: isCrit && isDoubleCrit,
      weaponKind,
      proc,
      source,
      isBurn: source === 'hit' && isBurn,
      isBlocked: source === 'taken' && isBlocked,
    };
    this.events = [...this.events.filter((e) => e.place !== event.place), event];
    // Modul: only a swing is a sample of "your usual hit". A bleed share is a
    // fraction of one crit and lands every second; recorded, it would pull
    // the median down until every ordinary swing rendered as 'big'.
    if (source === 'hit') this.record(amount);
    return event;
  }

  // Modul: A NEW NUMBER TAKES A PLACE, IT DOES NOT JOIN A PILE. Numbers landed
  // at a random x and lived 1.9 s, so a fast weapon stacked eight of them over
  // each other and half stood behind the hero. Each place holds one number:
  // a slow fight shows every blow for its full life, and a fast one replaces
  // the oldest, so the newest blow is always readable and the DOM is bounded.
  private place(source: DamageSource, atMs: number): DamagePlace {
    if (source === 'taken' || source === 'evaded') return 'hero';
    if (source !== 'hit') return source;

    const held = HIT_LANES.map((lane) => ({ lane, by: this.events.find((e) => e.place === lane) }));
    const free = held.find((h) => !h.by);
    if (free) return free.lane;
    const oldestFirst = held.sort((a, b) => a.by!.id - b.by!.id);
    const yielding = oldestFirst.find((h) => !h.by!.isCrit || atMs - h.by!.atMs >= CRIT_HOLD_MS);
    return (yielding ?? oldestFirst[0]).lane;
  }

  /** Drops expired events. Called from the render loop, not a timer per event. */
  prune(nowMs: number): DamageEvent[] {
    // An event stamped in the future is as expired as an old one: it can only
    // come from a clock that disagrees with this one, and kept it would live
    // for as long as that disagreement lasts.
    const kept = this.events.filter((e) => {
      const age = nowMs - e.atMs;
      return age >= 0 && age < DAMAGE_TEXT_LIFETIME_MS;
    });
    if (kept.length !== this.events.length) this.events = kept;
    return this.events;
  }

  get current(): DamageEvent[] {
    return this.events;
  }

  reset(): void {
    this.events = [];
    this.recentHits = [];
  }

  // Modul: a rolling record of real hits, kept SEPARATELY from `events`.
  //
  // `events` exists to drive floating damage text and is pruned after about a
  // second, so it is empty most of the time and useless as a measurement.
  //
  // Two things still read it: the floating text scales its font against the
  // median so a big hit looks big, and the GUILD WAR shard attack still posts a
  // client-computed damage figure. The world boss used to as well and no longer
  // does - it sends a plate index and the server reads the player's own attack
  // power - so this is the last consumer of that shape, and it goes when Guild
  // Wars comes off the roadmap.
  //
  // Deliberately not a running mean: a single outlier crit would drag it for
  // the rest of the session. The median of the last sixteen is stable, cheap,
  // and cannot be steered by one lucky hit.
  private recentHits: number[] = [];
  private static readonly SAMPLE_SIZE = 16;

  private record(amount: number): void {
    this.recentHits.push(amount);
    if (this.recentHits.length > DamageFeed.SAMPLE_SIZE) this.recentHits.shift();
  }

  /** Median of the last sixteen hits, or null when nothing has been observed. */
  get typicalHit(): number | null {
    if (this.recentHits.length === 0) return null;
    const sorted = [...this.recentHits].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }
}
