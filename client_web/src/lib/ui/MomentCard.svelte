<script lang="ts">
  // The one frame every celebration wears: a painting that melts into the card,
  // the subject standing in front of it, then the words.
  //
  // Modul: ONE PICTURE, ONE MOVEMENT (owner, 2026-12-23: a death broken into
  // squares "looks cut up"). No rays, sparks or bands crossing it: the card
  // rises as a whole and the painting settles behind the subject. Transform and
  // opacity only, so the compositor does it.
  import type { Snippet } from 'svelte';

  interface Props {
    /** A backdrop from the game's older paintings; the subject stands in front of it. */
    art: string | null;
    /** A painting made for this moment. It is the subject, so `subject` is left out unless the painting fails to load. */
    picture?: string | null;
    eyebrow?: string;
    title: string;
    /** `card` floats, `slim` is one line over its painting, `inline` sits in the page. */
    look?: 'card' | 'slim' | 'inline';
    /** The colour of the light and the eyebrow; brass unless a rarity is the news. */
    tint?: string;
    onClose?: () => void;
    testid?: string;
    subject?: Snippet;
    /** Keep `subject`, under the title, when the painting is there. */
    keepSubject?: boolean;
    children?: Snippet;
    actions?: Snippet;
  }

  const { art, picture = null, eyebrow, title, look = 'card', tint = 'var(--brass-lit)', onClose, testid, subject, keepSubject = false, children, actions }: Props = $props();

  let failed = $state<string | null>(null);
  let failedArt = $state<string | null>(null);
  const painted = $derived(picture !== null && picture !== failed);
</script>

<div class="moment {look}" class:pictured={painted} role="status" data-testid={testid} style:--tint={tint}>
  <div class="painting" aria-hidden="true">
    {#if painted}<img src={picture} alt="" decoding="async" onerror={() => (failed = picture)} />{:else if art && art !== failedArt}<img src={art} alt="" decoding="async" onerror={() => (failedArt = art)} />{/if}
  </div>
  {#if subject && !painted}<div class="subject">{@render subject()}</div>{/if}
  <div class="words">
    {#if eyebrow}<p class="eyebrow">{eyebrow}</p>{/if}
    <p class="title">{title}</p>
    {#if subject && painted && keepSubject}{@render subject()}{/if}
    {#if children}<div class="body">{@render children()}</div>{/if}
    {#if actions}<div class="actions">{@render actions()}</div>{/if}
  </div>
  {#if onClose}<button type="button" class="close" aria-label="Close" onclick={onClose}>×</button>{/if}
</div>

<style>
  .moment {
    position: relative;
    display: grid;
    justify-items: center;
    overflow: hidden;
    background: var(--bg-panel);
    border: 1px solid var(--brass);
    border-radius: var(--radius-lg, var(--radius));
    box-shadow: var(--shadow-xl);
    text-align: center;
    animation: moment-rise 320ms cubic-bezier(0.2, 0.7, 0.3, 1) both;
  }

  .painting {
    position: absolute;
    inset: 0 0 auto;
    height: 9.5rem;
    overflow: hidden;
    /* The painting ends in the card's own colour, not at an edge. */
    -webkit-mask-image: linear-gradient(180deg, #000 45%, transparent);
    mask-image: linear-gradient(180deg, #000 45%, transparent);
  }

  .painting img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    animation: moment-settle 1200ms cubic-bezier(0.2, 0.7, 0.3, 1) both;
  }

  /* A light behind the subject, so it stands in front of the painting. */
  .subject {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 6.5rem;
    margin-top: 1.6rem;
    animation: moment-arrive 420ms cubic-bezier(0.2, 0.7, 0.3, 1) 90ms both;
  }

  .subject::before {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    width: 13rem;
    height: 13rem;
    translate: -50% -50%;
    background: radial-gradient(circle, color-mix(in srgb, var(--tint) 45%, transparent), transparent 65%);
  }

  .subject > :global(*) {
    position: relative;
  }

  /* The words begin on the painting's quiet lower third. */
  .pictured:not(.slim) .painting {
    position: relative;
    inset: auto;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    max-height: 17rem;
    -webkit-mask-image: linear-gradient(180deg, #000 62%, transparent 98%);
    mask-image: linear-gradient(180deg, #000 62%, transparent 98%);
  }

  /* The paintings are dark at the foot. On a light card that is a grey band
     right behind the first words, so they end sooner. */
  :global(:root[data-scheme='light']) .pictured:not(.slim) .painting {
    -webkit-mask-image: linear-gradient(180deg, #000 48%, transparent 84%);
    mask-image: linear-gradient(180deg, #000 48%, transparent 84%);
  }

  /* The square paintings hold their subject above the middle. */
  .pictured .painting img {
    object-position: 50% 14%;
  }

  .pictured:not(.slim) .words {
    margin-top: -2.2rem;
  }

  .pictured .eyebrow,
  .pictured .title {
    text-shadow: 0 0 10px var(--bg-panel), 0 0 4px var(--bg-panel);
  }

  .slim.pictured {
    height: 7rem;
    align-items: end;
  }

  .slim.pictured .painting::after {
    background: linear-gradient(180deg, transparent 30%, rgba(10, 8, 6, 0.82));
  }

  .words {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 0.25rem;
    width: 100%;
    box-sizing: border-box;
    padding: 0.5rem 1.1rem 1rem;
    overflow-wrap: anywhere;
  }

  p {
    margin: 0;
  }

  .eyebrow {
    font-size: var(--fs-xs);
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--tint);
  }

  .title {
    font-family: var(--font-display);
    font-size: 1.6rem;
    font-weight: 700;
    line-height: 1.15;
    text-wrap: balance;
  }

  .body {
    display: grid;
    gap: 0.5rem;
    justify-items: center;
    width: 100%;
    font-size: var(--fs-aside);
    color: var(--text-dim);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .actions > :global(button) {
    min-height: 44px;
    flex-shrink: 0;
  }

  .close {
    position: absolute;
    top: 0.4rem;
    right: 0.4rem;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: rgba(0, 0, 0, 0.45);
    box-shadow: none;
    color: #f6ecd2;
    font-size: 1.2rem;
    line-height: 1;
  }

  /* One line over its painting, for a moment that is only worth a glance. */
  .slim {
    border-radius: var(--radius);
  }

  .slim .painting {
    height: 100%;
    -webkit-mask-image: none;
    mask-image: none;
  }

  .slim .painting::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, rgba(10, 8, 6, 0.35), rgba(10, 8, 6, 0.78) 50%, rgba(10, 8, 6, 0.35));
  }

  .slim .words {
    padding: 0.6rem 1rem;
    gap: 0;
  }

  .slim .title {
    text-shadow: none;
    color: #f6ecd2;
    font-size: 1.35rem;
  }

  .slim .body {
    color: #e4d6b4;
  }

  /* As wide as the floating card: across a whole panel the 16:9 window cuts a
     square painting down to a strip and loses its subject. */
  .inline {
    width: 100%;
    max-width: 28rem;
    margin-inline: auto;
    box-shadow: none;
  }

  /* The cradle stands in the lower half. */
  .inline.pictured .painting img {
    object-position: 50% 50%;
  }

  @keyframes moment-rise {
    from {
      opacity: 0;
      transform: translateY(0.8rem);
    }
  }

  @keyframes moment-settle {
    from {
      transform: scale(1.08);
    }
  }

  @keyframes moment-arrive {
    from {
      opacity: 0;
      transform: scale(0.92);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .moment,
    .painting img,
    .subject {
      animation: none;
    }
  }
</style>
