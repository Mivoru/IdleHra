<script lang="ts">
  // Modul: THE PODIUM READS AT A GLANCE. Every board printed "#1", "#2", "#3"
  // in the same dim text as "#47", so the three places that pay the most
  // looked like any other row. The top three wear a medal - gold, silver,
  // bronze - and every other rank keeps the quiet "#n". The caller keeps its own
  // .rank cell (grid placement is the board's business); this fills it. Static: boards are
  // lists, and lists do not animate (gpuBudget.test.ts).
  interface Props {
    rank: number;
  }
  let { rank }: Props = $props();
  const MEDAL = ['gold', 'silver', 'bronze'] as const;
  const medal = $derived(rank >= 1 && rank <= 3 ? MEDAL[rank - 1] : null);
</script>

{#if medal}
  <span class="medal {medal}" aria-label={`Rank ${rank}`} data-testid="rank-medal">{rank}</span>
{:else}
  #{rank}
{/if}

<style>
  .medal {
    display: inline-grid;
    place-items: center;
    width: 1.7rem;
    height: 1.7rem;
    border-radius: 50%;
    font-weight: 800;
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
    color: #2a1a05;
    border: 2px solid var(--m-rim);
    background: radial-gradient(circle at 35% 30%, var(--m-hi), var(--m-mid) 55%, var(--m-lo));
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.55),
      0 1px 3px rgba(0, 0, 0, 0.45);
  }
  .gold {
    --m-hi: #fff3b0;
    --m-mid: #f0c23a;
    --m-lo: #b07d0c;
    --m-rim: #8a5f06;
  }
  .silver {
    --m-hi: #ffffff;
    --m-mid: #c9d1d9;
    --m-lo: #8a96a3;
    --m-rim: #66717d;
  }
  .bronze {
    --m-hi: #ffd8b0;
    --m-mid: #d08a4a;
    --m-lo: #8f5224;
    --m-rim: #6b3a16;
  }
</style>
