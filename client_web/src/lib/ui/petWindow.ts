// Modul: WHICH PET WINDOW IS OWED, AND WHEN A CLOSED ONE MAY OPEN AGAIN
// (2026-12-11). PetFound hides a window the moment the player closes it,
// before the server has answered markPetSeen, so the window does not flash
// back while the request is in flight. That hidden set used to be kept for
// the whole session, keyed by pet id alone - so a player who closed the
// "new pet" window and later found the SAME pet again as a duplicate never
// saw the duplicate window until a reload. The full exercise caught it on a
// fresh database, where the first find and the duplicate happen in one
// session. A close now hides a pet only until the server's own data says it
// is no longer owed; after that, a new find opens a window again.

import type { Pet } from '../net/pets';

function owed(p: Pick<Pet, 'Owned' | 'Unseen' | 'PendingDuplicates'>): boolean {
  return p.Owned && (p.Unseen || p.PendingDuplicates > 0);
}

/** The pet whose window is owed now, skipping the ones the player just closed. */
export function owedPet<T extends Pick<Pet, 'Id' | 'Owned' | 'Unseen' | 'PendingDuplicates'>>(
  pets: readonly T[],
  closed: ReadonlySet<string>,
): T | null {
  return pets.find((p) => owed(p) && !closed.has(p.Id)) ?? null;
}

/**
 * The closed set with every pet removed that the server no longer owes a
 * window for. Returns the SAME set when nothing changes, so an effect that
 * assigns the result does not loop.
 */
export function pruneClosed(
  pets: readonly Pick<Pet, 'Id' | 'Owned' | 'Unseen' | 'PendingDuplicates'>[],
  closed: ReadonlySet<string>,
): ReadonlySet<string> {
  if (closed.size === 0) return closed;
  const kept = [...closed].filter((id) => pets.some((p) => p.Id === id && owed(p)));
  return kept.length === closed.size ? closed : new Set(kept);
}
