<script lang="ts">
  /**
   * One way to look through equipment you own.
   *
   * Modul: this exists because the chest and the market's sell form each
   * answered "which of my things is this" differently, and one of them answered
   * it with a `<select>` - a single line of text per item, no picture, no slot,
   * no way to search, in a game whose whole reward loop is items that differ by
   * rarity and affixes. Picking the right piece out of two hundred meant
   * reading two hundred lines of "Iron Greataxe [Rare]".
   *
   * The market's BUY side already had the right shape: search, filter by kind,
   * filter by rarity. This is that shape, over the stock a player is carrying,
   * shared so the two screens cannot drift apart again.
   */
  import ItemIcon from './ItemIcon.svelte';
  import VirtualList from './VirtualList.svelte';
  import RarityPip from './RarityPip.svelte';
  import { rarityColor, rarityName, MAX_QUALITY_TIER } from './rarity';
  import { summarizeAffixes } from './itemRow';
  import { EQUIPMENT_SLOTS, resolveSlotIndex } from './slots';
  import { prettifyBaseId } from '../net/content';
  import { locationName } from './locations';

  type Item = {
    Id: number;
    BaseItemId: string;
    QualityTier: number;
    /** When present, the strongest one is named on the row (task 100). */
    Affixes?: Record<string, number> | null;
  };

  let {
    items = [],
    selectedId = 0,
    onselect,
    emptyText = 'Nothing here.',
    compact = false,
    regionOf,
  }: {
    items: Item[];
    selectedId?: number;
    onselect?: (item: Item) => void;
    emptyText?: string;
    compact?: boolean;
    /**
     * Resolves an item's REGION tier (1-5, the set it belongs to - not its
     * rarity). Passing it adds the Region filter; the chest and Forge do not.
     */
    regionOf?: (baseItemId: string) => number;
  } = $props();

  let search = $state('');
  let slotFilter = $state<number | -1>(-1);
  let minRarity = $state(0);
  let regionFilter = $state(0);
  let sortBy = $state<'rarity' | 'name' | 'slot'>('rarity');

  // Modul: memoised, because the sort comparator calls it.
  //
  // This was a linear `EQUIPMENT_SLOTS.find` on every call, and the "sort by
  // kind" comparator calls it twice per comparison - O(n log n) scans of the
  // slot table. With 17,836 items that is roughly half a million array walks
  // for one sort. The answer depends only on the base id, of which there are
  // about 75 in the whole catalogue, so the cache cannot grow unbounded.
  const slotLabels = new Map<string, string>();

  const slotLabel = (baseId: string) => {
    const memo = slotLabels.get(baseId);
    if (memo !== undefined) return memo;

    const index = resolveSlotIndex(baseId);
    const label = EQUIPMENT_SLOTS.find((s) => s.index === index)?.label ?? 'Other';
    slotLabels.set(baseId, label);
    return label;
  };

  const shown = $derived.by(() => {
    const needle = search.trim().toLowerCase();
    const list = items.filter((item) => {
      // Integer compares first, string work last - the search allocates a
      // haystack per row and most rows are rejected before it is asked.
      if (minRarity > 0 && item.QualityTier < minRarity) return false;
      if (regionFilter > 0 && regionOf?.(item.BaseItemId) !== regionFilter) return false;
      if (slotFilter >= 0 && resolveSlotIndex(item.BaseItemId) !== slotFilter) return false;
      if (needle) {
        const haystack = `${prettifyBaseId(item.BaseItemId)} ${slotLabel(item.BaseItemId)} ${rarityName(item.QualityTier)}`;
        if (!haystack.toLowerCase().includes(needle)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'rarity') return b.QualityTier - a.QualityTier;
      if (sortBy === 'slot') return slotLabel(a.BaseItemId).localeCompare(slotLabel(b.BaseItemId));
      return prettifyBaseId(a.BaseItemId).localeCompare(prettifyBaseId(b.BaseItemId));
    });
  });

  // Which kinds are actually present. Offering a "Leggings" filter to someone
  // who owns no leggings is a filter that can only ever empty the list.
  const presentSlots = $derived.by(() => {
    const seen = new Set<number>();
    for (const item of items) seen.add(resolveSlotIndex(item.BaseItemId));
    return EQUIPMENT_SLOTS.filter((s) => seen.has(s.index));
  });

  // Modul: the virtual list needs one number in pixels, and the rows are two
  // sizes. MUST MATCH the `.row` heights in this file's styles - a mismatch
  // here does not error, it silently overlaps the rows, which is the kind of
  // bug that gets reported as "the list looks weird".
  //
  // It WAS mismatched: 44 normally and 34 compact, against a row that draws two
  // lines of text and needs about 49. Reported from a phone as item names lying
  // across the row beneath them. See the long note beside `.row`.
  //
  // ONE NUMBER, NOT TWO. The first fix raised them to 52 and 44 and measuring
  // said 44 was still four pixels short - because `compact` only ever shrank
  // the ICON, and the two lines of text are identical in both modes. It never
  // had a claim to a shorter row.
  const ROW_HEIGHT = 52;

  // Modul: "8 OF 8 SHOWN" DISPLAYED FOUR. The compact list was capped at 14rem,
  // which is four 52px rows plus gaps, and nothing said the rest were below the
  // edge. About eight rows on a desktop now, fewer on a short phone screen, and
  // a fade at the cut edge whenever more rows are below it.
  let moreBelow = $state(false);
</script>

<div class="browser" class:compact>
  <div class="controls">
    <input
      type="search"
      placeholder="Search name, kind or rarity..."
      bind:value={search}
      aria-label="Search your items"
    />

    <select bind:value={slotFilter} aria-label="Filter by kind">
      <option value={-1}>All kinds</option>
      {#each presentSlots as slot (slot.index)}
        <option value={slot.index}>{slot.label}</option>
      {/each}
    </select>

    {#if regionOf}
      <select bind:value={regionFilter} aria-label="Filter by region" data-testid="item-region-filter">
        <option value={0}>All regions</option>
        {#each [1, 2, 3, 4, 5] as tier (tier)}
          <option value={tier}>{locationName(tier)}</option>
        {/each}
      </select>
    {/if}

    <select bind:value={minRarity} aria-label="Minimum rarity">
      <option value={0}>Any rarity</option>
      {#each Array(MAX_QUALITY_TIER) as _, i}
        <option value={i + 1}>{rarityName(i + 1)}+</option>
      {/each}
    </select>

    <!-- Modul: "Sort:" IS SAID. The third select read "Rarity" beside the
         second's "Any rarity", so a sort looked like a second rarity filter. -->
    <label class="sort">
      <span class="dim tiny sortword">Sort:</span>
      <select bind:value={sortBy} aria-label="Sort by">
        <option value="rarity">Rarity</option>
        <option value="name">Name</option>
        <option value="slot">Kind</option>
      </select>
    </label>
  </div>

  <p class="dim tiny count">
    {shown.length} of {items.length} shown
  </p>

  {#if items.length === 0}
    <p class="dim">{emptyText}</p>
  {:else if shown.length === 0}
    <p class="dim">Nothing matches that filter.</p>
  {:else}
    <!-- Modul: WINDOWED. This was a plain {#each} over everything the player
         carries, in a box 22rem tall. The Forge's "show all" and the market's
         sell form both feed it the whole chest, which reached 17,836 pieces on
         one live account. See VirtualList. -->
    <div class="listwrap" class:fade={moreBelow}>
    <VirtualList
      items={shown}
      rowHeight={ROW_HEIGHT}
      maxHeight={compact ? 'clamp(14rem, 45vh, 28rem)' : '22rem'}
      label="Your items"
      bind:moreBelow
    >
      {#snippet row(item: Item)}
        <button
          class="row"
          class:selected={item.Id === selectedId}
          data-item-id={item.Id}
          onclick={() => onselect?.(item)}
        >
          <ItemIcon
            baseItemId={item.BaseItemId}
            name={prettifyBaseId(item.BaseItemId)}
            qualityTier={item.QualityTier}
            size={compact ? 'sm' : 'md'}
          />
          <span class="text">
            <span class="name">{prettifyBaseId(item.BaseItemId)}</span>
            <span class="meta dim tiny">
              <RarityPip tier={item.QualityTier} />
              <span class="metatext">
                <span class="rar" style="color: {rarityColor(item.QualityTier)}">{rarityName(item.QualityTier)}</span>
                &middot; {slotLabel(item.BaseItemId)}{#if item.Affixes && summarizeAffixes(item.Affixes, 1)}
                  {' '}&middot; {summarizeAffixes(item.Affixes, 1)}{/if}
              </span>
            </span>
          </span>
        </button>
      {/snippet}
    </VirtualList>
    </div>
  {/if}
</div>

<style>
  .browser {
    display: grid;
    gap: 0.4rem;
    min-width: 0;
  }

  /* Modul: WRAPS ON THE PANEL'S WIDTH, NOT THE WINDOW'S.
     This was `minmax(8rem, 2fr) repeat(3, minmax(6rem, 1fr))` - a 26rem
     minimum - with a `@media (max-width: 560px)` rule underneath to stack it
     on a phone. The media query asks the wrong question: every screen lays its
     panels out with `repeat(auto-fit, minmax(19..21rem, 1fr))`, so this
     browser sits in a ~19rem column on a 1440px desktop as readily as on a
     handset. On the Forge at a two-column width the four controls, the count
     and the whole item list ran 116px past the panel's right edge and were cut
     off at the window.

     Flex with a basis instead: the row breaks when the CONTAINER runs out,
     whatever the viewport is doing. Same fix as the guild buff tiers.
     min-width: 0 is load-bearing - a flex item defaults to min-content and a
     <select> insists on fitting its longest option ("Ultra Rare+"). */
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .controls input {
    flex: 1 1 12rem;
    min-width: 0;
  }

  .controls select {
    flex: 1 1 6.5rem;
    min-width: 0;
  }

  .sort {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    flex: 1 1 8rem;
    min-width: 0;
  }

  /* Modul: never let the flex row squeeze the word to "Sor" / "t:". */
  .sortword {
    flex: 0 0 auto;
    white-space: nowrap;
  }

  .sort select {
    flex: 1 1 auto;
    min-width: 0;
  }

  .listwrap {
    position: relative;
  }

  /* The cut edge, only while there is more below it (VirtualList.moreBelow). */
  .listwrap.fade::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 1.6rem;
    pointer-events: none;
    background: linear-gradient(to bottom, transparent, var(--bg-panel));
  }

  .count {
    margin: 0;
  }

  /* Modul: these two heights ARE the `rowHeight` the virtual list is given,
     because it positions rows arithmetically rather than by measuring them.
     Change one and change the other, or the rows overlap.

     AND THEY DID OVERLAP, on a real phone, in the Forge's item picker - the
     name of one item sitting across the row below it. The comment above was
     right and the numbers under it were wrong: `.text` is a two-row grid, and
     at the client's own 14px/1.5 that is a 21px name plus a ~17px meta line
     plus the 0.1rem gap plus 0.6rem of vertical padding - about 49px of
     content in a box declared as 44. It was over by five pixels before a
     single Android font-scale setting was involved, and 34px "compact" was
     over by fifteen.

     So the heights are raised to fit what is actually drawn, AND `overflow:
     hidden` is added as the structural guarantee. The height is an arithmetic
     promise to VirtualList that this row cannot keep on its own - a bigger
     system font, a longer rarity name, a future third line - and clipping is
     the one answer that stays true whatever the content does. A clipped row
     looks tight; an overflowing one looks broken, because it lands on its
     neighbour. */
  .row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    height: 52px;
    overflow: hidden;
    box-sizing: border-box;
    padding: 0.3rem 0.4rem;
    background: transparent;
    /* Modul: THE GREY SLABS. app.css gives every button a brass gradient and
       an inset-plus-drop shadow; `background: transparent` cleared the first
       and nothing cleared the second, so every row of a list read as a raised
       button the full width of the panel (task 100, visual review F5). */
    background-image: none;
    box-shadow: none;
    border: 1px solid transparent;
    border-radius: 0.35rem;
    text-align: left;
    cursor: pointer;
    color: inherit;
    font: inherit;
  }

  /* Modul: NO compact override any more. `compact` shrinks the icon and the
     list's maxHeight; it does not shrink the text, so it never had a claim to a
     shorter row. It was 34, then 44, and both clipped - measured. */

  @media (hover: hover) and (pointer: fine) {
    .row:hover {
      border-color: currentColor;
    }
  }

  /* Task 138: ItemIcon's md grew to 3rem, which does not fit this 52px row
     (the VirtualList's rowHeight contract) once the row's padding is taken.
     2.5rem does, with the row's 0.3rem padding to spare. */
  .row :global(.icon[data-size='md']) {
    width: 2.5rem;
    height: 2.5rem;
  }

  .row.selected {
    border-color: currentColor;
    background: rgba(127, 127, 127, 0.18);
  }

  .text {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Modul: the meta line needs the same treatment as the name. It had none, so
     a long "slot - rarity" pair could WRAP to a second line and push the row's
     content past its declared height - the same overlap by a different route. */
  .meta {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
  }

  .metatext {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
