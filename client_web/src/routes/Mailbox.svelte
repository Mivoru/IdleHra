<script lang="ts">
  import { dateLocale, language } from '../lib/ui/i18n';
  import { formatNumber } from '../lib/ui/format';
  import Money from '../lib/ui/Money.svelte';
  import TitleChip from '../lib/ui/TitleChip.svelte';
  import { forgetWorn } from '../lib/stores/worn';
  import { connection } from '../lib/net/connection';
  // Modul: the mailbox. Absent from this client entirely until the 2026-08-02
  // protocol audit - which mattered more than a missing screen usually does,
  // because mail is how the server delivers things it could not put straight
  // into a full backpack. Rewards that overflowed were not lost, they were
  // sitting somewhere the player had no way to look.

  import { createQuery } from '@tanstack/svelte-query';
  import { queryKeys, fetchMailbox, type MailboxEntry } from '../lib/net/rest';
  import { prettifyBaseId } from '../lib/net/content';
  import { claimMailItem } from '../lib/net/commands';
  import { pushLocalNotice } from '../lib/stores/game';
  import { isPrism, rarityColor, rarityName, shouldGlow } from '../lib/ui/rarity';
  import ItemIcon from '../lib/ui/ItemIcon.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import { commandInFlight } from '../lib/ui/commandInFlight';
  import ScreenBanner from '../lib/ui/ScreenBanner.svelte';

  const mailbox = createQuery(() => ({ queryKey: queryKeys.mailbox, queryFn: fetchMailbox }));

  const entries = $derived(mailbox.data ?? []);

  // Modul: NO BACKPACK GATE. This screen used to refuse item claims while
  // InventorySpaceRemaining was 0 and show "Your backpack is full" - but the
  // backpack is gone (items land in the unbounded village chest) and the
  // server pins that field at capacity
  // (InventoryCensusTickCoordinator.ApplyCensus), so after the first packet
  // the gate could never fire. BEFORE the first packet it read `?? 0`, so
  // every visit opened on a false "backpack full" warning with item claims
  // disabled until a StateUpdate landed.
  function claim(entry: MailboxEntry) {
    // Modul: held until the server answers. The row is only removed by the
    // refetch a command result triggers, so Claim stayed live in between and a
    // second tap came back as "Target not found.".
    const outcome = commandInFlight.run(mailKey(entry.Id), () => claimMailItem(entry.Id));
    if (outcome === null) return;
    if (!outcome.ok) return pushLocalNotice(outcome.reason, 'error');
    // A gifted title is worn on claim; drop our own cached look once the
    // claim has landed so the new chip shows without waiting out the cache.
    if (entry.TitleAttachment) setTimeout(() => forgetWorn(connection.currentPlayerId), 1500);
  }

  function claimAll() {
    // Deliberately sequential rather than a burst: the server's token bucket
    // throttles inbound commands and a flood infraction is recorded against
    // the account, so a "claim 40 messages" button that fires 40 commands in
    // one frame looks exactly like an attack.
    // Each one through the same pending key, so a row the player has already
    // tapped is not sent twice.
    // Modul: task 109 - this was "Claim up to 10", a batch limit the player had
    // to know about and press again. It walks every row now; the 250 ms spacing
    // is what keeps it under the throttle, not the count.
    entries.forEach((entry, index) => {
      setTimeout(() => commandInFlight.run(mailKey(entry.Id), () => claimMailItem(entry.Id)), index * 250);
    });
  }

  function mailKey(id: number): string {
    return `mail:${id}`;
  }

  function received(epochSeconds: number): string {
    return new Date(epochSeconds * 1000).toLocaleString(dateLocale($language));
  }

  const totalGold = $derived(entries.reduce((sum, e) => sum + Math.max(0, Number(e.GoldAttachment)), 0));
</script>

<div class="wrap">
  <ScreenBanner art="banner_mail" line="The ravens find every door." />
  <section class="panel">
    <header class="head">
      <h2>Mailbox</h2>
      {#if entries.length > 0}
        <span class="count">{entries.length} unclaimed</span>
      {/if}
    </header>

    <!-- Was a note about the server filtering claimed rows. What a player
         needs is what arrives here. Senders: MarketEscrowEngine (the buyer),
         WorldBossEngine, and the admin/overflow paths. -->
    <p class="dim small">
      Mail brings what the game sends rather than hands you: items you buy on
      the market, world boss rewards, and messages with gifts attached. Claim a
      letter to take what it carries.
    </p>

    {#if mailbox.isPending}
      <Skeleton />
    {:else if mailbox.isError}
      <p class="warn">Could not load the mailbox.</p>
    {:else if entries.length === 0}
      <p class="dim">No mail waiting. Anything you buy on the market arrives here.</p>
    {:else}
      <div class="actions">
        <button onclick={claimAll}>Claim all</button>
        {#if totalGold > 0}
          <span class="gold"><Money amount={totalGold} /> waiting</span>
        {/if}
      </div>

      <ul class="mail">
        {#each entries as entry (entry.Id)}
          <li>
            <div class="what">
              {#if entry.BaseItemId}
                <ItemIcon
                  baseItemId={entry.BaseItemId}
                  name={prettifyBaseId(entry.BaseItemId)}
                  qualityTier={entry.QualityTier}
                  quantity={entry.Quantity}
                  size="sm"
                />
                <span
                  class="name"
                  style="color: {rarityColor(entry.QualityTier)}"
                  class:rarity-glow={shouldGlow(entry.QualityTier)}
                  class:rarity-prism={isPrism(entry.QualityTier)}
                >
                  {prettifyBaseId(entry.BaseItemId)}
                </span>
                {#if entry.QualityTier > 0}
                  <span class="dim tiny">[{rarityName(entry.QualityTier)}]</span>
                {/if}
                {#if entry.Quantity > 1}
                  <span class="qty">x{formatNumber(entry.Quantity)}</span>
                {/if}
              {:else}
                <span class="name">{entry.DiamondAttachment > 0 || entry.TitleAttachment ? 'Gift' : 'Gold delivery'}</span>
              {/if}

              {#if entry.GoldAttachment !== 0}
                <!-- A negative attachment is a charge (see ClaimMailItemAsync). -->
                <span class="gold" class:charge={Number(entry.GoldAttachment) < 0}><Money amount={Number(entry.GoldAttachment)} signed /></span>
              {/if}
              {#if entry.DiamondAttachment > 0}
                <span class="gold"><Money amount={Number(entry.DiamondAttachment)} kind="diamond" signed /></span>
              {/if}
              {#if entry.TitleAttachment}
                <span class="tiny">Title <TitleChip name={entry.TitleAttachment} color={entry.TitleAttachmentColor} effect={entry.TitleAttachmentEffect} /></span>
              {/if}
            </div>

            {#if entry.SenderName || entry.MessageText}
              <div class="message-content">
                {#if entry.SenderName}
                  <span class="sender">From: {entry.SenderName}</span>
                {/if}
                {#if entry.MessageText}
                  <p class="text">{entry.MessageText}</p>
                {/if}
              </div>
            {/if}

            <span class="dim tiny when">{received(entry.ReceivedTimestamp)}</span>

            <button
              class="tiny-btn"
              disabled={$commandInFlight.has(mailKey(entry.Id))}
              onclick={() => claim(entry)}
            >
              Claim
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</div>

<style>
  .wrap {
    padding: 1rem;
    max-width: 46rem;
  }

  .head {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
  }

  h2 {
    margin: 0 0 0.4rem;
    font-size: 1.05rem;
  }

  .count {
    font-size: 0.75rem;
    color: var(--accent);
    border: 1px solid var(--accent);
    border-radius: 999px;
    padding: 0.05rem 0.5rem;
  }

  .small {
    font-size: 0.8rem;
    margin: 0 0 0.7rem;
  }

  .warn {
    font-size: 0.82rem;
    color: var(--danger-text);
    border-left: 2px solid var(--danger);
    padding-left: 0.55rem;
    margin: 0 0 0.7rem;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    margin-bottom: 0.6rem;
  }

  .mail {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.3rem;
  }

  .mail li {
    display: grid;
    grid-template-columns: 1fr auto auto;
    align-items: center;
    gap: 0.6rem;
    padding: 0.45rem 0.6rem;
    background: var(--bg-raised);
    border-radius: var(--radius);
  }

  .what {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    flex-wrap: wrap;
    min-width: 0;
  }

  .name {
    font-weight: 600;
    font-size: 0.9rem;
  }

  .qty {
    font-size: 0.78rem;
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
  }

  /* Gold has its own token; borrowing rarity 12 here was a coincidence of the
     palette that broke the moment a tier 12 item sat next to a price. */
  .gold {
    font-size: 0.8rem;
    color: var(--gold);
    font-variant-numeric: tabular-nums;
  }

  .when {
    white-space: nowrap;
  }

  .message-content {
    grid-column: 1 / -1;
    background: rgba(255, 255, 255, 0.03);
    padding: 0.5rem;
    border-left: 2px solid var(--border);
    border-radius: 0 4px 4px 0;
    margin-top: 0.25rem;
    margin-bottom: 0.25rem;
  }

  .message-content .sender {
    display: block;
    font-size: 0.75rem;
    color: var(--text-dim);
    margin-bottom: 0.2rem;
  }

  .message-content .text {
    margin: 0;
    font-size: 0.85rem;
    color: var(--text);
    white-space: pre-wrap;
  }

  @media (max-width: 40rem) {
    .mail li {
      grid-template-columns: 1fr auto;
    }
    .when {
      grid-column: 1 / -1;
    }
  }

  .charge,
  .charge :global(*) {
    color: var(--danger-text);
  }
</style>
