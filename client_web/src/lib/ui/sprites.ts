// Modul: turning a generated sprite path into a URL, and answering "is there
// art for this?" honestly.
//
// The tables are generated (see scripts/generate-sprites.mjs); this file is
// only the resolution rules, which are the part with judgement in them.

import { backgroundUrl, spriteUrl } from './spriteUrl';
import {
  MONSTER_ICONS,
  ITEM_ICONS,
  RACE_ICONS,
  TOOL_ICONS,
  CURRENCY_ICONS,
  SKILL_ICONS,
  SPRITE_VERSIONS,
} from './sprites.generated';

/**
 * The URL of a generated-table sprite, with its content version.
 *
 * Modul: /sprites/* is cached as immutable for a year under a name with no
 * hash in it, so a picture changed in place stayed old in every browser that
 * had seen it. `?v=<hash>` makes a changed file a new URL; Caddy matches the
 * path, so the long cache still applies. A path the table does not know
 * (an event avatar's server-given path) is left as it was.
 */
function versioned(path: string): string {
  const version = SPRITE_VERSIONS[path];
  return version ? `${spriteUrl(path)}?v=${version}` : spriteUrl(path);
}

// Modul: spriteUrl and backgroundUrl live in spriteUrl.ts so the login form
// can name its painting without importing the generated tables above, which
// are 16 KB of the landing page's bundle and none of its use.
export { backgroundUrl };

/** The five locations, in canon order, keyed the way locations.ts names them. */
export function locationBackground(locationIndex: number): string | null {
  // Modul: the art is named for the OLD five. The scenes themselves are right
  // for the places they now describe - the same painted valley, forest, waste,
  // peaks and citadel in the same order - only their filenames predate the
  // canon rename, and renaming eight megabytes of source art to fix a lookup
  // would be the wrong end of the problem.
  const files = [
    'whispering_woods',
    'the_murky_swamps',
    'craggy_highlands',
    'ancient_ruins',
    'abyssal_breach',
  ];
  const file = files[locationIndex - 1];
  return file ? backgroundUrl(file) : null;
}

export function monsterIcon(monsterId: number): string | null {
  const path = MONSTER_ICONS[monsterId];
  return path ? versioned(path) : null;
}

/**
 * Art for an item, by its BaseId.
 *
 * Returns null rather than a placeholder URL, so the caller decides how a
 * missing icon looks. About a fifth of the catalogue has no art - rings,
 * amulets and several gloves and helmets were never drawn - and pretending
 * otherwise with a generic box would make a real gap look like a load failure.
 */
export function itemIcon(baseItemId: string): string | null {
  const path = ITEM_ICONS[baseItemId];
  return path ? versioned(path) : null;
}

export function raceIcon(raceId: number, female: boolean): string | null {
  const entry = RACE_ICONS[raceId];
  if (!entry) return null;
  const path = female ? entry.female : entry.male;
  return path ? versioned(path) : null;
}

/**
 * Art for a gathering tool at a given tier.
 *
 * The tier is CLAMPED rather than trusted: `CachedCurrentToolTier` is written
 * from ForgeLevel server-side and nothing documents its range, so a tier past
 * the end of the ladder shows the last tool instead of vanishing.
 */
export function toolIcon(kind: 'axe' | 'pickaxe' | 'rod', tier: number): string | null {
  const ladder = TOOL_ICONS[kind];
  if (!ladder || ladder.length === 0) return null;
  const index = Math.max(0, Math.min(ladder.length - 1, Math.trunc(tier)));
  const path = ladder[index];
  return path ? versioned(path) : null;
}

export function currencyIcon(kind: 'gold' | 'diamond'): string | null {
  const path = CURRENCY_ICONS[kind];
  return path ? versioned(path) : null;
}

/**
 * Two letters for the placeholder tile, taken from the item's own words.
 *
 * Deliberately derived from the display name rather than the BaseId: "Copper
 * Bar" gives "CB", which a player can tie back to what they are looking at,
 * whereas the BaseId's leading token is often a material shared by a dozen
 * items.
 */
export function initialsFor(displayName: string): string {
  const words = displayName.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * Task 54: an avatar's portrait, by the monster name the cosmetic catalogue
 * gives as its `Art`. Matched on the portrait's FILE name rather than on a
 * monster id, because the catalogue is keyed by name and the art is too - so
 * this needs no third table. tests/cosmetics.test.ts checks every avatar has
 * a portrait.
 */
export function avatarIcon(art: string | null | undefined): string | null {
  if (!art) return null;
  // A seasonal event's avatar carries its sprite PATH (it has a slash; a
  // monster's name never does) - CosmeticRegistry builds it from the shop.
  if (art.includes('/')) return versioned(art);
  const suffix = `/${art}.webp`;
  for (const path of Object.values(MONSTER_ICONS)) {
    if (path.endsWith(suffix)) return versioned(path);
  }
  return null;
}

/** A skill tree icon by the slug the server's tree definition gives, or null. */
export function skillIcon(slug: string | null | undefined): string | null {
  const path = slug ? SKILL_ICONS[slug] : undefined;
  return path ? versioned(path) : null;
}
