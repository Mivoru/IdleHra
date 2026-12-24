<script lang="ts">
  // The header's gold and diamonds, with what rewards just added to them.
  import WalletFigure from './WalletFigure.svelte';
  import { formatExact } from './format';
  import { gainMessage } from './walletGain';

  interface Props {
    gold: number | bigint | string;
    diamonds: number | bigint | string;
    goldGain: number | bigint | string;
    diamondGain: number | bigint | string;
  }

  const { gold, diamonds, goldGain, diamondGain }: Props = $props();

  // Modul: ONE MESSAGE FOR A REWARD, NOT ONE PER STEP. The two amounts settle
  // within a moment of each other, so they are gathered and said together.
  let heard = { gold: 0, diamonds: 0 };
  let message = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;

  function settled(kind: 'gold' | 'diamonds', amount: number): void {
    heard[kind] += amount;
    // Emptied first: the same words twice are no change, and are not read out.
    message = '';
    clearTimeout(timer);
    timer = setTimeout(() => {
      message = gainMessage(heard.gold, heard.diamonds, formatExact);
      heard = { gold: 0, diamonds: 0 };
    }, 150);
  }

  $effect(() => () => clearTimeout(timer));
</script>

<WalletFigure kind="gold" balance={gold} gainTotal={goldGain} onSettled={(n) => settled('gold', n)} />
<!-- Modul: shown at zero too. It used to be hidden below one, which
     is precisely when a player goes looking for it - an empty purse
     that renders as nothing reads as a missing feature. -->
<WalletFigure kind="diamond" balance={diamonds} gainTotal={diamondGain} onSettled={(n) => settled('diamonds', n)} />
<span class="heard" role="status" aria-live="polite">{message}</span>

<style>
  .heard {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
