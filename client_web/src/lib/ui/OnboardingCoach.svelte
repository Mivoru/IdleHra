<script lang="ts">
  import { reserveBottom, releaseBottom } from '../stores/bottomInset';

  const BOTTOM_INSET_KEY = 'onboarding-coach';
  // Modul: THE ONE TEACHING SURFACE, for both tiers.
  //
  // The task board offered three options and said coach-marks on the real
  // control are the most effective and the most work. This is the middle it
  // also named, with the useful half of a coach-mark kept: a dismissible panel
  // docked at the bottom, which PULSES the nav button for the screen it is
  // talking about (see coachTargetScreen, applied in App.svelte).
  //
  // Why not a floating bubble anchored to the control: it would need
  // getBoundingClientRect and a position that survives a wrapped nav, a
  // collapsed hamburger and a scrolled panel - which is a clipping bug
  // waiting to happen, and a separate agent is auditing panels for exactly
  // that class right now. Pulsing the real control points at the same thing
  // with no positioning maths at all, and on a narrow screen where the nav is
  // collapsed the "Take me there" button does the pointing instead.
  //
  // It is never modal. No backdrop, nothing to click through, the game keeps
  // running behind it. An idle game whose whole promise is that it runs
  // without you must not fence the player inside a tutorial.
  import { createQuery } from '@tanstack/svelte-query';
  import { queryKeys, fetchStatistics, fetchBreedingRoster } from '../net/rest';
  import { playerState } from '../stores/game';
  import { seenExplanations } from '../stores/tutorialSeen';
  import { requestScreen, currentScreen } from '../stores/navigation';
  import { guidedShowing } from '../stores/guided';
  import {
    onboardingCue,
    acknowledgeCue,
    setOnboardingFacts,
    skipTutorial,
  } from '../stores/tutorial';

  // Modul: the guild answer, and the ONLY reason this component talks to the
  // network. Same query key as GuildOps.svelte, so the two share one cache
  // entry rather than doubling the request. Refetched on an interval because
  // joining a guild is a REST action that no state packet reflects - without
  // it, the guild explanation would wait for a reload.
  const statistics = createQuery(() => ({
    queryKey: queryKeys.statistics,
    queryFn: fetchStatistics,
    staleTime: 60_000,
    refetchInterval: 120_000,
  }));

  // A child still growing up is on the roster and not on the packet. Asked only
  // while its explanation is unread and the Breeding Grounds stand; the key is
  // the Breeding screen's, which refetches it after a birth.
  const roster = createQuery(() => ({
    queryKey: queryKeys.breedingRoster,
    queryFn: fetchBreedingRoster,
    staleTime: 60_000,
    enabled: Number($playerState?.BreedingLevel ?? 0) >= 1 && !$seenExplanations.has('first_child'),
  }));

  // Modul: pushed on every settle, INCLUDING a failure. Null facts hold the
  // baseline back on purpose (see tutorial.ts), so an endpoint that is down
  // would otherwise freeze onboarding entirely rather than degrade it.
  $effect(() => {
    if (statistics.isPending) return;
    setOnboardingFacts({
      hasGuild: (statistics.data?.GuildName ?? '') !== '',
      childGrowing: (roster.data ?? []).some((c) => c.AgePhase === 0),
    });
  });

  const cue = $derived($onboardingCue);

  /*
    Modul: THE PANEL RESERVES ITS OWN SPACE, because a fixed overlay that does
    not is a control-burying bug wearing a hint's clothes.

    Found by exercise.mjs the day tier three landed: the coach sat over the
    Village screen's "Marry" button and the click timed out after thirty
    seconds. It was always capable of this - it has been fixed to the bottom of
    the viewport since it was written - but until an objective could stand
    there indefinitely, the panel that happened to be showing was short enough
    to miss the controls underneath. That is not a fix, that is luck.

    Measured rather than hard-coded: the panel's height depends on how long the
    body text is and on how many lines the action row wraps onto at 390px, so a
    constant would be wrong at one width or the other - which is exactly the
    class check:clipping exists to catch.
  */
  let panel = $state<HTMLElement | null>(null);

  /*
    Modul: COLLAPSIBLE, BECAUSE A HINT MAY NOT BURY A CONTROL.

    check:overlap found eleven pairs the day tier three landed - "Reroll" under
    "Got it" on the Chest, "Contribute gold" under "Skip onboarding" in the
    Guild, the auto-eat threshold input under the panel entirely, all at 390px.
    The panel had always been a fixed overlay; what changed is that an
    objective can stand there indefinitely on a mature account, where a
    discovery used to be dismissed and gone.

    Reserving space in the body (above) fixes the screens that scroll the
    document. It cannot fix a screen with its OWN scroll region, because the
    content at the bottom of an inner scroller passes underneath a fixed
    element whatever the body does. So the panel also has to be small enough to
    get out of the way, and collapsing to its title line is what does that -
    the player keeps the tag, the title and one tap to bring it back.

    Collapsed state is deliberately NOT persisted: it is a per-glance
    convenience, not a preference, and a hint that stays collapsed forever is a
    hint that was never shown.
  */
  /*
    Modul: FOLDED IS A FUNCTION OF THE VIEWPORT, not a one-off set when a cue
    arrives - and the first version of this got that wrong in a way only
    check:overlap could see. It read window.innerWidth once per new cue, so a
    session that started wide and was then narrowed kept an expanded panel, and
    the checker (which loads at 1500px and re-measures at 390px without
    changing the cue) saw exactly that. A layout rule that samples the viewport
    once is not a layout rule.

    So: derived from a width that a resize listener keeps current, with the
    player's own toggle taking precedence until the next cue replaces it.
  */
  let viewportWidth = $state(typeof window === 'undefined' ? 1024 : window.innerWidth);
  let userToggled = $state<boolean | null>(null);

  /*
    Modul: OPEN ONCE, THEN FOLDED - ON A DESKTOP TOO (task 138, 2026-11-30).
    A desktop used to start every cue expanded, and the 2026-11-29 audit
    caught it sitting over Home's "Your road" and the quest's Claim button
    on every visit. Task 138 opened a cue by itself only the first time a
    device showed it.

    Modul: A HINT IS A PILL ON A DESKTOP TOO (visual audit N1, 2026-12-11).
    "Only the first time" was still a time: the 2026-12 sweep caught "You have
    points waiting" open over the Bloodline row of "Your road" at 1366, because
    a fresh browser is always the first time. A phone has always shown hints
    as the one-line pill until tapped, and the title line is the hint; a
    desktop does the same now. Tutorial STEPS keep the old rule - they are the
    first minutes' instructions, not a hint.
  */
  const collapsed = $derived(
    userToggled ?? (viewportWidth < 560 || cue?.kind !== 'step'),
  );

  /*
    Modul: ON A DESKTOP THE COACH IS PART OF THE PAGE, NOT OVER IT (sprint 1,
    2026-12-10, visual audit N1). Fixed at the bottom centre, an expanded
    tutorial step sat over Home's "Your road" column, and no reserved padding
    can stop that: content scrolls under anything fixed. From 40rem up the
    panel is moved into #coach-dock (Game.svelte), a slot in the flow just
    above the screen, so it pushes the screen down instead of covering it.
    The phone keeps its docked strip on the tab bar (owner, 2026-12-01).
    Three options were compared: a reserved band at the bottom (content
    still scrolls under it), a collapsible dock (same), and the pill after a
    first view (already the rule for hints; steps are the exception that
    covered Home). In the flow is the only one that never covers anything.
  */
  const DOCK_MIN_WIDTH = 640;
  const docked = $derived(viewportWidth >= DOCK_MIN_WIDTH);

  function dockInto(node: HTMLElement, wide: boolean) {
    const marker = document.createComment('coach-home');
    node.parentNode?.insertBefore(marker, node);
    function place(w: boolean) {
      const slot = w ? document.getElementById('coach-dock') : null;
      if (slot) {
        if (node.parentNode !== slot) slot.appendChild(node);
      } else if (marker.parentNode && node.previousSibling !== marker) {
        marker.parentNode.insertBefore(node, marker.nextSibling);
      }
    }
    place(wide);
    return {
      update: place,
      destroy() {
        node.remove();
        marker.remove();
      },
    };
  }

  $effect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => (viewportWidth = window.innerWidth);
    window.addEventListener('resize', onResize);
    onResize();
    return () => window.removeEventListener('resize', onResize);
  });

  // A new cue is a new thing to say, so it drops the player's fold choice and
  // goes back to whatever the viewport says.
  let lastCueId = $state('');
  let lastScreen = '';
  $effect(() => {
    if (cue && cue.id !== lastCueId) {
      lastCueId = cue.id;
      lastScreen = $currentScreen;
      userToggled = null;
    }
  });

  /*
    Modul: TASK 70 - A HINT THAT HAS BEEN READ FOLDS ON THE NEXT SCREEN.

    On a desktop the panel starts expanded, and a discovery or an objective
    stays on show until "Got it" - so it followed the player from screen to
    screen and sat over the bottom ~135px of every one of them (the Forge's
    list, the Chest's rows, Gathering's node lists), reachable only by
    scrolling past it. The phone already starts folded.

    Once the player has moved to another screen they have seen the whole
    card once; from there it folds to its title line - the tag, the title and
    one tap to open it again. Tutorial STEPS are left alone: they are the
    fence the first minutes are built on, not a hint to glance at.
  */
  $effect(() => {
    const screen = $currentScreen;
    if (!cue || screen === lastScreen) return;
    lastScreen = screen;
    if (cue.kind !== 'step') {
      userToggled = true;
      seenCueId = cue.id;
    }
  });

  /*
    Modul: ON A PHONE A HINT THAT HAS BEEN SEEN STAYS ON HOME (2026-12-23).
    Folded, it was still a 55px strip over the tab bar on every screen, saying
    one sentence for as long as the objective stood. Once the player has moved
    to another screen it shows on Home only, where the quest line is. Steps
    are exempt, as above: a new player is never left without the next one.
    Hidden, not unmounted, for whatever follows the cue through the DOM.
  */
  let seenCueId = $state('');
  const resting = $derived(
    !docked && !!cue && cue.kind !== 'step' && seenCueId === cue.id && $currentScreen !== 'hub',
  );

  $effect(() => {
    // Read cue so this re-runs when the panel's content (and height) changes.
    const showing = cue && !$guidedShowing;
    if (typeof document === 'undefined') return;

    // Docked in the flow (desktop), it covers nothing, so it reserves nothing.
    if (!showing || !panel || docked || resting) {
      releaseBottom(BOTTOM_INSET_KEY);
      return;
    }

    // Modul: THE HEIGHT IS NOT THE WHOLE RESERVATION, and this was 68px short
    // on every phone. The panel's own height was reserved, but at
    // max-width: 40rem the coach also sits 4.25rem higher than at desktop - it
    // lifts itself to clear the chat handle - and nothing added that offset
    // back. So at 390px the bottom 4.25rem of the page stayed reachable-looking
    // and was not: check:overlap found an Upgrade button on the Village screen
    // covered by "Got it".
    //
    // Reading the COMPUTED bottom rather than repeating 4.25rem means the
    // reservation and the offset cannot drift apart the way they just did -
    // the media query can move and this follows it.
    const bottomOffset = Number.parseFloat(getComputedStyle(panel).bottom) || 0;

    // Modul: SHARED, not written straight onto the body. The update prompt also
    // pins itself to the bottom; whichever of the two unmounted first used to
    // clear the padding while the other was still on screen. See
    // stores/bottomInset.ts.
    reserveBottom(BOTTOM_INSET_KEY, panel.offsetHeight + bottomOffset + 12);

    return () => {
      releaseBottom(BOTTOM_INSET_KEY);
    };
  });

  function goThere() {
    if (!cue) return;
    // Modul: a discovery is acknowledged by ACTING on it as well as by "Got
    // it". Being taken to the screen is reading the explanation; making the
    // player then dismiss a panel about a screen they are now looking at is
    // the kind of thing that gets a tutorial turned off.
    const target = cue.screen;
    if (cue.kind !== 'step') acknowledgeCue();
    requestScreen(target);
  }
</script>

<!-- Not while the guided overlay is up (task 109): one tutorial voice at a
     time. Hidden rather than unmounted, so the cue stays in the DOM for
     whatever reads it (exercise.mjs follows the steps through it). -->
{#if cue}
  <div class="coach" class:compact={collapsed} class:docked use:dockInto={docked} class:behind-guide={$guidedShowing} class:resting aria-hidden={$guidedShowing || resting} bind:this={panel} role="status" data-onboarding-cue={cue.id} data-onboarding-kind={cue.kind}>
    <!-- Modul: THE WHOLE HEADER IS THE TOGGLE, and that is the third attempt.
         A separate 19x18 caret button failed check:touch. Growing it to the
         44px floor then failed check:overlap - a 44px box on a panel whose
         collapsed height is one line of text reaches past the panel and lands
         on whatever is underneath, which on the Character screen was the "+10"
         attribute button. Pulling it back with negative margin fixed the row
         height and not the box, because the box is what the browser
         hit-tests.
         So there is no small button any more. The header IS the control: full
         width, one line tall, comfortably past 44px on a phone, and the caret
         inside it is decoration with no hit area of its own. One target
         instead of a target beside a target is also simply the better
         disclosure pattern - it is what a native list row does. -->
    <button
      class="head"
      aria-expanded={!collapsed}
      title={collapsed ? 'Show this hint' : 'Hide this hint'}
      onclick={() => (userToggled = !collapsed)}
    >
      {#if cue.kind === 'step'}
        <span class="tag">Step {cue.index} / {cue.total}</span>
      {:else if cue.kind === 'objective'}
        <!-- Modul: an objective is labelled DO THIS NEXT rather than "New",
             because it is not describing something the player has found - it
             is naming something they have not. Tier two answers "what is
             this"; this answers "what now", and the tag is the only thing on
             screen that tells them apart. -->
        <span class="tag next">Do this next</span>
      {:else}
        <span class="tag new">New</span>
      {/if}
      <strong>{cue.title}</strong>
      <svg class="caret" class:up={collapsed} viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 4.5 L6 8.5 L10 4.5" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <!-- Modul: {#if}, not a `display` rule and not a <details>. An author
         display rule on a direct child defeats the UA rule that hides a closed
         panel, and engines disagree about whether that rule exists at all -
         the chest's collapsed sweep panel kept live, clickable buttons sitting
         on top of the item list for exactly that reason. Absent is the only
         state that cannot be clicked through. -->
    {#if !collapsed}
      <p>{cue.body}</p>
      <div class="actions">
        <button class="gilded" onclick={goThere}>Take me there</button>
        {#if cue.kind !== 'step'}
          <button onclick={acknowledgeCue}>Got it</button>
        {/if}
        {#if cue.kind !== 'step' && $currentScreen !== 'hub'}
          <!-- Modul: the quest line lives on Home; the coach is what shows on
               every other screen, so it carries the way back. -->
          <button data-testid="coach-quests" onclick={() => requestScreen('hub')}>Quest line</button>
        {/if}
        <button class="quiet" onclick={skipTutorial}>Skip onboarding</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  /* Modul: NARROW-CONTAINER SAFE BY CONSTRUCTION. Nothing here is measured
     against another element's box, nothing has a fixed pixel width, and the
     action row is allowed to wrap onto its own lines. The panel grid elsewhere
     in the client means a narrow CONTAINER and a narrow VIEWPORT are different
     things; this one is fixed to the viewport, so the viewport clamp below is
     the whole story. */
  .coach {
    position: fixed;
    left: 50%;
    /* Fixed to the viewport. The coach carries buttons, so landing it under
       the gesture bar would make the tutorial itself unpressable. */
    bottom: calc(0.75rem + var(--sa-bottom) + var(--tabbar-h));
    transform: translateX(-50%);
    width: max-content;
    max-width: min(38rem, calc(100vw - 1.5rem));
    box-sizing: border-box;
    display: grid;
    gap: 0.4rem;
    padding: 0.7rem 0.9rem;
    background: var(--bg-raised);
    border: 1px solid var(--accent);
    border-radius: 0.7rem;
    font-size: 0.85rem;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
    z-index: 40;
  }

  /* Modul: THE CHAT HANDLE WAS SITTING ON THE END OF THE SENTENCE.
     Found in a store screenshot, not by a checker: ChatDock is
     `position: fixed; right: 1rem; bottom: 1rem` at z-index 40, this panel is
     fixed at bottom 0.75rem at z-index 40, and equal z-index means DOM order
     decides - the dock wins. On a 360px phone this panel is nearly full width,
     so the handle covered the last two words of every coach instruction. The
     player reading "You have points wait" is a new player, which is the worst
     possible audience for a truncated sentence.

     check:overlap did not catch it because it compares CONTROL pairs, and the
     thing being covered here is text.

     4.25rem is not a new number - it is the same clearance ChatDock already
     reserves for its own handle further down this stylesheet, so the two
     cannot drift apart. Only on a phone: at desktop widths the centred panel
     never reaches the corner. */
  /* Task 138: the chat bubble left the bottom corner for the header, so the
     4.25rem lift above (kept for the history) is gone and the phone coach
     sits on the same baseline as everywhere else - 3.5rem less of every
     screen under it. */

  /* Modul: COLLAPSED, IT KEEPS TO THE CORNER (owner, 2026-11-03). The
     one-line hint sat centred at the bottom of every screen and covered the
     middle of whatever list was there - the Forge's worn gear, the skill
     tree's bridges. Collapsed, it is a small pill in the bottom-left corner;
     the chat handle owns the right one. Expanded it returns to the centre,
     because then it is what the player is reading. */
  /* Modul: CLEAR OF THE CHRONICLE BUBBLE (2026-11-19). The pass bubble
     (ChronicleBubble, 2026-11-15) took the same bottom-left corner at 56px,
     and on a desktop its "Lv 26" sat on the first words of this pill - the
     screenshot audit read "IS NEXT You have points waiting". The pill starts
     past the bubble's right edge instead; the phone rule below moves it to the
     right corner anyway. */
  .coach.compact {
    left: calc(1rem + 56px + 0.6rem + var(--sa-left, 0px));
    transform: none;
    max-width: min(22rem, calc(100vw - 6rem));
    padding: 0.35rem 0.7rem;
    font-size: 0.8rem;
    border-radius: 999px;
  }
  .coach.compact .head {
    flex-wrap: nowrap;
  }
  /* On a phone the pill keeps to the right corner, inside the body padding
     (app.css) that lets the last control on a screen scroll clear of it. With
     the chat bubble gone from the left corner (task 138) it may use the whole
     width, so "You have points waiting" no longer truncates at 360px. */
  /* Modul: ON A PHONE, COLLAPSED, IT IS A STRIP ON THE TAB BAR (owner,
     2026-12-01). The corner pill floated 0.75rem above the bar, 48px tall and
     most of the width, so while a list scrolled it sat on whatever was there -
     the Delve row on Home, a Fight button on Combat. Docked flush on the bar,
     full width, with the bar's own surface and border, it reads as the bar's
     second line instead of a bubble over the content, and it is shorter. The
     bottom inset it reserves (reserveBottom above) still lets the last control
     scroll clear of it. */
  @media (max-width: 40rem) {
    .coach.compact {
      left: 0;
      right: 0;
      bottom: calc(var(--sa-bottom) + var(--tabbar-h));
      max-width: none;
      width: auto;
      padding: 0.3rem calc(0.9rem + var(--sa-right, 0px)) 0.3rem calc(0.9rem + var(--sa-left, 0px));
      border-width: 1px 0 0;
      border-radius: 0;
      background: var(--bg-panel);
      box-shadow: none;
    }
  }
  /* Desktop: in the page flow (see dockInto). Everything the fixed rules
     above set for position is undone; the look of the card stays. Declared
     after them, and only from 40rem, so the phone rules never meet it. */
  @media (min-width: 40rem) {
    .coach.docked,
    .coach.docked.compact {
      position: static;
      left: auto;
      right: auto;
      bottom: auto;
      transform: none;
      width: auto;
      max-width: 60rem;
      margin: 0.5rem auto 0;
      box-shadow: none;
      z-index: auto;
    }
    .coach.docked.compact {
      width: max-content;
      max-width: min(38rem, 100%);
    }
  }

  .coach.compact strong {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    width: 100%;
    text-align: left;
    /* It is a button, and it must not look like one - the panel is already the
       raised surface. */
    background: none;
    border: none;
    box-shadow: none;
    padding: 0;
    color: inherit;
    cursor: pointer;
  }

  @media (hover: hover) and (pointer: fine) {
    .head:hover strong {
      color: var(--accent);
    }
  }



  .caret {
    width: 12px;
    height: 12px;
    display: block;
    transition: rotate 140ms ease;
  }

  /* Modul: `rotate`, not `transform` - the same lesson app.css records about
     button:active. `transform` is one property holding a whole list, so
     setting it here would replace anything else the element used it for. */
  .caret.up {
    rotate: 180deg;
  }

  .tag {
    font-size: var(--fs-xs);
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--text-dim);
    border: 1px solid var(--border);
    border-radius: 999px;
    padding: 0.05rem 0.45rem;
    white-space: nowrap;
  }

  .tag.next,
  .tag.new {
    color: var(--accent);
    border-color: var(--accent);
  }

  .coach p {
    margin: 0;
    color: var(--text-dim);
    /* Long words in a 38rem box are fine; a 320px phone is where this matters. */
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .actions button {
    min-height: 2rem;
  }

  .coach.behind-guide,
  .coach.resting {
    display: none;
  }
</style>
