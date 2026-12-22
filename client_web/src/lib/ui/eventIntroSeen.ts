// Modul: WHETHER THE EVENT INTRO IS STILL TO COME, for anything that must not
// open on top of it (2026-10-20: the big-chest prompt opened over it and its
// scrim swallowed the intro's "Got it" - exercise.mjs caught it). One source
// for the seen key both read; `eventIntroClosed` ticks when it is written,
// because a localStorage write is not reactive.
import { writable } from 'svelte/store';

export const EVENT_INTRO_STORAGE_PREFIX = 'folkidle.eventIntro.';

/**
 * The introduction waits for this level (2026-12-22). The guided minute ends
 * when the claymore is worn, so a fresh guest got the full-screen text two
 * seconds later, over their first fight. Level 2 is where the tutorial ends
 * (tutorialSteps). Below it nothing waits for the introduction either, or the
 * first daily reward would be held back with it.
 */
export const EVENT_INTRO_MIN_LEVEL = 2;

export const eventIntroClosed = writable(0);

export function eventIntroSeen(key: string): boolean {
  try {
    return localStorage.getItem(EVENT_INTRO_STORAGE_PREFIX + key) === '1';
  } catch {
    return false;
  }
}

export function markEventIntroSeen(key: string): void {
  try {
    localStorage.setItem(EVENT_INTRO_STORAGE_PREFIX + key, '1');
  } catch {
    // Storage blocked: it will show again next session, nothing worse.
  }
  eventIntroClosed.update((n) => n + 1);
}
