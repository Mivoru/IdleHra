import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { goalFor, goalKey, parseGoal, setGoals, writeGoal, plannerFocus, focusPlanner } from '../src/lib/ui/setGoal';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k: string) => data.get(k) ?? null,
    key: (i: number) => [...data.keys()][i] ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
  };
}

describe('setGoal: one reactive source for the set goal', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
    setGoals.set(new Map());
    plannerFocus.set(null);
  });

  it('reads a goal stored by an earlier visit, and ignores what is not a set id', () => {
    localStorage.setItem(goalKey('a'), '7');
    localStorage.setItem(goalKey('b'), 'x');
    localStorage.setItem(goalKey('c'), '');
    expect(goalFor(get(setGoals), 'a')).toBe(7);
    expect(goalFor(get(setGoals), 'b')).toBeNull();
    expect(goalFor(get(setGoals), 'c')).toBeNull();
    expect(goalFor(get(setGoals), 'nobody')).toBeNull();
    expect([parseGoal('0'), parseGoal('-3'), parseGoal('2.5'), parseGoal('4')]).toEqual([null, null, null, 4]);
  });

  it('a write is stored for the next visit and seen at once by every reader', () => {
    const seen: (number | null)[] = [];
    const stop = setGoals.subscribe((goals) => seen.push(goalFor(goals, 'a')));
    writeGoal('a', 3);
    writeGoal('a', null);
    stop();
    expect(seen).toEqual([null, 3, null]);
    expect(localStorage.getItem(goalKey('a'))).toBe('');
  });

  it('goals are per person', () => {
    writeGoal('a', 3);
    writeGoal('b', 9);
    expect(goalFor(get(setGoals), 'a')).toBe(3);
    expect(goalFor(get(setGoals), 'b')).toBe(9);
  });

  it('a focus request names the set, and two taps on one set are distinct requests', () => {
    focusPlanner(4);
    const first = get(plannerFocus);
    expect(first?.setId).toBe(4);
    focusPlanner(4);
    expect(get(plannerFocus)).not.toBe(first);
  });
});
