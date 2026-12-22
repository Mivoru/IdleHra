<script lang="ts">
  import { formatNumber, numberTitle } from './format';
  // Modul: THE FIRST CLEAR, ACKNOWLEDGED.
  //
  // Until a boss is put down once it carries FIVE times its health and TWICE
  // its attack - the hardest single fight in the game. It produced no
  // acknowledgement of any kind: no card, no summary, nothing. A player found
  // out they had unlocked a race by noticing a new option on a different
  // screen, possibly days later, and never learned that a whole region had
  // opened or what lived in it.
  //
  // The rewards come off the wire; the UNLOCKS are derived from the boss id
  // against content the client already has - see victories.ts for why that is
  // not a second copy of anything.
  import { victorySummary, dismissVictory } from '../stores/game';
  import { onMount } from 'svelte';
  import { loadContent, monsterName, type ContentRegistry } from '../net/content';
  import {
    unlocksFor,
    firstClearRewards,
    formatFightDuration,
    firstClearHpMultiplier,
    firstClearAttackMultiplier,
    bossRegionOf,
  } from './victories';
  import { requestScreen } from '../stores/navigation';
  import Burst from './Burst.svelte';
  import Modal from './Modal.svelte';
  import MonsterPortrait from './MonsterPortrait.svelte';

  // The monster table is content, not state - loaded once, the same way
  // Combat loads it. A card that says "monster 105" is not a card.
  let registry = $state<ContentRegistry | null>(null);
  onMount(async () => {
    try {
      registry = await loadContent();
    } catch {
      // A missing name is survivable here; the numbers still say what
      // happened, and blocking the card on a content fetch would mean
      // the player misses the moment entirely.
    }
  });

  const victory = $derived($victorySummary);
  const unlocks = $derived(victory ? unlocksFor(victory.monsterId) : null);

  // Modul: a $derived rather than a {@const} in the markup. A {@const} must be
  // the immediate child of a control block, and this one sat inside a plain
  // element - a compile error, and the reason it is computed here instead.
  const bossRegion = $derived(victory ? bossRegionOf(victory.monsterId) : 0);
</script>

{#if victory && unlocks}
  <!-- Back and Escape reach it through App's victorySummary store, so it
       does not register a closer of its own (see Modal.svelte). -->
  <Modal label="First victory" tone="brass" width="30rem" register={false} class="folk-sweep folk-glow">
    <!-- Modul: the shared flourish, on the loudest moment in the game. A
         sweep as it is presented and a burst behind the heading - the same
         vocabulary the achievement toast uses, so a big moment looks like a
         bigger version of a small one rather than like a different game. -->
      <span class="crown"><Burst count={16} reach={4.5} /></span>
      <!-- The beaten monster's portrait above the heading (2026-12-01). -->
      <span class="foe" aria-hidden="true"><MonsterPortrait monsterId={victory.monsterId} name={monsterName(registry, victory.monsterId)} size="lg" /></span>
      <p class="kicker">First clear</p>
      <h2>{monsterName(registry, victory.monsterId)} is down</h2>

      <!-- Saying WHICH monster they fought. The farmed version is a different
           creature from the one they just beat, and that is worth knowing
           before they go back expecting the same fight. -->
      <!-- Modul: the figures are the REGION'S now. A flat "5x health and 2x
           attack" was true of every boss until 2026-09-12 and is true of none of
           them since - Malakor's first clear carries fourteen times its health
           and twenty-one times its attack, and a card quoting 5x/2x would be
           understating the thing the player just did by a wide margin. -->
      <p class="dim small">
        That was the {firstClearHpMultiplier(bossRegion)}x health and
        {firstClearAttackMultiplier(bossRegion)}x attack version. Every time from
        now on it fights at its ordinary strength.
      </p>

      <dl class="stats">
        <div><dt>Fight lasted</dt><dd>{formatFightDuration(victory.durationSeconds)}</dd></div>
        <div><dt>Gold</dt><dd title={numberTitle(victory.gold)}>{formatNumber(victory.gold)}</dd></div>
        <div><dt>Experience</dt><dd title={numberTitle(victory.xp)}>{formatNumber(victory.xp)}</dd></div>
      </dl>

      <h3>What it opened</h3>
      <ul class="unlocks">
        {#if unlocks.raceUnlocked}
          <li>
            <strong>{unlocks.raceUnlocked}</strong> is now playable — a male and a
            female arrive on your roster, so the bloodline can be bred forward.
          </li>
        {/if}

        {#if unlocks.openedRegion !== null}
          <li>
            <strong>Region {unlocks.openedRegion}</strong> is open, and so is its
            gear:
            <span class="dim">
              {unlocks.openedMonsterIds.map((id) => monsterName(registry, id)).join(', ')}
            </span>
          </li>
        {:else}
          <li>
            That was the last boss in the game. Nothing further opens — what is
            left is the chase for rarity and affixes.
          </li>
        {/if}

        <li>
          <strong>First-win prize:</strong> {firstClearRewards(victory.monsterId).slice(0, 2).join(' and ')}. Both are in
          your Chest.
        </li>

        <li class="dim">
          Anything else it dropped is there too, and counts toward the Book of
          Deeds.
        </li>
      </ul>

      <div class="row">
        <button
          class="primary"
          onclick={() => {
            dismissVictory();
            requestScreen('combat');
          }}
        >
          {unlocks.openedRegion !== null ? 'Take me there' : 'Back to it'}
        </button>
        <button onclick={dismissVictory}>Close</button>
      </div>
  </Modal>
{/if}

<style>
  .crown {
    position: absolute;
    left: 50%;
    top: 2.2rem;
    width: 0;
    height: 0;
  }

  .kicker {
    margin: 0;
    font-size: var(--fs-xs);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--brass-lit);
  }

  h2 {
    margin: 0;
    font-size: 1.3rem;
  }

  h3 {
    margin: 0.6rem 0 0.1rem;
    font-size: var(--fs-xs);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-dim);
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.5rem;
    margin: 0.5rem 0 0;
  }

  .stats div {
    display: grid;
    gap: 0.1rem;
  }

  dt {
    font-size: var(--fs-xs);
    color: var(--text-dim);
  }

  dd {
    margin: 0;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .unlocks {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
    font-size: 0.85rem;
  }

  .unlocks li {
    padding-left: 0.9rem;
    position: relative;
  }

  .unlocks li::before {
    /* Modul: a drawn diamond, as a background rather than generated text.
       `content: '◆'` puts a font glyph in the middle of a celebration card,
       where a missing character shows as a hollow box on the one screen a
       player is most likely to screenshot. */
    content: '';
    width: 0.5em;
    height: 0.5em;
    background-color: currentColor;
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
    position: absolute;
    left: 0;
    color: var(--brass);
    font-size: var(--fs-xs);
    top: 0.25rem;
  }

  .row {
    display: flex;
    gap: 0.4rem;
    margin-top: 0.6rem;
  }

  .small {
    font-size: 0.82rem;
    margin: 0;
  }
  /* The card's body is a flex column, so the portrait is a centred block
     above the kicker rather than a float above the heading. */
  .foe {
    display: block;
    align-self: center;
    width: fit-content;
    margin: 0 auto 0.5rem;
  }
</style>
