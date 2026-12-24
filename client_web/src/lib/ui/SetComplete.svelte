<script lang="ts">
  // The moment the last piece of a set goes on, from whichever screen did it.
  //
  // Modul: it only LISTENS to the inventory (enabled: false reads the cache and
  // never asks): a chest can hold thousands of pieces, and an overlay that is
  // always mounted must not fetch it again after every command.
  import { createQuery } from '@tanstack/svelte-query';
  import { readPref, writePref } from '../net/prefs';
  import { fetchInventory, queryKeys } from '../net/rest';
  import { playerState } from '../stores/game';
  import { pushMoment } from '../stores/moments';
  import { fullSets, type WornSet } from './setComplete';
  import { familyLabel, type PlannerItem } from './setPlanner';
  import { fetchSetSources, setSourceKeys } from './setSources';
  import { workersOf } from './workers';

  const inventory = createQuery(() => ({ queryKey: queryKeys.inventory, queryFn: fetchInventory, enabled: false }));
  // A failed catalogue only means no card; there is nothing to say about it here.
  const sources = createQuery(() => ({
    queryKey: setSourceKeys.all,
    queryFn: fetchSetSources,
    staleTime: 60 * 60_000,
    enabled: inventory.data !== undefined && !inventory.isError,
  }));

  const worn = $derived(sources.data && inventory.data ? fullSets(sources.data, inventory.data.Equipment ?? []) : null);
  const ids = $derived(workersOf($playerState).map((w) => [w.slot - 1, w.id] as const));

  // The first answer is what was already worn, not news. After that a set is
  // celebrated once per person on this device, so swapping a piece out and
  // back does not repeat it.
  let known: Set<string> | null = null;
  // Modul: "ALREADY WORN" IS THE FIRST INVENTORY, NOT THE FIRST ANSWER. The set
  // catalogue is asked for only once the inventory is here; a last piece put on
  // before it came counted as worn all along, and nothing was said.
  let atStart: PlannerItem[] | null = null;
  $effect(() => {
    if (inventory.data) atStart ??= inventory.data.Equipment ?? [];
    if (worn === null || !sources.data || ids.length === 0) return;
    const owner = new Map(ids);
    const keyed = (sets: WornSet[]) => sets.flatMap((w) => (owner.has(w.characterSlot) ? [{ ...w, key: `folkidle.setComplete.${owner.get(w.characterSlot)}.${w.setId}` }] : []));
    if (known === null) {
      known = new Set(keyed(fullSets(sources.data, atStart ?? [])).map((w) => w.key));
      for (const key of known) writePref(key, '1');
    }
    for (const w of keyed(worn)) {
      if (known.has(w.key)) continue;
      known.add(w.key);
      const told = readPref(w.key) === '1';
      if (!told) writePref(w.key, '1');
      if (!told) pushMoment({ kind: 'set', family: familyLabel(w.family), setId: w.setId, characterSlot: w.characterSlot + 1 });
    }
  });
</script>
