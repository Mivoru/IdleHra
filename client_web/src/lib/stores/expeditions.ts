import { writable } from 'svelte/store';
import { fetchExpeditions, type ExpeditionBoard } from '../net/rest';

/**
 * Whether somebody is back from an expedition with a chest nobody took. Dots
 * the Expeditions menu entry, its group and the phone's More tab.
 *
 * Modul: A RETURN SAID NOTHING (2026-12-23). The haul waits for ever, but the
 * slot stays taken and the ancestor stays away until it is collected, and
 * only opening the screen showed it. Refreshed like the dungeon tickets: at
 * the start of a session, every ten minutes, and by the screen itself.
 */
export const expeditionReturned = writable(false);

export function anyReturned(board: ExpeditionBoard | null | undefined): boolean {
  return board?.Active.some((e) => e.Returned) ?? false;
}

export function noteExpeditions(board: ExpeditionBoard | null | undefined): void {
  if (board) expeditionReturned.set(anyReturned(board));
}

let inFlight = false;

export function refreshExpeditions(): void {
  if (inFlight) return;
  inFlight = true;
  fetchExpeditions()
    .then(noteExpeditions)
    .catch(() => {})
    .finally(() => (inFlight = false));
}
