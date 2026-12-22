<script lang="ts">
  import { formatGold, formatExact } from '../ui/format';
  import { requestScreen } from '../stores/navigation';
  import type { DecorationKindView, VillageDecorationsView } from '../net/rest';

  /**
   * Modul: THE DECORATION SHOP AND STORE (2026-12-08). Under the map while
   * decorating: everything the shop sells with its price, its Town Hall lock
   * and how many the player owns against the limit, and what is in storage
   * ready to place. Every figure is the server's (VillageDecorations); the
   * Buy button only refuses early what the server would refuse anyway.
   */
  interface Props {
    view: VillageDecorationsView;
    /** Live gold, as the header shows it. */
    gold: number;
    busy: boolean;
    onBuy: (kind: string) => void;
    onPlace: (pieceId: number) => void;
    onClaim: (kind: string) => void;
    /** A path kind chosen: the map's path tool is armed for swiping. */
    onDrawPath: (kind: string) => void;
    /** The path kind the tool lays now, if any. */
    activePath: string | null;
  }
  let { view, gold, busy, onBuy, onPlace, onClaim, onDrawPath, activePath }: Props = $props();

  // Modul: EVENT DECORATIONS (package 4). The server lists one only while its
  // event's shop is open or once it is earned or owned, so an owned piece never
  // vanishes when the event ends. They are never sold for gold: a milestone
  // piece is claimed here, a shop piece is bought in the event's own shop.
  const goldKinds = $derived(view.Catalog.filter((k) => k.Event === null));
  const eventKinds = $derived(view.Catalog.filter((k) => k.Event !== null));
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
  function eventNote(kind: DecorationKindView): string {
    const e = kind.Event!;
    if (kind.Owned > 0) return 'Yours to keep';
    if (e.Source === 2) return e.Earned ? 'Earned - claim it' : `Beat the ${e.EventName} boss, tier ${ROMAN[e.MilestoneTier] ?? e.MilestoneTier}`;
    return `${formatExact(e.Price)} in the ${e.EventName} shop`;
  }

  // Modul: PATHS ARE SWIPED, NOT PLACED (task 139, owner). A path kind used
  // to be bought tile by tile here and placed one at a time from storage.
  // Its button now arms the path tool - the swipe buys what storage lacks -
  // and stored path tiles are not listed, since a swipe uses them first.
  const stored = $derived(
    view.Catalog.filter((kind) => !kind.Path).map((kind) => ({
      kind,
      pieces: view.Pieces.filter((p) => p.Kind === kind.Id && p.X === null),
    })).filter((s) => s.pieces.length > 0),
  );

  function refusal(kind: VillageDecorationsView['Catalog'][number]): string | null {
    if (view.TownHall < kind.TownHall) return `Town Hall ${kind.TownHall}`;
    if (kind.Owned >= kind.Limit) return 'Limit reached';
    if (gold < kind.Gold) return 'Not enough gold';
    return null;
  }
</script>

<section class="decor" data-testid="decor-panel">
  {#if stored.length > 0}
    <h3>In storage</h3>
    <ul class="stored">
      {#each stored as s (s.kind.Id)}
        <li>
          <span
            >{s.kind.Name} <span class="dim">&times;{s.pieces.length}</span>{#if s.kind.Event}
              <span class="event-badge">{s.kind.Event.EventName}</span>{/if}</span
          >
          <button type="button" disabled={busy} onclick={() => onPlace(s.pieces[0].Id)} data-testid="decor-place" data-kind={s.kind.Id}>Place</button>
        </li>
      {/each}
    </ul>
  {/if}

  {#if eventKinds.length > 0}
    <h3>Event decorations</h3>
    <p class="dim tiny">Earned or bought during a seasonal event, never with gold. One of each, yours for good.</p>
    <ul class="shop">
      {#each eventKinds as kind (kind.Id)}
        {@const e = kind.Event!}
        <li class="event" data-kind={kind.Id} data-testid="decor-event">
          <div class="info">
            <strong>{kind.Name} <span class="event-badge">{e.EventName}</span></strong>
            <span class="dim tiny">{kind.Size}&times;{kind.Size} &middot; {eventNote(kind)}</span>
          </div>
          {#if kind.Owned === 0 && e.Source === 2 && e.Earned}
            <button type="button" class="primary" disabled={busy} onclick={() => onClaim(kind.Id)} data-testid="decor-claim" data-kind={kind.Id}>Claim</button>
          {:else if kind.Owned === 0 && e.Source === 1 && e.Open}
            <button type="button" onclick={() => requestScreen('event')} data-testid="decor-event-shop">Event shop</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  <h3>Shop</h3>
  <p class="dim tiny">Purely for looks: decorations give no bonus. They stay through a rebirth.</p>
  <ul class="shop">
    {#each goldKinds as kind (kind.Id)}
      {@const why = refusal(kind)}
      <li class:locked={view.TownHall < kind.TownHall} data-kind={kind.Id}>
        <div class="info">
          <strong>{kind.Name}</strong>
          <span class="dim tiny">
            {#if kind.Path}path &middot; {formatGold(kind.Gold)} a tile{:else}{kind.Size}&times;{kind.Size} &middot; {kind.Owned}/{kind.Limit}{/if}
          </span>
        </div>
        {#if kind.Path}
          <button
            type="button"
            class:primary={activePath === kind.Id}
            disabled={busy || view.TownHall < kind.TownHall}
            title={`Swipe on the map to lay it - ${formatGold(kind.Gold)} a tile beyond what is stored`}
            onclick={() => onDrawPath(kind.Id)}
            data-testid="decor-draw-path"
            data-kind={kind.Id}
          >
            {view.TownHall < kind.TownHall ? `Town Hall ${kind.TownHall}` : activePath === kind.Id ? 'Drawing' : 'Draw'}
          </button>
        {:else}
          <button
            type="button"
            disabled={busy || why !== null}
            title={why ?? `Buy one for ${formatGold(kind.Gold)}`}
            onclick={() => onBuy(kind.Id)}
            data-testid="decor-buy"
            data-kind={kind.Id}
          >
            {view.TownHall < kind.TownHall ? `Town Hall ${kind.TownHall}` : formatGold(kind.Gold)}
          </button>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .decor {
    margin-top: 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  h3 {
    margin: 0.3rem 0 0;
    font-size: 0.95rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
    gap: 0.35rem;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    padding: 0.3rem 0.45rem;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg-sunken);
  }
  li.locked {
    opacity: 0.6;
  }
  li.event {
    border-color: color-mix(in srgb, var(--accent, #d4a64a) 55%, var(--line));
    background: color-mix(in srgb, var(--accent, #d4a64a) 8%, var(--bg-sunken));
  }
  .event-badge {
    display: inline-block;
    margin-left: 0.25rem;
    padding: 0 0.35rem;
    border-radius: 999px;
    font-size: var(--fs-xs);
    font-weight: 600;
    vertical-align: middle;
    color: var(--bg, #1b130c);
    background: var(--accent, #d4a64a);
  }
  .info {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  button {
    min-height: 2.75rem;
    min-width: 5.5rem;
  }
  .dim {
    color: var(--text-dim);
  }
  .tiny {
    font-size: 0.78rem;
  }
</style>
