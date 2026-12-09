<script lang="ts">
  import { formatNumber } from './format';
  // Modul: THE BOOK OF DEEDS, all five chapters.
  //
  // Chapter I is the onboarding: it replaces a three-step tooltip run that a
  // player could dismiss and never find again with something that stays put,
  // keeps count, and is still there tomorrow. Chapters II-V are what that
  // teaches into - the Forge, the hunt, the village, and the things only a
  // second season can reach.
  //
  // SERVER-DRIVEN, unlike the first pass. Completing a chapter awards a Seal
  // and a Seal grants +2 permanent skill points every season, forever, so the
  // deed definitions and the thresholds live on the server; this renders an
  // answer rather than computing one. See LONG_GAME_SPEC part 2.
  //
  // The list is always fully visible - finished deeds included. A checklist
  // that hides what you have done is a progress bar with extra steps, and
  // seeing four ticks above the one you are on is most of why a checklist
  // works at all.
  import { createQuery } from '@tanstack/svelte-query';
  import { playerState, pushLocalNotice } from '../stores/game';
  import { queryKeys, fetchDeeds, type DeedEntry, type LifetimeAchievement } from '../net/rest';
  import { bossChallengeKeys, fetchBossChallenges } from '../net/cosmetics';
  import { requestScreen } from '../stores/navigation';
  import Skeleton from './Skeleton.svelte';
  import { useQueryClient } from '@tanstack/svelte-query';
  import { fetchQuests, questKeys, type QuestStep } from '../net/quests';
  import { showMe } from '../stores/questSpotlight';
  import { questLineFinished, questProgress } from './questLine';
  import { claimQuestStep } from './questClaim';

  const book = createQuery(() => ({
    // Refetched when the snapshot's logic epoch moves, so a deed finished
    // mid-session ticks over without a reload. The server banks Seals on this
    // read, which is also why it must not be cached indefinitely.
    queryKey: queryKeys.deeds,
    queryFn: fetchDeeds,
    staleTime: 20_000,
  }));

  // Modul: THE QUEST LINE IS THE BOOK'S FIRST CHAPTER (owner A1, 2026-10-31).
  // The Book, the quest line and the lifetime achievements answered "what do I
  // do next" separately; the Book is the one list of goals now, and "Getting
  // started" is the quest line itself - same steps, same claim, same query as
  // the Home panel, which stays as the pointer to the next step.
  const client = useQueryClient();
  const quests = createQuery(() => ({ queryKey: questKeys.all, queryFn: fetchQuests }));
  const questLine = $derived(quests.data ?? null);
  const startedFinished = $derived(questLineFinished(questLine));
  // The same numbers Home's quest card shows (questProgress): done counts a
  // step whose reward is still waiting, and the waiting ones are said apart.
  const startedProgress = $derived(questLine ? questProgress(questLine) : null);
  let openStarted = $state(false);
  let claimingStep = $state('');
  async function claimStep(step: QuestStep) {
    if (claimingStep) return;
    claimingStep = step.Id;
    try {
      await claimQuestStep(client, step.Id);
    } finally {
      claimingStep = '';
    }
  }

  const data = $derived(book.data);
  const chapters = $derived(data?.Chapters ?? []);
  const lifetime = $derived(data?.Lifetime ?? []);
  const hidden = $derived(data?.Hidden ?? []);

  // Task 57: the boss challenges get one line in the book - how many of the
  // fifteen are met, and the way to the Combat screen where they live.
  const challenges = createQuery(() => ({ queryKey: bossChallengeKeys.all, queryFn: fetchBossChallenges }));
  const challengeTally = $derived.by(() => {
    const all = (challenges.data ?? []).flatMap((r) => r.Challenges);
    return { done: all.filter((c) => c.Completed).length, total: all.length };
  });

  /** The tier being worked on - the first not reached - or null when all are. */
  function nextTier(a: LifetimeAchievement) {
    return a.Tiers.find((t) => !t.Reached) ?? null;
  }

  // Monster Slayer is paid by the very read that notices it; say so once.
  let lifetimeAnnounced = false;
  $effect(() => {
    const paid = data?.LifetimeDiamondsPaidNow ?? 0;
    if (paid > 0 && !lifetimeAnnounced) {
      lifetimeAnnounced = true;
      pushLocalNotice(`Monster Slayer - ten thousand kills. +${paid} diamonds.`, 'info');
    }
  });

  // Modul: a Seal is a permanent, cross-season reward and the moment of
  // earning is most of it. The server reports which chapters were sealed by
  // THIS request, so the notice fires once rather than on every poll.
  let announced = $state(0);
  $effect(() => {
    const mask = data?.NewlySealedMask ?? 0;
    if (mask === 0 || mask === announced) return;
    announced = mask;

    for (const chapter of chapters) {
      if ((mask & (1 << (chapter.Index - 1))) === 0) continue;
      pushLocalNotice(
        `Seal earned - ${chapter.Title}. +${data?.SkillPointsPerSeal ?? 2} skill points, for good.`,
        'info',
      );
    }
  });

  // The one deed to point at: the first unfinished one of the first open
  // chapter. The ORDER is the teaching, so sending a player to "gather 100
  // wood" before they have won a fight would undo the point of having one.
  const upNext = $derived(
    chapters
      .filter((c) => c.IsOpen && !c.IsComplete)
      .flatMap((c) => c.Deeds)
      .find((d) => !d.Done) ?? null,
  );

  // Task 109: a SEALED chapter is history - all its deeds are done and its
  // Seal is banked - so it folds to its one-line header and opens on demand.
  // The book used to spend the first phone screens on five sealed lists of
  // struck-through lines above the chapter the player is actually on.
  let openSealed = $state<ReadonlySet<number>>(new Set());
  function toggleSealed(index: number) {
    const next = new Set(openSealed);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    openSealed = next;
  }

  function doneCount(deeds: DeedEntry[]): number {
    return deeds.filter((d) => d.Done).length;
  }

  // The snapshot is what most deeds move with, so a change to it is the cue to
  // ask again. Cheap: one request per twenty seconds at worst.
  const epoch = $derived($playerState ? Number($playerState.LogicEpochCounter) : 0);
  $effect(() => {
    void epoch;
    book.refetch?.();
  });
</script>

<section class="panel deeds">
  <header>
    <div>
      <h3>The Book of Deeds</h3>
      <p class="dim small">
        {#if data && data.SealCount > 0}
          {data.SealCount} {data.SealCount === 1 ? 'Seal' : 'Seals'} &middot;
          <strong>+{data.SkillPointsFromSeals} skill points, back after every rebirth</strong>
        {:else}
          Each chapter you finish is a Seal, and every Seal is
          +{data?.SkillPointsPerSeal ?? 2} skill points for good - a rebirth gives them back.
        {/if}
      </p>
    </div>
  </header>

  {#if book.isPending}
    <Skeleton rows={5} />
  {:else if book.isError}
    <p class="warn-line">The Book could not be read.</p>
  {:else}
    <!-- Achievements PR 1: the goals nearest done, the server's ranking. -->
    {#if (data?.Closest ?? []).length > 0}
      <div class="chapter closest" data-testid="deeds-closest">
        <div class="chead">
          <strong>Closest to done</strong>
          <span class="dim tiny">The goals you are nearest to finishing</span>
        </div>
        <ol>
          {#each data?.Closest ?? [] as goal (goal.Id)}
            <li>
              <div class="text">
                <strong>{goal.Title}</strong>
                <div class="meter" role="img" aria-label={`${goal.Current} of ${goal.Target}`}>
                  <span style={`width: ${(goal.Current / goal.Target) * 100}%`}></span>
                </div>
                <span class="count dim tiny">{formatNumber(goal.Current)} / {formatNumber(goal.Target)}</span>
              </div>
              {#if goal.Kind === 'deed'}
                <button class="go" onclick={() => requestScreen(goal.Screen)}>Go</button>
              {/if}
            </li>
          {/each}
        </ol>
      </div>
    {/if}

    {#if questLine}
      <div class="chapter" data-testid="deeds-getting-started">
        <div class="chead">
          <strong>Getting started</strong>
          <span class="dim tiny">The quest line - each step pays gold and materials</span>
          <span class="tally" class:complete={startedFinished}>{startedProgress?.done} / {startedProgress?.total}</span>
          {#if (startedProgress?.waiting ?? 0) > 0}
            <span class="dim tiny" data-testid="deeds-started-waiting">{startedProgress?.waiting} to claim</span>
          {/if}
          {#if startedFinished}
            <button class="fold" aria-expanded={openStarted} onclick={() => (openStarted = !openStarted)}>
              {openStarted ? 'Hide steps' : 'Show steps'}
            </button>
          {/if}
        </div>
        {#if !startedFinished || openStarted}
          <ol>
            {#each questLine.Steps as step (step.Id)}
              <li class:done={step.State === 'claimed'} class:next={step.Claimable}>
                <span class="mark" aria-hidden="true">
                  {#if step.State === 'claimed'}
                    <svg class="tick" viewBox="0 0 12 12">
                      <path d="M2 6.5 L4.8 9.2 L10 3.4" fill="none" stroke="currentColor"
                            stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  {/if}
                </span>
                <div class="text">
                  <strong>{step.Title}</strong>
                  {#if step.State === 'available'}
                    <p class="body">{step.Explanation}</p>
                  {:else if step.State === 'locked'}
                    <p class="body dim">Locked: {step.UnlockHint}</p>
                  {/if}
                </div>
                {#if step.Claimable}
                  <button class="go" data-testid="deeds-quest-claim" disabled={claimingStep !== ''} onclick={() => claimStep(step)}>Claim</button>
                {:else if step.State === 'available'}
                  <button class="go" onclick={() => showMe(step)}>Show me</button>
                {/if}
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    {:else if quests.isError}
      <p class="warn-line">The quest line could not be read.</p>
    {/if}

    {#each chapters as chapter (chapter.Index)}
      <div class="chapter" class:locked={!chapter.IsOpen}>
        <div class="chead">
          <strong>{chapter.Title}</strong>
          <span class="dim tiny">
            {#if chapter.HasSeal}
              sealed &middot; {chapter.Reward}
            {:else if !chapter.IsOpen}
              {chapter.OpensWhen}
            {:else}
              {chapter.Reward}
            {/if}
          </span>
          <span class="tally" class:complete={chapter.IsComplete}>
            {doneCount(chapter.Deeds)} / {chapter.Deeds.length}
          </span>
          {#if chapter.HasSeal}
            <button
              class="fold"
              aria-expanded={openSealed.has(chapter.Index)}
              onclick={() => toggleSealed(chapter.Index)}
            >{openSealed.has(chapter.Index) ? 'Hide deeds' : 'Show deeds'}</button>
          {/if}
        </div>

        {#if chapter.IsOpen && (!chapter.HasSeal || openSealed.has(chapter.Index))}
          <ol>
            {#each chapter.Deeds as deed (deed.Id)}
              {@const isNext = upNext?.Id === deed.Id}
              <li class:done={deed.Done} class:next={isNext}>
                <span class="mark" aria-hidden="true">
                  {#if deed.Done}
                    <svg class="tick" viewBox="0 0 12 12">
                      <path d="M2 6.5 L4.8 9.2 L10 3.4" fill="none" stroke="currentColor"
                            stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  {/if}
                </span>

                <div class="text">
                  <strong>{deed.Title}</strong>
                  <!-- The instruction is only useful while it is the thing to
                       do. Once done it is noise, and thirty paragraphs of
                       finished advice would bury the one line that matters. -->
                  {#if !deed.Done}
                    <p class="body">{deed.Body}</p>
                  {/if}

                  <!-- EVERY DEED SHOWS A NUMBER. The old tiered achievements
                       returned 0 from GetNextTierTarget for most ids and drew
                       "0 / MAX"; a deed without a number does not exist. -->
                  {#if deed.Target > 1 && !deed.Done}
                    <div class="meter" role="img" aria-label={`${deed.Current} of ${deed.Target}`}>
                      <span style={`width: ${(deed.Current / deed.Target) * 100}%`}></span>
                    </div>
                    <span class="count dim tiny">
                      {formatNumber(deed.Current)} / {formatNumber(deed.Target)}
                    </span>
                  {/if}
                </div>

                {#if !deed.Done}
                  <button class="go" onclick={() => requestScreen(deed.Screen)}>Go</button>
                {/if}
              </li>
            {/each}
          </ol>
        {/if}
      </div>
    {/each}

    <!-- Task 57: THE LIFETIME CHAPTER. The four tiered achievements, which
         used to be a separate panel with claim buttons - and a claim paid the
         three auto-paid ones a second time. Every tier here pays itself the
         moment it is reached; there is nothing to press. -->
    {#if lifetime.length > 0}
      <div class="chapter lifetime" data-testid="deeds-lifetime">
        <div class="chead">
          <strong>Lifetime</strong>
          <span class="dim tiny">Named tiers, paid in diamonds the moment you reach them</span>
          <span class="tally">
            {lifetime.reduce((n, a) => n + a.CompletedTier, 0)} / {lifetime.reduce((n, a) => n + a.Tiers.length, 0)}
          </span>
        </div>
        <ol>
          {#each lifetime as a (a.Id)}
            {@const next = nextTier(a)}
            <li class:done={next === null}>
              <div class="text">
                <strong>{a.Title}</strong>
                <!-- Task 109: a one-tier achievement named after itself read
                     "Monster Slayer / [Monster Slayer]". The chips only earn
                     their place when there is a ladder to show. -->
                {#if a.Tiers.length > 1 || a.Tiers[0]?.Name !== a.Title}
                  <div class="tiers">
                    {#each a.Tiers as t (t.Name)}
                      <span class="tier" class:reached={t.Reached} title={`${t.Goal} - ${t.Diamonds} diamonds`}>{t.Name}</span>
                    {/each}
                  </div>
                {/if}
                {#if next}
                  <p class="body">Next: <strong>{next.Name}</strong> - {next.Goal}. Pays {next.Diamonds} diamonds.</p>
                  {#if a.Progress > 0}
                    <span class="sofar dim tiny">So far: {formatNumber(a.Progress)}</span>
                  {/if}
                {:else}
                  <p class="body">Every tier reached.</p>
                {/if}
              </div>
            </li>
          {/each}
        </ol>
      </div>
    {/if}

    {#if challengeTally.total > 0}
      <div class="chapter" data-testid="deeds-boss-challenges">
        <div class="chead">
          <strong>Boss challenges</strong>
          <span class="dim tiny">Three per region boss - each pays a cosmetic chest once</span>
          <span class="tally" class:complete={challengeTally.done === challengeTally.total}>
            {challengeTally.done} / {challengeTally.total}
          </span>
        </div>
        <button class="go wide" onclick={() => requestScreen('combat')}>See them under each region on Combat</button>
      </div>
    {/if}

    <!-- Task 57: HIDDEN DEEDS. The category says where to look; the rest is
         the surprise. -->
    {#if hidden.length > 0}
      <div class="chapter" data-testid="deeds-hidden">
        <div class="chead">
          <strong>Hidden deeds</strong>
          <span class="dim tiny">Nobody tells you what these are until you have done them</span>
          <span class="tally">{hidden.filter((h) => h.Done).length} / {hidden.length}</span>
        </div>
        <ol>
          {#each hidden as h (h.Id)}
            <li class:found={h.Done}>
              <span class="mark" aria-hidden="true">
                {#if h.Done}
                  <svg class="tick" viewBox="0 0 12 12">
                    <path d="M2 6.5 L4.8 9.2 L10 3.4" fill="none" stroke="currentColor"
                          stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                {/if}
              </span>
              <div class="text">
                <strong>{h.Title}</strong>
                {#if h.Done}<p class="body">{h.Body}</p>{/if}
              </div>
              <span class="category dim tiny">{h.Category}</span>
            </li>
          {/each}
        </ol>
      </div>
    {/if}
  {/if}
</section>

<style>
  .deeds {
    display: grid;
    gap: 0.6rem;
  }

  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.6rem;
  }

  h3 {
    margin: 0 0 0.1rem;
  }

  header p {
    margin: 0;
    max-width: 46ch;
  }

  .chapter {
    border-top: 1px solid var(--border);
    padding-top: 0.5rem;
  }

  /* A locked chapter still shows its name and its price - knowing what is
     ahead is the point of a book with chapters. */
  .chapter.locked {
    opacity: 0.55;
  }

  .chead {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
    gap: 0.2rem 0.5rem;
  }

  .chead .dim {
    grid-column: 1;
  }

  .chead .tally {
    grid-row: 1 / span 2;
    grid-column: 2;
  }

  .tally {
    padding: 0.1rem 0.45rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-variant-numeric: tabular-nums;
    font-size: 0.8rem;
    color: var(--text-dim);
    align-self: center;
  }

  .tally.complete {
    border-color: var(--brass);
    color: var(--brass-lit);
  }

  ol {
    list-style: none;
    margin: 0.4rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.3rem;
  }

  li {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.35rem 0.5rem;
    border: 1px solid transparent;
    border-radius: var(--radius);
  }

  li.next {
    border-color: var(--brass);
    background: rgba(0, 0, 0, 0.04);
  }

  /* Task 109: a done deed is quiet - one dim line, no strike-through shouting
     across the row. The tick says it is done. */
  li.done {
    padding-block: 0.1rem;
  }

  li.done .text strong {
    color: var(--text-dim);
    font-weight: 400;
    font-size: 0.85rem;
  }

  .fold {
    grid-column: 1 / -1;
    justify-self: start;
    min-height: 44px;
    padding: 0.1rem 0.6rem;
    font-size: 0.8rem;
    background: transparent;
    border-color: transparent;
    color: var(--text-dim);
    text-decoration: underline;
  }

  .mark {
    width: 1rem;
    flex: none;
    color: var(--brass-lit);
  }

  .text {
    display: grid;
    gap: 0.15rem;
    min-width: 0;
    flex: 1;
  }

  .body {
    margin: 0;
    font-size: 0.8rem;
    color: var(--text-dim);
  }

  /* Task 109: the meter has a TRACK. On the parchment panel --bg vanished, so
     a deed at 3% showed as a speck with nothing to be 3% of. */
  .meter {
    height: 6px;
    background: rgba(0, 0, 0, 0.32);
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.35);
    border-radius: 3px;
    overflow: hidden;
  }

  .meter span {
    display: block;
    height: 100%;
    background: var(--brass);
  }

  .count {
    font-variant-numeric: tabular-nums;
  }

  .go {
    flex: none;
    font: inherit;
    font-size: 0.75rem;
    padding: 0.2rem 0.5rem;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    cursor: pointer;
  }

  .tiers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .tier {
    font-size: var(--fs-xs);
    padding: 0.05rem 0.4rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    color: var(--text-dim);
  }

  .tier.reached {
    border-color: var(--brass);
    color: var(--brass-lit);
    font-weight: 700;
  }

  .category {
    flex: none;
    align-self: center;
  }

  li.found .text strong {
    color: var(--brass-lit);
  }

  .go.wide {
    margin-top: 0.4rem;
    min-height: 44px;
  }

  .small {
    font-size: 0.85rem;
  }

  .warn-line {
    color: var(--warn);
    font-size: 0.85rem;
  }

  /* A drawn tick rather than U+2713: the glyph is absent from some stacks and
     falls back to a box, which on a finished deed reads as an error. */
  .tick {
    width: 0.9em;
    height: 0.9em;
  }
</style>
