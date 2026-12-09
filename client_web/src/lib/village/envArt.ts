// Modul: THE PAINTED SURROUNDINGS (2026-12-08). Files under /village/env/,
// made by tools/village-art (Gemini on a magenta key, keyed out like the
// buildings). Until a file loads, or if it is missing, VillageMap draws a
// plain silhouette in its place - decoration never blocks the map.
//
// anchorX/anchorY are fractions of the image: the point that stands on the
// ground. tools/village-art/env.py already sizes each painting for the map
// (a tile is 128 px wide), so `scale` is 1; the ring varies it per tree.
import type { DecorKind } from './decor';

export interface DecorArt {
  url: string;
  anchorX: number;
  anchorY: number;
  scale: number;
}

const decor = (name: string, anchorY = 0.94): DecorArt => ({
  url: `/village/env/${name}.webp`,
  anchorX: 0.5,
  anchorY,
  scale: 1,
});

// Modul: PATH TEXTURES (task 139). Seamless top-down fills for the
// player's path tiles, by decoration kind, painted by
// tools/village-art/env.py (path_dirt, path_stone). A kind listed here is
// tiled across its tiles like the grass; a kind not listed (yet) is drawn in
// its flat colour with the same soft edge. List a file only once it exists -
// a missing one costs a 404 on every visit.
// Painted by env.py on 2026-12-09, replacing the interim fills of
// tools/village-art/paths_procedural.py (which still writes the same files
// if the painted ones ever need a stand-in again).
const PATH_TEXTURES: Record<string, string> = {
  dirt_path: '/village/env/path_dirt.webp',
  stone_path: '/village/env/path_stone.webp',
};

/** The builder at a running upgrade (env.py 'builder', 63x140; painted facing left, drawn mirrored to face the building). */
export const BUILDER_ART = { url: '/village/env/builder.webp', scale: 0.62 };

export const ENV_ART: { grass: string; paths: Record<string, string>; decor: Record<DecorKind, DecorArt> } = {
  grass: '/village/env/grass.webp',
  paths: PATH_TEXTURES,
  decor: {
    pine: decor('pine'),
    pine_b: decor('pine_b'),
    birch: decor('birch'),
    oak: decor('oak'),
    bush: decor('bush', 0.85),
    rock: decor('rock', 0.8),
    rock_b: decor('rock_b', 0.8),
    stump: decor('stump', 0.8),
  },
};

/**
 * Where smoke rises from each painted stage: frame pixels of the chimney tops
 * (or the kiln), measured on the paintings. A stage without an entry smokes
 * nowhere. Keyed by building id, then stage 1-4.
 */
export const SMOKE: Record<number, Record<number, [number, number][]>> = {
  1: { 1: [[338, 255]], 2: [[297, 237]], 3: [[296, 237]], 4: [[218, 136], [297, 206]] },
  2: { 1: [[252, 205]], 3: [[276, 186]], 4: [[219, 150], [276, 186]] },
};
