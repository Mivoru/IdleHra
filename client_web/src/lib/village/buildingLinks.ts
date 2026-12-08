/**
 * Where a building's card sends the player: the screen that IS that
 * building's system.
 *
 * Modul: ONLY TO WHAT EXISTS (2026-12-08). Every target here is a real nav key
 * of Game.svelte (or a section on the Village screen itself), checked when the
 * cards were built: the Inn and the Shrine have no screen of their own, so the
 * Inn points at the gene pool it feeds - the feast and the newcomers live
 * there - and the Shrine has no Open button at all rather than one that leads
 * nowhere. villageCards.test.ts pins the keys against the nav list.
 */
export type BuildingLink =
  /** Another screen, optionally opened on one of its own sections. */
  | { kind: 'screen'; screen: string; tab?: string; label: string }
  /** A section further down the Village screen. */
  | { kind: 'section'; selector: string; label: string };

export const BUILDING_LINKS: Readonly<Record<number, BuildingLink>> = {
  1: { kind: 'screen', screen: 'forge', label: 'Open Forge' },
  10: { kind: 'screen', screen: 'crafting', label: 'Open Crafting' },
  3: { kind: 'screen', screen: 'breeding', label: 'Open Bloodline' },
  5: { kind: 'screen', screen: 'gathering', tab: 'Woodcutting', label: 'Go woodcutting' },
  7: { kind: 'screen', screen: 'gathering', tab: 'Mining', label: 'Go mining' },
  8: { kind: 'screen', screen: 'chest', label: 'Open Chest' },
  2: { kind: 'section', selector: '[data-testid="gene-pool"]', label: 'Gene pool and feast' },
  9: { kind: 'section', selector: '[data-testid="village-buildings"]', label: 'All buildings' },
};

export function linkFor(buildingId: number): BuildingLink | null {
  return BUILDING_LINKS[buildingId] ?? null;
}

/** What a building card shows, prepared by Village.svelte from the list's own rows. */
export interface CardLine {
  id: string;
  name: string;
  held: number;
  need: number;
}
export interface CardData {
  id: number;
  name: string;
  what: string;
  level: number;
  ceiling: number;
  /** 'building' | 'ready' | 'short' | 'loading' | 'capped' - the list's own row state. */
  state: string;
  /** Why it cannot be raised at all (Town Hall cap, maxed, locked), or null. */
  blocked: string | null;
  cappedLabel: string;
  lines: CardLine[] | null;
  /** The shortfall in words, or null. */
  missing: string | null;
  run: { progress: number; left: string } | null;
  /** 1-based place in the build queue, or 0. */
  queuedAt: number;
  builders: { busy: number; total: number };
  queueOn: boolean;
  queueFull: boolean;
  link: BuildingLink | null;
  /** Why the linked screen is closed to this player (task 60 locks), or null. */
  linkLocked: string | null;
}

/** The sign beside a building's level on the map. */
export interface MapMark {
  /** The next level is affordable and a builder is free. */
  ready?: boolean;
  /** 1-based place in the build queue. */
  queuedAt?: number;
  /** Queued, but the builder will wait for materials. */
  waiting?: boolean;
}

/** Where the selected building's roof is: in map pixels, plus the map's own place in the viewport. */
export interface CardAnchor {
  x: number;
  y: number;
  /** The footprint's left and right corners: the card stands clear of them, not of the roof's middle. */
  xLeft: number;
  xRight: number;
  width: number;
  height: number;
  /** The map's top-left corner in the viewport, for a card positioned against the window. */
  mapLeft: number;
  mapTop: number;
}
