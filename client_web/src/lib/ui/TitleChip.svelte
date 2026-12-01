<script lang="ts">
  // A title as a chip: the name in the title's own colour inside a thin border
  // of the same colour. Name, colour AND effect come from the server
  // (TitleRegistry / TitleEffects); the client keeps no list of titles, so a
  // title added or restyled there needs no client change at all.
  import { FX_PIECES, TITLE_EFFECTS, type TitleEffect } from './titleEffects';

  interface Props {
    name: string;
    color?: string | null;
    /** One of TitleEffects on the server ("gilded", "ember", ...), or none. */
    effect?: string | null;
  }

  let { name, color = null, effect = null }: Props = $props();

  // An effect this build does not know draws as a plain chip rather than an
  // unstyled class - a newer server must never break an older client.
  const fx = $derived<TitleEffect | null>(
    effect && (TITLE_EFFECTS as readonly string[]).includes(effect) ? (effect as TitleEffect) : null,
  );
  const under = $derived(fx ? Array.from({ length: FX_PIECES[fx].under }, (_, i) => i) : []);
  const over = $derived(fx ? Array.from({ length: FX_PIECES[fx].over }, (_, i) => i) : []);
  const SNAKE = [0, 1, 2, 3, 4, 5, 6, 7];
</script>

<span
  class="title-chip {fx ? `fx fx-${fx}` : ''}"
  style:--tc={color ?? '#c9b48a'}
  title={name}
  data-testid="title-chip"
  data-effect={fx ?? undefined}
>
  {#if fx}
    <span class="under" aria-hidden="true">
      {#if fx === 'prism'}<i class="spin"></i><i class="cover"></i>{/if}
      {#if fx === 'ember' || fx === 'abyss' || fx === 'storm'}<i class="glow"></i>{/if}
      {#each under as i (i)}<i class="u" style:--i={i}></i>{/each}
    </span>
  {/if}
  <span class="label">{name}</span>
  {#if fx}
    <span class="over" aria-hidden="true">
      <span class="shine"><i class="sweep"></i></span>
      {#if fx === 'gale'}
        {#each over as i (i)}
          <span class="lane"><span class="run" style:--i={i}><i class="leaf"></i></span></span>
        {/each}
      {:else}
        {#each over as i (i)}<i class="o" style:--i={i}></i>{/each}
      {/if}
      {#if fx === 'storm'}
        <!-- Three forks of static: across the top, down the side, along the
             bottom. Each flashes on its own clock, so the pattern never repeats
             the same way twice in a row. -->
        <svg class="bolt b0" viewBox="0 0 60 10" preserveAspectRatio="none">
          <path class="halo" d="M0 6 L7 2 L11 7 L18 3 L22 8 L30 2 L35 6 L42 1 L47 7 L54 3 L60 5" />
          <path class="core" d="M0 6 L7 2 L11 7 L18 3 L22 8 L30 2 L35 6 L42 1 L47 7 L54 3 L60 5" />
          <path class="core thin" d="M22 8 L25 10 M42 1 L44 0" />
        </svg>
        <svg class="bolt b1" viewBox="0 0 10 30" preserveAspectRatio="none">
          <path class="halo" d="M6 0 L3 7 L7 10 L2 17 L6 20 L3 30" />
          <path class="core" d="M6 0 L3 7 L7 10 L2 17 L6 20 L3 30" />
          <path class="core thin" d="M7 10 L10 13 M2 17 L0 21" />
        </svg>
        <svg class="bolt b2" viewBox="0 0 60 10" preserveAspectRatio="none">
          <path class="halo" d="M0 4 L6 8 L12 3 L17 7 L25 2 L29 8 L37 4 L43 9 L50 3 L60 6" />
          <path class="core" d="M0 4 L6 8 L12 3 L17 7 L25 2 L29 8 L37 4 L43 9 L50 3 L60 6" />
        </svg>
      {:else if fx === 'serpent'}
        <!-- Now and then a small adder crawls along the bottom edge. -->
        <span class="lane serpent"
          ><span class="run"
            ><span class="snake"
              >{#each SNAKE as i (i)}<i class="seg" style:--i={i}></i>{/each}<i class="head"><i class="tongue"></i></i></span
            ></span
          ></span
        >
      {/if}
    </span>
  {/if}
</span>

<style>
  /* Dark (the default) draws the hex as sent; the light parchment theme darkens
     it, because a bright pink or yellow on beige measured unreadable. */
  .title-chip {
    --ink: var(--tc);
    display: inline-block;
    max-width: 12em;
    margin-left: 0.35em;
    flex-shrink: 1;
    min-width: 0;
    padding: 0.05em 0.5em;
    border: 1px solid var(--tc);
    border-radius: 4px;
    color: var(--ink);
    background: color-mix(in srgb, var(--tc) 16%, transparent);
    font-size: 0.8em;
    font-weight: 700;
    line-height: 1.4;
    letter-spacing: 0.02em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: middle;
    text-shadow: 0 0 6px color-mix(in srgb, var(--tc) 35%, transparent);
  }

  .label {
    position: relative;
    z-index: 1;
  }

  /* Light scheme: [data-scheme] on <html>, set by appearance.ts and boot.js. */
  :global(:where(:root[data-scheme='light'])) .title-chip {
    --ink: color-mix(in srgb, var(--tc) 55%, #000);
    background: color-mix(in srgb, var(--tc) 22%, transparent);
    text-shadow: none;
  }

  /* Modul: TITLES THAT MOVE (owner, 2026-11-30, then 2026-12-01: "not all of
     them just a frame - static energy with detailed lightning, fire, wind,
     particles, a snake that crawls by now and then"). Nine looks; each is a
     static gradient clipped to the letters plus its own moving pieces:

       gilded   gold leaf, a sheen and star glints        Dazhbog's Light, rebirth/expedition tops
       ember    real flames lick up behind the letters,   Svarog's Hammer, the Zmey's legend
                sparks rise off them
       frost    ice, snow falls through the chip          winter, the week's Deepest
       abyss    violet smoke rises, motes drift up        the bottom of the Deep and Nav, Koschei
       prism    an opal ring that turns, rainbow glints   Wheel of Ages, Betatester
       storm    forks of lightning crack over the edges   the last rung of every Boss Ascension
       gale     wind streaks and tumbling leaves          Simargl's Wing
       serpent  an adder crawls along the bottom edge     Serpent Bane
       spirit   will-o'-wisps float around the name       the Witch's legend

     Chips sit in chat, on every board and in rosters - repeated, on phones -
     so every moving piece is one element whose infinite animation moves only
     `transform` or `opacity` (gpuBudget.test.ts), and the piece counts live in
     titleEffects.ts where the test caps them. Gradients, shapes and the
     letters' own drop-shadow are static: painted once. Everything that moves
     is aria-hidden and pointer-events: none, and stops under
     prefers-reduced-motion, where the chip keeps its colours.

     The chip itself lets its effect spill a little past the border (a flame
     licks above it, the snake rides the bottom edge), so the ellipsis moves
     from the chip to the label; anything that travels sideways runs inside
     a clipped lane and never leaves the chip's width. */
  .fx {
    position: relative;
    isolation: isolate;
    overflow: visible;
    text-shadow: none;
    --fx-a: #fff;
    --fx-b: var(--tc);
    --fx-c: var(--tc);
    --glint: #fff6d0;
  }
  .fx .label {
    display: inline-block;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: top;
    background: linear-gradient(100deg, var(--fx-a), var(--fx-b) 45%, var(--fx-c) 80%, var(--fx-a));
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  /* Where the pieces behind the letters are busy, a hairline of shadow keeps
     the letters on top of them. Static: painted once. */
  .fx-ember .label,
  .fx-abyss .label,
  .fx-storm .label,
  .fx-spirit .label,
  .fx-gale .label {
    filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.9));
  }

  .under,
  .over {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .under {
    z-index: 0;
    overflow: hidden;
    border-radius: 3px;
  }
  .over {
    z-index: 2;
  }
  .under i,
  .over i {
    position: absolute;
    display: block;
  }
  .shine {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 3px;
  }
  .sweep {
    inset: 0;
    background: linear-gradient(105deg, transparent 35%, rgba(255, 255, 255, 0.7) 50%, transparent 65%);
    transform: translateX(-120%);
    animation: title-sweep 3.6s ease-in-out infinite;
  }
  /* A lane runs the chip's width and a little above and below it, and clips:
     what crawls or blows along it enters at one side and leaves at the other. */
  .lane {
    position: absolute;
    left: 0;
    right: 0;
    top: -0.35em;
    bottom: -0.45em;
    overflow: hidden;
  }
  .run {
    position: absolute;
    inset: 0;
  }

  /* A four-pointed star, shared by the glints of gilded, prism and frost. */
  .fx-gilded .o,
  .fx-prism .o,
  .fx-frost .o:nth-child(3n + 2) {
    width: 0.9em;
    height: 0.9em;
    background: var(--glint);
    clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
    transform: scale(0);
    animation: title-glint 2.8s ease-in-out infinite;
    animation-delay: calc(var(--i) * -0.95s);
  }

  /* ---- gilded ---- */
  .fx-gilded {
    --tc: #e8b923;
    --fx-a: #fff4c2;
    --fx-b: #f5c842;
    --fx-c: #b8860b;
    border-color: #d4a017;
  }
  .fx-gilded .o {
    left: calc(-0.3em + var(--i) * 42%);
    top: -0.4em;
  }
  .fx-gilded .o:nth-child(3) {
    top: auto;
    bottom: -0.4em;
  }

  /* ---- ember: flames behind the letters, sparks rising off them ---- */
  .fx-ember {
    --fx-a: #fff1b0;
    --fx-b: #ffae3a;
    --fx-c: #ff5a1a;
    border-color: color-mix(in srgb, var(--tc) 70%, #ff3b00);
    background: color-mix(in srgb, #3a1204 78%, transparent);
  }
  .fx-ember .under {
    overflow: visible;
  }
  .fx-ember .glow {
    inset: 15% 0 0;
    background: radial-gradient(50% 60% at 50% 100%, rgba(255, 110, 20, 0.6), transparent);
    transform-origin: 50% 100%;
    animation: title-flicker 1.4s ease-in-out infinite alternate;
  }
  .fx-ember .u {
    bottom: 30%;
    left: calc(-4% + var(--i) * 21%);
    width: max(0.95em, 22%);
    height: calc(1.35em + var(--i) * 0.07em);
    /* A tongue, not a dome: a pointed tip that leans, a wide base. */
    clip-path: polygon(52% 0, 62% 22%, 80% 45%, 96% 70%, 92% 92%, 75% 100%, 25% 100%, 8% 92%, 4% 70%, 22% 48%, 40% 30%, 44% 12%);
    background: radial-gradient(ellipse 50% 100% at 50% 100%, #fff6c0 0%, #ffd04a 20%, #ff8a1a 45%, rgba(255, 60, 0, 0.75) 68%, rgba(255, 40, 0, 0) 92%);
    transform-origin: 50% 100%;
    opacity: 0.9;
    animation: title-flame 0.8s ease-in-out infinite alternate;
    animation-duration: calc(0.62s + var(--i) * 0.11s);
    animation-delay: calc(var(--i) * -0.31s);
  }
  .fx-ember .o {
    bottom: 35%;
    left: calc(12% + var(--i) * 23%);
    width: 2px;
    height: 2px;
    border-radius: 50%;
    background: #ffd27a;
    opacity: 0;
    animation: title-rise 1.7s ease-out infinite;
    animation-delay: calc(var(--i) * -0.43s);
  }
  .fx-ember .o:nth-child(odd) {
    animation-name: title-rise-left;
  }

  /* ---- frost: snow falls through the chip, a star of ice now and then ---- */
  .fx-frost {
    --fx-a: #ffffff;
    --fx-b: #bfe8ff;
    --fx-c: #6cc4ff;
    --flake: #ffffff;
    border-color: #9fd8ff;
    background:
      radial-gradient(circle at 0 0, rgba(220, 245, 255, 0.35), transparent 0.6em),
      radial-gradient(circle at 100% 100%, rgba(220, 245, 255, 0.3), transparent 0.6em),
      color-mix(in srgb, #0b2a44 70%, transparent);
  }
  .fx-frost .o {
    top: -0.3em;
    left: calc(4% + var(--i) * 17%);
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: radial-gradient(circle, var(--flake) 0 40%, transparent 72%);
    opacity: 0;
    animation: title-snow 3.2s linear infinite;
    animation-duration: calc(2.7s + var(--i) * 0.27s);
    animation-delay: calc(var(--i) * -0.61s);
  }
  .fx-frost .o:nth-child(3n + 2) {
    --glint: #eaf8ff;
    width: 0.6em;
    height: 0.6em;
    top: calc(-0.35em + var(--i) * 0.12em);
  }
  .fx-frost .sweep {
    animation-duration: 5s;
  }

  /* ---- abyss: smoke rises out of the dark, motes drift up ---- */
  .fx-abyss {
    --fx-a: #f1e4ff;
    --fx-b: #c48bff;
    --fx-c: #8b5cf6;
    border-color: #8b5cf6;
    background: color-mix(in srgb, #1e0838 80%, transparent);
  }
  .fx-abyss .glow {
    inset: -40% -10%;
    background: radial-gradient(closest-side, rgba(168, 85, 247, 0.55), transparent);
    opacity: 0.25;
    animation: title-breathe 3.2s ease-in-out infinite;
  }
  .fx-abyss .u {
    bottom: -70%;
    left: calc(-12% + var(--i) * 38%);
    width: 50%;
    height: 150%;
    background: radial-gradient(closest-side, rgba(130, 60, 220, 0.6), transparent);
    opacity: 0;
    animation: title-smoke 4.2s ease-in-out infinite;
    animation-delay: calc(var(--i) * -1.4s);
  }
  .fx-abyss .o {
    bottom: 10%;
    left: calc(10% + var(--i) * 24%);
    width: 2px;
    height: 2px;
    border-radius: 50%;
    background: #e2b8ff;
    opacity: 0;
    animation: title-rise 3s ease-out infinite;
    animation-delay: calc(var(--i) * -0.75s);
  }
  .fx-abyss .sweep {
    background: linear-gradient(105deg, transparent 40%, rgba(216, 180, 254, 0.45) 50%, transparent 60%);
    animation-duration: 6s;
  }

  /* ---- prism: a ring of opal that turns, rainbow glints ---- */
  .fx-prism {
    --fx-a: #ffffff;
    --fx-b: #8fe3ff;
    --fx-c: #ff9ccf;
    --glint: var(--prism-ring);
    border-color: transparent;
    background: none;
  }
  .fx-prism .under {
    inset: -1px;
    border-radius: 4px;
  }
  .fx-prism .spin {
    left: 50%;
    top: 50%;
    width: 160%;
    aspect-ratio: 1;
    margin: -80% 0 0 -80%;
    background: var(--prism-ring);
    animation: title-spin 4s linear infinite;
  }
  .fx-prism .cover {
    inset: 1.5px;
    border-radius: 3px;
    background: color-mix(in srgb, #b57bff 16%, var(--bg-panel));
  }
  .fx-prism .label {
    background: var(--prism-text);
    -webkit-background-clip: text;
    background-clip: text;
  }
  .fx-prism .o {
    left: calc(-0.35em + var(--i) * 45%);
    top: -0.45em;
  }
  .fx-prism .o:nth-child(3) {
    top: auto;
    bottom: -0.45em;
  }

  /* ---- storm: static energy, forks of lightning crack over the edges ---- */
  .fx-storm {
    --fx-a: #ffffff;
    --fx-b: #c4ecff;
    --fx-c: #5cb8ff;
    --bolt: #f2fbff;
    --bolt-halo: rgba(120, 205, 255, 0.55);
    border-color: #6fc8ff;
    background: color-mix(in srgb, #071a33 80%, transparent);
  }
  .fx-storm .glow {
    inset: 0;
    background: radial-gradient(60% 90% at 50% 50%, rgba(110, 200, 255, 0.5), transparent);
    opacity: 0;
    animation: title-strike 1.7s linear infinite;
  }
  .bolt {
    position: absolute;
    overflow: visible;
    opacity: 0;
    animation: title-strike 2.6s linear infinite;
  }
  .bolt path {
    fill: none;
    stroke-linejoin: round;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }
  .bolt .halo {
    stroke: var(--bolt-halo);
    stroke-width: 3.2;
  }
  .bolt .core {
    stroke: var(--bolt);
    stroke-width: 1.2;
  }
  .bolt .thin {
    stroke-width: 0.8;
  }
  .b0 {
    animation-duration: 1.7s;
    top: -0.35em;
    left: 3%;
    width: 64%;
    height: 0.7em;
  }
  .b1 {
    top: -0.45em;
    right: 9%;
    width: 0.55em;
    height: calc(100% + 0.9em);
    animation-duration: 2.1s;
    animation-delay: -1.1s;
  }
  .b2 {
    bottom: -0.35em;
    left: 36%;
    width: 60%;
    height: 0.7em;
    animation-duration: 2.9s;
    animation-delay: -2.3s;
  }
  .fx-storm .o {
    width: 2px;
    height: 2px;
    border-radius: 50%;
    background: var(--bolt);
    top: -2px;
    left: 2%;
    opacity: 0;
    animation: title-zap 1.3s linear infinite;
    animation-delay: calc(var(--i) * -0.6s);
  }
  .fx-storm .o:nth-child(3) {
    top: auto;
    bottom: -2px;
    left: auto;
    right: 3%;
  }

  /* ---- gale: wind streaks behind the letters, leaves tumbling past ---- */
  .fx-gale {
    --fx-a: #f4fffb;
    --fx-b: #a9f0dc;
    --fx-c: #4fc3a1;
    --wind: rgba(225, 255, 245, 0.85);
    border-color: #6fd6b8;
    background: color-mix(in srgb, #0b2e2a 74%, transparent);
  }
  .fx-gale .u {
    left: 0;
    top: calc(14% + var(--i) * 21%);
    width: 55%;
    height: 1px;
    border-radius: 1px;
    background: linear-gradient(90deg, transparent, var(--wind) 65%, transparent);
    transform: translateX(-110%);
    opacity: 0;
    animation: title-gust 2.4s cubic-bezier(0.4, 0, 0.6, 1) infinite;
    animation-duration: calc(1.8s + var(--i) * 0.37s);
    animation-delay: calc(var(--i) * -0.6s);
  }
  /* One gust curls - the arc of a draught turning over. */
  .fx-gale .u:nth-child(2) {
    height: 0.5em;
    width: 1.1em;
    background: none;
    border-top: 1px solid var(--wind);
    border-radius: 50%;
  }
  .fx-gale .run {
    animation: title-blow 5.2s linear infinite;
    animation-delay: calc(var(--i) * -2.6s);
  }
  .fx-gale .leaf {
    right: 100%;
    top: calc(30% + var(--i) * 30%);
    width: 0.55em;
    height: 0.3em;
    border-radius: 0 100% 0 100%;
    background: linear-gradient(135deg, #e2f07a, #6fae3a);
    animation: title-tumble 0.9s linear infinite;
  }

  /* ---- serpent: an adder crawls along the bottom edge now and then ---- */
  .fx-serpent {
    --fx-a: #eaffd9;
    --fx-b: #8fe39a;
    --fx-c: #2f9e5a;
    border-color: #3fae6a;
    background:
      radial-gradient(circle at 50% 100%, rgba(120, 220, 140, 0.14) 45%, transparent 48%) 0 0 / 6px 4px,
      color-mix(in srgb, #0d2a17 78%, transparent);
  }
  .serpent .run {
    animation: title-crawl 11s linear infinite;
  }
  .snake {
    position: absolute;
    right: 100%;
    bottom: 0.05em;
    width: 2.4em;
    height: 0.6em;
  }
  .seg {
    bottom: 0.1em;
    left: calc(var(--i) * 0.24em);
    width: calc(0.24em + var(--i) * 0.025em);
    height: calc(0.24em + var(--i) * 0.025em);
    border-radius: 50%;
    background: radial-gradient(circle at 40% 35%, #b9f5a0, #3d9b4a 55%, #1d5a2a);
    animation: title-slither 0.6s ease-in-out infinite alternate;
    animation-delay: calc(var(--i) * -0.12s);
  }
  .seg:nth-child(even) {
    background: radial-gradient(circle at 40% 35%, #8fdc78, #2b7a38 55%, #134020);
  }
  .head {
    left: 1.9em;
    bottom: 0.06em;
    width: 0.5em;
    height: 0.38em;
    border-radius: 45% 60% 60% 45%;
    background:
      radial-gradient(circle at 70% 35%, #fff36a 0 0.04em, #111 0.05em 0.08em, transparent 0.09em),
      radial-gradient(circle at 40% 45%, #9be27f, #2c7a3a 70%);
    animation: title-slither 0.6s ease-in-out infinite alternate;
    animation-delay: -0.96s;
  }
  .tongue {
    left: 95%;
    top: 55%;
    width: 0.28em;
    height: 1px;
    background: #ff3b4a;
    transform-origin: 0 50%;
    animation: title-tongue 1.1s ease-in-out infinite;
  }

  /* ---- spirit: will-o'-wisps float around the name ---- */
  .fx-spirit {
    --fx-a: #f2fff0;
    --fx-b: #b6ffcf;
    --fx-c: #5fe0b0;
    border-color: #5fd3a6;
    background: color-mix(in srgb, #071f1c 80%, transparent);
  }
  .fx-spirit .o {
    left: calc(2% + var(--i) * 27%);
    top: -0.35em;
    width: 0.6em;
    height: 0.6em;
    border-radius: 50%;
    background: radial-gradient(circle, #ffffff 0 12%, rgba(170, 255, 200, 0.9) 26%, rgba(90, 230, 170, 0.35) 52%, transparent 70%);
    opacity: 0;
    animation: title-wisp 4.4s ease-in-out infinite;
    animation-duration: calc(4.2s + var(--i) * 0.7s);
    animation-delay: calc(var(--i) * -1.3s);
  }
  .fx-spirit .o:nth-child(odd) {
    top: auto;
    bottom: -0.35em;
    animation-name: title-wisp-low;
  }

  /* Light scheme: the same looks on parchment. The letters darken like the
     plain chip's ink, the dark backdrops give way to a tint of the effect's
     own colour, the glows behind the letters go (they muddy a light panel),
     and white particles turn to a colour that shows on beige. */
  :global(:where(:root[data-scheme='light'])) .fx .label {
    background: linear-gradient(
      100deg,
      color-mix(in srgb, var(--fx-c) 55%, #000),
      color-mix(in srgb, var(--fx-b) 50%, #000) 50%,
      color-mix(in srgb, var(--fx-c) 55%, #000)
    );
    -webkit-background-clip: text;
    background-clip: text;
    filter: none;
  }
  :global(:where(:root[data-scheme='light'])) .fx-prism .label {
    background: var(--prism-text);
    -webkit-background-clip: text;
    background-clip: text;
  }
  :global(:where(:root[data-scheme='light'])) .fx:not(.fx-prism) {
    background: color-mix(in srgb, var(--fx-c) 16%, transparent);
  }
  :global(:where(:root[data-scheme='light'])) .fx .glow,
  :global(:where(:root[data-scheme='light'])) .fx-abyss .u {
    display: none;
  }
  :global(:where(:root[data-scheme='light'])) .fx-ember .u {
    opacity: 0.55;
  }
  :global(:where(:root[data-scheme='light'])) .fx {
    --glint: #b8860b;
    --flake: #3d8fd1;
    --bolt: #0d47a1;
    --bolt-halo: rgba(30, 110, 220, 0.35);
    --wind: rgba(20, 110, 90, 0.7);
  }
  :global(:where(:root[data-scheme='light'])) .fx-prism {
    --glint: var(--prism-ring);
  }

  @keyframes title-sweep {
    0%,
    55% {
      transform: translateX(-120%);
    }
    85%,
    100% {
      transform: translateX(120%);
    }
  }
  @keyframes title-glint {
    0%,
    55% {
      transform: scale(0) rotate(0deg);
      opacity: 0;
    }
    70% {
      transform: scale(1) rotate(60deg);
      opacity: 1;
    }
    85%,
    100% {
      transform: scale(0) rotate(120deg);
      opacity: 0;
    }
  }
  @keyframes title-flicker {
    0% {
      transform: scaleY(0.8);
      opacity: 0.55;
    }
    40% {
      transform: scaleY(1.05);
      opacity: 0.9;
    }
    100% {
      transform: scaleY(0.92);
      opacity: 0.7;
    }
  }
  @keyframes title-flame {
    0% {
      transform: scale(1, 0.72) skewX(4deg);
      opacity: 0.75;
    }
    50% {
      transform: scale(0.82, 1.08) skewX(-3deg);
      opacity: 1;
    }
    100% {
      transform: scale(1.04, 0.88) skewX(2deg) translateY(-1px);
      opacity: 0.85;
    }
  }
  @keyframes title-rise {
    0% {
      transform: translate(0, 0) scale(1);
      opacity: 0;
    }
    15% {
      opacity: 1;
    }
    100% {
      transform: translate(3px, -1.4em) scale(0.4);
      opacity: 0;
    }
  }
  @keyframes title-rise-left {
    0% {
      transform: translate(0, 0) scale(1);
      opacity: 0;
    }
    15% {
      opacity: 1;
    }
    100% {
      transform: translate(-3px, -1.2em) scale(0.4);
      opacity: 0;
    }
  }
  @keyframes title-snow {
    0% {
      transform: translate(0, 0);
      opacity: 0;
    }
    15% {
      opacity: 1;
    }
    50% {
      transform: translate(2px, 0.8em);
    }
    85% {
      opacity: 0.9;
    }
    100% {
      transform: translate(-1px, 1.7em);
      opacity: 0;
    }
  }
  @keyframes title-breathe {
    50% {
      opacity: 0.75;
    }
  }
  @keyframes title-smoke {
    0% {
      transform: translateY(0) scale(0.7);
      opacity: 0;
    }
    40% {
      opacity: 0.9;
    }
    100% {
      transform: translateY(-55%) scale(1.3);
      opacity: 0;
    }
  }
  @keyframes title-spin {
    to {
      transform: rotate(1turn);
    }
  }
  /* A strike: a flash, a flicker, a second flash, then dark for the rest of
     the cycle. */
  @keyframes title-strike {
    0%,
    100% {
      opacity: 0;
    }
    1% {
      opacity: 1;
    }
    3% {
      opacity: 0.2;
    }
    5% {
      opacity: 1;
    }
    9% {
      opacity: 0;
    }
  }
  @keyframes title-zap {
    0%,
    100% {
      transform: translate(0, 0);
      opacity: 0;
    }
    10% {
      transform: translate(2px, -1px);
      opacity: 1;
    }
    20% {
      transform: translate(5px, 1px);
      opacity: 0;
    }
  }
  @keyframes title-gust {
    0% {
      transform: translateX(-110%);
      opacity: 0;
    }
    20% {
      opacity: 1;
    }
    80% {
      opacity: 0.8;
    }
    100% {
      transform: translateX(200%);
      opacity: 0;
    }
  }
  @keyframes title-blow {
    0% {
      transform: translateX(0);
    }
    45%,
    100% {
      transform: translateX(calc(100% + 0.8em));
    }
  }
  @keyframes title-tumble {
    0% {
      transform: translateY(-2px) rotate(0deg);
    }
    50% {
      transform: translateY(2px) rotate(180deg);
    }
    100% {
      transform: translateY(-2px) rotate(360deg);
    }
  }
  @keyframes title-crawl {
    0% {
      transform: translateX(0);
    }
    55%,
    100% {
      transform: translateX(calc(100% + 2.6em));
    }
  }
  @keyframes title-slither {
    from {
      transform: translateY(0.1em);
    }
    to {
      transform: translateY(-0.12em);
    }
  }
  @keyframes title-tongue {
    0%,
    60%,
    100% {
      transform: scaleX(0);
    }
    70%,
    85% {
      transform: scaleX(1);
    }
  }
  @keyframes title-wisp {
    0% {
      transform: translate(0, 0) scale(0.6);
      opacity: 0;
    }
    15% {
      opacity: 0.95;
    }
    35% {
      transform: translate(0.5em, -0.25em) scale(1);
    }
    55% {
      transform: translate(1em, 0.15em) scale(0.8);
      opacity: 0.5;
    }
    75% {
      transform: translate(0.4em, 0.35em) scale(1);
      opacity: 0.9;
    }
    100% {
      transform: translate(0, 0) scale(0.6);
      opacity: 0;
    }
  }
  @keyframes title-wisp-low {
    0% {
      transform: translate(0, 0) scale(0.6);
      opacity: 0;
    }
    20% {
      opacity: 0.9;
    }
    45% {
      transform: translate(-0.4em, 0.2em) scale(1);
    }
    70% {
      transform: translate(0.6em, -0.3em) scale(0.85);
      opacity: 0.6;
    }
    100% {
      transform: translate(0, 0) scale(0.6);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fx .under *,
    .fx .over * {
      animation: none !important;
    }
    .fx .over,
    .fx-gale .u,
    .fx-abyss .u {
      display: none;
    }
  }
</style>
