<script lang="ts">
  // Modul: WHERE A BETTER PIECE FOR THIS SLOT COMES FROM (2026-12-23). One list
  // for the slot picker on Character and for the boss card's missing slots, so
  // the two never name different ways. Each row is a way that exists, says what
  // it would give right now, and opens its screen on this slot (gearPath.ts).
  // Nothing here is bought, ordered or fought.
  import { createQuery } from '@tanstack/svelte-query';
  import { authedGet } from '../net/auth';
  import { monsterName, prettifyBaseId } from '../net/content';
  import { contentRegistry } from '../net/registry.svelte';
  import {
    fetchInventory,
    fetchMarketListings,
    fetchMyMarketOrders,
    fetchStatistics,
    fetchWorkshop,
    queryKeys,
  } from '../net/rest';
  import { playerState } from '../stores/game';
  import { requestScreen } from '../stores/navigation';
  import { buildFusionRows, forgeTooSmallToFuse } from './fusionRows';
  import { gearTab, isCombatSlot, slotDroppers, wornIn } from './gearPath';
  import { huntMonster } from './hunt';
  import { locationName } from './locations';
  import { compareCandidate, dropRequirement, isUpgrade } from './lootCompare';
  import { MAX_QUALITY_TIER, rarityName } from './rarity';
  import { resolveSlotIndex } from './slots';
  import { BOSS_REQUIRED_QUALITY_TIER, bossRegionOf } from './victories';

  interface Props {
    slot: number;
    /** 1-based slot of the character the piece is for. */
    characterSlot: number;
    /** Whose region's gear; 0 for a tool. */
    region: number;
    /** The boss it is for, 0 when none. */
    bossId?: number;
  }
  const { slot, characterSlot, region, bossId = 0 }: Props = $props();

  const LISTING_PAGE = 24;

  const registry = $derived(contentRegistry.current);
  const tab = $derived(gearTab({ slot, region, bossId }));
  const combat = $derived(isCombatSlot(slot));

  const inventory = createQuery(() => ({ queryKey: queryKeys.inventory, queryFn: fetchInventory }));
  const ofSlot = $derived((inventory.data?.Equipment ?? []).filter((e) => resolveSlotIndex(e.BaseItemId) === slot));
  const worn = $derived(wornIn(ofSlot, characterSlot, slot));
  function better(piece: { BaseItemId: string; QualityTier: number }): boolean {
    const versus = compareCandidate(registry, piece, worn, slot);
    return versus !== null && isUpgrade(versus);
  }

  // The best fusion waiting in the chest, when its result beats what is worn.
  const forgeLevel = $derived(Number($playerState?.ForgeLevel ?? 0));
  const fusion = $derived.by(() => {
    if (!combat || !registry || forgeTooSmallToFuse(forgeLevel)) return null;
    const wornIds = new Set(ofSlot.filter((e) => e.EquippedByCharacterSlot >= 0).map((e) => e.Id));
    for (const row of buildFusionRows(ofSlot, wornIds, new Set(), forgeLevel)) {
      if (row.next && better({ BaseItemId: row.baseItemId, QualityTier: row.next.tier + 1 })) {
        return { baseItemId: row.baseItemId, pieces: row.next.pieces, from: row.next.tier };
      }
    }
    return null;
  });

  const market = createQuery(() => {
    const filters = {
      slotIndexes: [slot],
      tiers: region > 0 ? [region] : [],
      maxQualityTier: MAX_QUALITY_TIER,
      sortBy: 'rarity' as const,
      descending: true,
      pageSize: LISTING_PAGE,
    };
    return { queryKey: ['market', 'listings', filters], queryFn: () => fetchMarketListings(filters) };
  });
  const mine = createQuery(() => ({ queryKey: queryKeys.marketMine, queryFn: fetchMyMarketOrders }));
  const statistics = createQuery(() => ({ queryKey: queryKeys.statistics, queryFn: fetchStatistics }));
  const noGuild = $derived(statistics.data !== undefined && (statistics.data.GuildName ?? '') === '');
  const marketLine = $derived.by(() => {
    if (market.isError && !market.data) return 'The listings could not be read.';
    if (!market.data || mine.isPending || !inventory.data || !registry) return 'Looking...';
    const own = new Set((mine.data ?? []).map((o) => o.OrderId));
    const rows = market.data.Listings.filter((l) => !own.has(l.OrderId));
    if (rows.length === 0) return 'Nobody sells one right now.';
    const good = rows.filter(better).length;
    const all = market.data.TotalCount > LISTING_PAGE;
    return `${rows.length}${all ? '+' : ''} for sale, ${good === 0 ? 'none' : good} better than yours.${noGuild ? ' Buying needs a guild.' : ''}`;
  });

  const workshop = createQuery(() => ({ queryKey: queryKeys.workshop, queryFn: fetchWorkshop, enabled: combat }));
  const offer = $derived(workshop.data?.Regions.find((r) => r.Region === region) ?? null);
  const workshopLine = $derived.by(() => {
    const w = workshop.data;
    if (!w) return workshop.isError ? 'The Workshop could not be read.' : 'Looking...';
    if (w.WorkshopLevel === 0) return 'Makes gear to order, once it is built.';
    if (w.Commission) {
      const name = prettifyBaseId(w.Commission.BaseItemId);
      return w.Commission.Ready ? `${name} is ready to collect.` : `Busy with ${name}.`;
    }
    if (!offer) return '';
    const made = offer.Pieces.filter((p) => resolveSlotIndex(p.BaseItemId) === slot);
    const gains = made.some((p) => better({ BaseItemId: p.BaseItemId, QualityTier: offer.FloorTier }));
    const asks = bossId > 0 ? (BOSS_REQUIRED_QUALITY_TIER[bossRegionOf(bossId) - 1] ?? 0) : 0;
    const short = offer.FloorTier < asks ? ` The boss asks for ${rarityName(asks)}.` : '';
    return `Made to order, ${offer.FloorName} or rarer.${short}${gains ? '' : ' Yours is already as good as that.'}${offer.Affordable ? '' : ' You are short of materials.'}`;
  });

  // The same key and answer as ItemSources.svelte.
  const drops = createQuery(() => ({
    queryKey: ['itemSources'],
    queryFn: () => authedGet<Record<string, number[]>>('/api/v1/items/sources'),
    staleTime: Infinity,
    enabled: combat,
  }));
  // Not the boss itself: the gear is what beating it takes.
  const droppers = $derived(slotDroppers(drops.data ?? {}, registry, slot, region).filter((id) => id !== bossId));

  // One region's pieces for one slot all ask for the same attribute.
  const need = $derived.by(() => {
    const example = offer?.Pieces.find((p) => resolveSlotIndex(p.BaseItemId) === slot);
    const asked = example ? dropRequirement(registry, example.BaseItemId, $playerState ?? {}) : null;
    return asked && !asked.met ? asked.text : null;
  });
</script>

<div class="sources" data-testid="gear-sources" data-slot-index={slot} data-region={region}>
  {#if region > 0}
    <p class="dim tiny">Gear from {locationName(region)}{need ? `. It ${need} to wear; you have less.` : ''}</p>
  {/if}
  <ul>
    {#if fusion}
      <li data-source="fuse">
        <span><strong>Forge</strong> Fuse {fusion.pieces} {rarityName(fusion.from)} {prettifyBaseId(fusion.baseItemId)} into one {rarityName(fusion.from + 1)}.</span>
        <button class="btn-sm" onclick={() => requestScreen('forge', { tab: 'fusion' })}>Fuse</button>
      </li>
    {/if}
    <li data-source="market">
      <span><strong>Market</strong> {marketLine}</span>
      <button class="btn-sm" data-testid="gear-to-market" onclick={() => requestScreen('market', { tab })}>Look</button>
    </li>
    {#if combat}
      <li data-source="workshop">
        <span><strong>Workshop</strong> {workshopLine}</span>
        {#if workshop.data?.WorkshopLevel === 0}
          <button class="btn-sm" onclick={() => requestScreen('village')}>Village</button>
        {:else}
          <button class="btn-sm" data-testid="gear-to-workshop" onclick={() => requestScreen('crafting', { tab })}>
            {workshop.data?.Commission ? 'Open' : 'Order'}
          </button>
        {/if}
      </li>
      {#if droppers.length > 0}
        <li data-source="drops" class="wide">
          <strong>Drops from</strong>
          {#each droppers as id (id)}
            <button type="button" class="link" data-monster-id={id} onclick={() => huntMonster(id, 0)}>{monsterName(registry, id)}</button>
          {/each}
        </li>
      {/if}
    {:else}
      <li data-source="craft">
        <span><strong>Crafting</strong> Make a tool of a better wood.</span>
        <button class="btn-sm" onclick={() => requestScreen('crafting')}>Craft</button>
      </li>
    {/if}
  </ul>
</div>

<style>
  .sources {
    margin: 0.3rem 0 0.5rem;
  }

  p {
    margin: 0 0 0.3rem;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.83rem;
    line-height: 1.4;
  }

  li button {
    flex-shrink: 0;
  }

  li.wide {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.7rem;
  }

  .link {
    min-height: 1.7rem;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    color: var(--accent);
    font: inherit;
    text-decoration: underline;
    text-underline-offset: 0.15em;
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .link {
      min-height: 44px;
    }
  }
</style>
