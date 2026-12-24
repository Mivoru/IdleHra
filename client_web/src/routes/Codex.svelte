<script lang="ts">
  import { formatNumber } from '../lib/ui/format';
  import ScreenIntro from '../lib/ui/ScreenIntro.svelte';
  import { locationName } from '../lib/ui/locations';
  import { onMount } from 'svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import {
    queryKeys, fetchBreedingRoster, fetchCodex, fetchCodexPlan, fetchCodexRegions, fetchCombatProjection,
    type RegionProgress,
  } from '../lib/net/rest';
  import { loadContent, REGION_COUNT, type ContentRegistry } from '../lib/net/content';
  import { connectionStatus, playerState } from '../lib/stores/game';
  import { selectedCharacterSlot } from '../lib/stores/selectedCharacter';
  import { bestPick } from '../lib/ui/huntingEstimate';
  import { codexPick, codexTrade, farms, fightingTime, multiplierText, regionGoal, regionGoalText } from '../lib/ui/codexPlan';
  import { workerName, workersOf } from '../lib/ui/workers';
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

  // Modul: THE CODEX AS A CHOICE (2026-12-24). It multiplies every hit and
  // every harvest, and a level is ten kills of ANY monster, so what is hunted
  // decides how fast both grow - and this screen named neither figure. The bar
  // it did draw ran to the next ten kills, nearly full for ever after the first
  // hundred. The pace is the picked character's own, from the projection Combat
  // reads (one shared query), so the two screens cannot disagree about a fight.
  const workers = $derived(workersOf(snap));
  const chosen = $derived(workers.find((w) => w.slot === $selectedCharacterSlot) ?? workers[0] ?? null);
  const planSlot = $derived((chosen?.slot ?? 1) - 1);
  const live = $derived($connectionStatus.phase === 'live');
  const roster = createQuery(() => ({ queryKey: queryKeys.breedingRoster, queryFn: fetchBreedingRoster, staleTime: 60_000 }));
  const nameById = $derived(new Map((roster.data ?? []).map((c) => [c.CharacterId, c.Name])));

  const planQuery = createQuery(() => ({
    queryKey: queryKeys.codexPlan(planSlot),
    queryFn: () => fetchCodexPlan(planSlot),
    enabled: live,
    staleTime: 30_000,
    refetchInterval: 60_000,
  }));
  const projection = createQuery(() => ({
    queryKey: queryKeys.combatProjection(planSlot),
    queryFn: () => fetchCombatProjection(planSlot),
    enabled: live,
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
  }));
  const plan = $derived(planQuery.data ?? null);
  const planOf = $derived(new Map((plan?.Monsters ?? []).map((m) => [m.MonsterId, m])));
  const estimates = $derived(new Map((projection.data?.Monsters ?? []).map((e) => [e.MonsterId, e])));
  const hasFood = $derived(
    snap ? Number(snap.Food1_Count) + Number(snap.Food2_Count) + Number(snap.Food3_Count) > 0 : false,
  );
  const openIds = $derived(new Set((registry?.regions ?? []).slice(0, unlockedRegion).flat().map((m) => m.Id)));
  const canFarm = (monsterId: number) => farms(estimates.get(monsterId), (id) => openIds.has(id), hasFood);
  const pick = $derived(plan ? codexPick(plan, estimates, (id) => openIds.has(id), hasFood) : null);
  const pickMonster = $derived(pick ? (registry?.monsters.get(pick.MonsterId) ?? null) : null);
  // Combat's own "best XP/h", asked the way Combat asks it.
  const bestXpId = $derived(bestPick(estimates.values(), (id) => openIds.has(id), hasFood));
  const trade = $derived(
    pick && bestXpId !== null
      ? codexTrade(estimates.get(pick.MonsterId), estimates.get(bestXpId), registry?.monsters.get(bestXpId)?.Name ?? 'the best')
      : null,
  );
  const farmsAny = $derived([...openIds].some(canFarm));

  /** What the region asks of one of its five: the boss, last of them, has its own number. */
  function required(progress: RegionProgress | undefined, index: number): number {
    if (!progress) return 0;
    return index === 4 ? progress.RequiredBossKills : progress.RequiredKills;
  }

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
      Any monster counts: {plan?.KillsPerLevel ?? 10} kills are one level. The first levels add the most, and all of
      it stays after a rebirth.
      {#if regions.length > 0}
        A region is complete at {formatNumber(regions[0].RequiredKills)} kills
        of each ordinary monster and {formatNumber(regions[0].RequiredBossKills)}
        of its boss, and is worth +{LOOT_LUCK_PER_REGION_PCT}% loot luck for good.
      {/if}
      {#if totalLootLuck > 0}
        <span class="earned">+{totalLootLuck}% loot luck earned</span>
      {/if}
    </ScreenIntro>

    {#if plan}
      <section class="plan" data-testid="codex-plan" aria-label="What your codex gives">
        <dl>
          <div>
            <dt>Damage against every monster</dt>
            <dd data-testid="codex-damage">{multiplierText(plan.DamageMultiplier)}</dd>
          </div>
          <div>
            <dt>Rolls on every harvest</dt>
            <dd>
              {multiplierText(plan.YieldMultiplier)}
              <span class="dim tiny">{plan.YieldMultiplier >= plan.MaxYieldMultiplier ? 'the most it gives' : `up to ${multiplierText(plan.MaxYieldMultiplier)}`}</span>
            </dd>
          </div>
        </dl>
        {#if pick && pickMonster}
          <div class="pick" data-testid="codex-pick" data-monster-id={pick.MonsterId}>
            <MonsterPortrait monsterId={pickMonster.Id} name={pickMonster.Name} size="sm" />
            <!-- Two lines on a phone, and no order given: the fastest codex is
                 often a weak monster, so what it costs in XP stands under it. -->
            <p>
              <span>Fastest damage: <strong>{pickMonster.Name}</strong>, {multiplierText(pick.DamageAfterHour)} in 1 h</span>
              {#if trade}<span class="dim" data-testid="codex-trade" data-best-id={bestXpId}>{trade}</span>{/if}
            </p>
            <button type="button" class:primary={pick.MonsterId === bestXpId} data-testid="codex-pick-go" onclick={() => huntMonster(pickMonster.Id, 0)}>
              Show on Combat
            </button>
            {#if chosen && workers.length > 1}<span class="dim tiny">at {workerName(chosen, nameById)}'s pace</span>{/if}
          </div>
        {:else if projection.data && !farmsAny}
          <p class="dim small">No open monster is a fight you can keep up right now. Food in the larder or better gear changes that.</p>
        {:else if projection.data}
          <p class="dim small">Your codex is so far along that an hour hardly moves it. The regions below still pay loot luck.</p>
        {/if}
      </section>
    {/if}

    {#if codex.isPending}
      <Skeleton />
    {:else if codex.isError}
      <QueryError query={codex} what="the codex" />
    {:else if !registry}
      <p class="dim">Loading content...</p>
    {:else}
      {#each registry.regions as region, regionIndex (regionIndex)}
        {@const progress = regions.find((r) => r.RegionId === regionIndex + 1)}
        {@const planned = region.map((m) => planOf.get(m.Id)).filter((m) => m !== undefined)}
        <!-- Modul: task 109 - region completion lives on the region's own
             heading: how many of the five are done, and the fighting left. -->
        <h3>
          {locationName(regionIndex + 1)}
          {#if regionComplete(regionIndex) || progress?.IsCompleted}
            <span class="done">complete</span>
          {:else if planned.length > 0}
            <span class="reg-progress" data-testid="codex-region-goal">
              {regionGoalText(regionGoal(planned, canFarm), regionIndex < unlockedRegion && estimates.size > 0)}
            </span>
          {/if}
        </h3>
        <ul class="entries">
          {#each region as monster, index (monster.Id)}
            {@const entry = byMonster.get(monster.Id)}
            {@const kills = entry?.Kills ?? 0}
            {@const goal = required(progress, index)}
            {@const ahead = planOf.get(monster.Id)}
            <!-- Dimmed only where it cannot be fought: in an open region the row
                 carries advice, and the silhouette already says "not met". -->
            <li class:unseen={kills === 0 && regionIndex >= unlockedRegion}>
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
              {#if goal > 0 && kills > 0}
                <Bar value={kills} max={goal} size="sm" tone={kills >= goal ? 'good' : 'accent'} ariaLabel={`${monster.Name}: kills for the region`} />
              {/if}
              {#if goal > 0 && regionIndex < unlockedRegion}
                <div class="dim tiny next" data-testid="codex-goal">
                  {#if kills >= goal}
                    done for the region
                  {:else}
                    {formatNumber(kills)} / {formatNumber(goal)} for the region{#if ahead && canFarm(monster.Id)}, about
                      {fightingTime(ahead.SecondsToRequired)} left{:else if estimates.size > 0}, not one you can farm now{/if}
                  {/if}
                </div>
              {/if}
              {#if plan && ahead && canFarm(monster.Id) && multiplierText(ahead.DamageAfterHour) !== multiplierText(plan.DamageMultiplier)}
                <div class="tiny next" data-testid="codex-hour">an hour here: damage {multiplierText(ahead.DamageAfterHour)}</div>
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

  .plan {
    display: grid;
    gap: 0.6rem;
    margin: 0.4rem 0 0.8rem;
    padding: 0.6rem 0.7rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .plan p {
    margin: 0;
    font-size: 0.85rem;
  }

  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1.6rem;
    margin: 0;
  }

  dt {
    font-size: var(--fs-xs);
    color: var(--text-dim);
  }

  dd {
    margin: 0;
    font-size: 1.1rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  dd .tiny {
    font-weight: 400;
  }

  .pick {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.7rem;
  }

  .pick p {
    flex: 1 1 12rem;
  }

  .pick p span {
    display: block;
  }

  /* The sentence gets the whole width of a phone: two lines, not four. */
  @media (max-width: 40rem) {
    .pick :global(.portrait) {
      display: none;
    }

    .pick p {
      flex-basis: 100%;
      font-size: 0.8rem;
    }
  }

  .next {
    margin-top: 0.15rem;
    font-variant-numeric: tabular-nums;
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
