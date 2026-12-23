<script lang="ts">
  // The monster coming apart, drawn over the place where the next one arrives.
  //
  // Modul: ITS OWN ELEMENT, NOT A CLASS ON THE LIVE MONSTER. The next monster
  // is on screen within one snapshot, so a death played on the live portrait
  // was a death played on its replacement: it dimmed and was back, and a boss
  // fell without anybody being able to see it. The body is the monster the
  // server's kill event names.
  //
  // It still comes apart rather than falling over (the owner's "Thanos snap"),
  // from the hero's side outwards. Sixteen pieces of one picture moved by
  // transform and opacity, instead of a mask and a filter repainted per frame.
  import { monsterIcon } from './sprites';
  import Burst from './Burst.svelte';
  import type { DeathKind } from './heroScene';

  interface Props {
    monsterId: number;
    name: string;
    kind: DeathKind;
    /** A picture to draw instead of the monster's own (a seasonal boss). */
    src?: string | null;
  }

  const { monsterId, name, kind, src = null }: Props = $props();

  const url = $derived(src ?? monsterIcon(monsterId));
  // An ordinary death can happen twice a second, and every moving piece is
  // style work in every frame, so it breaks into fewer of them.
  const side = $derived(kind === 'boss' ? 4 : 3);

  // A fixed scatter, not a random one: the same death each time, no two
  // neighbours on the same path.
  const pieces = $derived(
    Array.from({ length: side * side }, (_, i) => {
      const col = i % side;
      const row = Math.floor(i / side);
      const jitter = ((i * 7) % 5) / 5;
      return {
        i,
        col,
        row,
        dx: 1 + (col / side) * 2.8 + jitter * 1.6,
        dy: -(0.8 + (1 - row / side) * 2 + jitter * 1.8),
        turn: (jitter - 0.4) * 50,
        wait: (col / side) * 120 + jitter * 50,
      };
    }),
  );
</script>

<span class="death {kind}" data-testid="monster-death" data-kind={kind} aria-hidden="true">
  {#if url}
    <span class="body" style="--side: {side}">
      {#each pieces as p (p.i)}
        <span
          class="piece"
          style="left: {(p.col * 100) / side}%; top: {(p.row * 100) / side}%; --dx: {p.dx}rem; --dy: {p.dy}rem; --turn: {p.turn}deg; --wait: {p.wait}ms"
        >
          <img src={url} alt="" style="left: {-p.col * 100}%; top: {-p.row * 100}%" />
        </span>
      {/each}
    </span>
  {/if}
  {#if kind === 'boss'}
    {#if url}<img class="flare" src={url} alt="" />{/if}
    <span class="ring"></span>
    <span class="sparks"><Burst count={16} reach={8} /></span>
    <span class="banner"><small>Boss defeated</small>{name}</span>
  {/if}
</span>

<style>
  .death {
    --ms: 380ms;
    --hold: 0ms;
    --spread: 1;
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    aspect-ratio: 1;
    pointer-events: none;
  }

  /* A boss is held for a beat, lit, and only then breaks - further and slower. */
  .death.boss {
    --ms: 900ms;
    --hold: 260ms;
    --spread: 2.2;
  }

  .body,
  .flare {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .piece {
    position: absolute;
    width: calc(100% / var(--side));
    height: calc(100% / var(--side));
    overflow: hidden;
    animation: come-apart var(--ms) cubic-bezier(0.3, 0.1, 0.6, 1) calc(var(--hold) + var(--wait)) both;
  }

  .piece img {
    position: absolute;
    width: calc(100% * var(--side));
    height: calc(100% * var(--side));
    max-width: none;
    object-fit: contain;
  }

  @keyframes come-apart {
    0% {
      transform: none;
      opacity: 1;
    }
    30% {
      opacity: 1;
    }
    100% {
      transform: translate(calc(var(--dx) * var(--spread)), calc(var(--dy) * var(--spread))) rotate(var(--turn)) scale(0.35);
      opacity: 0;
    }
  }

  .flare {
    object-fit: contain;
    filter: brightness(0) invert(1);
    animation: flare 420ms ease-out both;
  }

  @keyframes flare {
    0% { opacity: 0; transform: none; }
    25% { opacity: 0.95; }
    100% { opacity: 0; transform: scale(1.08); }
  }

  .ring {
    position: absolute;
    inset: 15%;
    border: 3px solid var(--brass-lit);
    border-radius: 50%;
    animation: ring 700ms ease-out var(--hold) both;
  }

  @keyframes ring {
    0% { transform: scale(0.3); opacity: 0; }
    15% { opacity: 1; }
    100% { transform: scale(1.7); opacity: 0; }
  }

  .sparks {
    position: absolute;
    left: 50%;
    top: 50%;
  }

  .banner {
    position: absolute;
    left: 50%;
    /* Above where the killing number rises to. */
    top: 5%;
    display: grid;
    justify-items: center;
    width: max-content;
    max-width: 125%;
    translate: -50% 0;
    text-align: center;
    font-family: var(--font-display, inherit);
    font-size: 1.7rem;
    font-weight: 800;
    line-height: 1.15;
    color: #ffe9b0;
    -webkit-text-stroke: 5px #1a0f04;
    paint-order: stroke fill;
    animation: banner 2300ms cubic-bezier(0.2, 0.8, 0.3, 1) 320ms both;
  }

  .banner small {
    font-size: 0.8rem;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--brass-lit);
  }

  @keyframes banner {
    0% { opacity: 0; transform: scale(1.5); }
    12% { opacity: 1; transform: none; }
    80% { opacity: 1; transform: none; }
    100% { opacity: 0; transform: translateY(-0.6rem); }
  }

  /* Calm: the body fades where it stands, and a boss is still named. */
  @keyframes fade-away {
    from { opacity: 1; }
    to { opacity: 0; }
  }

  @keyframes banner-calm {
    0%, 100% { opacity: 0; }
    12%, 80% { opacity: 1; }
  }

  @media (prefers-reduced-motion: reduce) {
    .piece {
      animation: none;
    }
    .body {
      animation: fade-away var(--ms) ease-out both;
    }
    .flare,
    .ring {
      display: none;
    }
    .banner {
      animation-name: banner-calm;
    }
  }
</style>
