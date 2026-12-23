<script lang="ts">
  // Modul: A SCREEN'S INTRO - IN FULL ONCE, THEN ITS FIRST SENTENCE (task
  // 138). The rule and its reasons live in screenIntro.ts. `lead` is the
  // sentence that always shows; `children` is the rest. The toggle is a real
  // button sized for a thumb, and the rest is {#if}-absent when folded (a
  // <details> or a display rule has kept hidden content clickable before -
  // see client_web/CLAUDE.md).
  import type { Snippet } from 'svelte';
  import { introStartsOpen } from './screenIntro';

  interface Props {
    /** Stable per screen: the storage key is folkidle.introSeen.<key>. */
    key: string;
    lead: Snippet;
    children: Snippet;
  }
  const { key, lead, children }: Props = $props();

  let open = $state(introStartsOpen(key, typeof localStorage === 'undefined' ? null : localStorage));
</script>

<div class="intro" data-intro={key} data-open={open}>
  <p class="lead dim small">{@render lead()}</p>
  {#if open}
    <div class="rest dim small">{@render children()}</div>
  {/if}
  <!-- Its own line, not inside the sentence: the phone's 44px touch floor
       made an inline button stretch the line it sat on. -->
  <button type="button" class="more" aria-expanded={open} onclick={() => (open = !open)}>{open ? 'Less' : 'More'}</button>
</div>

<style>
  .intro {
    display: grid;
    gap: 0.3rem;
    margin: 0 0 0.5rem;
  }

  .lead,
  .rest {
    margin: 0;
  }

  .rest :global(p) {
    margin: 0 0 0.35rem;
  }

  /* Text-weight, not a raised button: it is a way to read more, not an
     action. Still 44px tall on a phone (the touch floor in app.css). */
  .more {
    background: none;
    border: 0;
    box-shadow: none;
    padding: 0 0.25rem;
    color: var(--accent);
    font-size: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
    justify-self: start;
  }
</style>
