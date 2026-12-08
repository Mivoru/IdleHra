<script lang="ts">
  // Modul: THE SEASONAL EVENT'S PURSE AND DOOR (owner, 2026-10-09). The
  // currency balance, shown in the header wallet while an event runs, and the
  // only way into the event screen - a menu entry that comes and goes with a
  // calendar would be a second copy of that calendar. Everything shown comes
  // off the wire: SeasonalEventId says whether there is an event at all,
  // EventCurrency the balance.
  import { playerState } from '../stores/game';
  import { spriteUrl } from './spriteUrl';
  import { formatExact, formatNumber } from './format';
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchSeasonalEvent, seasonalEventKeys } from '../net/seasonalEvent';

  interface Props {
    onOpen: () => void;
    active?: boolean;
    /**
     * Owner, 2026-10-10: a bare count did not say it was a door. With a label
     * the chip reads "Event shop" beside the count - always in the phone's
     * More sheet (`sheet`), and in the header wherever the header has room.
     */
    labelled?: boolean;
    sheet?: boolean;
  }

  const { onOpen, active = false, labelled = false, sheet = false }: Props = $props();

  // The currency's picture and name are the server's (GET /api/v1/event, the
  // same cached query the event screen and the intro read). It used to be a
  // per-id table here - a client copy of SeasonalEventRegistry.
  const eventId = $derived(Number($playerState?.SeasonalEventId ?? 0));
  const event = createQuery(() => ({
    queryKey: seasonalEventKeys.all,
    queryFn: fetchSeasonalEvent,
    enabled: eventId > 0,
  }));
  const currency = $derived(
    // A failed fetch hides the chip rather than showing a nameless one.
    eventId > 0 && !event.isError && event.data && event.data.Id === eventId
      ? { art: event.data.CurrencyArt, name: event.data.CurrencyName }
      : null,
  );
  const balance = $derived(Number($playerState?.EventCurrency ?? 0));
  const today = $derived(Number($playerState?.EventCurrencyEarnedToday ?? 0));
  const label = $derived(
    currency ? `${currency.name}: ${formatExact(balance)} (${formatExact(today)} earned today). Open the event shop.` : '',
  );
</script>

{#if currency}
  <button
    type="button"
    class="event-chip"
    class:active
    class:sheet
    data-testid="event-chip"
    data-exact={balance}
    aria-label={label}
    title={label}
    onclick={onOpen}
  >
    <!-- Yule's tree (D8, owner 2026-12-08): part of the chip, so it is the same
         door to the event; shown only under data-event='yule' (app.css). -->
    <svg class="yule-tree" viewBox="0 0 20 24" width="16" height="19" aria-hidden="true">
      <polygon points="10,1 18,19 2,19" fill="#1f6b3a" />
      <polygon points="10,5 15.5,15 4.5,15" fill="#2a8a4a" />
      <rect x="8.5" y="19" width="3" height="4" fill="#6b4423" />
      <circle class="bulb" cx="10" cy="8" r="1.3" fill="#ffd36b" />
      <circle class="bulb" cx="7" cy="13" r="1.3" fill="#ff6b6b" />
      <circle class="bulb" cx="13" cy="12" r="1.3" fill="#7dd3fc" />
      <circle class="bulb" cx="6" cy="17" r="1.3" fill="#9be27a" />
      <circle class="bulb" cx="14" cy="17" r="1.3" fill="#ffd36b" />
      <polygon points="10,0 11,2 10,1.6 9,2" fill="#ffe08a" />
    </svg>
    {#if labelled}<span class="label">Event shop</span>{/if}
    <img src={spriteUrl(currency.art)} alt="" decoding="async" />
    <span class="amount">{formatNumber(balance)}</span>
  </button>
{/if}

<style>
  .yule-tree {
    display: none;
    flex-shrink: 0;
  }

  .event-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    padding: 0.1rem 0.55rem 0.1rem 0.3rem;
    border-radius: 999px;
    border: 1px solid var(--event-accent, var(--border));
    background: var(--event-chip-bg, transparent);
    color: var(--event-accent, var(--text));
    font: inherit;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    cursor: pointer;
    flex-shrink: 0;
  }

  .event-chip:hover,
  .event-chip.active {
    background: var(--event-chip-bg-hover, var(--bg-raised));
  }

  .label {
    font-weight: 600;
    padding-right: 0.35em;
    margin-right: 0.1em;
    border-right: 1px solid var(--event-accent, var(--border));
  }

  .sheet {
    width: 100%;
    justify-content: center;
    padding: 0.45rem 0.8rem;
  }

  /* The phone's header row has no room for the word; the More sheet's chip
     carries it there. */
  @media (max-width: 40rem) {
    .event-chip:not(.sheet) .label {
      display: none;
    }
  }

  img {
    width: 1.35em;
    height: 1.35em;
    object-fit: contain;
    flex: none;
  }
</style>
