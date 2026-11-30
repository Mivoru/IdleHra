// Task 138 (audit C-8): an intro shows in full on the first visit, folds after.
import { describe, expect, it } from 'vitest';
import { introStartsOpen, INTRO_SEEN_PREFIX, type IntroStorage } from '../src/lib/ui/screenIntro';

function memory(): IntroStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('screen intro', () => {
  it('opens on the first visit and folds on every later one', () => {
    const store = memory();
    expect(introStartsOpen('larder', store)).toBe(true);
    expect(introStartsOpen('larder', store)).toBe(false);
    expect(introStartsOpen('larder', store)).toBe(false);
    expect(store.data.get(INTRO_SEEN_PREFIX + 'larder')).toBe('1');
  });

  it('counts each screen separately', () => {
    const store = memory();
    introStartsOpen('larder', store);
    expect(introStartsOpen('rebirth', store)).toBe(true);
  });

  it('explains again rather than never when storage is unavailable', () => {
    expect(introStartsOpen('larder', null)).toBe(true);
    const refusing: IntroStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(introStartsOpen('larder', refusing)).toBe(true);
  });
});
