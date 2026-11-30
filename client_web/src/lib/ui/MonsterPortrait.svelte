<script lang="ts">
  // Modul: a monster as a picture.
  //
  // All 25 canonical monsters have art, matched by exact Name, so unlike items
  // this never falls back in practice - but it still does rather than assuming,
  // because a 26th monster would otherwise render as a broken image.
  //
  // The fifth monster of every region is its boss (ids 95, 100, 105, 110, 115),
  // which the art was drawn for. The frame says so, since nothing else on the
  // combat screen distinguishes a boss from the four ordinary monsters beside
  // it and a player walking into one deserves the warning.

  import { monsterIcon, initialsFor } from './sprites';
  import { FIRST_CANONICAL_MONSTER_ID, MONSTERS_PER_REGION } from '../net/content';

  interface Props {
    monsterId: number;
    name: string;
    size?: 'sm' | 'md' | 'lg' | 'xl' | 'scene';
    /** Dimmed, for a codex entry never encountered. */
    unknown?: boolean;
    /** A picture to draw instead of the monster's own (a seasonal boss wearing a region boss's stats). */
    src?: string | null;
  }

  const { monsterId, name, size = 'md', unknown = false, src = null }: Props = $props();

  const url = $derived(src ?? monsterIcon(monsterId));

  // Modul: THE ART COMES FROM THE GAME SERVER, so a dropped connection (a
  // restart, a deploy) drew the browser's broken-image icon in every card of
  // the Combat list (screenshot audit, 2026-11-19). A picture that fails to
  // load falls back to the initials; a new url (another monster) tries again.
  let failedUrl = $state<string | null>(null);

  // The last monster of each five-strong region group.
  const isBoss = $derived(
    monsterId >= FIRST_CANONICAL_MONSTER_ID &&
      (monsterId - FIRST_CANONICAL_MONSTER_ID + 1) % MONSTERS_PER_REGION === 0,
  );
</script>

<span
  class="portrait"
  data-size={size}
  class:boss={isBoss}
  class:unknown
  title={isBoss ? `${name} (boss)` : name}
>
  {#if url && failedUrl !== url}
    <img src={url} alt="" loading="lazy" decoding="async" onerror={() => (failedUrl = url)} />
  {:else}
    <span class="fallback" aria-hidden="true">{initialsFor(name)}</span>
  {/if}
</span>

<style>
  .portrait {
    display: inline-grid;
    /* One cell the size of the box, not an auto row: an auto row grows to the
       image's own height, so `height: 100%` on the img resolved to that and a
       boss portrait in a 64px frame was 71px tall, its feet cut off
       (check:clipping, Combat, a finding that stood for weeks). */
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
    flex: none;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg);
    overflow: hidden;
    line-height: 0;
  }

  .portrait[data-size='sm'] {
    width: 2rem;
    height: 2rem;
  }
  .portrait[data-size='md'] {
    width: 3.2rem;
    height: 3.2rem;
  }
  .portrait[data-size='lg'] {
    width: 8rem;
    height: 8rem;
  }

  /* Modul: the fight's own portrait (owner, 2026-10-02: the art was too small
     to see on a phone). Scales with the viewport instead of one fixed size:
     8.5rem (136px) at 390px, growing to 12rem on a wide screen. The floor is
     what the Combat row can spare beside a health bar without pushing the
     bar off the 390px width. */
  .portrait[data-size='xl'] {
    width: clamp(8.5rem, 22vw, 12rem);
    height: clamp(8.5rem, 22vw, 12rem);
  }

  /* Modul: THE FIGHT SCENE'S MONSTER (owner, 2026-10-28). No frame and no
     backdrop - it stands in the region's painting rather than in a box - and a
     soft dark shadow under it so a light sprite does not float on a light
     scene. Sized off the viewport so it is most of a phone's width. */
  .portrait[data-size='scene'] {
    width: min(72vw, 17rem);
    height: min(72vw, 17rem);
    border: none;
    background: none;
    overflow: visible;
    filter: drop-shadow(0 10px 12px rgba(0, 0, 0, 0.65));
  }

  .portrait.boss[data-size='scene'] {
    border: none;
    filter: drop-shadow(0 10px 12px rgba(0, 0, 0, 0.65)) drop-shadow(0 0 14px rgba(224, 85, 63, 0.55));
  }

  /* Colour AND a heavier border, plus "(boss)" in the tooltip - three signals
     for one fact. */
  .portrait.boss {
    border-color: var(--sec-combat);
    border-width: 2px;
  }

  /* An unencountered codex entry is a silhouette rather than a blank: it says
     "there is something here you have not met" instead of "nothing here". */
  /* Task 138 (audit C-31): a mid-grey shape, not black. A black silhouette
     at 35% on the dark scheme's panel - inside a row the Codex already fades
     to 50% - was an empty square. Grey reads on oak and on parchment. */
  .unknown img {
    filter: brightness(0) invert(0.55);
    opacity: 0.7;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .fallback {
    font-weight: 700;
    font-size: 0.8rem;
    line-height: 1;
    color: var(--text-dim);
  }
</style>
