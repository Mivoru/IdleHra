// Modul: THE PAINTED BUILDINGS (2026-12-07). art.json is WRITTEN by
// tools/village-art/produce.py, never by hand: it lists every building whose
// four painted stages exist in /village/, with the frame size and anchor of
// its Blender render. A building missing from it is still drawn as its
// coloured block, so the set can land one building at a time.
//
// Every stage of a building shares one frame and one anchor (stylise.py pins
// each painting back onto its blockout's frame), so a level-up swaps the
// picture without it jumping. The anchor is the pixel of the frame that sits
// on the CENTRE of the footprint on the ground, at zoom 1 where one tile is
// TILE_W (128) px wide - the scale the renders use, so no per-building scale
// exists.
import artJson from './art.json';

export interface BuildingArt {
  /** File stem under /village/: `${name}_${stage}.webp`. */
  name: string;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  /** Per stage, the first row with paint in it: labels and progress bars sit just above the roof, not above the empty frame. */
  tops: number[];
  /** The level the four looks spread over, when it is not the building's own cap (the Shrine's 250). */
  visualMax?: number;
}

export const VILLAGE_ART: Record<number, BuildingArt> = Object.fromEntries(
  Object.entries(artJson as Record<string, BuildingArt>).map(([id, art]) => [Number(id), art]),
);

export function artUrl(art: BuildingArt, stage: 1 | 2 | 3 | 4): string {
  return `/village/${art.name}_${stage}.webp`;
}
