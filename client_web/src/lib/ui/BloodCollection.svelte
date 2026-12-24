<script lang="ts">
  // Modul: BLOOD GOALS, the collection (1.154.0). See lib/ui/bloodGoal.ts for
  // the rules: everything shown here is read from the server (the carried mask,
  // the sources, the catalogue); this component only lays it out and stores
  // the goal. Races are shown (which ones the family tree has had and how a
  // missing one is unlocked) but are not a goal: see raceCollection.
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchBreedingRoster, queryKeys, type FamilySummary, type TraitDefinition } from '../net/rest';
  import { requestScreen } from '../stores/navigation';
  import {
    bloodCollection,
    bloodGoalFor,
    bloodGoals,
    canBeGoal,
    carriersOf,
    currentAccountId,
    raceCollection,
    raceRouteLines,
    sourceLines,
    writeBloodGoal,
    type BloodEntry,
    type RaceEntry,
  } from './bloodGoal';
  import { rarityClass } from './traits';
  import { PREF_BREEDING_PURPOSE } from './bloodWork';
  import { writePref } from '../net/prefs';
  import { loadRaceDescriptions, raceKeys } from '../net/races';
  import { playerState } from '../stores/game';
  import RaceIcon from './RaceIcon.svelte';

  interface Props {
    summary: FamilySummary | undefined;
    catalogue: readonly TraitDefinition[];
  }

  const { summary, catalogue }: Props = $props();

  const accountId = currentAccountId();
  const collection = $derived(bloodCollection(summary, catalogue));
  const goalId = $derived(bloodGoalFor($bloodGoals, accountId));
  const goal = $derived(collection.entries.find((e) => e.trait.Id === goalId) ?? null);

  // Who carries the goal NOW: the living roster, which Breeding pairs from.
  const roster = createQuery(() => ({ queryKey: queryKeys.breedingRoster, queryFn: fetchBreedingRoster }));
  const carriers = $derived(carriersOf(roster.data ?? [], goal ? goal.trait.Id : null));

  const groups = $derived(
    (['Common', 'Rare', 'Legendary', 'Flaw'] as const)
      .map((rarity) => ({ rarity, entries: collection.entries.filter((e) => e.trait.Rarity === rarity) }))
      .filter((g) => g.entries.length > 0),
  );

  // Races: content (fetched once per page) plus the live unlock mask. A
  // session whose state stream has not arrived yet has no mask: "not known yet".
  const raceDescriptions = createQuery(() => ({ queryKey: raceKeys.descriptions, queryFn: loadRaceDescriptions, staleTime: Infinity }));
  const unlockedMask = $derived($playerState ? $playerState.UnlockedRaceBitmask : null);
  const races = $derived(raceCollection(summary, raceDescriptions.data ?? [], unlockedMask));
  const racesCarried = $derived(races.filter((r) => r.state === 'carried').length);

  function raceStateLine(entry: RaceEntry): string {
    if (entry.state === 'unknown') return 'Not known yet';
    if (entry.state === 'missing') return 'Not yet in your family tree';
    return `Known to your family tree · ${entry.members} ${entry.members === 1 ? 'member' : 'members'}`;
  }

  const UNLOCK_WORD: Record<string, string> = {
    default: 'every account has it',
    unlocked: 'unlocked',
    locked: 'locked',
    unknown: 'unlock not known yet',
  };

  const GROUP_TITLE: Record<string, string> = { Common: 'Common', Rare: 'Rare', Legendary: 'Legendary', Flaw: 'Flaws' };

  function stateLine(entry: BloodEntry): string {
    if (entry.state === 'unknown') return 'Not known yet';
    if (entry.isFlaw) return entry.state === 'carried' ? 'Known to your family tree' : 'Not in your family tree';
    return entry.state === 'carried' ? 'Known to your family tree' : 'Not yet in your family tree';
  }

  function toggleGoal(entry: BloodEntry) {
    if (!canBeGoal(entry.trait)) return;
    writeBloodGoal(accountId, goalId === entry.trait.Id ? null : entry.trait);
  }

  /** Coming from the goal, Breeding ranks its pairs by the goal. */
  function openForGoal() {
    writePref(PREF_BREEDING_PURPOSE, 'trait');
    requestScreen('breeding');
  }
</script>

<div class="blood" data-testid="blood">
  <p class="dim small">
    The heritable traits and the epic form, as far as they are <strong>known to your family tree</strong>:
    everyone born since the chronicle began. Pick one trait as your blood goal and Breeding marks who carries it.
  </p>

  {#if !collection.known}
    <p class="unknown" data-testid="blood-unknown" role="status">
      Not known yet: the server has not said which traits your family tree carries. This is not the
      same as carrying none.
    </p>
  {:else}
    <p class="tally-line" data-testid="blood-count">
      <strong>{collection.carriedCount}</strong> of {collection.goalable} traits known to your family tree
    </p>
  {/if}

  <section class="goal" data-testid="blood-goal" data-trait-id={goal?.trait.Id ?? ''}>
    {#if accountId === null}
      <p class="dim small">Sign in to keep a blood goal.</p>
    {:else if goal}
      <p>
        Blood goal: <span class="trait {rarityClass(goal.trait.Rarity)}">{goal.trait.Name}</span>
        <span class="dim small">· {stateLine(goal)}</span>
      </p>
      {#if roster.data}
        <p class="small" data-testid="blood-goal-carriers" data-count={carriers.length}>
          {#if carriers.length === 0}
            Nobody in your roster carries it now.
          {:else}
            Carried now by {carriers.map((c) => c.Name).join(', ')}.
          {/if}
        </p>
      {:else if roster.isError}
        <p class="small dim" data-testid="blood-goal-carriers-error">Who carries it now could not be read. Try again in a moment.</p>
      {/if}
      <div class="actions">
        <button type="button" data-testid="blood-open-breeding" onclick={openForGoal}>Open Breeding</button>
        <button type="button" data-testid="blood-goal-clear" onclick={() => writeBloodGoal(accountId, null)}>Clear the goal</button>
      </div>
    {:else}
      <p class="dim small">No blood goal yet. Pick a trait below to aim your breeding at it.</p>
    {/if}
  </section>

  <section class="epic" data-testid="blood-epic" data-state={collection.epic}>
    <span class="glyph" class:silhouette={collection.epic !== 'carried'} aria-hidden="true">✦</span>
    <span>
      <strong>Epic form</strong>
      <span class="dim small">
        {#if collection.epic === 'carried'}
          Known to your family tree.
        {:else if collection.epic === 'missing'}
          Not yet in your family tree. Any breeding can bring an epic child; a pair's preview shows the odds.
        {:else}
          Not known yet.
        {/if}
      </span>
    </span>
  </section>

  <section class="group races" data-testid="blood-races">
    <h3>Races</h3>
    {#if raceDescriptions.isPending}
      <p class="dim small">Loading the races...</p>
    {:else if raceDescriptions.isError && raceDescriptions.data === undefined}
      <p class="dim small" data-testid="blood-races-error">The races could not be read. Try again in a moment.</p>
    {:else}
      {#if collection.known && summary}
        <p class="dim small" data-testid="blood-races-count">
          <strong>{racesCarried}</strong> of {races.length} races known to your family tree
        </p>
      {/if}
      <ul>
        {#each races as race (race.raceId)}
          {@const lines = race.state === 'carried' ? [] : raceRouteLines(race)}
          <li
            class="entry race"
            class:silhouette={race.state !== 'carried'}
            data-testid="blood-race"
            data-race-id={race.raceId}
            data-state={race.state}
            data-unlock={race.unlock}
          >
            <div class="head">
              <span class="race-name">
                <span class:faded={race.state !== 'carried'}><RaceIcon raceId={race.raceId} /></span>
                <strong>{race.name}</strong>
              </span>
              <span class="state small" data-testid="blood-race-state">{raceStateLine(race)}</span>
            </div>
            <p class="small dim unlock" data-testid="blood-race-unlock">Race: {UNLOCK_WORD[race.unlock]}</p>
            {#if race.state !== 'carried'}
              {#if lines.length > 0}
                <ul class="sources small" data-testid="blood-race-route" aria-label="How it can join your family">
                  {#each lines as line (line)}<li>{line}</li>{/each}
                </ul>
              {:else if !race.routeKnown}
                <p class="sources small dim" data-testid="blood-race-route-unknown">How it joins: not known yet.</p>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {#each groups as group (group.rarity)}
    <section class="group" data-rarity={group.rarity}>
      <h3>{GROUP_TITLE[group.rarity]}</h3>
      <ul>
        {#each group.entries as entry (entry.trait.Id)}
          {@const isGoal = goalId === entry.trait.Id}
          <li
            class="entry"
            class:silhouette={entry.state !== 'carried'}
            class:flaw={entry.isFlaw}
            class:is-goal={isGoal}
            data-testid="blood-trait"
            data-trait-id={entry.trait.Id}
            data-state={entry.state}
            data-goal={isGoal ? 'true' : 'false'}
          >
            <div class="head">
              <span class="trait {rarityClass(entry.trait.Rarity)}">{entry.state === 'carried' ? '' : '? '}{entry.trait.Name}</span>
              <span class="state small" data-testid="blood-trait-state">{stateLine(entry)}</span>
            </div>
            <p class="desc small">{entry.trait.Description}</p>
            {#if entry.state !== 'carried' || entry.isFlaw}
              {@const lines = sourceLines(entry.source)}
              {#if lines.length > 0}
                <ul class="sources small" data-testid="blood-trait-sources" aria-label="How it can arrive">
                  {#each lines as line (line)}<li>{line}</li>{/each}
                </ul>
              {:else}
                <p class="sources small dim" data-testid="blood-trait-sources-unknown">How it arrives: not known yet.</p>
              {/if}
            {/if}
            {#if entry.isFlaw}
              <p class="warn small">A flaw weakens whoever carries it. It cannot be a goal.</p>
            {:else if accountId !== null}
              <button
                type="button"
                class="goal-btn"
                data-testid="blood-goal-toggle"
                aria-pressed={isGoal}
                aria-label={isGoal ? `${entry.trait.Name} is your blood goal; clear it` : `Make ${entry.trait.Name} your blood goal`}
                onclick={() => toggleGoal(entry)}
              >
                {isGoal ? 'Your goal ✓' : 'Set as goal'}
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<style>
  .blood {
    display: grid;
    gap: 0.8rem;
  }

  .unknown {
    border: 1px dashed var(--border);
    border-radius: var(--radius);
    padding: 0.6rem;
    color: var(--text-dim);
  }

  .tally-line {
    margin: 0;
  }

  .goal,
  .epic {
    border: 1px solid var(--brass);
    border-radius: var(--radius);
    padding: 0.6rem 0.7rem;
    display: grid;
    gap: 0.4rem;
  }

  .goal p {
    margin: 0;
  }

  .epic {
    grid-template-columns: auto 1fr;
    align-items: center;
    border-color: var(--border);
  }

  .epic > span:last-child {
    display: grid;
    gap: 0.1rem;
  }

  .glyph {
    font-size: 1.4rem;
    color: var(--brass-lit);
  }

  .glyph.silhouette {
    color: var(--text-dim);
    opacity: 0.45;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .actions button,
  .goal-btn {
    min-height: 44px;
    padding: 0 0.8rem;
  }

  .group h3 {
    margin: 0 0 0.4rem;
    font-size: 0.95rem;
  }

  .group > ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
    gap: 0.5rem;
  }

  .entry {
    display: grid;
    gap: 0.35rem;
    align-content: start;
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.55rem;
    background: var(--bg);
  }

  .entry.silhouette {
    border-style: dashed;
  }

  .entry.silhouette .trait,
  .entry.silhouette .desc {
    opacity: 0.85;
  }

  .entry.flaw {
    border-color: var(--danger);
  }

  .entry.is-goal {
    border-color: var(--brass-lit);
    box-shadow: 0 0 0 1px var(--brass-lit) inset;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.3rem;
  }

  .state {
    color: var(--text-dim);
  }

  .desc,
  .warn {
    margin: 0;
  }

  .warn {
    color: var(--danger-text);
  }

  .sources {
    margin: 0;
    padding-left: 1.1rem;
    color: var(--text-dim);
  }

  .trait {
    display: inline-flex;
    align-items: center;
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.2;
    padding: 0.15rem 0.5rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .trait-common {
    color: var(--text-dim);
  }
  .trait-rare {
    border-color: #4a7fc1;
    color: #6f9fd8;
  }
  .trait-legendary {
    border-color: var(--brass);
    color: var(--brass-lit);
  }
  .trait-flaw {
    border-color: var(--danger);
    color: var(--danger-text);
  }

  .small {
    font-size: 0.85rem;
  }

  .race-name {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .faded {
    opacity: 0.45;
    filter: grayscale(1);
  }

  .unlock {
    margin: 0;
  }

  .dim {
    color: var(--text-dim);
  }
</style>
