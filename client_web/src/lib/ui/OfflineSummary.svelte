<script lang="ts">
  import { formatNumber, numberTitle } from './format';
  import { offlineSummary, dismissOfflineSummary, playerState } from '../stores/game';
  import RaceIcon from './RaceIcon.svelte';
  import { raceName } from './races';
  import { HALT_REASONS } from './slots';
  import { requestScreen } from '../stores/navigation';
  import Modal from './Modal.svelte';
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchInventory, fetchOfflineReturn, queryKeys, type OfflineReturn } from '../net/rest';
  import { isFood } from '../net/content';
  import { returnLarderLine } from './returnLarder';
  import { returnLines } from './returnLines';

  function duration(seconds: number): string {
    if (seconds < 60) return `${seconds} seconds`;
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (hours === 0) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
    if (minutes === 0) return `${hours} hour${hours === 1 ? '' : 's'}`;
    return `${hours}h ${minutes}m`;
  }

  const summary = $derived($offlineSummary);
  const snap = $derived($playerState);

  // Modul: A RATE, not just a total.
  //
  // "You earned 240,000 gold" is a receipt. "That is 15,000 an hour" is the
  // only number that tells a player whether the setup they left running was a
  // good one - and in an idle game, deciding what to leave running IS the game.
  // Both come free from what the card already has.
  const perHour = $derived.by(() => {
    if (!summary || summary.elapsedSeconds < 60) return null;
    const hours = summary.elapsedSeconds / 3600;
    return {
      gold: Math.round(summary.goldEarned / hours),
      xp: Math.round(summary.xpEarned / hours),
    };
  });

  // Modul: AND WHAT IS HAPPENING NOW.
  //
  // The card described the past and said nothing about the present, so a player
  // whose run had stopped an hour in - out of food, or killed - read a healthy
  // total, closed the card and left the same broken setup running again. The
  // most useful thing a morning screen can do is say what is wrong RIGHT NOW.
  const rightNow = $derived.by(() => {
    if (!snap) return null;

    const halt = HALT_REASONS[snap.ActivityHaltReason] ?? '';
    const larderBites =
      Number(snap.Food1_Count ?? 0) + Number(snap.Food2_Count ?? 0) + Number(snap.Food3_Count ?? 0);
    const deployed = Number(snap.ActiveActivityId ?? 0) > 0;

    // Halt reason 1 is "out of food"; an empty larder is the same fix before
    // it has stopped anything.
    const needsFood = Number(snap.ActivityHaltReason) === 1 || larderBites === 0;

    return { halt, larderBites, deployed, needsFood };
  });

  // Asked only when the answer changes the line: an empty larder.
  const chest = createQuery(() => ({
    queryKey: queryKeys.inventory,
    queryFn: fetchInventory,
    enabled: summary !== null && rightNow?.larderBites === 0,
  }));
  const chestFood = $derived(
    chest.data && !chest.isError ? chest.data.Stacks.filter((s) => isFood(s.ItemId)).reduce((n, s) => n + s.Quantity, 0) : null,
  );
  const larder = $derived(
    rightNow ? returnLarderLine(rightNow.larderBites, Number(snap?.ActiveActivityId ?? 0), chestFood) : null,
  );

  // Masterplan P1-3: the best find, the household news and the hours past the
  // limit, from GET /api/v1/offline/return. Asked twice: the away kills are
  // rolled by the loot worker after the summary packet, so the best piece
  // usually lands within a second or two of the card. A failed read leaves
  // the card as it was before P1-3 - these lines are decoration, not a
  // receipt.
  let returned = $state<OfflineReturn | null>(null);
  $effect(() => {
    if (!summary) {
      returned = null;
      return;
    }
    let live = true;
    const read = () =>
      fetchOfflineReturn()
        .then((r) => { if (live) returned = r; })
        .catch(() => {});
    const first = setTimeout(read, 1200);
    const second = setTimeout(read, 5000);
    return () => {
      live = false;
      clearTimeout(first);
      clearTimeout(second);
    };
  });
  const story = $derived(returnLines(returned));

  // Task 52: the card said "load food into Auto-Eat" and then only offered
  // Continue, so the fix was a hunt through the Menu. One press now.
  function stockLarder() {
    dismissOfflineSummary();
    requestScreen('larder');
  }

  function openExpeditions() {
    dismissOfflineSummary();
    requestScreen('expeditions');
  }
</script>

{#if summary}
  <!-- Modul: A TAP ON THE CARD IS READING, NOT DISMISSING. The backdrop was
       one big button and the card did not stop the click, so a player
       touching the crew table to read it closed the summary it was built
       for. Only the dim area around the card dismisses now (Modal's scrim);
       Escape and the hardware back button reach it through App.svelte's
       offlineSummary store, so it registers no closer of its own. -->
  <Modal label="Welcome back" width="30rem" layout="block" register={false} onClose={dismissOfflineSummary}>
    <div class="summary">
      <h2>Welcome back</h2>
      <p class="lead">You were away for {duration(summary.elapsedSeconds)}.</p>

      {#if story.lost}
        <p class="warn-line" data-testid="return-lost">{story.lost}</p>
      {/if}

      <!-- Outside the earned/idle split: an expedition comes home whether or
           not anything was deployed. -->
      {#if story.best || story.household.length > 0}
        <ul class="story" data-testid="return-story">
          {#if story.best}<li data-testid="return-best">{story.best}</li>{/if}
          {#each story.household as line (line)}<li>{line}</li>{/each}
        </ul>
        {#if (returned?.ExpeditionsReturned.length ?? 0) > 0}
          <button data-testid="return-expeditions" onclick={openExpeditions}>Open Expeditions</button>
        {/if}
      {/if}

      {#if summary.earnedNothing}
        <!-- Not a rewards panel. The player earned nothing because no
             character was deployed, and in an idle game that is the single
             most useful thing to tell them - saying it plainly beats showing
             three zeroes dressed up as a reward. -->
        <p class="idle">
          Your character wasn't doing anything, so none of that time earned
          progress. Pick a monster and press <strong>Fight</strong> before you
          go - the fight continues while you are away.
        </p>
      {:else}
        <dl>
          <div><dt>Gold</dt><dd>+{formatNumber(summary.goldEarned)}</dd></div>
          <div><dt>XP</dt><dd>+{formatNumber(summary.xpEarned)}</dd></div>
          <div><dt>Materials</dt><dd>+{formatNumber(summary.materialDropsGranted)}</dd></div>
        </dl>

        {#if summary.materialsLostToFullWarehouse > 0}
          <!-- Modul: a full warehouse used to eat this silently - the player
               saw only what was granted and a stalled Warehouse read exactly
               like a broken one. Shown as a warning, not a stat: it is telling
               the player what to fix, not celebrating a number. -->
          <p class="warn-line lost">
            Your warehouse was full - {formatNumber(summary.materialsLostToFullWarehouse)}
            more material{summary.materialsLostToFullWarehouse === 1 ? '' : 's'} were produced but had nowhere
            to go. Upgrade the Warehouse to store more while you are away.
          </p>
        {/if}

        {#if perHour}
          <p class="rate dim small">
            That is <strong>{formatNumber(perHour.gold)} gold</strong> and
            <strong>{formatNumber(perHour.xp)} XP</strong> an hour. Better
            gear raises it; a monster that kills you drops it to nothing.
            <!-- Modul: this used to say "leave a harder monster running and
                 this goes up". Every monster pays XP and gold in proportion to
                 its health, so the rate is your damage per second - and a
                 harder monster's armour and dodge LOWER it. Only its loot
                 table is better. -->
          </p>
        {/if}

        <!-- Per character, because the household has up to three workers and
             one aggregate number cannot tell you that two of them stood still.
             A row of zeroes is the point, not noise. -->
        {#if summary.perCharacter.length > 1}
          <table class="crew">
            <thead>
              <tr><th>Character</th><th>Gold</th><th>XP</th><th>Drops</th></tr>
            </thead>
            <tbody>
              {#each summary.perCharacter as worker (worker.slot)}
                <tr class:idle={worker.gold === 0 && worker.xp === 0 && worker.drops === 0}>
                  <!-- The flex row lives INSIDE the cell: a td set to display:
                       flex stops being a table cell, and the whole table
                       shrank away from the card's right edge. Slots count
                       from 1 here, as everywhere a player reads them - and
                       perCharacter's slot is ALREADY 1-based (stores/game.ts
                       builds 1, 2, 3). A "+ 1" here (2026-12-01) labelled a
                       three-character household Slot 2, 3 and 4. -->
                  <td class="who">
                    <span class="who-in">
                      <RaceIcon raceId={worker.raceId} />
                      <span>Slot {worker.slot}</span>
                      <span class="dim">{raceName(worker.raceId)}</span>
                    </span>
                  </td>
                  <td title={numberTitle(worker.gold)}>{formatNumber(worker.gold)}</td>
                  <td title={numberTitle(worker.xp)}>{formatNumber(worker.xp)}</td>
                  <td title={numberTitle(worker.drops)}>{formatNumber(worker.drops)}</td>
                </tr>
              {/each}
            </tbody>
          </table>

          {#if summary.perCharacter.some((w) => w.gold === 0 && w.xp === 0 && w.drops === 0)}
            <p class="idle">
              A character on zero was not assigned to anything. Give them a job
              on the <strong>Character</strong> screen.
            </p>
          {/if}
        {/if}
      {/if}

      <!-- Modul: what is true NOW, before the card is dismissed. Everything
           above is history; this is the part that changes what the player does
           in the next ten seconds. -->
      {#if rightNow}
        <div class="briefing">
          {#if rightNow.halt}
            <p class="warn-line">{rightNow.halt}</p>
          {:else if !rightNow.deployed}
            <p class="warn-line">
              Nothing is running now. Whatever you leave deployed keeps going
              while you are away - an empty slot earns nothing.
            </p>
          {/if}

          {#if larder}
            <p class={larder.tone === 'warn' ? 'warn-line' : 'dim tiny'} data-testid="return-larder">{larder.text}</p>
          {/if}

          {#if rightNow.needsFood}
            <button class="stock" data-testid="offline-stock-larder" onclick={stockLarder}>Stock the larder</button>
          {/if}
        </div>
      {/if}

      <button class="primary" onclick={dismissOfflineSummary}>Continue</button>
    </div>
  </Modal>
{/if}

<style>
  /* Centred like the card's other lines; a bullet hung off on the left. */
  .story {
    margin: 0.2rem 0 0.4rem;
    padding: 0;
    list-style: none;
    font-size: 0.9rem;
  }

  .story li + li {
    margin-top: 0.15rem;
  }

  .rate {
    margin: 0.2rem 0 0.4rem;
  }

  .briefing {
    display: grid;
    gap: 0.3rem;
    margin: 0.5rem 0;
    padding: 0.5rem 0.6rem;
    border-left: 2px solid var(--brass);
    background: rgba(201, 162, 39, 0.06);
  }

  .stock {
    justify-self: start;
  }

  .warn-line {
    margin: 0;
    color: var(--warn);
    font-size: 0.85rem;
  }

  .warn-line.lost {
    text-align: left;
    margin: 0 0 0.75rem;
    line-height: 1.4;
  }

  /* display: table undoes app.css's phone rule that turns every table into a
     scrolling block - a block table's rows stop at their content, so the
     columns ended 40px short of the figures above them. Four short columns
     fit a phone without scrolling. */
  .crew {
    display: table;
    width: 100%;
    border-collapse: collapse;
    margin: 0.6rem 0 0.2rem;
    font-size: 0.85rem;
  }

  .crew th {
    text-align: right;
    font-weight: 600;
    opacity: 0.6;
    padding: 0.2rem 0.3rem;
  }

  .crew th:first-child {
    text-align: left;
  }

  .crew td {
    text-align: right;
    padding: 0.25rem 0.3rem;
    border-top: 1px solid var(--edge-soft);
    font-variant-numeric: tabular-nums;
  }

  .crew td.who {
    text-align: left;
  }
  .who-in {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .crew tr.idle td {
    opacity: 0.55;
  }

  /* The card, its scrolling and its safe-area inset are Modal's now. */
  .summary {
    text-align: center;
  }

  h2 {
    margin: 0 0 0.25rem;
  }

  .lead {
    margin: 0 0 1rem;
    color: var(--text-dim);
  }

  dl {
    display: grid;
    gap: 0.4rem;
    margin: 0 0 1.25rem;
  }

  /* Modul: THE NUMBER HAS SOMEWHERE TO GO WHEN IT IS HUGE.
     Reported as "when the amounts are too high the text overflows".

     This was a flex row with a FIXED 1.5rem gap and no `min-width: 0` on
     either child, which is three separate reasons it could not cope: a flex
     item will not shrink below its content unless told to, the gap is spent
     before either child gets a pixel, and nothing was allowed to wrap. An
     idle game's summary is exactly where a nine-digit figure shows up - this
     account earns 412,811 gold an hour - so "+123 456 789" beside its label
     simply ran off the card.

     `flex-wrap` is the part that actually guarantees it: if the pair cannot
     share a line the value takes its own, right-aligned, still exact. The
     summary is the one screen where the precise number is the point, so it is
     never compacted or truncated - it is given room instead. */
  dl div {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.25rem 0.75rem;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.3rem;
  }

  dt {
    color: var(--text-dim);
    min-width: 0;
  }

  .idle {
    margin: 0 0 1.25rem;
    text-align: left;
    line-height: 1.5;
  }

  dd {
    margin: 0 0 0 auto;
    min-width: 0;
    text-align: right;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--good);
  }
</style>
