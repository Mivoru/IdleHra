<script lang="ts">
  // A title as a chip: the name in the title's own colour inside a thin border
  // of the same colour. Name, colour AND effect come from the server
  // (TitleRegistry / TitleEffects); the client keeps no list of titles, so a
  // title added or restyled there needs no client change at all.
  import { TITLE_EFFECTS, type TitleEffect } from './titleEffects';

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
</script>

<span
  class="title-chip {fx ? `fx fx-${fx}` : ''}"
  style:--tc={color ?? '#c9b48a'}
  title={name}
  data-testid="title-chip"
  data-effect={fx ?? undefined}
><span class="label">{name}</span></span>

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

  /* Modul: TITLES THAT MOVE (owner, 2026-11-30: "an animated font with
     effects, like other games have"). Five looks, each a static gradient
     clipped to the letters plus one light that travels over them:

       gilded  gold leaf, a sheen sweeps across         weekly top 2-3, ladder tops, legends
       ember   forge fire, the glow flickers from below  Svarog's Hammer, the week's best
       frost   ice, sparks twinkle over it               winter and the weekly Deepest
       abyss   violet dark, a slow pulse breathes        the bottom of the Deep and of Nav
       prism   opal, an opal ring and a sheen            the rarest: Wheel of Ages, Betatester

     Chips sit in chat, on every board and in rosters - repeated, on phones -
     so every infinite animation moves only `transform` or `opacity`, which
     the compositor runs without repainting the text (gpuBudget.test.ts); the
     gradients never move. The letters' own gradient is the "font" part: it is
     static and costs nothing after the first paint. All motion stops under
     prefers-reduced-motion and the chip keeps its colours. The chip's own
     text-shadow is dropped on an effect - it would haze the gradient. */
  .fx {
    position: relative;
    isolation: isolate;
    text-shadow: none;
    --fx-a: #fff;
    --fx-b: var(--tc);
    --fx-c: var(--tc);
  }
  .fx .label {
    background: linear-gradient(100deg, var(--fx-a), var(--fx-b) 45%, var(--fx-c) 80%, var(--fx-a));
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  /* The light travels on ::after (above the letters); a glow sits on
     ::before (behind them). */
  .fx::before,
  .fx::after {
    content: '';
    position: absolute;
    pointer-events: none;
  }
  .fx::after {
    inset: 0;
    z-index: 2;
    background: linear-gradient(105deg, transparent 35%, rgba(255, 255, 255, 0.7) 50%, transparent 65%);
    transform: translateX(-120%);
    animation: title-sweep 3.6s ease-in-out infinite;
  }

  .fx-gilded {
    --tc: #e8b923;
    --fx-a: #fff4c2;
    --fx-b: #f5c842;
    --fx-c: #b8860b;
    border-color: #d4a017;
  }

  .fx-ember {
    --fx-a: #fff1b0;
    --fx-b: #ffae3a;
    --fx-c: #ff5a1a;
    border-color: color-mix(in srgb, var(--tc) 80%, #ff3b00);
  }
  .fx-ember::before {
    inset: 30% -10% -40%;
    z-index: 0;
    background: radial-gradient(50% 60% at 50% 100%, rgba(255, 110, 20, 0.75), transparent);
    transform-origin: 50% 100%;
    animation: title-flicker 1.4s ease-in-out infinite alternate;
  }

  .fx-frost {
    --fx-a: #ffffff;
    --fx-b: #bfe8ff;
    --fx-c: #6cc4ff;
    border-color: #9fd8ff;
  }
  .fx-frost::before {
    inset: 0;
    z-index: 2;
    background:
      radial-gradient(1.5px 1.5px at 18% 30%, #fff, transparent),
      radial-gradient(1.5px 1.5px at 46% 70%, #fff, transparent),
      radial-gradient(1px 1px at 72% 25%, #fff, transparent),
      radial-gradient(1.5px 1.5px at 88% 65%, #fff, transparent);
    opacity: 0;
    animation: title-twinkle 2.4s ease-in-out infinite;
  }
  .fx-frost::after {
    animation-duration: 5s;
  }

  .fx-abyss {
    --fx-a: #f1e4ff;
    --fx-b: #c48bff;
    --fx-c: #8b5cf6;
    border-color: #8b5cf6;
    background: color-mix(in srgb, #2a0d4a 70%, transparent);
  }
  .fx-abyss::before {
    inset: -40% -10%;
    z-index: 0;
    background: radial-gradient(closest-side, rgba(168, 85, 247, 0.6), transparent);
    opacity: 0.25;
    animation: title-breathe 3.2s ease-in-out infinite;
  }
  .fx-abyss::after {
    background: linear-gradient(105deg, transparent 40%, rgba(216, 180, 254, 0.45) 50%, transparent 60%);
    animation-duration: 6s;
  }

  .fx-prism {
    --fx-a: #ffffff;
    --fx-b: #8fe3ff;
    --fx-c: #ff9ccf;
    border-color: transparent;
    background:
      linear-gradient(color-mix(in srgb, #b57bff 14%, var(--bg-panel)), color-mix(in srgb, #b57bff 14%, var(--bg-panel))) padding-box,
      var(--prism-ring) border-box;
  }
  .fx-prism .label {
    background: var(--prism-text);
    -webkit-background-clip: text;
    background-clip: text;
  }

  /* Light scheme: the same gradients, darkened like the plain chip's ink, so
     gold on parchment stays text. The travelling lights stay; the glows
     behind the letters go, they muddy a light panel. */
  :global(:where(:root[data-scheme='light'])) .fx .label {
    background: linear-gradient(
      100deg,
      color-mix(in srgb, var(--fx-c) 55%, #000),
      color-mix(in srgb, var(--fx-b) 50%, #000) 50%,
      color-mix(in srgb, var(--fx-c) 55%, #000)
    );
    -webkit-background-clip: text;
    background-clip: text;
  }
  :global(:where(:root[data-scheme='light'])) .fx-prism .label {
    background: var(--prism-text);
    -webkit-background-clip: text;
    background-clip: text;
  }
  :global(:where(:root[data-scheme='light'])) .fx-ember::before,
  :global(:where(:root[data-scheme='light'])) .fx-abyss::before {
    display: none;
  }
  :global(:where(:root[data-scheme='light'])) .fx-abyss {
    background: color-mix(in srgb, #8b5cf6 18%, transparent);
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
  @keyframes title-twinkle {
    0%,
    100% {
      opacity: 0;
    }
    50% {
      opacity: 1;
    }
  }
  @keyframes title-breathe {
    50% {
      opacity: 0.75;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fx::before,
    .fx::after {
      animation: none;
    }
    .fx::after {
      display: none;
    }
  }
</style>
