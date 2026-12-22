<script lang="ts">
  import Money from './Money.svelte';
  // Modul: THE PREVIEW IS THE TEACHING MOMENT.
  //
  // Breeding is the densest system in the game and had the least explanation.
  // A separate help page would not have fixed that, because the moment a player
  // wants to understand breeding is the moment they are choosing between two
  // partners - so the explanation belongs where the choice is made, attached to
  // the actual numbers of the actual pair.
  //
  // 2026-10-14: the aptitude bands moved to ChildForecast, which draws them;
  // this keeps the traits, the rules (behind a toggle) and what happens next.
  // Every aptitude figure below is either sent by the preview endpoint or
  // computed from two numbers it already sent - see ui/breeding.ts, which
  // mirrors the server's own constants the same way net/commands.ts already
  // mirrors BonusPercentFor. The traits section below DID ask for something
  // new on the wire, 2026-09-13: TraitOdds, MutationChancePct and
  // FlawChancePct are all preview-endpoint additions, not derived client-side.
  //
  // Shared by both tabs. The two pairings differ in what a partner IS and in
  // what the pairing costs afterwards, not in how a child is made, and having
  // one of them explained was how the roster tab ended up saying something that
  // was not true (that a child can never beat a number the pair already has -
  // the drift roll and the epic roll both can, by one).
  //
  // Vocabulary is docs/breeding_model.md section 0: APTITUDE, BLOODLINE, GENE
  // (never "locus", and there is only one gene left - Race), COPY (never
  // "allele"), TRAIT (never "gene" or "stat"), NEWCOMER then ELDER.
  import type { BreedingPreview, TraitDefinition, TraitSource } from '../net/rest';
  import { newTraitRoutes } from './bloodGoal';
  import { breedingCostFor, driftOdds, epicChancePercent } from './breeding';
  import { oddsSourceLabel } from './traits';
  import TraitBadge from './TraitBadge.svelte';

  interface Props {
    preview: BreedingPreview;
    /** 'village' is hero x newcomer, 'roster' is hero x hero. */
    mode: 'village' | 'roster';
    /**
     * The generation the price is charged against - the hero's alone for a
     * newcomer pairing (a newcomer is generation 0 by definition), the higher
     * of the two for a roster pairing. Null when it is not known yet, in which
     * case the arithmetic behind the price is simply not shown rather than
     * guessed at.
     */
    generation: number | null;
    catalogue: readonly TraitDefinition[];
    /**
     * Blood goals (1.154.0): the account's goal trait, and its sources from the
     * family summary. The goal's row in TraitOdds is highlighted; when neither
     * parent carries it, one line says so and names the routes it can still
     * arrive by. No odds are computed here: every number is the server's.
     */
    goalTraitId?: number | null;
    goalSource?: TraitSource | null;
  }

  const { preview, mode, generation, catalogue, goalTraitId = null, goalSource = null }: Props = $props();

  const goalTrait = $derived(goalTraitId === null ? null : (catalogue.find((t) => t.Id === goalTraitId) ?? null));
  const goalInOdds = $derived(goalTraitId !== null && preview.TraitOdds.some((o) => o.TraitId === goalTraitId));
  const goalRoutes = $derived(newTraitRoutes(goalSource));

  const inbred = $derived(preview.IsInbredRisk);
  const drift = $derived(driftOdds(inbred));
  const epic = $derived(epicChancePercent(inbred));

  let rulesOpen = $state(false);
</script>

<!-- WHY the band is the band. Each of these is a real roll the server makes in
     this order, and the epic one is deliberately outside the quoted range.
     Behind a toggle since 2026-10-14: ChildForecast answers the question first,
     and the mechanics are for whoever wants them. {#if}, never <details>. -->
<button
  type="button"
  class="rules-toggle"
  aria-expanded={rulesOpen}
  data-testid="breeding-rules-toggle"
  onclick={() => (rulesOpen = !rulesOpen)}
>
  {rulesOpen ? 'Hide' : 'How'} inheritance works{#if inbred} &middot; <span class="risk">related pair</span>{/if}
</button>
{#if rulesOpen}
  <div class="rules">
  <p class="dim tiny">
    An aptitude you <strong>ticked on the Grounds</strong> takes the better
    parent's value and <strong>always grows</strong>: +1, or +2 while it is
    10 or more below your bloodline ceiling, plus a chance of one more. It
    never falls.
  </p>
  <p class="dim tiny">
    The others are <strong>copied whole from one parent</strong>, weighted by
    how strong each is in it - a 12 against a 4 is 75% the 12 - then drift:
    <strong>{drift.up}% +1</strong>, <strong>{drift.down}% &minus;1</strong>,
    and while far below the ceiling a further even chance of +1.
  </p>
  {#if inbred}
    <p class="warn-line tiny">
      These two are related: <strong>no sure growth</strong>, and the drift is
      <strong>inverted</strong> - more likely to lose a point than gain one. The
      epic roll falls from 5% to {epic}%, and related pairs risk a flaw - see
      the traits below. Marry outside the line: any race will do.
    </p>
  {/if}
  <p class="dim tiny">
    <strong>{epic}%</strong> of children are epic: <strong>+1 to all four</strong>
    on top, and it is marked on them forever. That extra point is
    <em>not</em> in the bands above, so an epic child beats them by one.
  </p>
  <p class="dim tiny">
    Cross two <strong>different</strong> specialists and each aptitude leans to
    whichever parent is better at it &mdash; the child comes out good at both.
    Two similar parents just reproduce what you already have.
  </p>
</div>
{/if}
{#if inbred && !rulesOpen}
  <p class="warn-line tiny">
    These two are related: no sure growth, the drift is inverted and the epic roll falls to {epic}%.
  </p>
{/if}

<h3>Traits the child can inherit</h3>
{#if preview.TraitOdds.length === 0}
  <p class="dim tiny">Neither parent carries a trait.</p>
{:else}
  <ul class="apts">
    {#each preview.TraitOdds as odds (odds.TraitId)}
      {@const trait = catalogue.find((t) => t.Id === odds.TraitId)}
      {@const isGoal = goalTraitId !== null && odds.TraitId === goalTraitId}
      <li class:goal-row={isGoal} data-testid={isGoal ? 'child-preview-goal' : undefined} data-trait-id={odds.TraitId}>
        <div class="head">
          {#if trait}<TraitBadge {trait} />{:else}<span class="name">Trait {odds.TraitId}</span>{/if}
          {#if isGoal}<span class="goal-tag">your blood goal</span>{/if}
          <span class="band">{odds.ChancePct}%</span>
        </div>
        <p class="why dim tiny">from {oddsSourceLabel(odds.Source, mode)}</p>
      </li>
    {/each}
  </ul>
{/if}
{#if goalTrait && !goalInOdds}
  <p class="goal-miss tiny" data-testid="child-preview-goal-missing">
    Neither parent carries your blood goal, <strong>{goalTrait.Name}</strong>.{#if goalRoutes.length > 0}
      It can still arrive as a new trait: {goalRoutes.join(' or ')}.{/if}
  </p>
{/if}
<p class="dim tiny arrival">
  <strong>{preview.MutationChancePct}%</strong> chance of a new trait from the Breeding Grounds.
  A child keeps at most three; flaws are never lost to that limit.
</p>
{#if preview.FlawChancePct > 0}
  <p class="warn-line tiny">
    These two are related: <strong>{preview.FlawChancePct}% chance of a flaw</strong>.
  </p>
{/if}

<h3>And what it will be</h3>
<p class="dim tiny arrival">
  <strong>A child</strong>, one of the two sexes at random, generation
  {generation === null ? '+1' : generation + 1}, at the end of your roster.
  It <strong>grows up on its own within an hour</strong>, online or away,
  and can then be a parent itself.
</p>
<p class="dim tiny arrival">
  {#if mode === 'village'}
    Your hero rests an hour afterwards. The villager becomes an
    <strong>elder</strong> &mdash; everybody marries into your line exactly once.
  {:else}
    Both parents rest an hour afterwards.
  {/if}
  {#if generation !== null}
    The price is 500g per generation: generation {generation}, so
    <Money amount={breedingCostFor(generation)} />.
  {/if}
</p>

<style>
  h3 {
    margin: 1.1rem 0 0.4rem;
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-dim);
  }

  ul {
    list-style: none;
    margin: 0 0 0.6rem;
    padding: 0;
    display: grid;
    gap: 0.35rem;
  }

  /* Modul: NO FIXED COLUMN GRID HERE, deliberately.
     This panel sits in an auto-fit grid whose track can be as narrow as 21rem,
     and a container is not a viewport - a `1fr auto auto` row with three pieces
     of text in it crops at that width no matter how wide the window is. That
     is exactly how the guild buff tiers shipped cropped. Name and band on one
     flex line, reasoning on its own wrapping line under it, and every box
     min-width:0 so a long word shrinks the row instead of widening it. */
  li {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.28rem;
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    min-width: 0;
    font-size: 0.82rem;
  }

  .name {
    font-weight: 600;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .band {
    flex: none;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }

  .why {
    margin: 0;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .rules-toggle {
    margin: 0.6rem 0 0.4rem;
    min-height: 44px;
    width: 100%;
    text-align: left;
    font-size: 0.8rem;
    background: transparent;
    border: 1px dashed var(--border);
  }

  .risk {
    color: var(--danger-text);
  }

  .rules {
    display: grid;
    gap: 0.3rem;
    margin: 0 0 0.6rem;
    padding: 0.5rem 0.6rem;
    background: var(--bg);
    border-radius: var(--radius);
  }

  .rules p,
  .arrival {
    margin: 0;
    line-height: 1.4;
  }

  .arrival + .arrival {
    margin-top: 0.35rem;
  }

  .warn-line {
    margin: 0;
    line-height: 1.4;
    color: var(--danger-text);
  }
  .goal-row {
    border: 1px solid var(--brass-lit);
    border-radius: var(--radius);
    padding: 0.25rem 0.4rem;
  }

  .goal-row .head {
    flex-wrap: wrap;
  }

  .goal-tag {
    font-size: var(--fs-xs, 0.7rem);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--brass-lit);
  }

  .goal-miss {
    margin: 0.3rem 0 0;
    color: var(--brass-lit);
  }
</style>
