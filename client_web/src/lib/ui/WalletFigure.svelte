<script lang="ts">
  // One currency in the header: the balance, and under it for a moment what a
  // reward just added ("+1 250"). See walletGain.ts for where the amount comes from.
  import { untrack } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import Money from './Money.svelte';
  import { countUp } from './countUp.svelte';
  import { formatNumber } from './format';
  import { motionMs, MOTION } from './motion';
  import { currencyIcon } from './sprites';
  import { dismiss, GAIN_SHOWN_MS, NO_GAIN, noteTotal, type GainState } from './walletGain';

  interface Props {
    kind: 'gold' | 'diamond';
    balance: number | bigint | string;
    /** The server's running count of what rewards paid this connection. */
    gainTotal: number | bigint | string;
    /** The whole amount, once no more has come in for as long as it is shown. */
    onSettled: (amount: number) => void;
  }

  const { kind, balance, gainTotal, onSettled }: Props = $props();

  let gain = $state.raw<GainState>(NO_GAIN);
  const amount = $derived(gain.amount);
  // A first amount stands there whole, not as "+0"; it counts when more joins it.
  const counter = countUp(
    () => amount,
    (from) => from === 0,
  );
  const iconUrl = $derived(currencyIcon(kind));

  $effect(() => {
    const total = Number(gainTotal);
    gain = noteTotal(
      untrack(() => gain),
      total,
    );
  });

  // Every new gain starts the wait again, so a run of them is one amount.
  $effect(() => {
    if (amount === 0) return;
    const shown = amount;
    const timer = setTimeout(() => {
      onSettled(shown);
      gain = dismiss(gain);
    }, GAIN_SHOWN_MS);
    return () => clearTimeout(timer);
  });
</script>

<span class="figure">
  <Money amount={balance} {kind} icon animate />
  {#if amount > 0}
    <!-- Read out once by the header, not while it counts. -->
    <span
      class="gain"
      aria-hidden="true"
      data-testid="wallet-gain"
      data-kind={kind}
      data-amount={amount}
      in:fly={{ y: -6, duration: motionMs(MOTION.enter) }}
      out:fade={{ duration: motionMs(MOTION.enter) }}
    >
      +{formatNumber(Math.round(counter.current))}
      {#if iconUrl}<img src={iconUrl} alt="" />{/if}
    </span>
  {/if}
</span>

<style>
  .figure {
    position: relative;
    display: inline-flex;
    align-items: baseline;
  }

  /* Modul: OUT OF THE FLOW AND INSIDE THE HEADER. It hangs in the header's own
     space under the balance, so it moves nothing, covers no button, and a tap
     goes through it. */
  .gain {
    position: absolute;
    /* The line box leaves a gap under the digits; the header has none to spare. */
    top: calc(100% - 2px);
    right: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.2em;
    font-size: var(--fs-xs);
    font-weight: 700;
    line-height: 1.1;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
    color: var(--gold);
  }

  .gain[data-kind='diamond'] {
    color: var(--diamond);
  }

  img {
    width: 1em;
    height: 1em;
    object-fit: contain;
  }
</style>
