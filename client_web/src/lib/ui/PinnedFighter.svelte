<script lang="ts" module>
  // The bar's height, for whoever has to scroll something to just below it
  // (Combat's hunted card). The CSS below reads the same number.
  export const PINNED_FIGHTER_PX = 56;
</script>

<script lang="ts">
  // Modul: THE FIGHT IN ONE LINE, WHILE THE LIST SCROLLS (2026-12-23).
  //
  // Combat pinned its whole status strip on a phone: level and XP, the three
  // people and the health bar, 153px under a 53px header and over a 65px tab
  // bar - a third of an 844px screen that never moved. What a player needs
  // while choosing the next monster is who is picked and whether they are
  // healthy, so the full strip scrolls away and this line takes its place.
  //
  // FIXED, NOT A STRIP THAT SHRINKS. A sticky box that changes height moves
  // everything below it, and on a short page that shift can undo the scroll
  // that caused it, over and over. This is out of the flow: nothing under it
  // moves when it comes or goes.
  //
  // The people stay buttons: picking who fights next costs no more taps here
  // than on the full strip.
  import { fly } from 'svelte/transition';
  import Bar from './Bar.svelte';
  import { formatNumber } from './format';
  import { MOTION, motionMs } from './motion';
  import { workerName, type Worker } from './workers';

  interface Props {
    workers: Worker[];
    names: ReadonlyMap<string, string>;
    selected: number;
    describe: (worker: Worker) => string;
    onpick: (slot: number) => void;
    level: number;
    hp: number;
    maxHp: number;
    xp: number;
    maxXp: number;
  }

  const { workers, names, selected, describe, onpick, level, hp, maxHp, xp, maxXp }: Props = $props();
</script>

<section
  class="pinned"
  style:height="{PINNED_FIGHTER_PX}px"
  aria-label="Your fight, in short"
  data-testid="combat-pinned"
  transition:fly={{ y: -10, duration: motionMs(MOTION.screen) }}
>
  <div class="people" role="group" aria-label="Who fights">
    {#each workers as w (w.slot)}
      {@const name = workerName(w, names)}
      <button
        type="button"
        class:on={w.slot === selected}
        aria-pressed={w.slot === selected}
        aria-label={`${name} - ${describe(w)}`}
        title={`${name} - ${describe(w)}`}
        onclick={() => onpick(w.slot)}
      >
        <span class="who">{name}</span>
      </button>
    {/each}
  </div>
  <div class="bars">
    <Bar value={hp} max={maxHp} color="var(--good)" label={`HP ${formatNumber(Math.round(hp))} / ${formatNumber(maxHp)}`} />
    <div class="xpline">
      <span class="lv">Lv {formatNumber(level)}</span>
      <div class="xp">
        <Bar value={xp} max={maxXp} size="sm" label={`${formatNumber(xp)} / ${formatNumber(maxXp)} XP`} />
      </div>
    </div>
  </div>
</section>

<style>
  .pinned {
    position: fixed;
    top: calc(var(--sa-top) + var(--sticky-header-h, 0px));
    left: 0;
    right: 0;
    z-index: var(--z-sticky);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0 calc(0.6rem + var(--sa-right, 0px)) 0 calc(0.6rem + var(--sa-left, 0px));
    background: var(--bg-panel);
    border-bottom: 1px solid var(--border);
    box-shadow: 0 6px 14px rgba(0, 0, 0, 0.25);
  }

  .people {
    display: flex;
    flex: 0 1 auto;
    gap: 0.25rem;
    min-width: 0;
  }

  .people button {
    flex: 0 0 auto;
    width: 3.5rem;
    min-height: 44px;
    padding: 0 0.3rem;
    font-size: var(--fs-xs);
    color: var(--text-dim);
    background-color: var(--bg);
    background-image: none;
    border: 1px solid var(--border);
  }

  .people button.on {
    color: var(--text);
    font-weight: 700;
    border-color: var(--section);
    background-color: color-mix(in srgb, var(--section) 22%, var(--bg-raised));
  }

  .who {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .bars {
    flex: 1 1 auto;
    min-width: 0;
    display: grid;
    gap: 0.2rem;
  }

  .xpline {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .lv {
    flex: none;
    font-size: var(--fs-xs);
    line-height: 1;
    color: var(--text-dim);
    font-variant-numeric: tabular-nums;
  }

  .xp {
    flex: 1;
    min-width: 0;
  }
</style>
