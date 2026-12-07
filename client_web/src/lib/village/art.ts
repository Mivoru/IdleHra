// Modul: THE PAINTED BUILDINGS (2026-12-07). One entry per building that has
// art; a building without one is still drawn as its coloured block, so the
// set can land one building at a time. Every stage of a building shares one
// frame and one anchor (tools/village-art: render_building.py renders the
// blockouts on a fixed camera, stylise.py pins each painting back onto its
// blockout's frame), so a level-up swaps the picture without it jumping.
//
// The anchor is the pixel of the frame that sits on the CENTRE of the
// footprint on the ground, at zoom 1 where one tile is TILE_W (128) px wide -
// the same scale the renders use, so no per-building scale exists.

export interface BuildingArt {
  /** File stem under /village/: `${name}_${stage}.webp`. */
  name: string;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  /** Per stage, the first row with paint in it: labels and progress bars sit just above the roof, not above the empty frame. */
  tops: [number, number, number, number];
}

export const VILLAGE_ART: Record<number, BuildingArt> = {
  1: { name: 'forge', width: 448, height: 512, anchorX: 224, anchorY: 380, tops: [143, 165, 148, 54] },
};

export function artUrl(art: BuildingArt, stage: 1 | 2 | 3 | 4): string {
  return `/village/${art.name}_${stage}.webp`;
}
