<script lang="ts" generics="T extends CostLine">
  // Modul: A PRICE WHOSE MISSING PARTS SAY WHERE THEY COME FROM (2026-12-23).
  // Crafting, the Village, the Workshop and the guild buffs each drew their own
  // have / need lines. They still draw the words (the `line` snippet); this
  // component owns the one behaviour they share: a line the player is short of
  // is a button that opens its source under the list, and a line they can pay
  // is plain text.
  import type { Snippet } from 'svelte';
  import { prettifyBaseId } from '../net/content';
  import ItemSources from './ItemSources.svelte';
  import { offersSource, type CostLine } from './materialSources';

  interface Props {
    lines: readonly T[];
    /** The words of one line. Mark the material's name with `data-name`: it is underlined when it can be pressed. */
    line: Snippet<[T]>;
    /** 'wrap' runs the lines side by side, 'stack' gives each its own row. */
    layout?: 'wrap' | 'stack';
    testid?: string;
  }

  const { lines, line, layout = 'wrap', testid }: Props = $props();

  const panelId = $props.id();
  let openId = $state('');
  // Read back through the lines, so the source closes by itself once the
  // material has arrived.
  const open = $derived(lines.find((l) => l.id === openId && offersSource(l)) ?? null);
</script>

<div class="material-costs" data-testid={testid}>
  <ul class={layout}>
    {#each lines as l, i (`${l.id}:${i}`)}
      <li>
        {#if offersSource(l)}
          <button
            type="button"
            class="toggle"
            title="Where to get it"
            aria-expanded={open?.id === l.id}
            aria-controls={open?.id === l.id ? panelId : undefined}
            data-material-source={l.id}
            onclick={() => (openId = open?.id === l.id ? '' : l.id)}>{@render line(l)}</button
          >
        {:else}
          {@render line(l)}
        {/if}
      </li>
    {/each}
  </ul>
  {#if open}
    <div class="where" id={panelId} data-testid="material-source">
      <strong>{prettifyBaseId(open.id)}</strong>
      <ItemSources registry={null} baseId={open.id} />
    </div>
  {/if}
</div>

<style>
  .material-costs {
    width: 100%;
    min-width: 0;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  /* Wraps as boxes with a real gap and no negative margins: on a phone each
     button is 44px tall, and two rows of them must not cover each other. */
  .wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.1rem 0.7rem;
  }

  .stack {
    display: grid;
    gap: 0.2rem;
  }

  li {
    min-width: 0;
  }

  /* No min-height here: it would outrank app.css's 44px thumb floor. */
  .toggle {
    max-width: 100%;
    padding: 0.1rem 0;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
    color: inherit;
    font: inherit;
    font-variant-numeric: inherit;
    text-align: left;
    overflow-wrap: anywhere;
  }

  .stack .toggle {
    display: block;
    width: 100%;
  }

  .toggle :global([data-name]) {
    text-decoration: underline dotted;
    text-underline-offset: 0.15em;
  }

  .where {
    margin-top: 0.2rem;
    padding: 0.2rem 0.5rem;
    border-left: 2px solid var(--accent);
    background: var(--bg-sunken);
    color: var(--text);
    font-size: var(--fs-note);
  }
</style>
