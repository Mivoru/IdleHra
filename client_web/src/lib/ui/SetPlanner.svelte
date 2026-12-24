<script lang="ts">
  // Modul: THE SET PLANNER (Variant A follow-up, 2026-12-16).
  //
  // Every armour set, for the character on screen: which pieces they wear,
  // which are in the bag (with one tap to put them on), which another person
  // wears, and which monsters drop the rest. A set can be made the
  // character's goal, and the goal stays in view on the header while the
  // planner is folded. The plan is setPlanner.ts; this file only draws it and
  // sends the ordinary EquipItem commands through the callbacks the
  // Character screen passes in, so the picker's checks and this one agree.
  import { onDestroy, tick } from 'svelte';
  import ItemIcon from './ItemIcon.svelte';
  import QueryError from './QueryError.svelte';
  import { rarityColor, rarityName } from './rarity';
  import { EQUIPMENT_SLOTS } from './slots';
  import { readPref, writePref } from '../net/prefs';
  import { setGoals, goalFor, writeGoal, plannerFocus } from './setGoal';
  import { huntMonster } from './hunt';
  import { requestScreen } from '../stores/navigation';
  import { gearTab } from './gearPath';
  import { marketSetTab } from './marketSet';
  import type { SetSources } from './setSources';
  import {
    planAll,
    defaultSetId,
    wearableFromBag,
    stepLine,
    familyLabel,
    type PlannerItem,
    type PlannedPiece,
    type SetPlan,
  } from './setPlanner';

  interface SourcesQuery {
    readonly data: SetSources[] | undefined;
    readonly isPending: boolean;
    readonly error: unknown;
    readonly isFetching: boolean;
    refetch: () => unknown;
  }

  interface Props {
    sources: SourcesQuery;
    equipment: readonly PlannerItem[];
    /** 0-based slot of the character on screen. */
    characterSlot: number;
    /** That character's id: the goal is remembered per person. */
    characterId: string;
    ownerName: (characterSlot: number) => string;
    pieceName: (baseItemId: string) => string;
    monsterName: (monsterId: number) => string;
    /** The picker's attribute check: null when the piece asks for nothing. */
    requirementFor: (baseItemId: string) => { label: string; minimum: number; met: boolean } | null;
    vaultLocked: (item: PlannerItem) => boolean;
    /** The region gate (regionLock.ts): why the piece cannot be worn yet, or null. */
    regionLock: (baseItemId: string) => string | null;
    onWear: (instanceId: number) => void;
    onMoveHere: (item: PlannerItem) => void;
  }

  const {
    sources,
    equipment,
    characterSlot,
    characterId,
    ownerName,
    pieceName,
    monsterName,
    requirementFor,
    regionLock,
    vaultLocked,
    onWear,
    onMoveHere,
  }: Props = $props();

  const PREF_OPEN = 'folkidle.setPlanner.open';

  let open = $state(readPref(PREF_OPEN) === '1');
  function toggleOpen() {
    open = !open;
    writePref(PREF_OPEN, open ? '1' : '0');
  }

  const usable = (item: PlannerItem) => !vaultLocked(item);
  const wearable = (item: PlannerItem) =>
    !vaultLocked(item) && regionLock(item.BaseItemId) === null && (requirementFor(item.BaseItemId)?.met ?? true);

  const plans = $derived(planAll(sources.data ?? [], equipment, characterSlot, usable));

  // The goal, per person, on this device: setGoal.ts, the store the
  // Character header's goal badge reads too. A stored set id the catalogue no
  // longer has is ignored.
  const goalId = $derived(goalFor($setGoals, characterId));
  const goalPlan = $derived(goalId === null ? null : (plans.find((p) => p.set.SetId === goalId) ?? null));
  function toggleGoal(setId: number) {
    writeGoal(characterId, goalId === setId ? null : setId);
  }

  // The set on display: the player's pick, else the goal, else the one this
  // person is furthest into.
  // Modul: THE PICK BELONGS TO ONE PERSON (2026-12-19). It was reset by an
  // effect that read `characterId`, meant to run when the person changed. But
  // the prop is `selected.id` off a roster rebuilt from every snapshot, so the
  // effect re-ran on a snapshot with the SAME person and threw the player's
  // pick away: measured, a tapped set chip jumped back to the default set
  // ~0.3 s later, every time, at every width (it was the "unexplained" 390 px
  // probe failure of 2026-12-19). The pick now carries whose it is, and a
  // different person simply does not see it - no effect, nothing to re-run.
  let pick = $state<{ characterId: string; setId: number } | null>(null);
  const picked = $derived(pick !== null && pick.characterId === characterId ? pick.setId : null);
  function choose(setId: number) {
    pick = { characterId, setId };
  }
  const shownId = $derived(picked ?? goalPlan?.set.SetId ?? defaultSetId(plans));

  // The goal badge's tap (setGoal.focusPlanner): open, show the asked set,
  // bring the planner into view. The request outlives a tab switch because
  // this component mounts only on the Gear tab; taking it clears it.
  let root: HTMLElement | undefined = $state();
  $effect(() => {
    const focus = $plannerFocus;
    if (!focus) return;
    plannerFocus.set(null);
    if (!open) toggleOpen();
    if (focus.setId !== null) choose(focus.setId);
    // Modul: two frames first, and a second look. A focus from ANOTHER screen
    // (Combat's "Back to the set") mounts this planner inside Game's screen
    // swap, and the swap's scrollTo(0, 0) ran after a scroll made on the
    // first tick: measured at 320-390px, the way back opened Gear on the right
    // set with the planner 930-960px down, under the fold. Same cure as
    // Combat's hunted card.
    const bring = (behavior: ScrollBehavior) => {
      if (!root) return;
      // The Character screen's person switcher is sticky: without a margin
      // the planner's head would stop underneath it.
      // Where it ends once PINNED, not where it is now: on a phone part of it
      // slides under the header first (Character.svelte, .switcher.folds).
      const sticky = document.querySelector<HTMLElement>('[data-testid="person-switcher"]');
      const pinnedEnd = sticky ? (parseFloat(getComputedStyle(sticky).top) || 0) + sticky.offsetHeight : 0;
      root.style.scrollMarginTop = `${Math.round(pinnedEnd + 8)}px`;
      root.scrollIntoView({ block: 'start', behavior });
    };
    void tick()
      .then(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
      .then(() => {
        bring('smooth');
        setTimeout(() => {
          const top = root?.getBoundingClientRect().top;
          if (top !== undefined && (top >= window.innerHeight || top < -window.innerHeight)) bring('auto');
        }, 600);
      });
  });
  const shown = $derived(plans.find((p) => p.set.SetId === shownId) ?? null);
  const fromBag = $derived(shown ? wearableFromBag(shown, wearable) : []);

  // Wear sends one EquipItem per piece. The server drops a second command
  // inside its 100 ms rule (ValidateCommand), so several are
  // spaced, and the buttons stay disabled until the last one is sent; the
  // command acknowledgement then refreshes the inventory this plan reads.
  const SEND_GAP_MS = 450;
  let sending = $state(false);
  let cancelled = false;
  onDestroy(() => {
    cancelled = true;
  });
  async function wearAll(items: readonly PlannerItem[]) {
    if (sending || items.length === 0) return;
    sending = true;
    try {
      for (let i = 0; i < items.length; i++) {
        if (cancelled) return;
        if (i > 0) await new Promise((resolve) => setTimeout(resolve, SEND_GAP_MS));
        onWear(items[i].Id);
      }
      await new Promise((resolve) => setTimeout(resolve, SEND_GAP_MS));
    } finally {
      sending = false;
    }
  }
  function moveHere(item: PlannerItem) {
    if (sending) return;
    sending = true;
    onMoveHere(item);
    // One command since 2026-12-16 (a server-side move); the gap only keeps a
    // second tap out of the 100 ms rule.
    setTimeout(() => (sending = false), SEND_GAP_MS);
  }

  // One string, so no template whitespace can glue "4/5" to the next part.
  function goalLine(plan: SetPlan): string {
    const parts = [`Goal: ${familyLabel(plan.set.Family)} ${plan.worn}/${plan.set.Pieces.length}`];
    if (plan.worn === plan.set.Pieces.length) parts.push('complete');
    else {
      if (plan.bag > 0) parts.push(`${plan.bag} in your bag`);
      if (plan.elsewhere > 0) parts.push(`${plan.elsewhere} on someone else`);
      if (plan.missing > 0) parts.push(`${plan.missing} to find`);
    }
    return parts.join(' · ');
  }

  function slotLabel(index: number): string {
    return EQUIPMENT_SLOTS.find((s) => s.index === index)?.label ?? 'Gear';
  }
  function setTitle(set: SetSources): string {
    return `${familyLabel(set.Family)} · region ${set.Region}`;
  }
  // Why Wear or Move here would be refused, shown before the tap. The server
  // refuses the same cases on its own, and a refused move changes nothing.
  function blockReason(piece: PlannedPiece): string | null {
    if (!piece.item) return null;
    if (vaultLocked(piece.item)) return 'Vault lock';
    const locked = regionLock(piece.item.BaseItemId);
    if (locked) return locked;
    const req = requirementFor(piece.item.BaseItemId);
    return req && !req.met ? `needs ${req.minimum} ${req.label}` : null;
  }
</script>

<section class="planner" data-testid="set-planner" bind:this={root}>
  <button class="head" aria-expanded={open} onclick={toggleOpen} data-testid="set-planner-toggle">
    <span class="title">Set planner</span>
    {#if goalPlan}
      <span class="goal-sum" data-testid="set-planner-goal">{goalLine(goalPlan)}</span>
    {:else}
      <span class="dim tiny">every set, piece by piece</span>
    {/if}
    <span class="chev" aria-hidden="true">{open ? '▴' : '▾'}</span>
  </button>

  {#if open}
    {#if sources.error && !sources.data}
      <QueryError query={sources} what="the armour sets" />
    {:else if sources.isPending}
      <p class="dim tiny" data-testid="set-planner-loading">Loading the armour sets...</p>
    {:else if plans.length === 0}
      <p class="dim tiny">No armour sets are listed.</p>
    {:else}
      <div class="chips" role="group" aria-label="Choose a set" data-testid="set-planner-sets">
        {#each plans as plan (plan.set.SetId)}
          <button
            class="chip"
            class:on={plan.set.SetId === shownId}
            class:goal={plan.set.SetId === goalId}
            aria-pressed={plan.set.SetId === shownId}
            data-set-id={plan.set.SetId}
            onclick={() => choose(plan.set.SetId)}
          >
            <span class="fam">{familyLabel(plan.set.Family)}</span>
            <span class="cnt">{plan.worn}/{plan.set.Pieces.length}</span>
            {#if plan.bag > 0}<span class="ready" title="{plan.bag} in your bag">+{plan.bag}</span>{/if}
          </button>
        {/each}
      </div>

      {#if shown}
        <div class="detail" data-testid="set-planner-detail" data-set-id={shown.set.SetId}>
          <div class="dhead">
            <strong>{setTitle(shown.set)}</strong>
            <span class="dim tiny">{shown.set.Offensive ? 'Offence' : 'Defence'} set</span>
            <button
              class="tiny-btn goalbtn"
              class:on={shown.set.SetId === goalId}
              aria-pressed={shown.set.SetId === goalId}
              data-testid="set-planner-goal-toggle"
              onclick={() => toggleGoal(shown.set.SetId)}
            >{shown.set.SetId === goalId ? '★ Goal' : '☆ Make goal'}</button>
          </div>

          <div class="bar" aria-hidden="true">
            {#each shown.set.Pieces as _, i (i)}
              <span class="seg" class:filled={i < shown.worn} class:step={(shown.set.TierPieces ?? []).includes(i + 1)}></span>
            {/each}
          </div>
          <p class="small step" data-testid="set-planner-step">
            <span class="count">{shown.worn}/{shown.set.Pieces.length} worn.</span> {stepLine(shown)}
          </p>

          <ul class="pieces" data-testid="set-planner-pieces">
            {#each shown.pieces as planned (planned.piece.BaseItemId)}
              {@const reason = blockReason(planned)}
              <li class="piece" data-state={planned.state} data-base-id={planned.piece.BaseItemId}>
                <ItemIcon
                  baseItemId={planned.piece.BaseItemId}
                  name={pieceName(planned.piece.BaseItemId)}
                  qualityTier={planned.item?.QualityTier ?? 0}
                  size="sm"
                />
                <span class="pbody">
                  <span class="pname">
                    <span style={planned.item ? `color: ${rarityColor(planned.item.QualityTier)}` : ''}>{pieceName(planned.piece.BaseItemId)}</span>
                    <span class="dim tiny">{slotLabel(planned.piece.Slot)}</span>
                  </span>
                  {#if planned.state === 'worn' && planned.item}
                    <span class="state worn tiny">Worn · {rarityName(planned.item.QualityTier)}</span>
                  {:else if planned.state === 'bag' && planned.item}
                    <span class="state bag tiny">
                      In your bag · {rarityName(planned.item.QualityTier)}{#if planned.replaces} · replaces {pieceName(planned.replaces.BaseItemId)}{/if}
                    </span>
                    {#if reason}<span class="req tiny">{reason}</span>{/if}
                  {:else if planned.state === 'elsewhere' && planned.item}
                    <span class="state elsewhere tiny">
                      Worn by {ownerName(planned.ownerSlot ?? -1)} · {rarityName(planned.item.QualityTier)}
                    </span>
                    {#if reason}<span class="req tiny">{reason}</span>{/if}
                  {:else if planned.piece.MonsterIds.length > 0}
                    <!-- Hunt this piece (lib/ui/hunt.ts): each monster that
                         drops it opens Combat on its card. Nothing is fought
                         until the player presses Fight there. -->
                    <span class="state missing tiny">Drops from</span>
                    <span class="hunts" data-testid="set-planner-hunts">
                      {#each planned.piece.MonsterIds as monsterId (monsterId)}
                        <button
                          class="hunt"
                          data-testid="set-planner-hunt"
                          data-monster-id={monsterId}
                          aria-label="Hunt {monsterName(monsterId)} for {pieceName(planned.piece.BaseItemId)}: open it in Combat"
                          onclick={() => huntMonster(monsterId, shown.set.SetId)}
                        >{monsterName(monsterId)}<span class="go" aria-hidden="true">›</span></button>
                      {/each}
                    </span>
                  {:else}
                    <span class="state missing tiny">No monster drops it</span>
                  {/if}
                </span>
                {#if planned.state === 'bag' && planned.item}
                  {@const toWear = planned.item}
                  <button
                    class="tiny-btn"
                    data-testid="set-planner-wear"
                    data-piece-id={toWear.Id}
                    disabled={sending || reason !== null}
                    onclick={() => wearAll([toWear])}
                  >Wear</button>
                {:else if planned.state === 'elsewhere' && planned.item}
                  {@const toMove = planned.item}
                  <button
                    class="tiny-btn"
                    data-testid="set-planner-move"
                    data-piece-id={toMove.Id}
                    disabled={sending || reason !== null}
                    onclick={() => moveHere(toMove)}
                  >Move here</button>
                {:else if planned.state === 'missing' && regionLock(planned.piece.BaseItemId) === null}
                  <!-- The Workshop makes the very piece the set lacks. -->
                  <button
                    class="tiny-btn"
                    data-testid="set-planner-order"
                    aria-label="Have the Workshop make {pieceName(planned.piece.BaseItemId)}"
                    onclick={() => requestScreen('crafting', { tab: gearTab({ slot: planned.piece.Slot, region: shown.set.Region, bossId: 0, piece: planned.piece.BaseItemId }) })}
                  >Order</button>
                {/if}
              </li>
            {/each}
          </ul>

          {#if fromBag.length > 1}
            <button class="tiny-btn primary" data-testid="set-planner-wear-all" disabled={sending} onclick={() => wearAll(fromBag)}>
              Wear all {fromBag.length} from your bag
            </button>
          {/if}
          {#if shown.missing > 0}
            <button class="tiny-btn" data-testid="set-planner-market" onclick={() => requestScreen('market', { tab: marketSetTab(shown.set.SetId) })}>
              Look for {shown.missing === 1 ? 'the missing piece' : `the ${shown.missing} missing pieces`} on the Market
            </button>
          {/if}
          {#if shown.bag > 0 || shown.elsewhere > 0}
            <p class="dim tiny note">Wearing a piece takes off whatever is in its slot; it stays in your bag.</p>
          {/if}
        </div>
      {/if}
    {/if}
  {/if}
</section>

<style>
  .planner {
    margin-top: 0.6rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem 0.5rem;
    width: 100%;
    min-height: 44px;
    padding: 0.4rem 0.6rem;
    background: none;
    border: none;
    box-shadow: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }

  .title {
    font-weight: 600;
  }

  .goal-sum {
    font-size: 0.8rem;
    color: var(--brass);
    min-width: 0;
  }

  .chev {
    margin-left: auto;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding: 0 0.6rem 0.5rem;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    min-height: 44px;
    padding: 0.2rem 0.55rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: none;
    color: inherit;
    font-size: 0.8rem;
    cursor: pointer;
    white-space: nowrap;
  }

  .chip.on {
    border-color: var(--brass);
    background: color-mix(in srgb, var(--brass) 14%, transparent);
  }

  .chip.goal .fam::before {
    content: '★ ';
    color: var(--brass);
  }

  .chip .cnt {
    font-variant-numeric: tabular-nums;
    opacity: 0.8;
  }

  .chip .ready {
    color: var(--good, #6fbf73);
    font-weight: 600;
  }

  .detail {
    padding: 0 0.6rem 0.6rem;
  }

  .dhead {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.2rem 0.5rem;
  }

  .goalbtn {
    margin-left: auto;
    min-height: 44px;
  }

  .goalbtn.on {
    color: var(--brass);
    border-color: var(--brass);
  }

  .bar {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 3px;
    margin: 0.35rem 0 0.25rem;
  }

  .seg {
    height: 0.35rem;
    border-radius: 2px;
    background: var(--border);
  }

  .seg.filled {
    background: var(--brass);
  }

  .seg.step {
    box-shadow: inset -2px 0 0 var(--text);
  }

  .step {
    margin: 0 0 0.35rem;
  }

  .step .count {
    font-variant-numeric: tabular-nums;
  }

  .pieces {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.3rem;
  }

  .piece {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  .pbody {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-width: 0;
  }

  .pname {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.4rem;
    align-items: baseline;
  }

  /* A piece no one owns reads as a gap, not as the brightest row. */
  .piece[data-state='missing'] .pname > span:first-child {
    color: var(--text-dim);
  }

  .piece[data-state='missing'] :global(img) {
    opacity: 0.55;
  }

  .state.worn {
    color: var(--good, #6fbf73);
  }

  .state.bag {
    color: var(--brass);
  }

  .state.missing,
  .state.elsewhere {
    color: var(--text-dim);
  }

  .req {
    color: var(--warn);
  }

  .piece .tiny-btn {
    flex: 0 0 auto;
    min-height: 44px;
  }

  /* Hunt this piece: one compact link per monster, wrapping under the piece.
     44px tall for a thumb, but drawn as a link (accent text, a chevron), not
     as a card, so a set with five missing pieces stays a short list. */
  .hunts {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.25rem;
    margin-left: -0.4rem;
  }

  .hunt {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    min-height: 44px;
    max-width: 100%;
    padding: 0 0.4rem;
    border: 0;
    background: none;
    /* app.css gives every button a brass bevel and a drop shadow; a link has
       neither. */
    box-shadow: none;
    color: var(--accent);
    font-size: 0.8rem;
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  .hunt:hover .go,
  .hunt:focus-visible .go {
    transform: translateX(2px);
  }

  .hunt:hover {
    text-decoration: underline;
  }

  .hunt .go {
    transition: transform 120ms ease;
  }

  [data-testid='set-planner-wear-all'] {
    margin-top: 0.45rem;
    min-height: 44px;
  }

  .note {
    margin: 0.35rem 0 0;
  }
</style>
