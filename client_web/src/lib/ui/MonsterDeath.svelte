<script lang="ts">
  // The monster turning to dust, drawn over the place where the next one arrives.
  //
  // Modul: ITS OWN ELEMENT, NOT A CLASS ON THE LIVE MONSTER. The next monster
  // is on screen within one snapshot, so a death played on the live portrait
  // was a death played on its replacement: it dimmed and was back, and a boss
  // fell without anybody being able to see it. The body is the monster the
  // server's kill event names.
  //
  // Modul: DUST, NOT SQUARES (owner, 2026-12-23: "like the snap in Avengers").
  // It broke into a grid of 9 or 16 squares and read as a cut-up picture. It
  // crumbles into fine grains now, from the hero's side outwards (dustAway.ts).
  import { monsterIcon } from './sprites';
  import { prefersReducedMotion } from 'svelte/motion';
  import { dustLayers, grainNoise, PATHS } from './dustAway';

  interface Props {
    monsterId: number;
    /** A picture to draw instead of the monster's own (a seasonal boss). */
    src?: string | null;
  }

  const { monsterId, src = null }: Props = $props();

  const url = $derived(src ?? monsterIcon(monsterId));

  const STEPS = 10;
  /** From the first grain letting go to the last. */
  const SWEEP_MS = 420;
  const DRIFT_MS = 420;

  /** Lays the layers over each other and lets them go, one after another. */
  function crumble(host: HTMLElement) {
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      const layers = dustLayers(img, STEPS);
      host.replaceChildren(...layers);
      layers.forEach((layer, i) => {
        const step = Math.floor(i / PATHS);
        const dx = 1.6 + grainNoise(i, 0, 3) * 2.6;
        const dy = -(0.5 + grainNoise(i, 0, 4) * 2.4);
        const turn = (grainNoise(i, 0, 5) - 0.4) * 16;
        layer.animate(
          [
            { transform: 'none', opacity: 1, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)' },
            { transform: `translate(${dx * 0.35}rem, ${dy * 0.3}rem) rotate(${turn * 0.3}deg)`, opacity: 0.85, offset: 0.45 },
            { transform: `translate(${dx}rem, ${dy}rem) rotate(${turn}deg)`, opacity: 0 },
          ],
          { duration: DRIFT_MS, delay: (step / STEPS) * SWEEP_MS, fill: 'both' },
        );
      });
    };
    if (url) img.src = url;
    return { destroy: () => (gone = true) };
  }
</script>

<span class="death" data-testid="monster-death" aria-hidden="true">
  {#if url}
    {#if prefersReducedMotion.current}
      <img class="body calm" src={url} alt="" />
    {:else}
      <!-- Whole until its dust is ready: the first death of a kind has to
           load, and an empty scene for a moment read as a blink. -->
      <span class="body" use:crumble><img src={url} alt="" /></span>
    {/if}
  {/if}
</span>

<style>
  .death {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    aspect-ratio: 1;
    pointer-events: none;
  }

  .body,
  .body img,
  .body :global(canvas) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  /* Smooth scaling blurs every grain's edge, and the layers then show a mesh
     over the picture before anything has moved. */
  .body :global(canvas) {
    image-rendering: pixelated;
  }

  /* Reduced motion: the body fades where it stands. */
  .body.calm {
    animation: fade-away 460ms ease-out both;
  }

  @keyframes fade-away {
    from { opacity: 1; }
    to { opacity: 0; }
  }
</style>
