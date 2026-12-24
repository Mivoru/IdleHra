<script lang="ts">
  // Modul: ONE ROW FOR AN ITEM, two lines: the name, then what makes this
  // piece this piece - region tier, rarity and its strongest affixes (task 99,
  // reused by 106). A row that showed only a name and a rarity made two Relic
  // amulets, one of them worn, indistinguishable, which is no help with five
  // thousand of them.
  //
  // Modul: NEVER MORE THAN TWO LINES EACH. The Chest renders this inside a
  // VirtualList, whose rowHeight is a contract: a row taller than the number it
  // was given overlaps the next one instead of pushing it down. The name and
  // the stats are clamped at two lines, so the caller's number has to hold four
  // on a phone and three on a desktop (Chest's ROW_H_*).
  //
  // The caller owns the controls (`actions`) and any badges (`chips`, drawn at
  // the start of the second line). Nothing here knows what a Chest is.
  import type { Snippet } from 'svelte';
  import type { AffixMap } from '../net/rest';
  import ItemIcon from './ItemIcon.svelte';
  import { isPrism, rarityColor, shouldGlow } from './rarity';
  import { itemMetaLine } from './itemRow';
  import { formatNumber, numberTitle } from './format';
  import { contentRegistry } from '../net/registry.svelte';

  interface Props {
    baseItemId: string;
    name: string;
    /** 0 (the default) for things without a rarity, such as materials. */
    qualityTier?: number;
    affixes?: AffixMap | null;
    /** Extra words appended to the meta line ("Food", "Material"). */
    extra?: string;
    /** A stack count, shown right-aligned before the actions. */
    quantity?: number;
    chips?: Snippet;
    actions?: Snippet;
    selected?: boolean;
    /**
     * Clicking the row body. Pointer only: a caller that passes this must
     * also offer the same action from a real control (the Chest's "Inspect"
     * menu item), because a click handler on a div is not a keyboard path.
     */
    onSelect?: () => void;
    /** Turns the name into a button that opens something under the row. */
    toggle?: { open: boolean; label: string; onclick: () => void };
  }

  const {
    baseItemId,
    name,
    qualityTier = 0,
    affixes = null,
    extra,
    quantity,
    chips,
    actions,
    selected = false,
    onSelect,
    toggle,
  }: Props = $props();

  const regionTier = $derived(contentRegistry.current?.itemsByBaseId.get(baseItemId)?.RegionTier ?? 0);
  const meta = $derived(itemMetaLine({ regionTier, qualityTier, affixes, extra }));
</script>

{#snippet words()}
  <span
    class="name"
    style={qualityTier > 0 ? `color: ${rarityColor(qualityTier)}` : undefined}
    class:rarity-glow={shouldGlow(qualityTier)}
    class:rarity-prism={isPrism(qualityTier)}
  >{name}</span>
  <span class="meta">
    {#if chips}<span class="chips">{@render chips()}</span>{/if}
    <span class="metatext">{meta}</span>
  </span>
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class="item-row"
  class:selected
  class:selectable={!!onSelect}
  class:tiered={qualityTier > 0}
  style={qualityTier > 0 ? `--rar: ${rarityColor(qualityTier)}` : undefined}
  onclick={onSelect}
>
  <span class="iconframe"><ItemIcon {baseItemId} {name} {qualityTier} size="sm" /></span>
  {#if toggle}
    <button type="button" class="label opens" aria-expanded={toggle.open} title={toggle.label} data-row-toggle={baseItemId} onclick={toggle.onclick}>{@render words()}</button>
  {:else}
    <span class="label">{@render words()}</span>
  {/if}
  {#if quantity !== undefined}
    <span class="qty" data-exact={quantity} title={numberTitle(quantity)}>{formatNumber(quantity)}</span>
  {/if}
  {#if actions}
    <div class="actions">{@render actions()}</div>
  {/if}
</div>

<style>
  .item-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    box-sizing: border-box;
    height: 100%;
    padding: 0.3rem 0.45rem;
    background: var(--bg-raised);
    border: 1px solid transparent;
    border-radius: var(--radius);
    font-size: 0.85rem;
  }

  /* Modul: A PIECE WEARS ITS RARITY (owner, 2026-10-28: the Chest looked
     like a spreadsheet). The tier colour runs down the left edge, washes a
     little way into the row and frames the picture - the same three signals
     a loot game uses, so a Relic stands out of a list of Commons before the
     name is read. The name keeps its own colour as before. */
  .item-row.tiered {
    border-left: 3px solid var(--rar);
    background-image: linear-gradient(
      90deg,
      color-mix(in srgb, var(--rar) 16%, transparent),
      transparent 55%
    );
  }

  /* ItemIcon already draws its rarity border, so the row adds no frame of
     its own (a second one read as a double outline) - only the glow and a
     warm centre, on the icon itself. */
  .iconframe {
    display: contents;
  }

  .item-row.selectable {
    cursor: pointer;
  }

  .item-row.selected {
    border-color: var(--accent);
  }

  /* The only child allowed to shrink. It wraps rather than collapsing:
     a bare `min-width: 0` on a flex child is what once measured a Chest name
     0 wide (client_web/CLAUDE.md). */
  .label {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    line-height: 1.25;
  }

  .label.opens {
    align-items: flex-start;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
    color: inherit;
    font: inherit;
    line-height: 1.25;
    text-align: left;
  }

  .opens .name {
    text-decoration: underline dotted;
    text-underline-offset: 0.15em;
  }

  .name {
    font-weight: 600;
  }

  .name,
  .metatext {
    min-width: 0;
    /* Two lines, then dots: a name or its stats are read, not guessed. The
       clamp keeps the VirtualList's height contract (see the top). */
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: break-word;
  }

  .meta {
    display: flex;
    align-items: baseline;
    gap: 0.35rem;
    min-width: 0;
    font-size: var(--fs-xs);
    color: var(--text-dim);
  }

  .chips {
    display: inline-flex;
    gap: 0.3rem;
    flex-shrink: 0;
    white-space: nowrap;
  }

  .qty {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
    color: var(--text-dim);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }
</style>
