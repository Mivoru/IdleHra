<script lang="ts">
  // Modul: F3, THE HOUSEHOLD TAB (docs/design/F3_HEAD_AND_HEIR_DESIGN_2026_12.md).
  // The Head leads this life and signs its deeds; the heir takes over at
  // the next rebirth. Neither gives a bonus, and the server keeps both out of
  // the Hall cull. Every rule is the server's: each button here is enabled by
  // the refusal the server already computed for that member, and a change
  // that lost a race (another tab, a rebirth) simply reloads the household.
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import {
    fetchHousehold,
    fetchTraits,
    queryKeys,
    setHouseholdHead,
    setHouseholdHeir,
    type HouseholdMember,
    type HouseholdView,
  } from '../lib/net/rest';
  import { ageLabel, currentLifeLabel, handoverLine, historyLine, kinshipLabel, refusalText } from '../lib/ui/household';
  import { originLabel } from '../lib/ui/familyTree';
  import { raceName } from '../lib/ui/races';
  import { traitsOf } from '../lib/ui/traits';
  import { APTITUDE_LABELS } from '../lib/ui/aptitudes';
  import RaceIcon from '../lib/ui/RaceIcon.svelte';
  import TraitBadge from '../lib/ui/TraitBadge.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';
  import { requestScreen } from '../lib/stores/navigation';

  /** F4: how many household changes this tab lists; the History tab has them all. */
  const RECENT_HISTORY = 3;

  const client = useQueryClient();
  // Read fresh on every visit: a rebirth elsewhere changes who leads.
  const household = createQuery(() => ({ queryKey: queryKeys.household, queryFn: fetchHousehold, staleTime: 0 }));
  const traitCatalogue = createQuery(() => ({ queryKey: queryKeys.traits, queryFn: fetchTraits, staleTime: Infinity }));

  let busy = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let onlyEligible = $state(false);

  const view = $derived(household.data ?? null);
  const head = $derived(view?.Members.find((m) => m.IsHead) ?? null);
  const heir = $derived(view?.Members.find((m) => m.IsHeir) ?? null);
  const others = $derived(
    (view?.Members ?? []).filter((m) => !m.IsHead && !m.IsHeir && (!onlyEligible || !m.HeadRefusal || !m.HeirRefusal)),
  );

  async function change(key: string, act: () => Promise<HouseholdView>, done: string) {
    busy = key;
    notice = null;
    try {
      client.setQueryData(queryKeys.household, await act());
      // The Hall marks who is protected, and the rebirth panel names the heir.
      client.invalidateQueries({ queryKey: queryKeys.ancestorsHall });
      client.invalidateQueries({ queryKey: queryKeys.rebirthPreview });
      notice = done;
    } catch (err) {
      // 409: the household changed meanwhile (another tab, a rebirth). The
      // fresh copy carries the reason on the member itself.
      notice = (err as { status?: number })?.status === 409
        ? 'That changed meanwhile. The household below is up to date again.'
        : 'The household could not be changed. Try again in a moment.';
      // The request line stays out of the player's text (owner review
      // 2026-12-11); the console keeps it for a bug report.
      console.debug('household change failed', err);
      client.invalidateQueries({ queryKey: queryKeys.household });
    } finally {
      busy = null;
    }
  }

  const makeHead = (m: HouseholdMember) => change(`head:${m.CharacterId}`, () => setHouseholdHead(m.CharacterId), `${m.Name} is now the Head.`);
  const makeHeir = (m: HouseholdMember) => change(`heir:${m.CharacterId}`, () => setHouseholdHeir(m.CharacterId), `${m.Name} is now the heir.`);
  const clearHeir = () => change('heir:clear', () => setHouseholdHeir(null), 'No heir is named now.');

  function aptitudes(m: HouseholdMember): number[] {
    return [m.AptitudeStrength, m.AptitudeSkill, m.AptitudeEndurance, m.AptitudeFortune];
  }

  function place(m: HouseholdMember): string {
    if (m.IsAway) return 'on an expedition';
    return m.PlayableSlot >= 0 ? `fielded in slot ${m.PlayableSlot + 1}` : 'in the Hall';
  }

  function facts(m: HouseholdMember): string {
    return `${raceName(m.RaceId)} · ${m.IsFemale ? 'female' : 'male'} · ${ageLabel(m.AgePhase, m.AgeHours)} · Gen ${m.Generation}`;
  }

  function deeds(m: HouseholdMember): string[] {
    const lines: string[] = [];
    if (m.IsFounder) lines.push('Founder of the line');
    else lines.push(originLabel(m.Origin));
    if (m.BornInLife) lines.push(`born in life ${m.BornInLife}`);
    if (m.LivesLed > 0) lines.push(`led ${m.LivesLed === 1 ? 'one life' : `${m.LivesLed} lives`}`);
    if (m.IsEpicMutation) lines.push('epic blood');
    if (m.IsInbred) lines.push('kin-born');
    return lines;
  }
</script>

{#snippet person(m: HouseholdMember, role: 'head' | 'heir' | 'member')}
  <div class="who">
    <RaceIcon raceId={m.RaceId} size={role === 'member' ? 'sm' : 'md'} />
    <div>
      <strong data-testid="household-name">{m.Name}</strong>
      <span class="dim small">{facts(m)}</span>
      <span class="dim small">{place(m)}{role !== 'head' ? ` · ${kinshipLabel(m.KinshipToHead, m.IsFemale)}` : ''}</span>
    </div>
  </div>
  <div class="apt" aria-label="Aptitudes">
    {#each APTITUDE_LABELS as label, i (label.short)}
      <span title={label.name}><b>{label.short}</b> {aptitudes(m)[i]}</span>
    {/each}
  </div>
  {#if traitCatalogue.data && m.TraitMask > 0}
    <div class="traits">
      {#each traitsOf(m.TraitMask, traitCatalogue.data) as trait (trait.Id)}<TraitBadge {trait} />{/each}
    </div>
  {/if}
  <p class="deeds dim small">{deeds(m).join(' · ')}</p>
{/snippet}

<div class="wrap" data-testid="household">
  <ScreenBanner art="banner_household" line="One roof, one hearth, one name." />
  <section class="panel">
    <header>
      <h2>Household</h2>
      <p class="dim small">
        The Head leads the family through this life. The heir becomes the Head at your next
        rebirth. Neither role gives a bonus, and both are always kept in the Hall. What the family achieves
        while someone leads is signed with their name in the family history: it dates the deed, it does not
        say they did it alone.
      </p>
    </header>

    {#if household.isPending}
      <Skeleton rows={4} variant="row" />
    {:else if household.isError || !view}
      <p class="dim">The household could not be read. Try again in a moment.</p>
    {:else}
      {#if notice}<p class="notice" role="status" data-testid="household-notice">{notice}</p>{/if}

      <div class="roles">
        <article class="role head" data-testid="household-head">
          <!-- U1: the server's Life is RebirthCount + 1 (FamilyChronicle.LifeOf). -->
          <h3>Head of the household</h3>
          <p class="dim small" data-testid="household-life">{currentLifeLabel(view.Life - 1)}</p>
          {#if head}
            {@render person(head, 'head')}
            {#if view.HeadIsFounderByDefault}
              <p class="dim small">The founder leads until you name someone else.</p>
            {/if}
          {/if}
        </article>

        <article class="role heir" data-testid="household-heir">
          <h3>Heir</h3>
          {#if heir}
            {@render person(heir, 'heir')}
            {#if view.HeirProblem}
              <p class="warn small" data-testid="household-heir-problem">{refusalText(view.HeirProblem)}</p>
            {/if}
            <div class="actions">
              <button type="button" class="small" data-testid="household-clear-heir" disabled={busy !== null} onclick={clearHeir}>Set aside</button>
            </div>
          {:else}
            <p class="dim small" data-testid="household-no-heir">No heir is named. Choose one from the family below.</p>
          {/if}
        </article>
      </div>

      <p class="handover small" data-testid="household-handover">{handoverLine(head?.Name, heir?.Name, view.HeirProblem)}</p>

      <section class="members">
        <header class="row-head">
          <h3>The family <span class="dim">({view.Members.length})</span></h3>
          <label class="small"><input type="checkbox" bind:checked={onlyEligible} /> Only those who can take a role</label>
        </header>
        {#if others.length === 0}
          <p class="dim small">Nobody else is in the family right now.</p>
        {/if}
        <ul>
          {#each others as m (m.CharacterId)}
            <li class="member" data-testid="household-member" data-id={m.CharacterId}>
              {@render person(m, 'member')}
              <div class="actions">
                <button
                  type="button"
                  class="small"
                  data-testid="household-make-head"
                  disabled={busy !== null || !!m.HeadRefusal}
                  onclick={() => makeHead(m)}
                >Make Head</button>
                <button
                  type="button"
                  class="small"
                  data-testid="household-make-heir"
                  disabled={busy !== null || !!m.HeirRefusal}
                  onclick={() => makeHeir(m)}
                >Make heir</button>
              </div>
              {#if m.HeadRefusal && m.HeirRefusal}
                <p class="dim small" data-testid="household-refusal">{refusalText(m.HeirRefusal)}</p>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      <section class="history">
        <h3>History</h3>
        {#if view.History.length === 0}
          <p class="dim small" data-testid="household-history-empty">Nothing yet. Naming a Head or an heir, and every rebirth, is written here.</p>
        {:else}
          <!-- F4: the latest few only; the whole story is the History tab. -->
          <ol data-testid="household-history">
            {#each view.History.slice(0, RECENT_HISTORY) as row, i (i)}
              <li>
                {#if row.Life}<span class="life">Life {row.Life}</span>{/if}
                <span>{historyLine(row)}</span>
              </li>
            {/each}
          </ol>
        {/if}
        <button type="button" class="link" data-testid="household-history-all" onclick={() => requestScreen('familyhistory')}>
          The whole family history
        </button>
      </section>
    {/if}
  </section>
</div>

<style>
  .wrap {
    padding: 1rem;
    display: grid;
    gap: 1rem;
  }

  .panel {
    padding: 1rem 1rem 1.6rem;
    display: grid;
    gap: 0.9rem;
  }

  h2 {
    margin: 0 0 0.2rem;
    font-size: 1.05rem;
  }

  h3 {
    margin: 0 0 0.4rem;
    font-size: 0.9rem;
    color: var(--brass-lit);
  }

  header p {
    margin: 0;
    max-width: 60ch;
  }

  .roles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr));
    gap: 0.7rem;
  }

  .role {
    display: grid;
    gap: 0.45rem;
    align-content: start;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.7rem;
    min-width: 0;
  }

  .role.head {
    border-color: var(--brass-lit);
    box-shadow: 0 0 0 1px var(--brass-lit) inset;
  }

  .role.heir {
    border-color: var(--brass);
  }

  .who {
    display: flex;
    gap: 0.6rem;
    align-items: center;
    min-width: 0;
  }

  .who > div {
    display: grid;
    gap: 0.1rem;
    min-width: 0;
  }

  .apt {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    font-variant-numeric: tabular-nums;
  }

  .apt b {
    color: var(--text-dim);
    font-weight: 600;
  }

  .traits,
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .actions button {
    min-height: 44px;
  }

  .deeds {
    margin: 0;
  }

  .handover {
    margin: 0;
    padding: 0.6rem 0.7rem;
    border-left: 3px solid var(--brass);
    background: var(--bg);
  }

  .notice {
    margin: 0;
    color: var(--brass-lit);
  }

  .warn {
    margin: 0;
    color: var(--warn);
  }

  .row-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.4rem;
  }

  .row-head label {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 44px;
  }

  ul,
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem;
  }

  .member {
    display: grid;
    gap: 0.4rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.6rem;
    min-width: 0;
  }

  .history li {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    font-size: 0.9rem;
  }

  .link {
    justify-self: start;
    min-height: 44px;
    margin-top: 0.4rem;
  }

  .life {
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
    min-width: 3.5rem;
  }
</style>
