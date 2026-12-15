// Modul: CONFIRMED BY THE SERVER, NOT BY A CLOCK (H8, 2026-12-15).
// The Hall's mark, swap and field are WebSocket commands. The server applies
// them in a background dispatch and answers a success with nothing, so the
// screen used to refetch the Hall once, a fixed 900 ms after sending. When the
// write landed later (a busy tick, a slow database), that one refetch read the
// old state and nothing refreshed it again: the pin stayed unpressed while the
// server had the mark, and the next tap sent the same mark a second time.
// Measured: 1 in 24 exercise runs, and every time with the lineage row held.
//
// This reads the Hall back until it shows what was asked for. It is a
// read-back of the server's own state, not a longer wait: it stops at the
// first fetch that agrees, gives up after `attempts` fetches, and stops at once
// when the screen goes away or a newer request for the same thing replaces it.
// A refusal needs nothing here: the server's refusal arrives as a command
// result, which already refreshes every query, and the read-back then ends as
// 'unconfirmed' with the screen showing what the server has.

export type ConfirmOutcome = 'confirmed' | 'unconfirmed' | 'cancelled';

export interface ConfirmOptions<T> {
  /** One fresh read of the server's state (not a cached copy). */
  fetch: () => Promise<T>;
  /** True when the state shows what was asked for. */
  done: (state: T) => boolean;
  /** Aborted when the screen goes away or a newer request replaces this one. */
  signal: AbortSignal;
  /** Fetches at most. Default 25. */
  attempts?: number;
  /** Pause before each fetch, in ms. Default 400. */
  intervalMs?: number;
  /** Injected in tests. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function confirmByServer<T>(options: ConfirmOptions<T>): Promise<ConfirmOutcome> {
  const attempts = options.attempts ?? 25;
  const interval = options.intervalMs ?? 400;
  const sleep = options.sleep ?? abortableSleep;
  for (let i = 0; i < attempts; i++) {
    await sleep(interval, options.signal);
    if (options.signal.aborted) return 'cancelled';
    let state: T;
    try {
      state = await options.fetch();
    } catch {
      // A failed read is not an answer either way; the next one may succeed.
      continue;
    }
    if (options.signal.aborted) return 'cancelled';
    if (options.done(state)) return 'confirmed';
  }
  return 'unconfirmed';
}

/**
 * One read-back per key (a member's mark, a slot): a newer request for the
 * same key aborts the older one, and `cancelAll` ends every one when the
 * screen is destroyed.
 */
export class ConfirmTracker {
  private readonly running = new Map<string, AbortController>();

  start(key: string): AbortSignal {
    this.running.get(key)?.abort();
    const controller = new AbortController();
    this.running.set(key, controller);
    return controller.signal;
  }

  /** Forgets the key, but only if `signal` is still its current request. */
  finish(key: string, signal: AbortSignal): boolean {
    const current = this.running.get(key);
    if (current?.signal !== signal) return false;
    this.running.delete(key);
    return true;
  }

  isPending(key: string): boolean {
    return this.running.has(key);
  }

  cancelAll(): void {
    for (const controller of this.running.values()) controller.abort();
    this.running.clear();
  }
}
