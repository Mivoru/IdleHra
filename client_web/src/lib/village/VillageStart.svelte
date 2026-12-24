<script lang="ts">
  // Modul: THE FIRST BUILDING OF AN EMPTY VILLAGE (2026-12-24), and since
  // 2026-12-25 the Warehouse after it. One card above the map, gone the moment
  // the building it names is started. The first one carries the quest line's own guide target, so "Show me" on "Upgrade a village building"
  // has somewhere to point while nothing can be paid for yet. Words in
  // villageStart.ts, the choice and every figure in the server's VillageStart.
  import { createQuery } from '@tanstack/svelte-query';
  import { BUILDINGS, formatDuration } from '../net/commands';
  import { fetchVillageStart, queryKeys } from '../net/rest';
  import { goToNode, type CostLine } from '../ui/materialSources';
  import { startWords } from './villageStart';

  interface Props {
    /** The picked character, 1-based. */
    slot: number;
    /** The price of a building with what is held of it; null until the quote is in. */
    costsFor: (buildingId: number) => CostLine[] | null;
    /** Seconds the first level takes to build. */
    secondsFor: (buildingId: number) => number;
    queued: (buildingId: number) => boolean;
    /** The buildings that stand or are being built; an answer from before the last one started is old. */
    started: number[];
    /** False while every builder is at work. */
    builderFree: boolean;
    onUpgrade: (buildingId: number) => void;
  }
  const { slot, costsFor, secondsFor, queued, started, builderFree, onUpgrade }: Props = $props();

  const advice = createQuery(() => ({
    queryKey: [...queryKeys.villageStart(slot - 1), started.join('-')] as const,
    queryFn: () => fetchVillageStart(slot - 1),
    // With the quote's own beat: gathering brings both down.
    refetchInterval: 20_000,
    staleTime: 0,
  }));

  const building = $derived(BUILDINGS.find((b) => b.id === advice.data?.BuildingId && !started.includes(b.id)) ?? null);
  const costs = $derived(building ? costsFor(building.id) : null);
  const words = $derived(advice.data && !advice.isError && building && costs ? startWords(advice.data, building, costs) : null);
  const isFirst = $derived(advice.data?.Item != null);
  const firstNode = $derived(words?.needs.find((n) => n.node > 0)?.id ?? '');
</script>

{#if building && words}
  <section class="start" data-testid="village-start" data-building-id={building.id} data-state={words.needs.length > 0 ? 'short' : 'ready'}>
    <h3>{words.title}</h3>
    <p>{words.why}</p>
    {#if words.needs.length > 0}
      <ul>
        {#each words.needs as need (need.id)}
          <li data-testid="village-start-need" data-item={need.id}>
            <span>{need.text}{#if need.time}<span class="dim">, {need.time}</span>{/if}</span>
            {#if need.node > 0}
              <button
                type="button"
                class="btn-sm"
                class:primary={need.id === firstNode}
                data-guide={isFirst && need.id === firstNode ? 'village-upgrade' : undefined}
                data-node-id={need.node}
                onclick={() => goToNode(need.node)}>Where to gather</button
              >
            {/if}
          </li>
        {/each}
      </ul>
      {#if words.note}<p class="dim small">{words.note}</p>{/if}
      {#if queued(building.id)}<p class="dim small">It is queued: it starts by itself once you have these.</p>{/if}
    {:else if !builderFree}
      <p class="dim small">You have everything it needs. {queued(building.id) ? 'It is queued and starts' : 'You can start it'} when a builder is free.</p>
    {:else}
      <button type="button" class="primary" data-guide={isFirst ? 'village-upgrade' : undefined} data-testid="village-start-build" onclick={() => onUpgrade(building.id)}
        >Build the {building.name}</button
      >
      <p class="dim small">You have everything it needs. It takes {formatDuration(secondsFor(building.id))}.</p>
    {/if}
  </section>
{/if}

<style>
  .start {
    display: grid;
    gap: 0.45rem;
    justify-items: start;
    margin: 0 0 0.6rem;
    padding: 0.65rem 0.8rem;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-left: 3px solid var(--accent);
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
  li > span {
    overflow-wrap: anywhere;
  }

  ul {
    display: grid;
    gap: 0.4rem;
    width: 100%;
    padding: 0;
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
