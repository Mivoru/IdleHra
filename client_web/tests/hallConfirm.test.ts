import { describe, expect, it } from 'vitest';
import { confirmByServer, ConfirmTracker } from '../src/lib/ui/hallConfirm';

// H8 (2026-12-15): the Hall refreshed once, 900 ms after a mark was sent, and
// stayed stale when the server wrote later. These pin the read-back that
// replaced it. The sleep is injected, so no test waits on a real clock.
const instant = async () => {};

function server<T>(answers: Array<T | Error>) {
  let calls = 0;
  return {
    get calls() { return calls; },
    fetch: async (): Promise<T> => {
      const answer = answers[Math.min(calls, answers.length - 1)];
      calls++;
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

describe('confirmByServer', () => {
  it('confirms on the first read when the server already agrees (a quick change)', async () => {
    const s = server([{ kept: true }]);
    const outcome = await confirmByServer({ fetch: s.fetch, done: (x) => x.kept, signal: new AbortController().signal, sleep: instant });
    expect(outcome).toBe('confirmed');
    expect(s.calls).toBe(1);
  });

  it('keeps reading until a slow server agrees, then stops', async () => {
    // The flake: the write lands after the first reads.
    const s = server([{ kept: false }, { kept: false }, { kept: false }, { kept: true }, { kept: true }]);
    const outcome = await confirmByServer({ fetch: s.fetch, done: (x) => x.kept, signal: new AbortController().signal, sleep: instant });
    expect(outcome).toBe('confirmed');
    expect(s.calls).toBe(4);
  });

  it('treats a failed read as no answer and tries again', async () => {
    const s = server<{ kept: boolean }>([new Error('503'), new Error('timeout'), { kept: true }]);
    const outcome = await confirmByServer({ fetch: s.fetch, done: (x) => x.kept, signal: new AbortController().signal, sleep: instant });
    expect(outcome).toBe('confirmed');
    expect(s.calls).toBe(3);
  });

  it('gives up after its attempts when the server never agrees (a refusal), without guessing', async () => {
    const s = server([{ kept: false }]);
    const outcome = await confirmByServer({ fetch: s.fetch, done: (x) => x.kept, signal: new AbortController().signal, sleep: instant, attempts: 5 });
    expect(outcome).toBe('unconfirmed');
    expect(s.calls).toBe(5);
  });

  it('gives up when every read fails', async () => {
    const s = server<{ kept: boolean }>([new Error('down')]);
    const outcome = await confirmByServer({ fetch: s.fetch, done: (x) => x.kept, signal: new AbortController().signal, sleep: instant, attempts: 3 });
    expect(outcome).toBe('unconfirmed');
  });

  it('stops at once when the screen goes away during a request, and reads nothing more', async () => {
    const controller = new AbortController();
    let calls = 0;
    const fetch = async () => {
      calls++;
      controller.abort(); // the page changes while this read is in flight
      return { kept: true };
    };
    const outcome = await confirmByServer({ fetch, done: (x) => x.kept, signal: controller.signal, sleep: instant });
    expect(outcome).toBe('cancelled');
    expect(calls).toBe(1);
  });

  it('reads nothing when cancelled before the first read', async () => {
    const controller = new AbortController();
    controller.abort();
    const s = server([{ kept: true }]);
    expect(await confirmByServer({ fetch: s.fetch, done: (x) => x.kept, signal: controller.signal, sleep: instant })).toBe('cancelled');
    expect(s.calls).toBe(0);
  });

  it('waits between reads with the real clock and ends the wait on cancel', async () => {
    const controller = new AbortController();
    const s = server([{ kept: false }]);
    const started = Date.now();
    const run = confirmByServer({ fetch: s.fetch, done: (x) => x.kept, signal: controller.signal, intervalMs: 5000 });
    setTimeout(() => controller.abort(), 20);
    expect(await run).toBe('cancelled');
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('ConfirmTracker', () => {
  it('lets a repeated request replace the older one for the same key', () => {
    const tracker = new ConfirmTracker();
    const first = tracker.start('keep:a');
    const second = tracker.start('keep:a');
    expect(first.aborted).toBe(true);
    expect(second.aborted).toBe(false);
    // The older read-back must not clear the newer one's pending state.
    expect(tracker.finish('keep:a', first)).toBe(false);
    expect(tracker.isPending('keep:a')).toBe(true);
    expect(tracker.finish('keep:a', second)).toBe(true);
    expect(tracker.isPending('keep:a')).toBe(false);
  });

  it('keeps different keys apart', () => {
    const tracker = new ConfirmTracker();
    const a = tracker.start('keep:a');
    const b = tracker.start('keep:b');
    expect(a.aborted).toBe(false);
    expect(b.aborted).toBe(false);
  });

  it('cancels everything when the screen is destroyed', () => {
    const tracker = new ConfirmTracker();
    const a = tracker.start('keep:a');
    const b = tracker.start('slot:1');
    tracker.cancelAll();
    expect(a.aborted && b.aborted).toBe(true);
    expect(tracker.finish('keep:a', a)).toBe(false);
  });
});
