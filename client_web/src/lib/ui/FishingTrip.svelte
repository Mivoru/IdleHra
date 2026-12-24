<script lang="ts">
  // Modul: THE TRIP TO THE WATER, SAID ONCE (2026-12-24). Combat, Gathering and
  // Auto-Eat each told a character fishing by order something different: "pick
  // a monster below", "Stock the larder", "Go fishing". One card now, with the
  // server's answer to the only question there is - is that enough food yet -
  // the way back, and what the wait is good for. Words in fishingTrip.ts.
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchFishingErrand, fetchInventory, queryKeys } from '../net/rest';
  import { fetchSetSources, setSourceKeys } from './setSources';
  import { assignCharacterActivity, wearOn } from '../net/commands';
  import { prettifyBaseId } from '../net/content';
  import { contentRegistry } from '../net/registry.svelte';
  import { PREF_LAST_MONSTER, writePref } from '../net/prefs';
  import { playerState, pushLocalNotice } from '../stores/game';
  import { currentScreen, requestScreen } from '../stores/navigation';
  import { commandInFlight } from './commandInFlight';
  import { tripWords } from './fishingTrip';
  import { setLoss } from './gearPath';
  import { notableUpgrades } from './notable';
  import { HALT_REASONS } from './slots';
  import type { Worker } from './workers';

  interface Props {
    worker: Worker;
  }
  const { worker }: Props = $props();

  const trip = createQuery(() => ({
    queryKey: queryKeys.fishingErrand(worker.slot - 1),
    queryFn: () => fetchFishingErrand(worker.slot - 1),
    // The larder fills while the player looks.
    refetchInterval: 10_000,
    staleTime: 0,
    retry: false,
  }));
  const inventory = createQuery(() => ({ queryKey: queryKeys.inventory, queryFn: fetchInventory }));
  const sets = createQuery(() => ({ queryKey: setSourceKeys.all, queryFn: fetchSetSources, staleTime: 60 * 60_000 }));

  const registry = $derived(contentRegistry.current);
  const food = $derived(
    Number($playerState?.Food1_Count ?? 0) + Number($playerState?.Food2_Count ?? 0) + Number($playerState?.Food3_Count ?? 0),
  );
  const monster = (id: number) => registry?.monsters.get(id)?.Name ?? 'the monster';
  // Without a fresh answer the plain sentence stands: an old "enough" could be wrong.
  const words = $derived(trip.data && !trip.isError ? tripWords(trip.data, food, monster) : null);

  const points = $derived(Number($playerState?.UnspentAttributePoints ?? 0));
  // The Chest's own "Upgrade" mark. Nothing that would cost a set bonus: that
  // choice needs the screen that shows it.
  const equipment = $derived(inventory.data?.Equipment ?? []);
  const better = $derived.by(() => {
    if (!sets.data) return null;
    const ids = notableUpgrades(registry, equipment, [worker.slot], $playerState ?? {});
    return equipment.find((e) => ids.has(e.Id) && !setLoss(sets.data, equipment, worker.slot, e.BaseItemId)) ?? null;
  });

  function goBack(id: number) {
    const outcome = assignCharacterActivity(worker.id, id);
    if (!outcome.ok) return pushLocalNotice(outcome.reason, 'error');
    writePref(PREF_LAST_MONSTER, String(id));
    if ($currentScreen !== 'combat') requestScreen('combat');
  }
</script>

<div class="trip" data-testid="fishing-trip" data-state={words?.state ?? 'unknown'}>
  <h3>Out of food, gone fishing</h3>
  {#if words}
    <p data-testid="fishing-trip-food">{words.text}</p>
    <p class="dim small">{words.auto}</p>
    {#if words.fight > 0}
      <button
        class:primary={words.state === 'ready'}
        data-testid="fishing-trip-back"
        data-monster={words.fight}
        onclick={() => goBack(words.fight)}
      >Fight {monster(words.fight)}</button>
    {/if}
  {:else}
    <p>{HALT_REASONS[worker.halt]}</p>
  {/if}
  {#if points > 0 || better}
    <ul data-testid="fishing-trip-meanwhile">
      {#if points > 0}
        <li>
          <span>{points} attribute {points === 1 ? 'point waits' : 'points wait'}. Vigour makes food last longer.</span>
          <button class="btn-sm" data-testid="fishing-trip-points" onclick={() => requestScreen('character')}>Place</button>
        </li>
      {/if}
      {#if better}
        <li>
          <span>{prettifyBaseId(better.BaseItemId)} in your chest beats what this character wears.</span>
          <button
            class="btn-sm"
            data-testid="fishing-trip-wear"
            disabled={$commandInFlight.has(`wear:${better.Id}`)}
            onclick={() => commandInFlight.run(`wear:${better.Id}`, () => wearOn(better.Id, worker.id))}
          >Wear</button>
        </li>
      {/if}
    </ul>
  {/if}
</div>

<style>
  .trip {
    display: grid;
    margin-block: 0.4rem;
    gap: 0.45rem;
    justify-items: start;
    padding: 0.65rem 0.8rem;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-left: 3px solid var(--info);
    border-radius: 6px;
  }

  h3,
  p,
  ul {
    margin: 0;
  }

  h3 {
    font-size: var(--fs-md, 1rem);
  }

  p,
  li span {
    overflow-wrap: anywhere;
  }

  ul {
    display: grid;
    gap: 0.4rem;
    width: 100%;
    padding: 0.5rem 0 0;
    border-top: 1px solid var(--border);
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    font-size: var(--fs-sm);
  }

  li button {
    flex-shrink: 0;
  }
</style>
