import { describe, it, expect } from 'vitest';
import { createDropRefresh, DROP_REFRESH_DELAY_MS } from '../src/lib/stores/dropRefresh';

function fakeTimers() {
  const queue: { fn: () => void; ms: number }[] = [];
  return { timers: { setTimeout: (fn: () => void, ms: number) => queue.push({ fn, ms }) }, queue };
}

describe('createDropRefresh: one owned-items refresh per burst of kept equipment drops', () => {
  it('a burst of kept equipment drops asks for one refresh, after the delay', () => {
    const { timers, queue } = fakeTimers();
    let fired = 0;
    const refresh = createDropRefresh(() => fired++, timers);
    refresh.noteDrop(1, 101);
    refresh.noteDrop(1, 102);
    refresh.noteDrop(1, 103);
    expect(queue).toHaveLength(1);
    expect(queue[0].ms).toBe(DROP_REFRESH_DELAY_MS);
    queue[0].fn();
    expect(fired).toBe(1);
    // The next drop after the refresh starts a new burst.
    refresh.noteDrop(1, 104);
    expect(queue).toHaveLength(2);
  });

  it('materials, scrap and salvaged equipment change no equipment row and ask for nothing', () => {
    const { timers, queue } = fakeTimers();
    const refresh = createDropRefresh(() => {}, timers);
    refresh.noteDrop(0, 0);
    refresh.noteDrop(2, 0);
    refresh.noteDrop(1, 0);
    refresh.noteDrop(3, 55); // a cosmetic chest: not equipment
    expect(queue).toHaveLength(0);
  });
});
