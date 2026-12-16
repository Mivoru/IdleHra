// The seasonal event (Samhain, then Yule): REST for the reading, the
// BuyEventShopItem command (commands.ts) for the buying.
//
// Modul: THE CLIENT KEEPS NO COPY OF THE EVENT. Its dates, rates, prices and
// shop are SeasonalEventRegistry's; this file only types the answer. A shop
// entry is bought by its `Index` in THIS answer, with the answer's event id
// beside it, so a page left open across a rollover cannot buy the wrong thing.
import { AuthError, authedGet, authedPost } from './auth';

/**
 * A drop chance as a percentage, to two significant figures: 0.025 is "2.5%",
 * 0.0002 is "0.02%". Rounding to a tenth of a percent - what both screens did -
 * printed the 2026-10-10 rates as "0%".
 */
export function chancePct(chance: number): string {
  return `${parseFloat((chance * 100).toPrecision(2))}%`;
}

/** SeasonalEventPhase on the server. */
export const EVENT_PHASE = { None: 0, Live: 1, Grace: 2 } as const;

/** EventShopKind on the server. */
export const EVENT_SHOP_KIND = { Avatar: 1, Pet: 2, Decoration: 3 } as const;

export interface EventShopEntry {
  Index: number;
  Id: string;
  Kind: number;
  Name: string;
  Price: number;
  /** Sprite path under /sprites/. */
  Art: string;
  /** A pet's bonuses, worded by the server; empty for an avatar. */
  Bonuses: string[];
  Owned: boolean;
}

/** A pet the event gives rather than sells - the rare drop or the boss's. */
export interface EventPet {
  Id: string;
  Name: string;
  /** Sprite path under /sprites/. */
  Art: string;
  /** Worded by the server (PetRegistry.Describe). */
  Bonuses: string[];
  Owned: boolean;
}

/**
 * "1 in 2,000" for a chance of 0.0005. A one-in-a-million odds reads as "0%"
 * in any percentage a person can parse, so rare odds are told as a ratio.
 */
export function oneIn(chance: number): string {
  if (chance <= 0) return 'never';
  return `1 in ${Math.round(1 / chance).toLocaleString('en-US')}`;
}

export interface SeasonalEvent {
  Id: number;
  Key: string;
  Name: string;
  CurrencyName: string;
  StartUtc: number;
  EndUtc: number;
  ShopCloseUtc: number;
  Phase: number;
  KillChance: number;
  GatherChance: number;
  OfflineFactor: number;
  /** The rare drop: each unit of currency also rolls RarePetChancePerCurrency for it. */
  RarePet: EventPet | null;
  RarePetChancePerCurrency: number;
  /** The seasonal boss's pet, paid on the first clear of BossPetTier. */
  BossPet: EventPet | null;
  BossPetTier: number;
  /** Sprite paths under /sprites/, and the boss's name - the server's. */
  CurrencyArt: string;
  BossName: string;
  BossArt: string;
  /** The event's present (Yule's Christmas Eve gift), or null. */
  Gift: EventGift | null;
  Shop: EventShopEntry[];
}

/** A present: what it holds, its window, and whether this account opened it. */
export interface EventGift {
  OpensUtc: number;
  ClosesUtc: number;
  /** Can be opened right now (inside the window, or a dev-forced event). */
  Open: boolean;
  Opened: boolean;
  Diamonds: number;
  LootChest: string;
  WardrobeChest: string;
  Currency: number;
  TicketsPerGate: number;
  /** The present holds ONE of these, at random. */
  Avatars: { Id: string; Name: string; Art: string }[];
}

export interface EventGiftOpened {
  Outcome: 'Ok' | 'AlreadyOpened' | 'Closed' | 'PlayerNotFound' | 'NoSession';
  AvatarId: string;
  AvatarName: string;
  AvatarArt: string;
  Diamonds: number;
  LootChest: string;
  WardrobeChest: string;
  Currency: number;
  TicketsGranted: number;
}

/**
 * Opens the present. The server answers 409 for "already opened" and for "no
 * live session" and 404 for a closed window; each comes back as an Outcome
 * rather than a throw, so the window can say what happened.
 */
export async function openEventGift(): Promise<EventGiftOpened> {
  try {
    return (await authedPost<EventGiftOpened>('/api/v1/event/gift', {}))!;
  } catch (error) {
    if (error instanceof AuthError && (error.status === 409 || error.status === 404)) {
      const empty = { AvatarId: '', AvatarName: '', AvatarArt: '', Diamonds: 0, LootChest: '', WardrobeChest: '', Currency: 0, TicketsGranted: 0 };
      return { ...empty, Outcome: error.status === 404 ? 'Closed' : 'AlreadyOpened' };
    }
    throw error;
  }
}

export const seasonalEventKeys = { all: ['seasonalEvent'] as const };

/**
 * True when the cached answer is not the event the wire says is live, so the
 * cache must be asked again. `undefined` (nothing cached yet) is not stale -
 * the first fetch is on its way. A cached `null` while an event is live is
 * stale: it was the answer from before the event began.
 *
 * Modul: ONE QUERY KEY FOR EVERY EVENT (2026-12-10). The key does not carry
 * the event id, so a session that sees the live event change keeps the old
 * answer until something refetches. Found when Yule went live and
 * exercise.mjs switched the dev fixture to Samhain: the header chip hid
 * itself (it shows only a matching event) and the run crashed there.
 */
export function seasonalEventIsStale(liveEventId: number, cached: SeasonalEvent | null | undefined): boolean {
  return liveEventId > 0 && cached !== undefined && (cached?.Id ?? 0) !== liveEventId;
}

export async function fetchSeasonalEvent(): Promise<SeasonalEvent | null> {
  const answer = await authedGet<{ Event: SeasonalEvent | null }>('/api/v1/event');
  return answer.Event;
}

/**
 * Event id -> key, as SeasonalEventRegistry declares them. The wire carries
 * only SeasonalEventId, and the theme must go up before any REST answer, so
 * this one map is unavoidable; serverMirrors.test.ts reads the registry and
 * fails if the two ever differ.
 */
export const EVENT_KEYS: Readonly<Record<number, string>> = { 1: 'samhain', 2: 'yule' };

/** The theme key a wire event id wears. */
export function eventThemeKey(eventId: number): string | null {
  return EVENT_KEYS[eventId] ?? null;
}
