<script lang="ts" module>
  /**
   * Every menu destination with a drawn icon. navIcons.test.ts checks that
   * each entry in Game.svelte's GROUPS has one, so a new screen cannot land
   * in the menu as the only tile without a picture.
   */
  export const NAV_ICON_KEYS = [
    'hub', 'combat', 'gathering', 'worldboss', 'delve', 'dungeon', 'expeditions', 'nav',
    'character', 'skills', 'rebirth', 'wardrobe', 'chest', 'larder',
    'village', 'crafting', 'forge', 'breeding', 'codex',
    'social', 'guildops', 'market', 'mailbox',
    'progression', 'wiki', 'settings', 'store',
  ] as const;
</script>

<script lang="ts">
  // Modul: ONE LINE ICON PER DESTINATION (task 138 follow-up "More-sheet
  // icons": 20 destinations, 4 icons). Drawn in the tab bar's own hand - a
  // 24-unit grid, 1.8 stroke, round caps, no fill - so a screen looks the same
  // in the tab bar, the More sheet and the desktop menu. The stroke is
  // currentColor; the tile decides the colour (its section's hue).
  interface Props {
    name: string;
    size?: number;
  }
  let { name, size = 20 }: Props = $props();
</script>

<svg
  class="nav-icon"
  viewBox="0 0 24 24"
  width={size}
  height={size}
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'hub'}
    <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z" /><path d="M9 4v13.5M15 6.5V20" />
  {:else if name === 'combat'}
    <path d="M4 4l9.5 9.5M4 4v3.5M4 4h3.5" /><path d="M20 4l-9.5 9.5M20 4v3.5M20 4h-3.5" />
    <path d="M8 16l-3 3M16 16l3 3M6.5 13.5l4 4M17.5 13.5l-4 4" />
  {:else if name === 'gathering'}
    <path d="M4.5 9.5C8 5 14 4 19.5 6 15 6.5 11 8.5 8 12" /><path d="M10.5 9.5 20 19" />
  {:else if name === 'worldboss'}
    <!-- a horned skull -->
    <path d="M6 10a6 6 0 0 1 12 0v3.5l-2 1V18h-8v-3.5l-2-1z" />
    <circle cx="9.5" cy="11" r="1.4" /><circle cx="14.5" cy="11" r="1.4" />
    <path d="M10.5 18v-2M13.5 18v-2M6.5 6.5 3.5 3.5M17.5 6.5l3-3" />
  {:else if name === 'delve'}
    <!-- a lantern -->
    <path d="M9 5h6M12 3v2M8 8h8l-1 10H9z" /><path d="M7 21h10" /><path d="M12 11.5c1 1 1.2 2.4 0 3.5-1.2-1.1-1-2.5 0-3.5z" />
  {:else if name === 'dungeon'}
    <!-- an arched gate -->
    <path d="M4 21V10a8 8 0 0 1 16 0v11" /><path d="M8 21v-9a4 4 0 0 1 8 0v9" /><path d="M2.5 21h19M12 8v13" />
  {:else if name === 'expeditions'}
    <!-- a compass -->
    <circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2 5-5 2 2-5z" /><path d="M12 3.5V5M12 19v1.5" />
  {:else if name === 'nav'}
    <!-- roots going down into the dark -->
    <path d="M12 3v7M12 10c-3 1-5 3.5-6 8M12 10c3 1 5 3.5 6 8M12 10v10M9 14l-2 1.5M15 14l2 1.5" />
  {:else if name === 'character'}
    <circle cx="12" cy="7.5" r="3.5" /><path d="M5 20c.8-4 3.6-6 7-6s6.2 2 7 6" />
  {:else if name === 'skills'}
    <!-- three nodes of a tree -->
    <circle cx="12" cy="5" r="2.2" /><circle cx="6" cy="18" r="2.2" /><circle cx="18" cy="18" r="2.2" />
    <path d="M12 7.2V12M12 12l-5 4.2M12 12l5 4.2" />
  {:else if name === 'rebirth'}
    <!-- a turning wheel of return -->
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4v4h-4" /><circle cx="12" cy="12" r="2" />
  {:else if name === 'wardrobe'}
    <!-- a cloak on a hanger -->
    <path d="M12 6.5a1.8 1.8 0 1 1 1.8-1.8" /><path d="M12 6.5 4 11h16z" /><path d="M6.5 11 5 20h14l-1.5-9" />
  {:else if name === 'chest'}
    <path d="M3.5 10a3.5 3.5 0 0 1 3.5-3.5h10A3.5 3.5 0 0 1 20.5 10v9.5h-17z" /><path d="M3.5 12h17" />
    <rect x="10.5" y="10.5" width="3" height="4" rx="0.6" />
  {:else if name === 'larder'}
    <!-- a loaf and a cup -->
    <path d="M3 15c0-3 3-5.5 7-5.5s7 2.5 7 5.5v2H3z" /><path d="M6.5 11.5 8 13.5M10 10.5v2.5M13.5 11.5 12 13.5" />
    <path d="M18 9.5h3v4a1.5 1.5 0 0 1-3 0z" />
  {:else if name === 'village'}
    <path d="M3 20h18" /><path d="M5 20v-7l4-3.5 4 3.5v7" /><path d="M13 20v-5l3.5-3 3.5 3v5" /><path d="M8 20v-3h2v3" />
  {:else if name === 'crafting'}
    <!-- a hammer over a board -->
    <path d="M14 4.5 19.5 10l-2 2L12 6.5z" /><path d="M13.5 9 5 17.5a1.4 1.4 0 0 0 2 2L15.5 11" />
  {:else if name === 'forge'}
    <!-- an anvil -->
    <path d="M4 8h12c0 2.5 2 3.5 4.5 3.5V13H15l-1 3h-6l-1-3H4z" /><path d="M7 20h10M10 16v4M14 16v4" />
  {:else if name === 'breeding'}
    <!-- two linked hearts of a family line -->
    <path d="M12 20s-7-4.2-7-9.2A3.8 3.8 0 0 1 12 9a3.8 3.8 0 0 1 7 1.8C19 15.8 12 20 12 20z" /><path d="M12 9v11" />
  {:else if name === 'codex'}
    <path d="M5 4.5h10.5A3.5 3.5 0 0 1 19 8v11.5H8.5A3.5 3.5 0 0 1 5 16z" /><path d="M5 16a3.5 3.5 0 0 1 3.5-3.5H19" /><path d="M9 8h6" />
  {:else if name === 'social'}
    <circle cx="9" cy="8" r="3" /><path d="M3.5 19c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5" />
    <circle cx="16.5" cy="9" r="2.4" /><path d="M16 14c2.3 0 4 1.5 4.5 4.5" />
  {:else if name === 'guildops'}
    <!-- a banner -->
    <path d="M6 21V3.5" /><path d="M6 4h12l-3 4 3 4H6" />
  {:else if name === 'market'}
    <!-- a stall's awning and scales of a deal -->
    <path d="M4 9.5 5.5 4h13L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" />
    <path d="M5.5 12v8h13v-8M10 20v-4.5h4V20" />
  {:else if name === 'mailbox'}
    <rect x="3.5" y="6" width="17" height="12" rx="2" /><path d="m4 7 8 6 8-6" />
  {:else if name === 'progression'}
    <path d="M4 20h16" /><path d="M6 20v-5M10 20v-8M14 20v-6M18 20V6" /><path d="m5 10 4-3.5 4 2.5 5-5" />
  {:else if name === 'wiki'}
    <circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .9-1 1.6v.6" /><path d="M12 17h.01" />
  {:else if name === 'settings'}
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" />
  {:else if name === 'store'}
    <!-- a cut gem -->
    <path d="M7 4h10l4 5-9 11L3 9z" /><path d="M3 9h18M9.5 4 8 9l4 11 4-11-1.5-5" />
  {:else}
    <circle cx="12" cy="12" r="2" />
  {/if}
</svg>

<style>
  .nav-icon {
    flex: none;
    display: block;
  }
</style>
