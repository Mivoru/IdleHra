// Modul: BLOOD GOALS (2026-12-20, client 1.154.0).
//
// The Set planner pattern applied to the bloodline: the Family tab shows which
// heritable traits the family tree has carried, how a missing one can arrive,
// and lets the player mark ONE trait as the blood goal; Breeding then marks the
// people who carry it and the goal's row in the server's odds preview.
//
// It decides nothing and computes no odds. Three things come from the server
// and are only read here:
//  - which traits the family carried: FamilySummary.CarriedTraitMask, folded
//    by the server over every member (the members route pages at 50);
//  - where a trait can come from: FamilySummary.TraitSources, built from the
//    same constants BreedingTraits rolls with, so no rule is written twice;
//  - the odds of a chosen pair: BreedingPreview.TraitOdds, as before.
//
// "Not known yet" is a state of its own: an older server sends no
// CarriedTraitMask, and the collection must not claim the family has nothing.
//
// The goal is a per-ACCOUNT preference on this device (owner decision D1),
// keyed by the account id in the session token, so two accounts signed in on
// one browser never see or overwrite each other's goal. Like the set goal,
// prefs are the storage and `bloodGoals` the reactive mirror every reader uses.

import { writable } from 'svelte/store';
import { readPref, writePref } from '../net/prefs';
import { accountIdOf, storedToken } from '../net/auth';
import type { FamilySummary, TraitDefinition, TraitSource } from '../net/rest';
import { traitBitsOf } from './traits';

export const bloodGoalKey = (accountId: string) => `folkidle.bloodGoal.${accountId}`;

/** The signed-in account, or null when no token can be read (then no goal is stored). */
export function currentAccountId(): string | null {
  const token = storedToken();
  return token ? accountIdOf(token) : null;
}

/** A stored goal: a trait id (bits start at 0), anything else is "no goal". */
export function parseBloodGoal(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 && parsed < 53 ? parsed : null;
}

/** Goals written during this visit, by account id. Before a write, prefs answer. */
export const bloodGoals = writable<ReadonlyMap<string, number | null>>(new Map());

/** The goal of one account: pass `$bloodGoals` so the caller re-reads after a write. */
export function bloodGoalFor(goals: ReadonlyMap<string, number | null>, accountId: string | null): number | null {
  if (accountId === null) return null;
  return goals.has(accountId) ? (goals.get(accountId) ?? null) : parseBloodGoal(readPref(bloodGoalKey(accountId)));
}

/** A flaw is a warning, never a goal. */
export function canBeGoal(trait: Pick<TraitDefinition, 'Rarity'>): boolean {
  return trait.Rarity !== 'Flaw';
}

/** Stores the goal, or clears it with null. Refuses a flaw and a signed-out device. */
export function writeBloodGoal(accountId: string | null, trait: Pick<TraitDefinition, 'Id' | 'Rarity'> | null): boolean {
  if (accountId === null) return false;
  if (trait !== null && !canBeGoal(trait)) return false;
  writePref(bloodGoalKey(accountId), trait === null ? '' : String(trait.Id));
  bloodGoals.update((goals) => new Map(goals).set(accountId, trait === null ? null : trait.Id));
  return true;
}

/** Whether a mask carries one trait. Arithmetic through traitBitsOf, never `&`. */
export function carries(mask: number | null | undefined, traitId: number): boolean {
  return traitBitsOf(mask ?? 0).includes(traitId);
}

export type CarriedState = 'carried' | 'missing' | 'unknown';

export interface BloodEntry {
  trait: TraitDefinition;
  state: CarriedState;
  /** The server's sources for this trait, or null when it sent none. */
  source: TraitSource | null;
  isFlaw: boolean;
}

export interface BloodCollection {
  /** False when the server sent no CarriedTraitMask: every entry is 'unknown'. */
  known: boolean;
  entries: BloodEntry[];
  /** How many non-flaw traits the family tree carried; null when not known. */
  carriedCount: number | null;
  goalable: number;
  epic: CarriedState;
}

const RARITY_ORDER: Record<string, number> = { Common: 0, Rare: 1, Legendary: 2, Flaw: 3 };

/** The collection, in rarity then catalogue order. */
export function bloodCollection(summary: FamilySummary | undefined, catalogue: readonly TraitDefinition[]): BloodCollection {
  const known = summary !== undefined && typeof summary.CarriedTraitMask === 'number';
  const bits = known ? new Set(traitBitsOf(summary!.CarriedTraitMask!)) : new Set<number>();
  const sources = new Map((summary?.TraitSources ?? []).map((s) => [s.TraitId, s]));
  const entries = [...catalogue]
    .sort((a, b) => (RARITY_ORDER[a.Rarity] ?? 9) - (RARITY_ORDER[b.Rarity] ?? 9) || a.Id - b.Id)
    .map((trait) => ({
      trait,
      state: (known ? (bits.has(trait.Id) ? 'carried' : 'missing') : 'unknown') as CarriedState,
      source: sources.get(trait.Id) ?? null,
      isFlaw: trait.Rarity === 'Flaw',
    }));
  const goalable = entries.filter((e) => !e.isFlaw);
  return {
    known,
    entries,
    carriedCount: known ? goalable.filter((e) => e.state === 'carried').length : null,
    goalable: goalable.length,
    epic: typeof summary?.CarriedEpic === 'boolean' ? (summary.CarriedEpic ? 'carried' : 'missing') : 'unknown',
  };
}

/**
 * The "how to get it" lines for one trait, from the server's flags only. No
 * percentages: the odds of a chosen pair are the Breeding preview's answer.
 */
export function sourceLines(source: TraitSource | null): string[] {
  if (source === null) return [];
  const lines: string[] = [];
  if (source.Parent) lines.push('A parent who carries it can pass it on.');
  if (source.Mutation) lines.push('A mutation at the Breeding Grounds can bring it.');
  if (source.EpicChild) lines.push('An epic child can be born with it.');
  if (source.Newcomer) {
    lines.push(source.NewcomerMinInnLevel > 0
      ? `A newcomer at the Inn can bring it, from Inn level ${source.NewcomerMinInnLevel}+.`
      : 'A newcomer at the Inn can bring it.');
  }
  if (source.RelatedPair) lines.push('A child of a related pair can be born with it.');
  return lines;
}

/** The routes a trait can still arrive by when neither parent of a pair carries it. */
export function newTraitRoutes(source: TraitSource | null): string[] {
  if (source === null) return [];
  const routes: string[] = [];
  if (source.Mutation) routes.push('a mutation');
  if (source.EpicChild) routes.push('an epic child');
  return routes;
}

/** Names of the people in a list who carry the trait. */
export function carriersOf<T extends { TraitMask: number }>(people: readonly T[], traitId: number | null): T[] {
  return traitId === null ? [] : people.filter((p) => carries(p.TraitMask, traitId));
}
