// Modul: WHEN A SCREEN'S INTRO SHOWS IN FULL (task 138, audit C-8).
//
// Thirteen screens open with three to ten lines of explanation, and on a
// phone that pushed the screen's actual content - the Skill Tree's first
// row, the larder's food slots, the rebirth summary - below the first view
// on EVERY visit, for text a player needs once. The text stays (none of it is
// deleted); it is shown in full the first time this device opens the screen
// and folds to its first sentence after that, one tap from coming back.
//
// Pure, so the rule is testable without a component: tests/screenIntro.test.ts.

export const INTRO_SEEN_PREFIX = 'folkidle.introSeen.';

export interface IntroStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Whether the intro starts expanded, and records the visit. The first visit
 * on this device answers true; every later one false. Storage that refuses
 * (private mode) answers true every time - a repeated explanation is the
 * harmless failure, a missing one is not.
 */
export function introStartsOpen(key: string, storage: IntroStorage | null): boolean {
  if (!storage) return true;
  try {
    const seen = storage.getItem(INTRO_SEEN_PREFIX + key) === '1';
    if (!seen) storage.setItem(INTRO_SEEN_PREFIX + key, '1');
    return !seen;
  } catch {
    return true;
  }
}
