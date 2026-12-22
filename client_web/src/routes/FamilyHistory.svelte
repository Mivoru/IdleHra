<script lang="ts">
  // Modul: F4, THE FAMILY HISTORY TAB (the family chronicle; the tab is not
  // called Chronicle because the daily pass already is) (docs/design/F4_BLOODLINE_SCREEN_DESIGN_2026_12.md).
  // The family's story as the server recorded it, newest life first: births,
  // departures from the Hall, handovers and household changes. Above it, the
  // family in numbers. Read only - nothing on this screen changes the game.
  // The tree and the members live on the Family tab, the Head and the heir on
  // Household; this tab does not repeat either.
  import { createQuery } from '@tanstack/svelte-query';
  import {
    fetchFamilyChronicle,
    fetchFamilySummary,
    queryKeys,
    type FamilyChronicleFilter,
    type FamilyChronicleRow,
  } from '../lib/net/rest';
  import { birthDetail, chronicleLine, deedAttribution, groupByLife } from '../lib/ui/familyHistory';
  import { SIGNED_DEEDS_EXPLAINED } from '../lib/ui/household';
  import { raceName } from '../lib/ui/races';
  import { dateLocale, language } from '../lib/ui/i18n';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';

  const FILTERS: { key: FamilyChronicleFilter; label: string }[] = [
    { key: 'all', label: 'Everything' },
    { key: 'births', label: 'Births' },
    { key: 'departures', label: 'Departures' },
    { key: 'household', label: 'Heads and heirs' },
    { key: 'deeds', label: 'Signed deeds' },
  ];

  let filter = $state<FamilyChronicleFilter>('all');
  // Pages after the first, appended by "Show older"; cleared when the filter changes.
  let more = $state<FamilyChronicleRow[]>([]);
  let nextCursor = $state<string | undefined>(undefined);
  let loadingMore = $state(false);
  let moreFailed = $state(false);

  // Read fresh on every visit: a rebirth or a birth elsewhere adds rows.
  const first = createQuery(() => ({ queryKey: queryKeys.familyChronicle(filter, ''), queryFn: () => fetchFamilyChronicle(filter), staleTime: 0 }));
  const summary = createQuery(() => ({ queryKey: queryKeys.familySummary, queryFn: fetchFamilySummary, staleTime: 0 }));

  $effect(() => {
    // A new first page (a new filter, or a refetch) starts the list again.
    nextCursor = first.data?.NextCursor;
    more = [];
    moreFailed = false;
  });

  const page = $derived(first.data ?? null);
  const rows = $derived(page ? [...page.Rows, ...more] : []);
  const groups = $derived(page ? groupByLife(rows, page.Life) : []);

  async function showOlder() {
    if (!nextCursor || loadingMore) return;
    loadingMore = true;
    moreFailed = false;
    try {
      const next = await fetchFamilyChronicle(filter, nextCursor);
      more = [...more, ...next.Rows];
      nextCursor = next.NextCursor;
    } catch (err) {
      moreFailed = true;
      console.debug('chronicle page failed', err);
    } finally {
      loadingMore = false;
    }
  }

  function when(row: FamilyChronicleRow): string {
    if (!row.At) return '';
    return new Date(row.At * 1000).toLocaleDateString(dateLocale($language), { day: 'numeric', month: 'short', year: 'numeric' });
  }
</script>

<div class="wrap" data-testid="family-history">
  <ScreenBanner art="banner_history" line="Thread by thread, the family is remembered." />
  <section class="panel">
    <header>
      <h2>Family history</h2>
      <p class="dim small">
        Everything the family has lived through, newest life first. Members who left the Hall keep their
        names here.
      </p>
      <p class="dim small" data-testid="family-history-deeds-explained">{SIGNED_DEEDS_EXPLAINED}</p>
    </header>

    {#if page}
      <dl class="numbers" data-testid="family-history-numbers">
        <!-- U1: page.Life is RebirthCount + 1 (FamilyChronicle.LifeOf). -->
        <div><dt>Current life</dt><dd>{page.Life}</dd></div>
        <div><dt>Rebirths completed</dt><dd>{page.Life - 1}</dd></div>
        <div><dt>Births</dt><dd>{page.Counts.Births}</dd></div>
        <div><dt>Left the Hall</dt><dd>{page.Counts.Departures}</dd></div>
        <div><dt>Heads and heirs named</dt><dd>{page.Counts.HouseholdChanges}</dd></div>
        <div><dt>Signed deeds</dt><dd>{page.Counts.Deeds}</dd></div>
        {#if summary.data}
          <div><dt>Generations</dt><dd>{summary.data.DeepestGeneration + 1}</dd></div>
          <div><dt>Newcomers from the Inn</dt><dd>{summary.data.Newcomers}</dd></div>
        {/if}
      </dl>
      {#if summary.data && summary.data.ByRace.length > 0}
        <p class="dim small races" data-testid="family-history-races">
          {summary.data.ByRace.map((r) => `${raceName(r.RaceId)} ${r.Count}`).join(' · ')}
        </p>
      {/if}
      {#if page.Counts.Backfilled > 0}
        <p class="dim tiny">
          {page.Counts.Backfilled} of these were written from what the family still held when the chronicle began, so
          they say less: no life, and nobody who had already left.
        </p>
      {/if}
    {/if}

    <div class="filters" role="group" aria-label="Show">
      {#each FILTERS as f (f.key)}
        <button
          type="button"
          class="chip"
          class:on={filter === f.key}
          aria-pressed={filter === f.key}
          data-testid={`family-history-filter-${f.key}`}
          onclick={() => (filter = f.key)}>{f.label}</button
        >
      {/each}
    </div>

    {#if first.isPending}
      <Skeleton rows={5} variant="row" />
    {:else if first.isError || !page}
      <p class="dim small">The chronicle could not be read. Try again in a moment.</p>
    {:else if rows.length === 0}
      <p class="dim small" data-testid="family-history-empty">Nothing of this kind is written yet.</p>
    {:else}
      {#each groups as group (group.life)}
        <section class="life">
          <h3>{group.heading}</h3>
          <ol data-testid="family-history-rows">
            {#each group.rows as row (row.Id)}
              <li data-kind={row.Kind}>
                <span class="line">{chronicleLine(row)}</span>
                {#if birthDetail(row) || deedAttribution(row) || when(row)}
                  <!-- U3: who is credited and who led, apart from the event itself. -->
                  <span class="dim tiny">{[birthDetail(row), deedAttribution(row), when(row)].filter(Boolean).join(' · ')}</span>
                {/if}
              </li>
            {/each}
          </ol>
        </section>
      {/each}
      {#if nextCursor}
        <button type="button" class="older" data-testid="family-history-older" disabled={loadingMore} onclick={showOlder}>
          {loadingMore ? 'Reading…' : 'Show older'}
        </button>
      {/if}
      {#if moreFailed}
        <p class="dim small">The older pages could not be read. Try again in a moment.</p>
      {/if}
    {/if}
  </section>
</div>

<style>
  .wrap {
    padding: 1rem;
    display: grid;
    gap: 1rem;
  }

  .panel {
    padding: 1rem 1rem 1.6rem;
    display: grid;
    gap: 0.9rem;
  }

  h2 {
    margin: 0 0 0.2rem;
    font-size: 1.05rem;
  }

  h3 {
    margin: 0 0 0.4rem;
    font-size: 0.9rem;
    color: var(--brass-lit);
  }

  header p {
    margin: 0;
    max-width: 60ch;
  }

  .numbers {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: 0.5rem;
    margin: 0;
  }

  .numbers > div {
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.5rem 0.6rem;
    display: grid;
    gap: 0.1rem;
  }

  dt {
    color: var(--text-dim);
    font-size: 0.8rem;
  }

  dd {
    margin: 0;
    font-size: 1.1rem;
    font-variant-numeric: tabular-nums;
  }

  .races {
    margin: 0;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .chip {
    min-height: 44px;
    padding: 0 0.8rem;
    border-radius: 999px;
  }

  .chip.on {
    border-color: var(--brass-lit);
    color: var(--brass-lit);
  }

  .life {
    display: grid;
    gap: 0.3rem;
  }

  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.45rem;
  }

  li {
    display: grid;
    gap: 0.1rem;
    padding-left: 0.6rem;
    border-left: 2px solid var(--border);
    font-size: 0.9rem;
  }

  li[data-kind='handover'],
  li[data-kind='head'],
  li[data-kind='greatwork'],
  li[data-kind='newblood'] {
    border-left-color: var(--brass-lit);
  }

  .older {
    justify-self: start;
    min-height: 44px;
  }
</style>
