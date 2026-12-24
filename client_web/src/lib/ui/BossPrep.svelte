<script lang="ts">
  // Modul: THE BOSS CARD SAYS WHAT TO DO, NOT ONLY WHAT IT WANTS (1.166.0).
  // It named the gear a boss is measured against in one sentence; which of the
  // eight slots fall short, and where to fix each, was left to the player -
  // Character, Chest, Forge and Village know it between them. This reads the
  // same data (bossPrep.ts) and gives each kind of gap one button to the
  // screen that closes it. It says nothing about winning: that verdict is the
  // server's and stands on the card itself. While that verdict is a loss, the
  // card also names what helps against the reason for it (bossAdvice).
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchBuildPresets, fetchInventory, fetchRecipes, queryKeys, type HuntingEstimate, type WornPiece } from '../net/rest';
  import { requestScreen, setPendingFocusEquipment } from '../stores/navigation';
  import QueryError from './QueryError.svelte';
  import { AFFIX_RARITY_NAMES } from './affixes';
  import { rarityName } from './rarity';
  import { focusPlanner } from './setGoal';
  import { fetchSetSources, setSourceKeys } from './setSources';
  import { ATTRIBUTES } from '../net/commands';
  import { buildTab, readierBuild } from './bossBuild';
  import { planAttributes } from './buildTemplates';
  import { gearTab } from './gearPath';
  import GearSources from './GearSources.svelte';
  import { playerState } from '../stores/game';
  import { selectedCharacterSlot } from '../stores/selectedCharacter';
  import { regionBossId } from './victories';
  import { workersOf } from './workers';
  import { bossAdvice, bossPrep, bossTrouble, slotsAt, type AdviceStep, type BossTrouble, type PrepSlot } from './bossPrep';

  interface Props {
    region: number;
    worn: readonly WornPiece[];
    regionTierOf: (baseItemId: string) => number;
    forgeLevel: number;
    /** "needs 50 Vigour" for a piece this character cannot wear yet, else null. */
    unmet: (baseItemId: string) => string | null;
    /** The monster of this region to fight for gear, when Combat has a pick. */
    hunt?: { name: string; go: () => void } | null;
    /** The server's estimate of this boss; null while there is none. */
    estimate?: HuntingEstimate | null;
    /** BaseIds: the combat potion at work, and the one on the shelf. */
    activePotion?: string | null;
    shelfPotion?: string | null;
    /** The fight that levels fastest, when Combat has a pick. */
    train?: { name: string; go: () => void } | null;
  }

  const { region, worn, regionTierOf, forgeLevel, unmet, hunt = null, estimate = null, activePotion = null, shelfPotion = null, train = null }: Props = $props();

  const inventory = createQuery(() => ({ queryKey: queryKeys.inventory, queryFn: fetchInventory }));
  const prep = $derived(bossPrep(region, worn, inventory.data?.Equipment ?? [], regionTierOf));
  const wear = $derived(slotsAt(prep, 'wear'));
  const fuse = $derived(slotsAt(prep, 'fuse'));
  const find = $derived(slotsAt(prep, 'find'));
  const affix = $derived(slotsAt(prep, 'affix'));

  // Modul: A GAP IS A WAY TO CLOSE IT (2026-12-23). The card named the missing
  // slots in one line and offered one monster for all of them. Each is a button
  // now, and opens where that one piece can come from (GearSources.svelte).
  const bossId = $derived(regionBossId(region));
  const people = $derived(workersOf($playerState));
  // The person Combat reads `worn` for: the picked one, else the first.
  const characterSlot = $derived((people.find((p) => p.slot === $selectedCharacterSlot) ?? people[0])?.slot ?? 1);
  let openSlot = $state(-1);

  // Read afresh with every card: the builds panel saves without telling a cache.
  const builds = createQuery(() => ({ queryKey: queryKeys.buildPresets, queryFn: fetchBuildPresets, staleTime: 0, enabled: prep.ready < prep.of }));
  const person = $derived(people.find((p) => p.slot === characterSlot)?.id ?? '');
  // An old answer after a failed read could promise gear that is gone.
  const readier = $derived.by(() => {
    const snap = $playerState;
    if (!snap || !person || builds.isError) return null;
    const values = { STR: Number(snap.STR), DEX: Number(snap.DEX), CON: Number(snap.CON), LCK: Number(snap.LCK) };
    return readierBuild(region, person, builds.data?.Presets ?? [], worn, regionTierOf, (b) =>
      !planAttributes(b, values, Number(snap.UnspentAttributePoints), ATTRIBUTES).scaled);
  });

  const trouble = $derived(estimate ? bossTrouble(estimate, region) : null);
  const needsAdvice = $derived(trouble !== null);
  const sets = createQuery(() => ({ queryKey: setSourceKeys.all, queryFn: fetchSetSources, staleTime: 60 * 60_000, enabled: needsAdvice }));
  const recipes = createQuery(() => ({ queryKey: queryKeys.recipes, queryFn: fetchRecipes, staleTime: 60_000, enabled: needsAdvice }));
  // Every query settled first: a list that reorders under a thumb is a wrong tap.
  const advice = $derived.by((): AdviceStep[] => {
    if (!trouble || !inventory.data || sets.isPending || recipes.isPending) return [];
    return bossAdvice(trouble, {
      region,
      prep,
      worn,
      bag: inventory.data.Equipment ?? [],
      sets: sets.data ?? [],
      forgeLevel,
      potionsOwned: [
        ...(inventory.data.Stacks ?? []).filter((s) => s.Quantity > 0).map((s) => s.ItemId),
        ...(shelfPotion ? [shelfPotion] : []),
      ],
      activePotion,
      recipes: recipes.data?.Recipes ?? [],
      playerLevel: recipes.data?.PlayerLevel ?? 0,
      unmet,
    });
  });

  const REASON: Record<BossTrouble, string> = {
    food: 'You can win this, but your food runs out first.',
    harmless: 'Your hits do not hurt it yet. You need more damage.',
    slow: 'You survive, but the fight takes too long. You need more damage.',
    survival: 'It is likely to kill you before you win. You need to survive longer.',
  };

  /** The button of a step: its word and where it leads; null when there is nowhere to send them. */
  function linkOf(step: AdviceStep): { label: string; go: () => void } | null {
    switch (step.kind) {
      case 'larder':
        return { label: 'Larder', go: () => requestScreen('larder') };
      case 'fish':
        return { label: 'Fishing', go: () => requestScreen('gathering', { tab: 'Fishing' }) };
      case 'wear':
        return { label: 'Gear', go: () => requestScreen('character', { tab: 'gear' }) };
      case 'fuse':
        return { label: 'Forge', go: () => toForge('fusion', step.pieceId) };
      case 'set':
        return {
          label: 'See the set',
          go: () => {
            focusPlanner(step.setId);
            requestScreen('character', { tab: 'gear' });
          },
        };
      case 'potion':
        return step.owned
          ? { label: 'Potions', go: () => requestScreen('larder') }
          : { label: 'Crafting', go: () => requestScreen('crafting') };
      case 'levels':
        return train ? { label: train.name, go: train.go } : null;
    }
  }

  const names = (slots: PrepSlot[]) => slots.map((s) => s.label).join(', ');
  const withTier = (slots: PrepSlot[]) => slots.map((s) => `${s.label} (${rarityName(s.tier)})`).join(', ');

  function toForge(tab: 'fusion' | 'affixes', pieceId = 0) {
    if (pieceId > 0) setPendingFocusEquipment(pieceId);
    requestScreen('forge', { tab });
  }
</script>

{#snippet ways(slots: PrepSlot[])}
  <div class="ways">
    <div class="slotchips" role="group" aria-label="Where to get one">
      {#each slots as s (s.slot)}
        <button
          class="chip"
          class:on={openSlot === s.slot}
          aria-expanded={openSlot === s.slot}
          data-testid="boss-prep-slot"
          data-slot-index={s.slot}
          onclick={() => (openSlot = openSlot === s.slot ? -1 : s.slot)}
        >{s.label}{s.tier > 0 ? ` (${rarityName(s.tier)})` : ''}</button>
      {/each}
    </div>
    {#if slots.some((s) => s.slot === openSlot)}
      <GearSources slot={openSlot} {characterSlot} {region} {bossId} />
    {/if}
  </div>
{/snippet}

{#snippet adviceRow(step: AdviceStep)}
  {@const link = linkOf(step)}
  <li data-advice={step.kind}>
    <span>{step.text}</span>
    {#if link}<button class="btn-sm" onclick={link.go}>{link.label}</button>{/if}
  </li>
{/snippet}

{#if trouble && advice.length > 0}
  <div class="prep" data-testid="boss-advice" data-trouble={trouble}>
    <h4>{REASON[trouble]}</h4>
    <ul>{@render adviceRow(advice[0])}</ul>
    {#if advice.length > 1}
      <p class="dim tiny or">Or:</p>
      <ul>
        {#each advice.slice(1) as step (step.kind)}{@render adviceRow(step)}{/each}
      </ul>
    {/if}
  </div>
{/if}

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
      {#if readier}
        {@const build = readier}
        <li data-step="build">
          <span>
            <strong>Your build “{build.name}”</strong> has {build.ready} of {prep.of} pieces ready.
            <span class="dim">It may also change your attributes and skill tree. You see everything before you switch.</span>
          </span>
          <button
            class="btn-sm"
            data-testid="boss-build"
            data-ready={build.ready}
            onclick={() => requestScreen('character', { tab: buildTab(build.slot) })}
          >See build</button>
        </li>
      {/if}
      {#if wear.length > 0}
        <li data-step="wear">
          <span><strong>Wear from your chest:</strong> {withTier(wear)}</span>
          <button
            class="btn-sm"
            data-testid="boss-prep-wear"
            onclick={() => requestScreen('character', { tab: gearTab({ slot: wear[0].slot, region, bossId }) })}
          >Gear</button>
        </li>
      {/if}
      {#if fuse.length > 0}
        <li data-step="fuse">
          <span>
            <strong>Fuse up to {rarityName(prep.tier)}</strong>, or find a rarer one:
            {#if forgeLevel < prep.tier}
              <span class="dim">Your Forge fuses up to rarity {forgeLevel}; {rarityName(prep.tier)} is {prep.tier}.</span>
            {/if}
          </span>
          {#if forgeLevel < prep.tier}
            <button class="btn-sm" onclick={() => requestScreen('village')}>Raise the Forge</button>
          {:else}
            <button class="btn-sm" onclick={() => toForge('fusion')}>Forge</button>
          {/if}
          {@render ways(fuse)}
        </li>
      {/if}
      {#if find.length > 0}
        <li data-step="find">
          <span>
            <strong>Find region {region} gear.</strong>
            <span class="dim">The monsters of region {region} drop it.</span>
          </span>
          {#if hunt}
            <button class="btn-sm" onclick={hunt.go}>{hunt.name}</button>
          {/if}
          {@render ways(find)}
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

  .or {
    margin: 0.3rem 0;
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

  li > span .dim {
    display: block;
  }

  .ways {
    grid-column: 1 / -1;
    min-width: 0;
  }

  .slotchips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .chip {
    flex-shrink: 0;
    padding: 0.25rem 0.6rem;
    border-radius: 999px;
    background: var(--bg);
    background-image: none;
    box-shadow: none;
    font-size: 0.8rem;
  }

  .chip.on {
    border-color: var(--brass);
    font-weight: 700;
  }
</style>
