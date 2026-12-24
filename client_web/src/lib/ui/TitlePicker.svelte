<script lang="ts">
  // The worn title and the way to change it (owner, 2026-12-22: "the Delve is
  // the wrong place, and on a phone the list is a long scroll"). The Wardrobe
  // shows ONE row - the title as others see it, and a button. Everything else
  // lives in a sheet: the titles you hold, and the rare looks still to earn.
  //
  // Modul: BUTTONS, NOT A <select>. A native select whose options change while
  // it is open is broken on Android's WebView (the Breeding pickers,
  // 2026-09-13). The names, colours and looks are the server's; this file keeps
  // no list of titles.
  import { onMount } from 'svelte';
  import { fetchTitles, setActiveTitle, type TitlesResponse } from '../net/rest';
  import { newTitles } from '../stores/titleNews';
  import { foldLadders } from './titleLadders';
  import Modal from './Modal.svelte';
  import Tabs from './Tabs.svelte';
  import TitleChip from './TitleChip.svelte';
  import WeaponMastery from './WeaponMastery.svelte';

  interface Props {
    /** Called after the server accepted a change. */
    onchange?: () => void;
  }

  let { onchange }: Props = $props();

  let titles = $state<TitlesResponse | null>(null);
  let failed = $state(false);
  let busy = $state(false);
  let notice = $state('');
  let open = $state(false);
  let tab = $state('mine');
  let allRanks = $state(false);

  async function load(): Promise<void> {
    failed = false;
    try {
      titles = await fetchTitles();
      newTitles.set(0);
    } catch {
      failed = true;
    }
  }
  onMount(() => void load());

  const owned = $derived(titles?.Titles ?? []);
  const active = $derived(owned.find((t) => t.Slug === titles?.Active?.Slug) ?? null);
  const goals = $derived(titles?.Showcase ?? []);
  // Ten ranks of one boss's ladder are one title to a reader: the highest.
  const folded = $derived(foldLadders(owned, active?.Slug ?? null));
  const shown = $derived(allRanks ? owned : folded);
  const hidden = $derived(owned.length - folded.length);

  async function wear(slug: string | null): Promise<void> {
    if (busy) return;
    busy = true;
    notice = '';
    try {
      const answer = await setActiveTitle(slug);
      if (!answer) {
        notice = 'The server did not answer. Try again.';
        return;
      }
      titles = answer;
      if (answer.Result === 'Ok') onchange?.();
      else notice = answer.Result === 'NotEarned' ? 'That title has not been earned yet.' : 'That title does not exist.';
    } catch (err) {
      notice = err instanceof Error ? err.message : 'the request failed';
    } finally {
      busy = false;
    }
  }
</script>

<section class="panel titles" data-testid="wardrobe-titles">
  <div class="row">
    <div class="now">
      <h2>Title</h2>
      <p class="preview" data-testid="title-worn">
        {#if active}
          <TitleChip name={active.Name} color={active.Color || null} effect={active.Effect || null} />
        {:else if failed}
          <span class="dim small">Your titles could not be loaded.</span>
        {:else if titles}
          <span class="dim small">{owned.length > 0 ? 'None worn' : 'None earned yet'}</span>
        {:else}
          <span class="dim small">Loading…</span>
        {/if}
      </p>
    </div>
    {#if failed}
      <button class="secondary" onclick={() => void load()}>Retry</button>
    {:else}
      <button class="secondary" disabled={!titles} aria-haspopup="dialog" onclick={() => (open = true)} data-testid="title-picker-open">
        {owned.length > 0 ? `Change · ${owned.length}` : 'See titles'}
      </button>
    {/if}
  </div>
</section>

{#if titles?.Mastery}<WeaponMastery mastery={titles.Mastery} />{/if}

{#if open && titles}
  <Modal labelledby="title-picker-heading" onClose={() => (open = false)} variant="sheet" width="32rem" testid="title-picker">
    {#snippet header()}
      <div class="sheet-head">
        <h2 id="title-picker-heading">Titles</h2>
        <button class="secondary" onclick={() => (open = false)} data-testid="title-picker-close">Done</button>
      </div>
      <Tabs
        bind:value={tab}
        label="Titles"
        variant="underline"
        tabs={[
          { value: 'mine', label: `Yours (${owned.length})` },
          { value: 'goals', label: 'Still to earn' },
        ]}
      />
    {/snippet}

    {#if notice}<p class="notice" role="status">{notice}</p>{/if}

    {#if tab === 'mine'}
      {#if owned.length === 0}
        <p class="dim">No titles yet. Bosses, dungeons, the Deep, expeditions, rebirths and kills with one weapon type each pay in them.</p>
      {:else}
        <p class="dim small">Others see it beside your name in chat, on the boards and in your profile.</p>
        <div class="picker" role="group" aria-label="Wear a title">
          <button class="pick" class:worn={!active} aria-pressed={!active} disabled={busy} onclick={() => wear(null)}>No title</button>
          {#each shown as t (t.Slug)}
            <button class="pick" class:worn={active?.Slug === t.Slug} aria-pressed={active?.Slug === t.Slug} disabled={busy} onclick={() => wear(t.Slug)}>
              <!-- The chip as others will see it, effect and all. -->
              <TitleChip name={t.Name} color={t.Color || null} effect={t.Effect || null} />
            </button>
          {/each}
        </div>
        {#if hidden > 0}
          <button class="secondary" aria-expanded={allRanks} onclick={() => (allRanks = !allRanks)} data-testid="title-all-ranks">
            {allRanks ? 'Hide lower ranks' : `Show ${hidden} lower ${hidden === 1 ? 'rank' : 'ranks'}`}
          </button>
        {/if}
      {/if}
    {:else if goals.length === 0}
      <p class="dim">You hold a title of every rare look.</p>
    {:else}
      <!-- Modul: THE RARE LOOKS, BEFORE THEY ARE YOURS (2026-12-01). One
           unearned title of each animated look, with how it is earned - the
           server picks them (TitleRegistry.Showcase). -->
      <ul class="showcase" data-testid="title-showcase">
        {#each goals as t (t.Slug)}
          <li>
            <TitleChip name={t.Name} color={t.Color || null} effect={t.Effect || null} />
            <span class="dim small">{t.How}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </Modal>
{/if}

<style>
  .row,
  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .row > button {
    flex: none;
    min-height: 44px;
  }

  .now {
    min-width: 0;
  }

  h2 {
    margin: 0;
  }

  .preview {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem 0.1rem;
    margin: 0.3rem 0 0;
  }

  .picker {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .pick {
    min-height: 44px;
    padding: 0.2rem 0.6rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: transparent;
    box-shadow: none;
    color: var(--text);
  }

  /* The chip's own left margin is for sitting after a name; here it leads. */
  .preview :global(.title-chip),
  .pick :global(.title-chip),
  .showcase :global(.title-chip) {
    margin-left: 0;
  }

  .pick.worn {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .showcase {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.6rem;
  }

  .showcase li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem 0.6rem;
  }

  .notice {
    margin: 0;
    color: var(--warn);
  }
</style>
