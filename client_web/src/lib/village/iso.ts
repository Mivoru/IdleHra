// Modul: THE VILLAGE MAP'S GEOMETRY (2026-12-07). The map is a square grid
// the server owns (VillageLayout: GridSize, every footprint, every position);
// the client only draws it as a 2:1 isometric diamond and lets the player drag
// footprints around. `fits` below is the editor's live green/red - the server
// runs the same check on save and is the one that decides.

/** Width of one tile on screen at zoom 1. A tile is TILE_W wide and TILE_W / 2 tall. */
export const TILE_W = 128;
export const TILE_H = TILE_W / 2;

export interface Placement {
  BuildingId: number;
  X: number;
  Y: number;
  Size: number;
}

/** Screen position of a grid corner (gx, gy): the top point of that tile's diamond. */
export function toScreen(gx: number, gy: number): { x: number; y: number } {
  return { x: (gx - gy) * (TILE_W / 2), y: (gx + gy) * (TILE_H / 2) };
}

/** The grid point under a screen position (inverse of toScreen), unrounded. */
export function toGrid(x: number, y: number): { gx: number; gy: number } {
  const a = x / (TILE_W / 2);
  const b = y / (TILE_H / 2);
  return { gx: (a + b) / 2, gy: (b - a) / 2 };
}

/** Inside the map and on nobody else's tiles. */
export function fits(grid: number, layout: Placement[], moving: Placement): boolean {
  if (moving.X < 0 || moving.Y < 0 || moving.X + moving.Size > grid || moving.Y + moving.Size > grid) return false;
  return layout.every(
    (other) =>
      other.BuildingId === moving.BuildingId ||
      !(
        moving.X < other.X + other.Size &&
        other.X < moving.X + moving.Size &&
        moving.Y < other.Y + other.Size &&
        other.Y < moving.Y + moving.Size
      ),
  );
}

/**
 * Painter's order: a footprint further down the screen is drawn later. The
 * front corner of a footprint is (X + Size, Y + Size), so its sum is the
 * fallback order for footprints that never touch on screen.
 */
export function depthOf(p: Placement): number {
  return p.X + p.Y + 2 * p.Size;
}

/** `a` lies wholly behind `b` along one grid axis while their spans on the other axis meet. */
function behind(a: Placement, b: Placement): boolean {
  const xMeet = a.X < b.X + b.Size && b.X < a.X + a.Size;
  const yMeet = a.Y < b.Y + b.Size && b.Y < a.Y + a.Size;
  return (a.X + a.Size <= b.X && yMeet) || (a.Y + a.Size <= b.Y && xMeet);
}

/**
 * Modul: DRAW ORDER FOR MIXED FOOTPRINTS (2026-12-07 review). Sorting by the
 * front-corner sum alone is wrong when sizes differ: a 1-tile hut right beside
 * a 4-tile Town Hall (Hall at 0,0 size 4; hut at 4,0) has the smaller sum but
 * stands IN FRONT of the Hall's right wall, so the Hall's sprite would cover
 * it. Footprints that share a row or column are ordered by that axis instead
 * (a topological sort over "behind" pairs); the sum only breaks the rest.
 * Nine buildings make the O(n^2) pass free.
 */
export function paintOrder(placements: readonly Placement[]): Placement[] {
  // Modul: Kahn's algorithm over the "behind" pairs, taking the smallest sum
  // among what is ready (2026-12-08). The earlier pass re-scanned every
  // undrawn footprint for every pick - O(n^3) - which was free for nine
  // buildings and is not for a few hundred decorations. Same order out.
  const items = [...placements].sort((a, b) => depthOf(a) - depthOf(b) || a.BuildingId - b.BuildingId);
  const n = items.length;
  const after: number[][] = items.map(() => []);
  const waiting = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      if (i !== j && behind(items[i], items[j])) {
        after[i].push(j);
        waiting[j]++;
      }
  const done = new Array<boolean>(n).fill(false);
  const out: Placement[] = [];
  for (let k = 0; k < n; k++) {
    // The first ready footprint in sum order; a cycle cannot happen on a legal
    // layout, but never stall on a bad one - take the first undrawn instead.
    let pick = -1;
    for (let i = 0; i < n; i++) if (!done[i] && waiting[i] === 0) { pick = i; break; }
    if (pick < 0) pick = done.indexOf(false);
    done[pick] = true;
    out.push(items[pick]);
    for (const j of after[pick]) waiting[j]--;
  }
  return out;
}

/**
 * Which of a building's four looks (2026-12-07 art plan) a level shows: 0 is an
 * empty plot, then four stages spread over the levels the building can ever
 * reach - so a Town Hall (max 10) and a Forge (max 20) both show their last
 * look only at the top.
 */
export function stageOf(level: number, absoluteMax: number): 0 | 1 | 2 | 3 | 4 {
  if (level <= 0) return 0;
  const stage = Math.ceil((4 * Math.min(level, absoluteMax)) / Math.max(1, absoluteMax));
  return Math.max(1, Math.min(4, stage)) as 1 | 2 | 3 | 4;
}
