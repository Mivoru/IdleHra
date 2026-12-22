<script lang="ts">
  // Modul: THE PRESENT (Yule, owner 2026-12-08, D9-D11). A card on the event
  // screen while the present can be opened; tapping it opens a window where
  // the box shakes, the lid lifts and the avatar inside is revealed. The
  // server decides everything - window, which avatar, what is paid - and this
  // only shows the answer. The box is drawn here (SVG), not painted, so it
  // needs no art and wears the theme's colours.
  //
  // Motion is transform and opacity only (gpuBudget.test.ts), and the reveal
  // waits for the server's answer, never the other way round: an animation
  // that "opens" before the answer would show a present that may not exist.
  import { useQueryClient } from '@tanstack/svelte-query';
  import { openEventGift, seasonalEventKeys, type EventGift, type EventGiftOpened } from '../net/seasonalEvent';
  import { queryKeys } from '../net/rest';
  import { cosmeticKeys } from '../net/cosmetics';
  import { dungeonKeys } from '../net/dungeon';
  import { playEventCue } from './eventSounds';
  import { spriteUrl } from './spriteUrl';
  import Money from './Money.svelte';
  import Modal from './Modal.svelte';

  interface Props {
    gift: EventGift;
    currencyName: string;
    currencyArt: string;
  }
  let { gift, currencyName, currencyArt }: Props = $props();

  const client = useQueryClient();
  let showing = $state(false);
  let stage = $state<'closed' | 'opening' | 'open'>('closed');
  let result = $state<EventGiftOpened | null>(null);
  let failed = $state('');

  const closesIn = $derived.by(() => {
    const hours = Math.max(0, Math.round((gift.ClosesUtc * 1000 - Date.now()) / 3_600_000));
    return hours >= 48 ? `${Math.round(hours / 24)} days` : `${hours} h`;
  });

  // The lid's lift is ~0.9 s; the reveal starts when both it and the answer are in.
  const LIFT_MS = 900;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  async function open() {
    if (stage !== 'closed') return;
    stage = 'opening';
    failed = '';
    playEventCue('giftShake', 'chestShine');
    try {
      const [answer] = await Promise.all([openEventGift(), wait(LIFT_MS)]);
      if (answer.Outcome === 'Ok') {
        result = answer;
        stage = 'open';
        playEventCue('giftReveal', 'lootLegendary');
      } else {
        stage = 'closed';
        failed = answer.Outcome === 'Closed'
          ? 'The present can no longer be opened.'
          : 'This present was already opened - look in the Wardrobe.';
      }
      // Everything the present touched.
      void client.invalidateQueries({ queryKey: seasonalEventKeys.all });
      void client.invalidateQueries({ queryKey: queryKeys.lootChests });
      void client.invalidateQueries({ queryKey: cosmeticKeys.mine });
      void client.invalidateQueries({ queryKey: dungeonKeys.view });
    } catch {
      stage = 'closed';
      failed = 'The present did not open. Is the game connected? Try again in a moment.';
    }
  }

  function close() {
    showing = false;
    stage = 'closed';
    result = null;
    failed = '';
  }
</script>

{#if gift.Open && !gift.Opened}
  <button class="gift-card" onclick={() => (showing = true)} data-testid="event-gift-card">
    <svg class="mini-box" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
      <rect x="6" y="16" width="28" height="20" rx="2" class="box" />
      <rect x="4" y="11" width="32" height="7" rx="2" class="lid" />
      <rect x="18" y="11" width="4" height="25" class="ribbon" />
      <path d="M20 11 C14 3 8 7 12 11 Z M20 11 C26 3 32 7 28 11 Z" class="ribbon" />
    </svg>
    <span class="text">
      <strong>A present waits for you</strong>
      <span class="dim small">Open it before it is gone - {closesIn} left.</span>
    </span>
  </button>
{/if}

{#if showing}
  <Modal label="Your present" tone="brass" width="26rem" layout="block" onClose={close}
    dismissOnScrim={stage !== 'opening'} testid="event-gift">
    {#snippet header()}
      <div class="head">
        <h2>{stage === 'open' ? 'Merry Yule!' : 'A present for you'}</h2>
        <button class="close" aria-label="Close" onclick={close} disabled={stage === 'opening'}>&times;</button>
      </div>
    {/snippet}
    {#snippet footer()}
      <div class="foot">
        {#if stage === 'open'}
          <button class="primary" onclick={close} data-testid="event-gift-done">Thank you</button>
        {:else}
          <button onclick={close} disabled={stage === 'opening'}>Later</button>
          <button class="primary" onclick={open} disabled={stage === 'opening'} data-testid="event-gift-open">
            {stage === 'opening' ? 'Opening...' : 'Open the present'}
          </button>
        {/if}
      </div>
    {/snippet}

    <div class="stage" data-stage={stage}>
      {#if stage === 'open' && result}
        <div class="reveal" data-testid="event-gift-got">
          <div class="halo" aria-hidden="true"></div>
          {#if result.AvatarArt}
            <img class="avatar" src={spriteUrl(result.AvatarArt)} alt="" decoding="async" />
          {/if}
          <p class="name"><strong>{result.AvatarName}</strong> <span class="dim small">Legendary avatar</span></p>
        </div>
        <ul class="got">
          {#if result.Diamonds > 0}<li><Money amount={result.Diamonds} kind="diamond" icon /></li>{/if}
          {#if result.Currency > 0}
            <li class="currency">
              {#if currencyArt}<img src={spriteUrl(currencyArt)} alt="" width="20" height="20" />{/if}
              {result.Currency.toLocaleString('en-US')} {currencyName}
            </li>
          {/if}
          {#if result.LootChest}<li>{result.LootChest} loot chest - open it in the Village Chest</li>{/if}
          {#if result.WardrobeChest}<li>{result.WardrobeChest} wardrobe chest - open it in the Wardrobe</li>{/if}
          {#if result.TicketsGranted > 0}<li>{result.TicketsGranted} dungeon {result.TicketsGranted === 1 ? 'ticket' : 'tickets'}</li>{/if}
        </ul>
      {:else}
        <button class="big-box" onclick={open} disabled={stage === 'opening'} aria-label="Open the present">
          <svg viewBox="0 0 120 120" width="160" height="160" aria-hidden="true">
            <g class="body">
              <rect x="18" y="52" width="84" height="58" rx="4" class="box" />
              <rect x="54" y="52" width="12" height="58" class="ribbon" />
            </g>
            <g class="lid-group">
              <rect x="12" y="38" width="96" height="18" rx="4" class="lid" />
              <rect x="54" y="38" width="12" height="18" class="ribbon" />
              <path d="M60 38 C44 14 26 26 38 38 Z M60 38 C76 14 94 26 82 38 Z" class="ribbon bow" />
            </g>
          </svg>
        </button>
        <p class="dim small hint">
          Inside: one of {gift.Avatars.length} Legendary avatars, {gift.Diamonds} diamonds,
          {gift.Currency.toLocaleString('en-US')} {currencyName}, an {gift.LootChest} loot chest,
          an {gift.WardrobeChest} wardrobe chest and a ticket for every dungeon gate.
        </p>
        {#if failed}<p class="error small">{failed}</p>{/if}
      {/if}
    </div>
  </Modal>
{/if}

<style>
  .gift-card {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    min-height: 56px;
    padding: 0.6rem 0.85rem;
    text-align: left;
    border: 1px solid var(--brass-lit, var(--accent));
    border-radius: var(--radius);
    background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 22%, var(--bg-panel)), var(--bg-panel));
    box-shadow: 0 0 14px color-mix(in srgb, var(--accent) 35%, transparent);
  }

  .gift-card .text {
    display: grid;
    gap: 0.1rem;
  }

  .mini-box {
    flex-shrink: 0;
    animation: gift-nudge 2.6s ease-in-out infinite;
    transform-origin: 50% 90%;
  }

  .box {
    fill: #b3261e;
  }

  .lid {
    fill: #d23a2f;
  }

  .ribbon {
    fill: #f5c542;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .head h2 {
    margin: 0;
    flex: 1;
  }

  .close {
    min-width: 44px;
    min-height: 44px;
  }

  .foot {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
    flex-wrap: wrap;
  }

  .stage {
    display: grid;
    justify-items: center;
    gap: 0.6rem;
    text-align: center;
  }

  .stage .big-box {
    background: none;
    border: none;
    box-shadow: none;
    padding: 0;
    min-height: 44px;
    cursor: pointer;
  }

  .big-box svg {
    overflow: visible;
  }

  .stage[data-stage='closed'] .big-box svg {
    animation: gift-nudge 2.6s ease-in-out infinite;
    transform-origin: 50% 90%;
  }

  /* Opening: the box shakes while the lid lifts away. */
  .stage[data-stage='opening'] .body {
    animation: gift-shake 0.3s ease-in-out infinite;
    transform-origin: 50% 100%;
    transform-box: fill-box;
  }

  .stage[data-stage='opening'] .lid-group {
    animation: gift-lift 0.9s cubic-bezier(0.3, 0.6, 0.3, 1) forwards;
    transform-box: fill-box;
    transform-origin: 50% 100%;
  }

  .hint {
    margin: 0;
    max-width: 22rem;
  }

  .reveal {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 0.35rem;
    animation: gift-rise 0.6s ease-out both;
  }

  .halo {
    position: absolute;
    inset: -10% 10% 25%;
    border-radius: 50%;
    background: radial-gradient(circle, rgb(255 210 120 / 0.55), transparent 70%);
    animation: gift-halo 3s ease-in-out infinite;
    pointer-events: none;
  }

  .avatar {
    position: relative;
    width: 9rem;
    height: 9rem;
    object-fit: contain;
    border-radius: 50%;
    border: 2px solid #f5c542;
    background: var(--bg-raised);
  }

  .name {
    position: relative;
    margin: 0;
    display: grid;
  }

  .got {
    list-style: none;
    margin: 0.2rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.35rem;
    font-size: var(--fs-md);
  }

  .currency {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
  }

  .error {
    color: var(--danger-text);
    margin: 0;
  }

  @keyframes gift-nudge {
    0%, 82%, 100% { transform: rotate(0deg); }
    86% { transform: rotate(-6deg); }
    90% { transform: rotate(5deg); }
    94% { transform: rotate(-3deg); }
  }

  @keyframes gift-shake {
    0%, 100% { transform: rotate(0deg); }
    25% { transform: rotate(-3deg); }
    75% { transform: rotate(3deg); }
  }

  @keyframes gift-lift {
    0% { transform: translateY(0) rotate(0deg); opacity: 1; }
    60% { transform: translateY(-34px) rotate(-14deg); opacity: 1; }
    100% { transform: translateY(-60px) rotate(-24deg); opacity: 0; }
  }

  @keyframes gift-rise {
    from { transform: translateY(12px) scale(0.9); opacity: 0; }
    to { transform: none; opacity: 1; }
  }

  @keyframes gift-halo {
    0%, 100% { opacity: 0.7; transform: scale(1); }
    50% { opacity: 1; transform: scale(1.08); }
  }

  @media (prefers-reduced-motion: reduce) {
    .mini-box,
    .stage .big-box svg,
    .stage .body,
    .stage .lid-group,
    .reveal,
    .halo {
      animation: none !important;
    }
  }
</style>
