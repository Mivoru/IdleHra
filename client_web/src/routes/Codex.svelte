<script lang="ts">
  import { formatNumber } from '../lib/ui/format';
  import ScreenIntro from '../lib/ui/ScreenIntro.svelte';
  import { locationName } from '../lib/ui/locations';
  import { onMount } from 'svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { queryKeys, fetchCodex, fetchCodexRegions } from '../lib/net/rest';
  import { loadContent, REGION_COUNT, type ContentRegistry } from '../lib/net/content';
  import { playerState } from '../lib/stores/game';
  import Bar from '../lib/ui/Bar.svelte';
  import { huntMonster } from '../lib/ui/hunt';
  import MonsterPortrait from '../lib/ui/MonsterPortrait.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import QueryError from '../lib/ui/QueryError.svelte';
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';

  const codex = createQuery(() => ({ queryKey: queryKeys.codex, queryFn: fetchCodex }));

  let registry = $state<ContentRegistry | null>(null);
  onMount(async () => {
    registry = await loadContent().catch(() => null);
  });

  const snap = $derived($playerState);
  const unlockedRegion = $derived(Number(snap?.HighestUnlockedRegion) || 1);
  const byMonster = $derived(new Map((codex.data ?? []).map((e) => [e.MonsterId, e])));

  // Modul: region completion is a BITMASK on the hot path - bit `region`
  // (1-5, so bit 0 is never set) per completed region - not a count, so it is
  // read per bit rather than compared against a total. This read bit
  // (region - 1) until task 26, which went unnoticed only because no region
  // could be completed at all: region 1's "complete" would have lit up
  // region 2's heading.
  function regionComplete(regionIndex: number): boolean {
    return snap ? (snap.CompletedAreaFlags & (1 << (regionIndex + 1))) !== 0 : false;
  }

  const discovered = $derived((codex.data ?? []).filter((e) => e.Kills > 0).length);

  // Modul: region progress toward the PERMANENT loot-luck bonus a completed
  // region grants. The bitmask above says whether a region is done; this says
  // how far off the unfinished ones are, which is what makes it a goal rather
  // than a status light.
  const regionsQuery = createQuery(() => ({
    queryKey: queryKeys.codexRegions,
    queryFn: fetchCodexRegions,
  }));

  // THE ENDPOINT REPORTED TEN REGIONS. THIS GAME HAS FIVE. (Fixed server-side
  // in task 26 - it walks the five canonical regions now; the filter below is
  // kept as a cheap guard. The history, for why it was ever needed:)
  //
  // HandleCodexRegionsSnapshot groups monsters by ContentRegistry.
  // GetMonsterRegionTier, and RegionTier is NOT the canonical region - the
  // five real regions are the 25 canonical monsters, ids 91-115, five each.
  // Deriving regions from RegionTier is a mistake this project has made
  // before; content.ts records the canonical grouping for exactly this reason.
  //
  // So the server emits phantom regions 6-10, each showing 0/1000 kills that
  // can never be earned because no canonical monster belongs to them. Filtered
  // here rather than displayed, because ten bars of which five are unreachable
  // is worse than five that are all real.
  const regions = $derived((regionsQuery.data ?? []).filter((r) => r.RegionId <= REGION_COUNT));

  // The server writes `LootLuckBonusPct = isCompleted ? 1 : 0`, so the field
  // is zero for every region a player has not finished and cannot be used to
  // say what finishing one is worth. The reward is a flat 1% and that number
  // is named here, from that line, rather than read from a field that will
  // always be 0 at the moment the question is being asked.
  const LOOT_LUCK_PER_REGION_PCT = 1;

  const totalLootLuck = $derived(regions.filter((r) => r.IsCompleted).length * LOOT_LUCK_PER_REGION_PCT);
</script>

<div class="wrap">
  <ScreenBanner art="banner_codex" line="Know the beast before it knows you." />
  <section class="panel">
    <div class="head">
      <h2>Monster codex</h2>
      <span class="dim tiny">{discovered} of 25 encountered</span>
    </div>
    <!-- Modul: task 109 - this said "Only the 25 canonical monsters
         appear...", a note to a developer. What a player needs is what a codex
         level is FOR: CodexEngine.DamageMultiplierFor turns the level sum into
         damage against every monster, on a square root, so the first levels
         pay the most. -->
    <ScreenIntro key="codex">
      {#snippet lead()}Kills level each entry, and every level adds to your damage against all monsters.{/snippet}
      The first levels add the most.
      {#if regions.length > 0}
        A region is complete at {formatNumber(regions[0].RequiredKills)} kills
        of each ordinary monster and {formatNumber(regions[0].RequiredBossKills)}
        of its boss, and is worth +{LOOT_LUCK_PER_REGION_PCT}% loot luck for good.
      {/if}
      {#if totalLootLuck > 0}
        <span class="earned">+{totalLootLuck}% loot luck earned</span>
      {/if}
    </ScreenIntro>

    {#if codex.isPending}
      <Skeleton />
    {:else if codex.isError}
      <QueryError query={codex} what="the codex" />
    {:else if !registry}
      <p class="dim">Loading content...</p>
    {:else}
      {#each registry.regions as region, regionIndex}
        {@const progress = regions.find((r) => r.RegionId === regionIndex + 1)}
        <!-- Modul: task 109 - region completion used to be its own block of
             five bars above the codex, a phone screen of context before the
             subject. It lives on the region's own heading now: the weakest
             ordinary monster's count (what the server measures) and the boss. -->
        <h3>
          {locationName(regionIndex + 1)}
          {#if regionComplete(regionIndex) || progress?.IsCompleted}
            <span class="done">complete</span>
          {:else if progress}
            <span class="reg-progress">
              weakest {formatNumber(Math.min(progress.CurrentKills, progress.RequiredKills))}
              / {formatNumber(progress.RequiredKills)} &middot; boss
              {formatNumber(Math.min(progress.BossKills, progress.RequiredBossKills))}
              / {formatNumber(progress.RequiredBossKills)}
            </span>
          {/if}
        </h3>
        <ul class="entries">
          {#each region as monster (monster.Id)}
            {@const entry = byMonster.get(monster.Id)}
            <li class:unseen={!entry || entry.Kills === 0}>
              <div class="line">
                <!-- Unencountered monsters render as a silhouette, so the
                     codex reads as "something is here you have not met"
                     rather than as an empty row. -->
                <MonsterPortrait
                  monsterId={monster.Id}
                  name={monster.Name}
                  size="sm"
                  unknown={!entry || entry.Kills === 0}
                />
                <span class="name">{monster.Name}</span>
                <span class="dim tiny">
                  {#if entry && entry.Kills > 0}
                    <!-- "lv 0" read as a broken number; below the first
                         level the kill count says it all. -->
                    {#if entry.Level > 0}level {entry.Level}&nbsp;&middot;&nbsp;{/if}{formatNumber(entry.Kills)} kills
                  {:else}
                    never encountered
                  {/if}
                </span>
              </div>
              {#if entry && entry.Kills > 0}
                <!-- Theme accent, not --rarity-6: a purple bar read as an
                     item tier. The count sits beside it rather than across
                     the fill, where it straddled the colour edge. -->
                <Bar value={entry.Kills} max={Math.max(1, entry.NextLevelKills)} />
                <div class="dim tiny next">next level at {formatNumber(entry.NextLevelKills)}</div>
              {/if}
              <div class="dim tiny stats">
                <span>{formatNumber(monster.MaxHp)} HP &middot;
                {formatNumber(monster.AttackPower)} atk &middot;
                {formatNumber(monster.BaseXpReward)} xp</span>
                {#if regionIndex < unlockedRegion}
                  <button type="button" class="hunt" data-testid="codex-hunt" data-monster-id={monster.Id} aria-label={`Show ${monster.Name} on Combat`} onclick={() => huntMonster(monster.Id, 0)}>Fight on Combat</button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/each}
    {/if}
  </section>
</div>

<style>
  .wrap {
    padding: 1rem;
  }

  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
  }

  h2 {
    margin: 0 0 0.4rem;
    font-size: 1.05rem;
  }

  h3 {
    margin: 1.1rem 0 0.4rem;
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-dim);
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
  }

  .done {
    color: var(--good);
    text-transform: none;
    letter-spacing: 0;
  }

  .earned {
    color: var(--gold);
    text-transform: none;
    letter-spacing: 0;
    font-weight: 700;
  }

  .reg-progress {
    text-transform: none;
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
  }

  .next {
    margin-top: 0.15rem;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .small {
    font-size: 0.8rem;
    margin: 0 0 0.4rem;
  }
  .err {
    color: var(--danger-text);
  }

  .entries {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
    gap: 0.5rem;
  }

  .entries li {
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.45rem 0.55rem;
  }

  .entries li.unseen {
    opacity: 0.5;
  }

  .line {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.2rem;
  }

  /* The name takes the slack so the stats stay right-aligned now that a
     portrait sits at the start of the row. */
  .line .name {
    flex: 1;
    min-width: 0;
  }

  .name {
    font-weight: 600;
    font-size: 0.85rem;
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    column-gap: 0.6rem;
    margin-top: 0.2rem;
    font-variant-numeric: tabular-nums;
  }

  /* A 44px target that does not make the row taller. */
  .hunt {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin: -12px 0;
    padding: 0 2px;
    border: 0;
    background: none;
    box-shadow: none;
    color: var(--accent);
    font: inherit;
    text-decoration: underline;
    text-underline-offset: 0.15em;
  }
</style>
