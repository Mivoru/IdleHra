<script lang="ts">
  // Modul: an item as a picture, framed by its rarity.
  //
  // The frame is the point. Fourteen quality tiers already have colours, but
  // until now they only tinted a line of text, which is the weakest possible
  // carrier - a player scanning an inventory reads shapes before words. A
  // coloured border on a square is visible at a glance and at any size.
  //
  // About a fifth of the catalogue has no artwork (rings, amulets and several
  // gloves and helmets were never drawn). Those get a tile with the item's
  // initials in the same rarity colour, which is honestly "no picture" rather
  // than a generic box that reads as a broken image.

  import { itemIcon, initialsFor } from './sprites';
  import { formatNumber, numberTitle } from './format';
  import { isPrism, rarityBand, rarityColor, rarityName } from './rarity';
  // Modul: the SHARED registry, not a per-instance load.
  //
  // This component used to call loadContent() from its own onMount and hold
  // its own $state copy. That is one mount callback, one await and one
  // reactive write PER ICON - and a chest with 17,836 items renders 17,836 of
  // them, all racing the same three fetches on a cold cache. See
  // net/registry.svelte.ts.
  import { contentRegistry } from '../net/registry.svelte';

  interface Props {
    baseItemId: string;
    /** Display name, used for the tooltip and the fallback initials. */
    name: string;
    qualityTier?: number;
    size?: 'sm' | 'md' | 'lg';
    /** Stack count, drawn in the corner when above one. */
    quantity?: number;
  }

  const { baseItemId, name, qualityTier = 0, size = 'md', quantity }: Props = $props();

  const url = $derived(itemIcon(baseItemId));
  // As MonsterPortrait: art served by the game server falls back to the
  // initials when it cannot load, rather than a broken-image icon.
  let failedUrl = $state<string | null>(null);
  const color = $derived(rarityColor(qualityTier));
  // Task 138: the frame's weight carries the band (the second rarity
  // channel, app.css .rarity-band-*), so a tier reads by line as well as hue.
  // Bands 4-5 are the old "glow" tiers and carry the sheen themselves.
  const band = $derived(rarityBand(qualityTier));
  const regionTier = $derived(
    contentRegistry.current?.itemsByBaseId.get(baseItemId)?.RegionTier ?? 0,
  );

  // The title carries the rarity WORD, so the tier is never colour-only.
  const title = $derived(
    [
      name,
      qualityTier > 0 ? ` - ${rarityName(qualityTier)}` : '',
      regionTier > 0 ? ` (Tier ${regionTier})` : ''
    ].join('')
  );
</script>

<span class="icon {band > 0 ? `rarity-band-${band}` : ''}" class:prism={isPrism(qualityTier)} data-size={size} data-band={band} style="--rarity: {color}" {title}>
  {#if url && failedUrl !== url}
    <!-- Lazy because an inventory can render fifty of these at once, and
         decoding them all synchronously stalls the first paint. -->
    <img src={url} alt="" loading="lazy" decoding="async" onerror={() => (failedUrl = url)} />
  {:else}
    <span class="fallback" aria-hidden="true">{initialsFor(name)}</span>
  {/if}

  {#if quantity !== undefined && quantity > 1}
    <span class="qty" data-exact={quantity} title={numberTitle(quantity, 9_999)}>{formatNumber(quantity, 9_999)}</span>
  {/if}

  <!-- Not on the small tile: the badge covered a third of the picture, and the
       rows that use it name the tier in words. -->
  {#if regionTier > 0 && size !== 'sm'}
    <span class="tier" aria-hidden="true">T{regionTier}</span>
  {/if}
</span>

<style>
  /* Modul: ONE CELL, EXPLICITLY THE WHOLE TILE.
     Without these two tracks the single implicit row and column are `auto`,
     which makes them indefinite - so the `height: 100%` on the img below has
     nothing to resolve against and falls back to intrinsic sizing. A sprite
     taller than it is wide (`birch wand.webp`, 470x512) then came out 25.7px
     inside a 23.6px tile and `overflow: hidden` quietly shaved 2px off the top
     and bottom of the artwork, on every small icon in the Chest, the Market
     and the drop tables. `object-fit: contain` was already asking for a
     letterbox; it just needed a box with a known height. */
  .icon {
    position: relative;
    display: inline-grid;
    grid-template: 100% / 100%;
    place-items: center;
    flex: none;
    /* No border here: the scoped rule would out-rank the global
       .rarity-band-* classes and pin every tier to 1px. The band draws it;
       an item with no tier gets a plain edge below. */
    border-radius: var(--radius);
    /* Modul: A LIT WELL, NOT A BLACK HOLE (owner, 2026-12-22: "the tools can
       hardly be seen on the dark background"). Half the gear is dark wood and
       black iron, and the tile was the page's own near-black. The tile is lit
       from the middle in its rarity's tint, so a dark silhouette reads. */
    background: radial-gradient(
      circle at 50% 42%,
      color-mix(in srgb, var(--rarity) 26%, color-mix(in srgb, var(--bg) 52%, var(--tile-light))),
      color-mix(in srgb, var(--bg) 84%, var(--tile-light)) 92%
    );
    overflow: hidden;
    line-height: 0;
  }

  .icon[data-band='0'] {
    border: 1px solid var(--border);
  }

  /* Task 138 (audit C-18): 1.6rem / 2.6rem read as form icons, and the item
     is the reward in this game. 2.25rem fits every row that hosts a small icon -
     Chest 46/56px, ItemBrowser 52px, the VirtualList contracts - with the
     row's own padding to spare. */
  .icon[data-size='sm'] {
    width: 2.25rem;
    height: 2.25rem;
  }
  .icon[data-size='md'] {
    width: 3rem;
    height: 3rem;
  }
  .icon[data-size='lg'] {
    width: 4.5rem;
    height: 4.5rem;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .fallback {
    font-size: 0.62em;
    font-weight: 700;
    line-height: 1;
    letter-spacing: 0.03em;
    color: var(--rarity);
  }

  .icon[data-size='sm'] .fallback {
    font-size: 0.68rem;
  }
  .icon[data-size='md'] .fallback {
    font-size: 0.8rem;
  }
  .icon[data-size='lg'] .fallback {
    font-size: 1.2rem;
  }

  /* The top tiers' sheen moved to .rarity-band-4/5 in app.css (task 138),
     with the frame weight that now tells every band apart. */

  /* Modul: TRANSCENDENT WEARS THE PRISM (owner, 2026-11-30: "boring white").
     Tier 14's ramp colour is a near-white, the right answer for a text colour
     and the dullest frame on the ramp for the rarest item in the game. So
     its frame is opal instead: a conic gradient drawn in the border box
     under a plain padding box (the transparent border lets it show), a halo
     that slowly TURNS rather than breathes, and a glint that crosses the art
     every few seconds.

     Every infinite animation here moves only `transform` (gpuBudget.test.ts:
     the compositor runs it without repainting), the gradients themselves are
     static, and all of it stops under prefers-reduced-motion. Scoped here,
     not in app.css, because this rule must out-rank `.icon`'s own
     background - the same reason the bands' border lives outside it. */
  .icon.prism {
    border: 3px solid transparent;
    background:
      linear-gradient(var(--bg), var(--bg)) padding-box,
      var(--prism-ring) border-box;
    outline-color: color-mix(in srgb, var(--rarity) 60%, transparent);
  }
  .icon.prism::after {
    background: var(--prism-ring);
    mask-image: radial-gradient(closest-side, #000 30%, transparent);
    opacity: 0.4;
    animation: prism-turn 9s linear infinite;
  }
  .icon.prism::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    background: linear-gradient(
      115deg,
      transparent 38%,
      rgba(255, 255, 255, 0.55) 50%,
      transparent 62%
    );
    transform: translateX(-140%);
    animation: prism-glint 5s ease-in-out infinite;
    pointer-events: none;
  }
  .icon.prism .qty,
  .icon.prism .tier {
    z-index: 2;
  }
  @keyframes prism-turn {
    to {
      transform: rotate(1turn);
    }
  }
  @keyframes prism-glint {
    0%,
    62% {
      transform: translateX(-140%);
    }
    88%,
    100% {
      transform: translateX(140%);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .icon.prism::after {
      animation: none;
    }
    .icon.prism::before {
      display: none;
    }
  }

  /* Modul: task 109 - the stack and tier badges were 0.58rem, 9.3 px, under
     the 11 px floor the rest of the client keeps. 0.68rem is the smallest
     size that clears it without the badge covering a small icon whole. */
  .qty {
    position: absolute;
    right: 0;
    bottom: 0;
    padding: 0 0.18rem;
    font-size: 0.68rem;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    background: var(--bg);
    color: var(--text);
    border-top-left-radius: 4px;
  }

  .tier {
    position: absolute;
    left: 0;
    bottom: 0;
    padding: 0 0.18rem;
    font-size: 0.68rem;
    line-height: 1.25;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    background: var(--bg);
    color: var(--text-dim);
    border-top-right-radius: 4px;
    opacity: 0.95;
    z-index: 1;
  }
</style>
