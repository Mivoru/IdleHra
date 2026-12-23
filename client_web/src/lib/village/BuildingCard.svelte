<script lang="ts">
  import Stopwatch from '../ui/Stopwatch.svelte';
  import { formatNumber } from '../ui/format';
  import MaterialCosts from '../ui/MaterialCosts.svelte';
  import type { CardData } from './buildingLinks';

  /**
   * Modul: THE BUILDING CARD (2026-12-08). A tap on a building in the map
   * opens this: what it is, what it is doing, what the next level costs, and
   * the two things a player came to do - raise it, or go to the system it
   * runs. Every figure is handed in by Village.svelte from the same rows the
   * building list draws (one source for the state, the price and the refusal
   * reasons); this component only lays them out and reports presses.
   */
  interface Props {
    card: CardData;
    /** 'anchored' beside the building on a wide screen, 'sheet' docked at the bottom of a phone. */
    mode: 'anchored' | 'sheet';
    style?: string;
    onUpgrade: () => void;
    onQueue: () => void;
    onUnqueue: () => void;
    onOpen: () => void;
    onClose: () => void;
  }
  let { card, mode, style = '', onUpgrade, onQueue, onUnqueue, onOpen, onClose }: Props = $props();

  const free = $derived(card.builders.total - card.builders.busy);
  const status = $derived.by(() => {
    if (card.run) return `Upgrading to ${card.level + 1}`;
    if (card.queuedAt > 0) return card.missing ? `Queued #${card.queuedAt} - waits for materials` : `Queued #${card.queuedAt}`;
    if (card.state === 'capped') return card.cappedLabel;
    if (card.level === 0) return 'Not built yet';
    if (card.state === 'ready') return free > 0 ? 'Ready to upgrade' : 'Ready - every builder is busy';
    if (card.state === 'short') return 'Short of materials';
    return 'Standing';
  });
  /** Upgrade now, plan it in the queue, or neither. */
  const action = $derived.by((): 'upgrade' | 'queue' | 'unqueue' | null => {
    if (card.run || card.state === 'capped') return null;
    if (card.queuedAt > 0) return 'unqueue';
    // Short of materials with a builder free is queueable too (the list row
    // offers the same): it starts by itself once the price is in.
    if (card.queueOn && (free === 0 || card.state === 'short')) return 'queue';
    return 'upgrade';
  });
  const upgradeDisabledReason = $derived(
    free === 0 ? (card.builders.total > 1 ? 'Every builder is busy.' : 'Another upgrade is already in progress.') : card.missing,
  );

  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') onClose();
  }
</script>

<svelte:window onkeydown={onKey} />

<!-- Modul: a section, not role="dialog": the card is not modal - the map and
     the page stay usable under it - and dialogs belong to Modal.svelte
     (tests/modal.test.ts). -->
<section
  class="card {mode}"
  {style}
  aria-label="{card.name}, level {card.level}"
  data-testid="building-card"
  data-building-id={card.id}
>
  <header>
    <div class="title">
      <strong>{card.name}</strong>
      <span class="lvl" data-testid="building-card-level">{card.ceiling === 0 ? 'Locked' : `Lv ${card.level} / ${card.ceiling}`}</span>
    </div>
    <button type="button" class="close" aria-label="Close" onclick={onClose}>&times;</button>
  </header>

  <p class="status" class:busy={card.run} data-testid="building-card-status">
    {#if card.run}<Stopwatch size={12} />{/if}
    {status}
    <span class="builders dim"
      >&middot; {free} of {card.builders.total} {card.builders.total === 1 ? 'builder' : 'builders'} free</span
    >
  </p>
  {#if card.run}
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(card.run.progress * 100)}>
      <div class="fill" style="width: {card.run.progress * 100}%"></div>
    </div>
    <p class="dim tiny">{card.run.left === 'finishing...' ? 'Finishing...' : `${card.run.left} left`}</p>
  {/if}

  <p class="what dim">{card.what}</p>

  {#if !card.run && card.blocked === null}
    <div class="cost">
      <span class="dim tiny">Next level</span>
      {#if card.lines}
        <!-- Keyed by building, so a source opened for one does not stay open on the next. -->
        {#key card.id}
          <MaterialCosts lines={card.lines}>
            {#snippet line(l)}
              <span class:short={l.held < l.need}
                >{formatNumber(Math.min(l.held, l.need))}/{formatNumber(l.need)} <span data-name>{l.name}</span></span
              >
            {/snippet}
          </MaterialCosts>
        {/key}
      {:else}
        <span class="dim">...</span>
      {/if}
    </div>
  {/if}

  <div class="actions">
    {#if action === 'upgrade'}
      <button
        type="button"
        class:primary={!upgradeDisabledReason}
        disabled={Boolean(upgradeDisabledReason) || card.state !== 'ready'}
        onclick={onUpgrade}
        data-testid="building-card-upgrade">Upgrade</button
      >
    {:else if action === 'queue'}
      <button type="button" disabled={card.queueFull} onclick={onQueue} data-testid="building-card-queue"
        >{card.queueFull ? 'Queue full' : 'Queue'}</button
      >
    {:else if action === 'unqueue'}
      <button type="button" onclick={onUnqueue} data-testid="building-card-unqueue">Remove from queue</button>
    {/if}
    {#if card.link}
      <button
        type="button"
        class="open"
        disabled={card.linkLocked !== null}
        title={card.linkLocked ?? undefined}
        onclick={onOpen}
        data-testid="building-card-open">{card.link.label}</button
      >
    {/if}
  </div>
  {#if action === 'upgrade' && upgradeDisabledReason && card.state !== 'loading'}
    <p class="reason tiny">{upgradeDisabledReason}</p>
  {/if}
  {#if card.link && card.linkLocked}
    <p class="reason tiny">{card.link.label}: {card.linkLocked}</p>
  {/if}
</section>

<style>
  .card {
    background: linear-gradient(180deg, var(--bg-raised), var(--bg-panel));
    border: 1px solid var(--accent);
    border-radius: 10px;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
    color: var(--text);
    padding: 0.6rem 0.75rem 0.7rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    z-index: 5;
  }
  .card.anchored {
    position: fixed;
    z-index: 30;
    width: 16.5rem;
  }
  /* Modul: a phone gets a sheet over the bottom of the screen, above the tab
     bar and anything else floating there (--floating-bottom), never under it. */
  .card.sheet {
    position: fixed;
    left: 0.5rem;
    right: 0.5rem;
    bottom: calc(0.5rem + var(--sa-bottom, 0px) + var(--tabbar-h, 0px) + var(--floating-bottom, 0px));
    max-height: 60vh;
    overflow-y: auto;
    z-index: 40;
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .title {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .title strong {
    font-family: var(--font-display, inherit);
    font-size: 1.08rem;
    color: var(--gold, var(--accent));
  }
  .lvl {
    font-size: 0.8rem;
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 0 0.45rem;
  }
  .close {
    min-width: 2.75rem;
    min-height: 2.75rem;
    margin: -0.5rem -0.6rem 0 0;
    background: none;
    border: none;
    box-shadow: none;
    color: var(--text-dim);
    font-size: 1.4rem;
    line-height: 1;
    cursor: pointer;
  }
  .status {
    margin: 0;
    font-size: 0.9rem;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex-wrap: wrap;
  }
  .status.busy {
    color: var(--gold, var(--accent));
  }
  .builders {
    font-size: 0.8rem;
  }
  .progress {
    height: 7px;
    border-radius: 4px;
    background: rgba(0, 0, 0, 0.45);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--gold, var(--accent));
  }
  .what {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.3;
  }
  .cost {
    font-size: 0.82rem;
  }
  .cost .short {
    color: var(--warn);
  }
  .actions {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
    margin-top: 0.15rem;
  }
  .actions button {
    flex: 1 1 auto;
    min-height: 2.75rem;
  }
  .reason {
    margin: 0;
    color: var(--warn);
  }
  .tiny {
    font-size: 0.78rem;
  }
  .dim {
    color: var(--text-dim);
  }
</style>
