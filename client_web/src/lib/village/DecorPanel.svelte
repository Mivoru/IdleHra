<script lang="ts">
  import { formatGold } from '../ui/format';
  import type { VillageDecorationsView } from '../net/rest';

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
  }
  let { view, gold, busy, onBuy, onPlace }: Props = $props();

  const stored = $derived(
    view.Catalog.map((kind) => ({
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
          <span>{s.kind.Name} <span class="dim">&times;{s.pieces.length}</span></span>
          <button type="button" disabled={busy} onclick={() => onPlace(s.pieces[0].Id)} data-testid="decor-place" data-kind={s.kind.Id}>Place</button>
        </li>
      {/each}
    </ul>
  {/if}

  <h3>Shop</h3>
  <p class="dim tiny">Purely for looks: decorations give no bonus. They stay through a rebirth.</p>
  <ul class="shop">
    {#each view.Catalog as kind (kind.Id)}
      {@const why = refusal(kind)}
      <li class:locked={view.TownHall < kind.TownHall} data-kind={kind.Id}>
        <div class="info">
          <strong>{kind.Name}</strong>
          <span class="dim tiny">
            {kind.Size}&times;{kind.Size}{kind.Path ? ' path' : ''} &middot; {kind.Owned}/{kind.Limit}
          </span>
        </div>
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
