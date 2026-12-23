<script lang="ts">
  // Modul: THE BOSS CARD SAYS WHAT TO DO, NOT ONLY WHAT IT WANTS (1.166.0).
  // It named the gear a boss is measured against in one sentence; which of the
  // eight slots fall short, and where to fix each, was left to the player -
  // Character, Chest, Forge and Village know it between them. This reads the
  // same data (bossPrep.ts) and gives each kind of gap one button to the
  // screen that closes it. It says nothing about winning: that verdict is the
  // server's and stands on the card itself.
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchInventory, queryKeys, type WornPiece } from '../net/rest';
  import { requestScreen, setPendingFocusEquipment } from '../stores/navigation';
  import QueryError from './QueryError.svelte';
  import { AFFIX_RARITY_NAMES } from './affixes';
  import { rarityName } from './rarity';
  import { bossPrep, slotsAt, type PrepSlot } from './bossPrep';

  interface Props {
    region: number;
    worn: readonly WornPiece[];
    regionTierOf: (baseItemId: string) => number;
    forgeLevel: number;
    /** The monster of this region to fight for gear, when Combat has a pick. */
    hunt?: { name: string; go: () => void } | null;
  }

  const { region, worn, regionTierOf, forgeLevel, hunt = null }: Props = $props();

  const inventory = createQuery(() => ({ queryKey: queryKeys.inventory, queryFn: fetchInventory }));
  const prep = $derived(bossPrep(region, worn, inventory.data?.Equipment ?? [], regionTierOf));
  const wear = $derived(slotsAt(prep, 'wear'));
  const fuse = $derived(slotsAt(prep, 'fuse'));
  const find = $derived(slotsAt(prep, 'find'));
  const affix = $derived(slotsAt(prep, 'affix'));

  const names = (slots: PrepSlot[]) => slots.map((s) => s.label).join(', ');
  const withTier = (slots: PrepSlot[]) => slots.map((s) => `${s.label} (${rarityName(s.tier)})`).join(', ');

  function toForge(tab: 'fusion' | 'affixes', pieceId = 0) {
    if (pieceId > 0) setPendingFocusEquipment(pieceId);
    requestScreen('forge', { tab });
  }
</script>

<div class="prep" data-testid="boss-prep" data-region={region} data-ready={prep.ready}>
  <h4>Your gear for this boss: {prep.ready} of {prep.of} ready</h4>
  {#if inventory.isError && inventory.data === undefined}
    <!-- Without the chest, "find" would be a guess. -->
    <QueryError query={inventory} what="your chest" />
  {:else if inventory.isPending}
    <p class="dim tiny">Looking through your chest...</p>
  {:else if prep.ready === prep.of && affix.length === 0}
    <p class="tiny">Every piece is from region {region} or later and {rarityName(prep.tier)} or better.</p>
  {:else}
    <ul>
      {#if wear.length > 0}
        <li data-step="wear">
          <span><strong>Wear from your chest:</strong> {withTier(wear)}</span>
          <button class="btn-sm" onclick={() => requestScreen('character', { tab: 'gear' })}>Gear</button>
        </li>
      {/if}
      {#if fuse.length > 0}
        <li data-step="fuse">
          <span>
            <strong>Fuse up to {rarityName(prep.tier)}:</strong> {withTier(fuse)}
            {#if forgeLevel < prep.tier}
              <span class="dim">Your Forge fuses up to rarity {forgeLevel}; {rarityName(prep.tier)} is {prep.tier}.</span>
            {/if}
          </span>
          {#if forgeLevel < prep.tier}
            <button class="btn-sm" onclick={() => requestScreen('village')}>Raise the Forge</button>
          {:else}
            <button class="btn-sm" onclick={() => toForge('fusion')}>Forge</button>
          {/if}
        </li>
      {/if}
      {#if find.length > 0}
        <li data-step="find">
          <span>
            <strong>Find region {region} gear:</strong> {names(find)}
            <span class="dim">The monsters of region {region} drop it.</span>
          </span>
          {#if hunt}
            <button class="btn-sm" onclick={hunt.go}>{hunt.name}</button>
          {/if}
        </li>
      {/if}
      {#if affix.length > 0}
        <li data-step="affix">
          <span><strong>Reroll affixes to {AFFIX_RARITY_NAMES[prep.affixRarity]}{prep.affixRarity < 5 ? ' or better' : ''}:</strong> {names(affix)}</span>
          <button class="btn-sm" onclick={() => toForge('affixes', affix[0].pieceId)}>Forge</button>
        </li>
      {/if}
    </ul>
  {/if}
</div>

<style>
  .prep {
    margin: 0.5rem 0;
  }

  h4 {
    margin: 0 0 0.35rem;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.4rem;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.6rem;
    font-size: 0.83rem;
    line-height: 1.4;
  }

  li .dim {
    display: block;
  }
</style>
