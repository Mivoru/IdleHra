import { describe, expect, it, vi } from 'vitest';
import { get, writable } from 'svelte/store';
import { createTitleWatch, titleCardText, titleNews, toldUntil, TITLES_TOLD_PREFIX } from '../src/lib/stores/titleNews';
import { adoptPlayer, replaceSeen, resetForTests, seenExplanations, seenSettledFor } from '../src/lib/stores/tutorialSeen';
import type { EarnedTitle } from '../src/lib/net/rest';

const title = (Name: string, second: number): EarnedTitle => ({
  Slug: Name.toLowerCase(),
  Name,
  EarnedAtUtc: new Date(Date.UTC(2026, 11, 24, 12, 0, second)).toISOString(),
});
const at = (t: EarnedTitle) => Date.parse(t.EarnedAtUtc);
const A = title('Alpha', 1);
const B = title('Beta', 2);
const C = title('Gamma', 3);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** One account's server side, and any number of devices that open it. */
function world(titles: EarnedTitle[], marks: string[] = []) {
  const account = { titles, seen: new Set(marks) };
  const device = (options: { settled?: number; looking?: boolean } = {}) => {
    const seen = writable<ReadonlySet<string>>(new Set(account.seen));
    const settledFor = writable(options.settled ?? 7);
    const looking = writable(options.looking ?? true);
    const shown: string[][] = [];
    const fetch = vi.fn(async () => ({ Titles: [...account.titles] }));
    const check = createTitleWatch({
      fetch,
      show: (fresh) => shown.push(fresh.map((t) => t.Name)),
      account: () => 7,
      settledFor,
      seen,
      remember: (prefix, id) => {
        account.seen = new Set([...account.seen].filter((x) => !x.startsWith(prefix)).concat(id));
        seen.set(new Set(account.seen));
      },
      looking,
    });
    return { check, fetch, shown, settledFor, looking };
  };
  return { account, device };
}

describe('which titles are news', () => {
  it('says nothing on an account with no mark, and marks its newest title', () => {
    expect(titleNews([A, C, B], null)).toEqual({ fresh: [], mark: at(C) });
    expect(titleNews([], null)).toEqual({ fresh: [], mark: 0 });
  });

  it('names what is newer than the mark, oldest first', () => {
    expect(titleNews([C, A, B], at(A))).toEqual({ fresh: [B, C], mark: at(C) });
    expect(titleNews([A, B, C], at(C)).fresh).toEqual([]);
  });

  it('takes the newer of two marks left by two devices', () => {
    expect(toldUntil(new Set([`${TITLES_TOLD_PREFIX}5`, 'first_child', `${TITLES_TOLD_PREFIX}9`]))).toBe(9);
    expect(toldUntil(new Set(['first_child']))).toBeNull();
  });

  it('puts several titles on one card', () => {
    expect(titleCardText([A]).title).toBe('Alpha');
    expect(titleCardText([A, B])).toMatchObject({ eyebrow: 'New titles', title: 'Alpha, Beta' });
  });
});

describe('the title watch', () => {
  it('stays quiet on the first start, then says the first title of a new account', async () => {
    const { account, device } = world([]);
    const d = device();
    d.check();
    await flush();
    account.titles = [A];
    d.check();
    await flush();
    expect(d.shown).toEqual([['Alpha']]);
  });

  it('says each title once: not on the next check, a reload or another device', async () => {
    const { device } = world([A, B], [`${TITLES_TOLD_PREFIX}${at(A)}`]);
    const first = device();
    first.check();
    await flush();
    first.check();
    await flush();
    const other = device();
    other.check();
    await flush();
    expect(first.shown).toEqual([['Beta']]);
    expect(other.shown).toEqual([]);
  });

  it('keeps the news until the player looks, and asks once', async () => {
    const { device } = world([A, B], [`${TITLES_TOLD_PREFIX}${at(A)}`]);
    const d = device({ looking: false });
    d.check();
    d.check();
    await flush();
    expect(d.fetch).not.toHaveBeenCalled();
    d.looking.set(true);
    await flush();
    expect(d.shown).toEqual([['Beta']]);
    expect(d.fetch).toHaveBeenCalledTimes(1);
  });

  it('does nothing before the account\'s own mark has been read', async () => {
    const { device } = world([A]);
    const d = device({ settled: 0 });
    d.check();
    await flush();
    expect(d.fetch).not.toHaveBeenCalled();
    d.settledFor.set(7);
    await flush();
    expect(d.fetch).toHaveBeenCalledTimes(1);
  });

  it('loses nothing when the request fails', async () => {
    const { device } = world([A, B], [`${TITLES_TOLD_PREFIX}${at(A)}`]);
    const d = device();
    d.fetch.mockRejectedValueOnce(new Error('offline'));
    d.check();
    await flush();
    expect(d.shown).toEqual([]);
    d.check();
    await flush();
    expect(d.shown).toEqual([['Beta']]);
  });
});

describe('the mark in the seen-set', () => {
  const answerWith = (response: () => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(response));

  it('is one id, however often it moves', () => {
    resetForTests();
    replaceSeen(TITLES_TOLD_PREFIX, `${TITLES_TOLD_PREFIX}1`);
    replaceSeen(TITLES_TOLD_PREFIX, `${TITLES_TOLD_PREFIX}2`);
    expect([...get(seenExplanations)]).toEqual([`${TITLES_TOLD_PREFIX}2`]);
    resetForTests();
  });

  it('is settled only by a real answer from the server', async () => {
    resetForTests();
    answerWith(async () => new Response('{}', { status: 500 }));
    adoptPlayer(7);
    await flush();
    await flush();
    adoptPlayer(7);
    expect(get(seenSettledFor)).toBe(0);
    resetForTests();
    vi.unstubAllGlobals();
  });
});
