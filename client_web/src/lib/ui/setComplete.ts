// Modul: A FINISHED SET IS A MOMENT (2026-12-23). A first boss win and a deed
// have a card; wearing the last piece of a set, often weeks of hunting, changed
// "4/5" to "5/5" and nothing else. This finds the sets worn whole. Which of
// them are news is the caller's question (SetComplete.svelte).
import { planSet, type PlannerItem } from './setPlanner';
import type { SetSources } from './setSources';

export interface WornSet {
  setId: number;
  family: string;
  /** 0-based, as the inventory counts characters. */
  characterSlot: number;
}

export function fullSets(sources: readonly SetSources[], equipment: readonly PlannerItem[]): WornSet[] {
  const worn = equipment.filter((e) => e.EquippedByCharacterSlot >= 0);
  const slots = [...new Set(worn.map((e) => e.EquippedByCharacterSlot))];
  return slots.flatMap((characterSlot) =>
    sources
      .filter((set) => set.Pieces.length > 0 && planSet(set, worn, characterSlot).worn === set.Pieces.length)
      .map((set) => ({ setId: set.SetId, family: set.Family, characterSlot })),
  );
}
