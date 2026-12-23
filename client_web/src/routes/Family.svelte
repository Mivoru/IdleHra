<script module lang="ts">
  // The last screen request whose "open on Blood" was applied: the request
  // store keeps its value, so without this every later visit would be pulled
  // back to Blood.
  let appliedBloodRequest = 0;
</script>

<script lang="ts">
  // Modul: F2, THE FAMILY TAB (docs/design/F2_FAMILY_TREE_DESIGN_2026_12.md).
  // Read-only: it shows the family the F1 chronicle recorded and decides
  // nothing. Two views over the same server graph:
  //  - Tree: one member in the middle, three generations up, two down, and
  //    their siblings, as rows of cards (lib/ui/familyTree.ts). Tapping a
  //    member moves the middle to them; that is the whole navigation.
  //  - Members: every member, filtered and paged by the server's cursor, so a
  //    family of thousands is never sent whole.
  // An unknown ancestor and an Inn newcomer are shown as what they are and
  // nothing more: the chronicle kept no name for them and this screen does
  // not make one up.
  import { createInfiniteQuery, createQuery } from '@tanstack/svelte-query';
  import {
    fetchFamilyFocus,
    fetchFamilyMembers,
    fetchFamilySummary,
    fetchHousehold,
    fetchTraits,
    familyMembersQueryString,
    queryKeys,
    type FamilyMembersFilter,
    type FamilyMembersPage,
    type FamilyNode,
    type FamilyStatus,
  } from '../lib/net/rest';
  import { countLabel, householdRole, layoutFocus, nodeTitle, originLabel, parentLine, STATUS_LABEL } from '../lib/ui/familyTree';
  import { raceName } from '../lib/ui/races';
  import { traitsOf } from '../lib/ui/traits';
  import { APTITUDE_LABELS } from '../lib/ui/aptitudes';
  import RaceIcon from '../lib/ui/RaceIcon.svelte';
  import TraitBadge from '../lib/ui/TraitBadge.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';
  import DetailSheet from '../lib/ui/DetailSheet.svelte';
  import BloodCollection from '../lib/ui/BloodCollection.svelte';
  import { requestScreen, screenRequest } from '../lib/stores/navigation';

  const UP = 3;
  const DOWN = 2;
  /** A row with more cards than this starts folded; the focus's own row never does. */
  const FOLD_OVER = 12;

  // Blood (1.154.0): the blood collection and goal, lib/ui/BloodCollection.svelte.
  let view = $state<'tree' | 'members' | 'blood'>('tree');
  $effect(() => {
    const request = $screenRequest;
    if (!request || request.screen !== 'family' || request.tab !== 'blood' || request.nonce === appliedBloodRequest) return;
    appliedBloodRequest = request.nonce;
    view = 'blood';
  });
  let chosen = $state<string | null>(null);
  let placeholder = $state<FamilyNode | null>(null);
  let unfolded = $state<Set<number>>(new Set());

  // Read fresh on every visit: a birth or a cull elsewhere changes the family.
  const summary = createQuery(() => ({ queryKey: queryKeys.familySummary, queryFn: fetchFamilySummary, staleTime: 0 }));
  const traitCatalogue = createQuery(() => ({ queryKey: queryKeys.traits, queryFn: fetchTraits, staleTime: Infinity }));

  // F3 in the tree: the household names the Head and the heir; the tree
  // marks them and offers to stand either in the middle. The default middle
  // stays the newest member of the roster (owner decision 3, F2).
  const household = createQuery(() => ({ queryKey: queryKeys.household, queryFn: fetchHousehold, staleTime: 0 }));
  const roleOf = (node: FamilyNode) => householdRole(node.CharacterId, household.data?.HeadId, household.data?.HeirId);
  const focusId = $derived(chosen ?? summary.data?.DefaultFocus ?? null);
  const focus = createQuery(() => ({
    queryKey: queryKeys.familyFocus(focusId ?? '', UP, DOWN),
    queryFn: () => fetchFamilyFocus(focusId!, UP, DOWN),
    enabled: focusId !== null,
    staleTime: 0,
  }));
  const layout = $derived(focus.data ? layoutFocus(focus.data) : null);
  const focusNode = $derived(focus.data ? (layout?.byKey.get(focus.data.Focus) ?? null) : null);

  function goTo(node: FamilyNode) {
    if (node.Kind !== 'member' || !node.CharacterId) {
      placeholder = node;
      return;
    }
    chosen = node.CharacterId;
    unfolded = new Set();
    view = 'tree';
  }

  // --- Members view ---------------------------------------------------------
  let generationFrom = $state('');
  let generationTo = $state('');
  let race = $state('');
  let status = $state<'' | FamilyStatus>('');
  let search = $state('');
  let branchOf = $state<FamilyNode | null>(null);

  const filter = $derived<FamilyMembersFilter>({
    generationFrom: generationFrom === '' ? undefined : Number(generationFrom),
    generationTo: generationTo === '' ? undefined : Number(generationTo),
    race: race === '' ? undefined : Number(race),
    status: status === '' ? undefined : status,
    // The server ignores a one-letter search; so does the key, so typing the
    // first letter does not refetch the same list.
    q: search.trim().length >= 2 ? search.trim() : undefined,
    branch: branchOf?.CharacterId,
    limit: 50,
  });

  const members = createInfiniteQuery(() => ({
    queryKey: queryKeys.familyMembers(familyMembersQueryString(filter)),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) => fetchFamilyMembers({ ...filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: FamilyMembersPage) => last.NextCursor,
    enabled: view === 'members',
    staleTime: 0,
  }));
  const memberRows = $derived(members.data?.pages.flatMap((p) => p.Items) ?? []);
  const memberTotal = $derived(members.data?.pages[0]?.Total ?? 0);

  function showBranch(node: FamilyNode) {
    branchOf = node;
    view = 'members';
  }

  function clearFilters() {
    generationFrom = '';
    generationTo = '';
    race = '';
    status = '';
    search = '';
    branchOf = null;
  }

  function aptitudes(node: FamilyNode): number[] {
    return [node.AptitudeStrength ?? 0, node.AptitudeSkill ?? 0, node.AptitudeEndurance ?? 0, node.AptitudeFortune ?? 0];
  }

  function isFolded(depth: number, count: number): boolean {
    return depth !== 0 && count > FOLD_OVER && !unfolded.has(depth);
  }

  function unfold(depth: number) {
    unfolded = new Set([...unfolded, depth]);
  }
</script>

{#snippet firstChild()}
  <!-- Modul: a new account's family is its two founders, so the tree was two
       cards and no word of how it grows. -->
  <p class="first-child small" data-testid="family-first-child">
    <span class="dim">No child yet. Marry two people and the tree grows its next generation.</span>
    <button type="button" class="small" onclick={() => requestScreen('breeding')}>Open Breeding</button>
  </p>
{/snippet}

{#snippet card(node: FamilyNode, isFocus: boolean)}
  <button
    type="button"
    class="card {node.Kind}"
    class:focus={isFocus}
    class:retired={node.Status === 'retired'}
    class:remembered={node.Status === 'remembered'}
    data-testid="family-node"
    data-kind={node.Kind}
    data-key={node.Key}
    aria-current={isFocus ? 'true' : undefined}
    onclick={() => goTo(node)}
  >
    <span class="icon">
      {#if node.RaceId}<RaceIcon raceId={node.RaceId} />{:else}<span class="blank" aria-hidden="true">?</span>{/if}
    </span>
    <span class="text">
      <span class="name">
        {nodeTitle(node)}
        {#if layout?.collapsed.has(node.Key)}<span class="mark both" title="Reached through both parents">both sides</span>{/if}
        {#if node.IsInbred}<span class="mark inbred" title="Born to two of the family who were close kin">kin-born</span>{/if}
        {#if roleOf(node) === 'head'}<span class="mark head" data-testid="family-role-head" title="The Head of the household">Head</span>{/if}
        {#if roleOf(node) === 'heir'}<span class="mark heir" data-testid="family-role-heir" title="The heir: the Head at your next rebirth">Heir</span>{/if}
      </span>
      <span class="sub">
        {#if node.Kind === 'member'}
          Gen {node.Generation ?? 0}{#if node.Status && node.Status !== 'roster'} · {STATUS_LABEL[node.Status]}{/if}
        {:else if node.Kind === 'newcomer'}
          {node.RaceId ? raceName(node.RaceId) : 'Race not recorded'}
        {:else}
          Not recorded
        {/if}
      </span>
    </span>
    {#if node.MoreUp}<span class="more up" title="More ancestors beyond this view" aria-label="more ancestors">▲</span>{/if}
    {#if node.MoreDown}<span class="more down" title="More descendants beyond this view" aria-label="more descendants">▼</span>{/if}
  </button>
{/snippet}

<div class="wrap" data-testid="family">
  <ScreenBanner art="banner_family" line="Every branch grew from one root." />
  <section class="panel">
    <header>
      <div>
        <h2>Family</h2>
        <p class="dim small">
          Everyone your line has borne since the chronicle began. Tap a member to
          stand them in the middle.
        </p>
      </div>
      {#if summary.data}
        <div class="counters" data-testid="family-summary">
          <span class="tally">{countLabel(summary.data.Members, 'member', 'members')}</span>
          <span class="tally">{countLabel(summary.data.DeepestGeneration + 1, 'generation', 'generations')}</span>
          {#if household.data?.HeadId}
            <button type="button" class="jump" data-testid="family-show-head" onclick={() => { chosen = household.data!.HeadId; unfolded = new Set(); view = 'tree'; }}>The Head</button>
          {/if}
          {#if household.data?.HeirId}
            <button type="button" class="jump" data-testid="family-show-heir" onclick={() => { chosen = household.data!.HeirId!; unfolded = new Set(); view = 'tree'; }}>The heir</button>
          {/if}
        </div>
      {/if}
    </header>

    <div class="seg" role="tablist" aria-label="Family view">
      <button type="button" role="tab" aria-selected={view === 'tree'} class:on={view === 'tree'} data-testid="family-view-tree" onclick={() => (view = 'tree')}>Tree</button>
      <button type="button" role="tab" aria-selected={view === 'members'} class:on={view === 'members'} data-testid="family-view-members" onclick={() => (view = 'members')}>Members</button>
      <button type="button" role="tab" aria-selected={view === 'blood'} class:on={view === 'blood'} data-testid="family-view-blood" onclick={() => (view = 'blood')}>Blood</button>
    </div>

    {#if summary.isPending}
      <Skeleton rows={4} variant="row" />
    {:else if summary.isError}
      <p class="dim">The family could not be read. Try again in a moment.</p>
    {:else if view === 'blood'}
      <!-- Before the empty check: a family with no recorded births still has
           a collection to aim at, all silhouettes. -->
      {#if traitCatalogue.isPending}
        <Skeleton rows={4} variant="row" />
      {:else if traitCatalogue.isError}
        <p class="dim">The trait catalogue could not be read. Try again in a moment.</p>
      {:else}
        <BloodCollection summary={summary.data} catalogue={traitCatalogue.data ?? []} />
      {/if}
    {:else if (summary.data?.Members ?? 0) === 0}
      <p class="dim" data-testid="family-empty">No births are recorded yet. A child bred from now on starts the chronicle.</p>
      {@render firstChild()}
    {:else if view === 'tree'}
      {#if summary.data?.DeepestGeneration === 0}{@render firstChild()}{/if}
      {#if focus.isPending}
        <Skeleton rows={5} variant="row" />
      {:else if focus.isError || !layout || !focusNode}
        <p class="dim">That member is not in your family.</p>
      {:else}
        <div class="focus-detail" data-testid="family-focus">
          <div class="who">
            {#if focusNode.RaceId}<RaceIcon raceId={focusNode.RaceId} size="md" />{/if}
            <div>
              <strong>{nodeTitle(focusNode)}{#if roleOf(focusNode) === 'head'}<span class="mark head">Head</span>{:else if roleOf(focusNode) === 'heir'}<span class="mark heir">Heir</span>{/if}</strong>
              <span class="dim small">
                {focusNode.RaceId ? raceName(focusNode.RaceId) : ''}{focusNode.IsFemale === undefined ? '' : focusNode.IsFemale ? ' · female' : ' · male'}
                · Gen {focusNode.Generation ?? 0} · {STATUS_LABEL[focusNode.Status ?? 'remembered']}
              </span>
              <span class="dim small">{originLabel(focusNode.Origin)}{parentLine(layout, focusNode.Key) ? ` - ${parentLine(layout, focusNode.Key).toLowerCase()}` : ''}</span>
            </div>
          </div>
          <div class="apt" aria-label="Aptitudes">
            {#each APTITUDE_LABELS as label, i (label.short)}
              <span title={label.name}><b>{label.short}</b> {aptitudes(focusNode)[i]}</span>
            {/each}
          </div>
          {#if traitCatalogue.data && (focusNode.TraitMask ?? 0) > 0}
            <div class="traits">
              {#each traitsOf(focusNode.TraitMask ?? 0, traitCatalogue.data) as trait (trait.Id)}<TraitBadge {trait} />{/each}
            </div>
          {/if}
          <div class="actions">
            <button type="button" class="small" data-testid="family-branch" onclick={() => showBranch(focusNode)}>Their descendants</button>
            {#if chosen !== null && summary.data?.DefaultFocus && chosen !== summary.data.DefaultFocus}
              <button type="button" class="small" onclick={() => { chosen = null; unfolded = new Set(); }}>Back to the newest</button>
            {/if}
          </div>
        </div>

        {#if focus.data?.Truncated}
          <p class="dim small">This family is too wide to show whole here. Tap a member at the edge to walk on.</p>
        {/if}

        <div class="rows" data-testid="family-tree">
          {#each layout.rows as row (row.depth)}
            <section class="row" data-depth={row.depth}>
              <h3>{row.label} <span class="dim">({row.nodes.length})</span></h3>
              {#if isFolded(row.depth, row.nodes.length)}
                <button type="button" class="small fold" data-testid="family-unfold" onclick={() => unfold(row.depth)}>
                  Show all {row.nodes.length}
                </button>
              {:else}
                <div class="cards">
                  {#each row.nodes as node (node.Key)}
                    {@render card(node, node.Key === focus.data?.Focus)}
                  {/each}
                </div>
              {/if}
            </section>
          {/each}
        </div>
      {/if}
    {:else}
      <div class="filters" data-testid="family-filters">
        <label>Name <input type="search" bind:value={search} placeholder="2+ letters" maxlength="40" /></label>
        <label>Gen from <input type="number" min="0" bind:value={generationFrom} inputmode="numeric" /></label>
        <label>to <input type="number" min="0" bind:value={generationTo} inputmode="numeric" /></label>
        <label>Race
          <select bind:value={race}>
            <option value="">Any</option>
            {#each summary.data?.ByRace ?? [] as r (r.RaceId)}
              <option value={String(r.RaceId)}>{raceName(r.RaceId)} ({r.Count})</option>
            {/each}
          </select>
        </label>
        <label>Status
          <select bind:value={status}>
            <option value="">Any</option>
            <option value="roster">In the roster</option>
            <option value="retired">Retired</option>
            <option value="remembered">Remembered</option>
          </select>
        </label>
      </div>
      {#if branchOf}
        <p class="branch small">
          Descendants of <strong>{nodeTitle(branchOf)}</strong>
          <button type="button" class="small" onclick={() => (branchOf = null)}>Everyone</button>
        </p>
      {/if}

      {#if members.isPending}
        <Skeleton rows={6} variant="row" />
      {:else if members.isError}
        <p class="dim">The members could not be read. Try again in a moment.</p>
      {:else}
        <p class="dim small" data-testid="family-members-total">{memberTotal} {memberTotal === 1 ? 'member' : 'members'}</p>
        {#if memberRows.length === 0}
          <p class="dim">Nobody matches. <button type="button" class="small" onclick={clearFilters}>Clear the filters</button></p>
        {:else}
          <ul class="list" data-testid="family-members">
            {#each memberRows as node (node.Key)}
              <li>{@render card(node, false)}</li>
            {/each}
          </ul>
          {#if members.hasNextPage}
            <button type="button" class="more-btn" data-testid="family-members-more" disabled={members.isFetchingNextPage} onclick={() => members.fetchNextPage()}>
              {members.isFetchingNextPage ? 'Loading…' : `Show more (${memberTotal - memberRows.length} left)`}
            </button>
          {/if}
        {/if}
      {/if}
    {/if}
  </section>
</div>

{#if placeholder}
  <DetailSheet title={nodeTitle(placeholder)} onClose={() => (placeholder = null)} testid="family-placeholder">
    {#if placeholder.Kind === 'unknown'}
      <p>
        This ancestor lived before the family chronicle kept its records. Their
        child remembers that they existed, and nothing more - so neither does
        this page.
      </p>
    {:else}
      <p>
        A newcomer from the Inn, who never joined the family. What the child's
        birth recorded of them:
      </p>
      <p>
        {placeholder.RaceId ? raceName(placeholder.RaceId) : 'Race not recorded'}{placeholder.IsFemale === undefined ? '' : placeholder.IsFemale ? ', female' : ', male'}
      </p>
      {#if placeholder.AptitudeStrength !== undefined}
        <div class="apt">
          {#each APTITUDE_LABELS as label, i (label.short)}
            <span title={label.name}><b>{label.short}</b> {aptitudes(placeholder)[i]}</span>
          {/each}
        </div>
      {/if}
    {/if}
  </DetailSheet>
{/if}

<style>
  .first-child {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem 0.8rem;
    margin: 0 0 0.6rem;
  }

  .first-child button {
    flex-shrink: 0;
  }

  .wrap {
    padding: 1rem;
    display: grid;
    gap: 1rem;
  }

  .panel {
    padding: 1rem 1rem 1.6rem;
    display: grid;
    gap: 0.8rem;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.6rem;
  }

  header > div:first-child {
    flex: 1 1 16rem;
    min-width: 0;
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
    max-width: 52ch;
  }

  .counters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .tally {
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.2rem 0.5rem;
    font-size: 0.85rem;
  }

  /* The Head / the heir: real buttons, at the 44px touch floor. */
  .jump {
    min-height: 2.75rem;
    padding: 0 0.75rem;
    font-size: 0.85rem;
  }

  .seg {
    display: flex;
    gap: 0.3rem;
  }

  .seg button {
    flex: 1 1 0;
    min-height: 44px;
  }

  .seg button.on {
    border-color: var(--brass-lit);
    color: var(--brass-lit);
  }

  .focus-detail {
    display: grid;
    gap: 0.5rem;
    border: 1px solid var(--brass);
    border-radius: var(--radius);
    padding: 0.7rem;
  }

  .who {
    display: flex;
    gap: 0.6rem;
    align-items: center;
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

  .actions button,
  .fold,
  .branch button {
    min-height: 44px;
  }

  .rows {
    display: grid;
    gap: 0.9rem;
  }

  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
    gap: 0.4rem;
  }

  .card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-height: 52px;
    padding: 0.4rem 1.4rem 0.4rem 0.5rem;
    text-align: left;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg);
    color: var(--text);
  }

  .card.focus {
    border-color: var(--brass-lit);
    box-shadow: 0 0 0 1px var(--brass-lit) inset;
  }

  .card.retired,
  .card.remembered {
    opacity: 0.85;
  }

  .card.unknown,
  .card.newcomer {
    border-style: dashed;
  }

  .icon {
    flex: 0 0 auto;
  }

  .blank {
    display: inline-grid;
    place-items: center;
    width: 24px;
    height: 24px;
    color: var(--text-dim);
  }

  .text {
    display: grid;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub {
    font-size: 0.8rem;
    color: var(--text-dim);
  }

  .mark {
    font-size: var(--fs-xs);
    border-radius: var(--radius);
    padding: 0 0.25rem;
    margin-left: 0.2rem;
    border: 1px solid currentColor;
  }

  .mark.both {
    color: var(--accent);
  }

  .mark.inbred {
    color: var(--warn);
  }

  .mark.head {
    color: var(--gold, #e8b84a);
    font-weight: 700;
  }

  .mark.heir {
    color: var(--accent);
    font-weight: 700;
  }

  .more {
    position: absolute;
    right: 0.35rem;
    font-size: var(--fs-xs);
    color: var(--text-dim);
  }

  .more.up {
    top: 0.25rem;
  }

  .more.down {
    bottom: 0.25rem;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .filters label {
    display: grid;
    gap: 0.15rem;
    font-size: 0.8rem;
    color: var(--text-dim);
  }

  .filters input,
  .filters select {
    min-height: 44px;
  }

  .filters input[type='number'] {
    width: 5rem;
  }

  .branch {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin: 0;
  }

  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: 0.4rem;
  }

  .more-btn {
    min-height: 44px;
  }

  .dim {
    color: var(--text-dim);
  }

  .small {
    font-size: 0.85rem;
  }

  @media (prefers-reduced-motion: no-preference) {
    .card {
      transition: border-color 120ms ease;
    }
  }
</style>
