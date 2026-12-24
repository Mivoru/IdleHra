// Says once that a title was earned, for every title in the game.
//
// Modul: MOST TITLES ARRIVED IN SILENCE (2026-12-24). A dungeon or an
// expedition named its title on its own screen; a rebirth, a Boss Ascension
// step and Weapon Mastery only added a row to the Wardrobe. This is the one
// path for all of them. The server already sends when each title was earned
// (GET /api/v1/player/titles), so the client needs no packet and no list of
// titles - only how far this account has been told.
//
// That is ONE mark, the time of the newest title told, kept in the account's
// seen-set (tutorialSeen.ts). So:
//   - a reload or another device does not say it again;
//   - a title earned while away is newer than the mark, and is said on return;
//   - an account with no mark (the first start with this version) gets one
//     silently: titles it already holds are not news.
import { derived, get, writable, type Readable } from 'svelte/store';
import type { EarnedTitle } from '../net/rest';

export const TITLES_TOLD_PREFIX = 'titles-told:';

/** The newest mark in the set, in ms, or null. Two devices can leave two. */
export function toldUntil(seen: ReadonlySet<string>): number | null {
  let newest: number | null = null;
  for (const id of seen) {
    if (!id.startsWith(TITLES_TOLD_PREFIX)) continue;
    const at = Number(id.slice(TITLES_TOLD_PREFIX.length));
    if (Number.isFinite(at) && (newest === null || at > newest)) newest = at;
  }
  return newest;
}

function earnedAt(title: EarnedTitle): number {
  return Date.parse(title.EarnedAtUtc) || 0;
}

/** Titles newer than the mark, oldest first, and where the mark goes next. */
export function titleNews(titles: readonly EarnedTitle[], told: number | null): { fresh: EarnedTitle[]; mark: number } {
  const mark = titles.reduce((max, t) => Math.max(max, earnedAt(t)), told ?? 0);
  if (told === null) return { fresh: [], mark };
  return { fresh: titles.filter((t) => earnedAt(t) > told).sort((a, b) => earnedAt(a) - earnedAt(b)), mark };
}

/** One card's words, however many titles came at once. */
export function titleCardText(fresh: readonly { Name: string }[]): { eyebrow: string; title: string; detail: string } {
  const where = 'Wear it from the Wardrobe';
  if (fresh.length === 1) return { eyebrow: 'New title', title: fresh[0].Name, detail: where };
  return { eyebrow: 'New titles', title: fresh.map((t) => t.Name).join(', '), detail: 'Wear one from the Wardrobe' };
}

/** A title nobody has looked at yet: dots the way to the Wardrobe until it is opened. */
export const newTitles = writable(0);

export interface TitleWatchDeps {
  fetch: () => Promise<{ Titles: EarnedTitle[] }>;
  show: (fresh: EarnedTitle[]) => void;
  /** The signed-in player. */
  account: () => number;
  /** The account whose seen-set is complete, or 0 (tutorialSeen.seenSettledFor). */
  settledFor: Readable<number>;
  seen: Readable<ReadonlySet<string>>;
  remember: (prefix: string, id: string) => void;
  /** Whether the player is looking, with nothing in front of the page. */
  looking: Readable<boolean>;
}

/**
 * Returns `check`: "a title may have been earned". It waits for the seen-set
 * and for the player to look, so a card is never spent on a hidden tab or
 * behind a dialog, and several asks while waiting are one request.
 */
export function createTitleWatch(deps: TitleWatchDeps): () => void {
  let due = false;
  let running = false;

  const ready = () => {
    const account = deps.account();
    return account > 0 && get(deps.settledFor) === account && get(deps.looking);
  };

  async function run(): Promise<void> {
    if (!due || running || !ready()) return;
    due = false;
    running = true;
    const account = deps.account();
    try {
      const { Titles } = await deps.fetch();
      if (!ready() || deps.account() !== account) {
        due = true;
        return;
      }
      const told = toldUntil(get(deps.seen));
      const { fresh, mark } = titleNews(Titles, told);
      if (mark !== told) deps.remember(TITLES_TOLD_PREFIX, TITLES_TOLD_PREFIX + mark);
      if (fresh.length > 0) deps.show(fresh);
    } catch {
      // The next check asks again; the mark has not moved, so nothing is lost.
    } finally {
      running = false;
    }
    if (due) void run();
  }

  derived([deps.settledFor, deps.looking], (pair) => pair).subscribe(() => void run());

  return () => {
    due = true;
    void run();
  };
}
