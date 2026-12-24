<script lang="ts">
  // Shows the celebrations of stores/moments.ts, one at a time, over any screen.
  //
  // Modul: NOT A DIALOG. The first boss win used to dim the page and wait for a
  // press. Nothing here takes the focus or covers the page with a scrim; the
  // game stays usable around the card. The boss card stays until it is closed,
  // because it says what opened; the others leave on their own.
  import { onDestroy } from 'svelte';
  import { fade } from 'svelte/transition';
  import { contentRegistry } from '../net/registry.svelte';
  import { monsterName, prettifyBaseId } from '../net/content';
  import { createQuery } from '@tanstack/svelte-query';
  import { toastable } from '../stores/commandResults';
  import { commandResults, deathSummary, lootReveal, offlineSummary, playerState } from '../stores/game';
  import { dismissMoment, MOMENT_MS, MOMENT_SOUND, nextMoment, shownMoment, type QueuedMoment } from '../stores/moments';
  import { requestScreen } from '../stores/navigation';
  import { selectedCharacterSlot } from '../stores/selectedCharacter';
  import { topOverlay } from '../stores/sheet';
  import { pageActive, play, playWithFallback } from './audio';
  import { formatNumber, numberTitle } from './format';
  import ItemIcon from './ItemIcon.svelte';
  import { locationName } from './locations';
  import MomentCard from './MomentCard.svelte';
  import MonsterPortrait from './MonsterPortrait.svelte';
  import { motionMs } from './motion';
  import { rarityColor, rarityName } from './rarity';
  import { focusPlanner } from './setGoal';
  import { fetchSetSources, setSourceKeys } from './setSources';
  import { backgroundUrl, locationBackground, monsterIcon } from './sprites';
  import { spriteUrl } from './spriteUrl';
  import { firstClearRewards, formatFightDuration, unlocksFor } from './victories';

  // What the player is already looking at comes first. A boss win does not wait
  // for the loot card: its own trophy is what that card would show.
  const busy = $derived($offlineSummary !== null || $deathSummary !== null || $topOverlay !== null);
  const shown = $derived.by((): QueuedMoment | null => {
    const next = $nextMoment;
    if (!next || busy || ($lootReveal !== null && next.moment.kind !== 'boss' && $shownMoment?.id !== next.id)) return null;
    return next;
  });
  const m = $derived(shown?.moment ?? null);

  // A level is said at once or not at all.
  $effect(() => {
    if ($nextMoment?.moment.kind === 'level' && shown === null) dismissMoment($nextMoment.id);
  });

  let sounded = 0;
  $effect(() => {
    shownMoment.set(shown);
    if (!shown || shown.id === sounded) return;
    sounded = shown.id;
    const clip = MOMENT_SOUND[shown.moment.kind];
    if (clip === 'bossFirstClear') playWithFallback(clip, 'levelUp');
    else if (clip) play(clip);
  });
  onDestroy(() => shownMoment.set(null));

  // Modul: AWAY FROM THE FINGER (2026-12-24). At the foot of a phone the set card
  // covered every gear slot for seven seconds, and the fused piece the next
  // Fuse button. The timed cards open on the half of the screen the player did
  // not touch last, so the control just used stays in reach.
  let touchedY = 0;
  $effect(() => {
    const note = (e: PointerEvent) => (touchedY = e.clientY);
    window.addEventListener('pointerdown', note, { capture: true, passive: true });
    return () => window.removeEventListener('pointerdown', note, { capture: true });
  });

  // A card that slides under a finger already coming down must not take that
  // tap: nothing on it can be pressed until it has arrived.
  const ARRIVING_MS = 600;
  let high = $state(false);
  let arrivedId = $state(0);
  $effect(() => {
    if (!shown) return;
    const { id, moment } = shown;
    high = moment.kind !== 'boss' && moment.kind !== 'level' && touchedY > window.innerHeight * 0.45;
    const timer = setTimeout(() => (arrivedId = id), ARRIVING_MS);
    return () => clearTimeout(timer);
  });

  // The clock stands still while the player reaches for the card or is away
  // from the window: a thing that happens once must not pass unseen.
  let held = $state(false);
  $effect(() => {
    if (!shown || held || !$pageActive) return;
    const ms = MOMENT_MS[shown.moment.kind];
    if (ms === 0) return;
    const id = shown.id;
    const timer = setTimeout(() => dismissMoment(id), ms);
    return () => clearTimeout(timer);
  });

  function close(): void {
    held = false;
    dismissMoment(shown?.id);
    play('windowClose');
  }

  function leaveFor(screen: string, options?: { tab: string }): void {
    held = false;
    dismissMoment(shown?.id);
    requestScreen(screen, options);
  }

  const registry = $derived(contentRegistry.current ?? null);
  const unlocks = $derived(m?.kind === 'boss' ? unlocksFor(m.monsterId) : null);
  const sources = createQuery(() => ({
    queryKey: setSourceKeys.all,
    queryFn: fetchSetSources,
    staleTime: 60 * 60_000,
    enabled: m?.kind === 'set',
  }));
  const set = $derived.by(() => {
    // Without the catalogue the card still names the set; it only lacks the pieces.
    if (m?.kind !== 'set' || sources.isError) return null;
    const id = m.setId;
    return sources.data?.find((s) => s.SetId === id) ?? null;
  });

  const art = $derived.by((): string | null => {
    switch (m?.kind) {
      case 'boss':
        return locationBackground(unlocks?.openedRegion ?? unlocks?.clearedRegion ?? 1);
      case 'set':
        return locationBackground(set?.Region ?? 1);
      case 'piece':
        return backgroundUrl('banner_forge');
      case 'deed':
        return backgroundUrl('banner_progress');
      case 'level':
        return backgroundUrl('banner_hall');
      default:
        return null;
    }
  });
  // The paintings made for these cards; `art` stands in when one cannot load.
  const picture = $derived.by((): string | null => {
    if (m?.kind === 'boss') return unlocks?.openedRegion ? backgroundUrl(`region_${unlocks.openedRegion}`) : null;
    if (m?.kind === 'set') return spriteUrl('Moments/set_complete.webp');
    if (m?.kind === 'level') return spriteUrl('Moments/level_milestone.webp');
    return null;
  });
</script>

{#if shown && m}
  {#key shown.id}
    <div
      class="place"
      class:slim={m.kind === 'level'}
      class:high
      class:undertoast={high && toastable($commandResults).length > 0}
      class:arriving={arrivedId !== shown.id}
      data-moment={m.kind}
      role="presentation"
      onpointermove={() => (held = true)}
      onpointerleave={() => (held = false)}
      onfocusin={() => (held = true)}
      onfocusout={() => (held = false)}
      out:fade={{ duration: motionMs(200) }}
    >
      {#if m.kind === 'boss' && unlocks}
        <MomentCard {art} {picture} eyebrow="First win" title="{monsterName(registry, m.monsterId)} is down" onClose={close} testid="victory-card">
          {#snippet subject()}<img class="foe" src={monsterIcon(m.monsterId)} alt="" decoding="async" />{/snippet}
          {#if unlocks.openedRegion !== null}
            <p class="lead"><strong>{locationName(unlocks.openedRegion)}</strong> is open.</p>
            <div class="row small" aria-hidden="true">
              {#each unlocks.openedMonsterIds as id (id)}
                <MonsterPortrait monsterId={id} name={monsterName(registry, id)} size="sm" />
              {/each}
            </div>
          {:else}
            <p class="lead">That was the last region boss in the game.</p>
          {/if}
          {#if unlocks.raceUnlocked}
            <p><strong>{unlocks.raceUnlocked}</strong> is now playable: a man and a woman join your house.</p>
          {/if}
          <p>In your Chest: {firstClearRewards(m.monsterId).slice(0, 2).join(' and ')}.</p>
          <p class="facts">
            <span>{formatFightDuration(m.durationSeconds)}</span>
            <span title={numberTitle(m.gold)}>{formatNumber(m.gold)} gold</span>
            <span title={numberTitle(m.xp)}>{formatNumber(m.xp)} XP</span>
          </p>
          <p class="tiny">From now on it fights at its ordinary strength.</p>
          {#snippet actions()}
            <button type="button" class="primary" onclick={() => leaveFor('combat')}>
              {unlocks.openedRegion !== null ? 'Take me there' : 'Back to the fight'}
            </button>
          {/snippet}
        </MomentCard>
      {:else if m.kind === 'set'}
        <MomentCard {art} {picture} eyebrow="Set complete" title="{m.family} set" onClose={close} testid="set-complete" keepSubject>
          {#snippet subject()}
            <div class="row">
              {#each set?.Pieces ?? [] as piece (piece.BaseItemId)}
                <ItemIcon baseItemId={piece.BaseItemId} name={prettifyBaseId(piece.BaseItemId)} size="md" />
              {/each}
            </div>
          {/snippet}
          <p>Every bonus step is active.</p>
          {#snippet actions()}
            <button
              type="button"
              onclick={() => {
                const { setId, characterSlot } = m;
                selectedCharacterSlot.set(characterSlot);
                leaveFor('character', { tab: 'gear' });
                focusPlanner(setId);
              }}>Open the set planner</button
            >
          {/snippet}
        </MomentCard>
      {:else if m.kind === 'piece'}
        <MomentCard
          {art}
          eyebrow={rarityName(m.tier)}
          title={prettifyBaseId(m.baseItemId)}
          tint={rarityColor(m.tier)}
          onClose={close}
          testid="moment-piece"
        >
          {#snippet subject()}<ItemIcon baseItemId={m.baseItemId} name={prettifyBaseId(m.baseItemId)} qualityTier={m.tier} size="lg" />{/snippet}
          <p>The rarest piece you own.</p>
        </MomentCard>
      {:else if m.kind === 'deed'}
        <MomentCard {art} eyebrow="Legendary deed" title={m.title} onClose={close} testid="achievement-legendary">
          {#snippet subject()}<span class="seal">{m.tierLabel || '1'}</span>{/snippet}
          <p>{m.tierLabel ? `Tier ${m.tierLabel}` : 'Done'}{m.reward ? ` · ${m.reward}` : ''}</p>
          {#snippet actions()}
            <button type="button" onclick={() => leaveFor('progression', { tab: 'goals' })}>Open the Book</button>
          {/snippet}
        </MomentCard>
      {:else if m.kind === 'level'}
        {@const points = Number($playerState?.AvailableSkillPoints ?? 0)}
        <MomentCard {art} {picture} title="Level {m.level}" look="slim" testid="moment-level">
          {#if points > 0}<p>{points} skill {points === 1 ? 'point' : 'points'} to spend</p>{/if}
        </MomentCard>
      {/if}
    </div>
  {/key}
{/if}

<style>
  /* Under the header and the coach's pill on a desktop, on the tab bar on a
     phone. It never shows together with the loot card (LootReveal.svelte). */
  .place {
    position: fixed;
    z-index: 56;
    left: 50%;
    translate: -50% 0;
    top: calc(var(--safe-area-inset-top, env(safe-area-inset-top, 0px)) + 6.2rem);
    width: min(28rem, calc(100vw - 1rem));
    max-height: calc(100dvh - 7.5rem);
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  /* A glance never takes a tap. */
  .place.slim {
    width: min(20rem, calc(100vw - 1rem));
    pointer-events: none;
  }

  .place.arriving {
    pointer-events: none;
  }

  @media (max-width: 40rem) {
    .place:not(.high) {
      top: auto;
      bottom: calc(0.5rem + var(--sa-bottom) + var(--tabbar-h));
      max-height: calc(100dvh - var(--tabbar-h) - var(--sa-bottom) - var(--sa-top) - 5rem);
    }

    .place.high {
      top: calc(0.5rem + var(--sa-top) + var(--sticky-header-h));
      transition: translate 200ms;
    }

    /* The toasts live up there too, and one would sit on the Close button. */
    .place.undertoast {
      translate: -50% 4rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .place.high {
      transition: none;
    }
  }

  p {
    margin: 0;
  }

  .lead {
    font-size: var(--fs-md);
    color: var(--text);
  }

  p strong {
    color: var(--text);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.4rem;
    max-width: 19rem;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.2rem 1rem;
    color: var(--text);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  /* Cut out, not framed: it stands in the painting rather than in a box on it. */
  .foe {
    width: 9rem;
    height: 9rem;
    object-fit: contain;
    filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.7));
  }

  .seal {
    display: grid;
    place-items: center;
    width: 4.2rem;
    height: 4.2rem;
    border-radius: 50%;
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 800;
    color: #3a2508;
    background: radial-gradient(circle at 35% 30%, #ffe9a8, var(--brass-lit) 55%, var(--brass));
    box-shadow: inset 0 -3px 6px rgba(0, 0, 0, 0.3), 0 3px 10px rgba(0, 0, 0, 0.45);
  }
</style>
