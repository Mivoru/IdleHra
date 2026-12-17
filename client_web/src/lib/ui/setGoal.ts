// Modul: THE SET GOAL, ONE STORE (2026-12-17).
//
// The set planner lets a player mark one set as a person's goal. Until the
// goal badge on the Character header, only the planner read it, straight from
// prefs. Two readers of a localStorage key do not see each other's writes, so
// the badge would have kept showing the old goal after the planner changed it
// until something else re-rendered. The goal now lives here: prefs stay the
// storage (per person, on this device), and `setGoals` is the reactive mirror
// both the planner and the badge read. Nothing else may write the key.
//
// The badge's tap also needs to reach the planner, which is mounted only on
// the Gear tab: `plannerFocus` carries "open the planner on this set" across
// that mount. The planner takes the request and clears it.

import { writable } from 'svelte/store';
import { readPref, writePref } from '../net/prefs';

export const goalKey = (characterId: string) => `folkidle.setPlanner.goal.${characterId}`;

/** A stored goal: a positive set id, anything else is "no goal". */
export function parseGoal(raw: string | null): number | null {
  if (raw === null) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/** The goals written during this visit, by character id. Before a write, prefs answer. */
export const setGoals = writable<ReadonlyMap<string, number | null>>(new Map());

/** The goal of one person: pass `$setGoals` so a caller re-reads it after a write. */
export function goalFor(goals: ReadonlyMap<string, number | null>, characterId: string): number | null {
  return goals.has(characterId) ? (goals.get(characterId) ?? null) : parseGoal(readPref(goalKey(characterId)));
}

export function writeGoal(characterId: string, setId: number | null): void {
  writePref(goalKey(characterId), setId === null ? '' : String(setId));
  setGoals.update((goals) => new Map(goals).set(characterId, setId));
}

/** A request to open the planner, on a set when `setId` is given. `at` keeps two taps on one set distinct. */
export interface PlannerFocus {
  setId: number | null;
  at: number;
}

export const plannerFocus = writable<PlannerFocus | null>(null);

export function focusPlanner(setId: number | null): void {
  plannerFocus.set({ setId, at: Date.now() });
}
