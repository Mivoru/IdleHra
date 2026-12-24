<script lang="ts">
  // Modul: WHAT A MATERIAL IS FOR, and the way there (2026-12-23). See
  // materialUses.ts. Mounted only while it is open, so its four price lists
  // are asked for when a player wants them and not on every visit.
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchRecipes, fetchVillageQuote, fetchWorkshop, queryKeys } from '../net/rest';
  import { fetchGreatWorks, greatWorksKeys } from '../net/greatWorks';
  import { prettifyBaseId } from '../net/content';
  import { requestScreen } from '../stores/navigation';
  import { formatNumber } from './format';
  import ItemSources from './ItemSources.svelte';
  import { materialUses } from './materialUses';

  interface Props {
    baseId: string;
    /** Also say where it is gathered - not needed on the Gathering row itself. */
    sources?: boolean;
    title?: boolean;
  }

  const { baseId, sources = false, title = false }: Props = $props();

  const recipes = createQuery(() => ({ queryKey: queryKeys.recipes, queryFn: fetchRecipes }));
  // Under the Village's own key, so whatever refreshes that one refreshes this.
  const quote = createQuery(() => ({ queryKey: [...queryKeys.villageQuote, 'uses'] as const, queryFn: fetchVillageQuote, staleTime: 10_000 }));
  const workshop = createQuery(() => ({ queryKey: queryKeys.workshop, queryFn: fetchWorkshop }));
  const works = createQuery(() => ({ queryKey: greatWorksKeys.all, queryFn: fetchGreatWorks }));

  const lists = [recipes, quote, workshop, works];
  const loading = $derived(lists.some((q) => q.isPending));
  const failed = $derived(lists.some((q) => q.isError && !q.data));
  const uses = $derived(
    materialUses(baseId, {
      recipes: recipes.data?.Recipes ?? [],
      playerLevel: recipes.data?.PlayerLevel ?? 0,
      buildings: quote.data?.Buildings ?? [],
      workshop: workshop.data ?? { WorkshopLevel: 0, Regions: [] },
      works: works.data?.Works ?? [],
    }),
  );
</script>

<div class="uses" data-testid="material-uses" data-material={baseId} aria-busy={loading}>
  {#if title}<strong>{prettifyBaseId(baseId)}</strong>{/if}
  {#if sources}<ItemSources registry={null} {baseId} />{/if}
  {#if uses.length > 0}
    <ul>
      {#each uses as use (use.key)}
        <li class:locked={use.locked !== ''}>
          <button type="button" class="link" data-use={use.key} onclick={() => requestScreen(use.screen)}>{use.what}</button>
          <span class="need">
            {formatNumber(use.need)}{use.each ? ' each' : ''}
            {#if use.locked}<span class="dim">· {use.locked}</span>
            {:else if use.held >= use.need}<span class="have">· you have enough</span>
            {:else}<span class="short">· {formatNumber(use.need - use.held)} short</span>{/if}
          </span>
        </li>
      {/each}
    </ul>
  {:else if loading}
    <p class="dim">Looking up what asks for it…</p>
  {:else if !failed}
    <p class="dim" data-testid="material-no-use">No recipe, building, commission or Great Work asks for it.</p>
  {/if}
  {#if failed}<p class="dim">Some prices could not be loaded, so this may not be everything.</p>{/if}
</div>

<style>
  .uses {
    padding: 0.35rem 0.6rem;
    border-left: 2px solid var(--accent);
    background: var(--bg-sunken);
    color: var(--text);
    font-size: var(--fs-note);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    column-gap: 0.8rem;
  }

  p {
    margin: 0.2rem 0;
  }

  .link {
    min-height: 1.7rem;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    color: var(--accent);
    font: inherit;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 0.15em;
    overflow-wrap: anywhere;
  }

  .locked .link {
    color: var(--text-dim);
  }

  .need {
    font-variant-numeric: tabular-nums;
  }

  .have {
    color: var(--good);
  }

  .short {
    color: var(--warn);
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .link {
      min-height: 44px;
    }
  }
</style>
