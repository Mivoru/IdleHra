// Modul: THE CLEARING AROUND THE VILLAGE (2026-12-08). Everything here is
// decoration the server knows nothing about: the forest ring, the stream and
// the trodden paths. None of it is on the 24x24 grid's tiles that buildings
// stand on (trees and the stream live OUTSIDE the grid), so decoration can
// never block a placement or disagree with VillageLayout's validation.
//
// The ring is laid out from a fixed seed, so every player sees the same wood
// and it does not reshuffle between visits; paths are recomputed from the
// layout, so they follow buildings the player moves.
import type { Placement } from './iso';

export type DecorKind = 'pine' | 'pine_b' | 'birch' | 'oak' | 'bush' | 'rock' | 'rock_b' | 'stump';

export interface Decor {
  kind: DecorKind;
  /** Grid position of the object's ground point (may be outside 0..grid). */
  gx: number;
  gy: number;
  scale: number;
  flip: boolean;
}

/** Small, fast, seeded PRNG: the same seed gives the same wood on every device. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far the wood reaches past the grid's edge, in tiles. */
export const RING = 7;

/**
 * The stream runs along the grid's back-left edge (gx < 0), from the far
 * corner to the near one: its centre line as grid points, wiggling a little.
 */
export function streamPath(grid: number): { gx: number; gy: number }[] {
  const points: { gx: number; gy: number }[] = [];
  for (let gy = -RING; gy <= grid + RING; gy += 1) {
    points.push({ gx: -3.2 + Math.sin(gy * 0.45) * 0.7 + Math.sin(gy * 0.13 + 1) * 0.5, gy });
  }
  return points;
}

/** Half the stream's width, in tiles. */
export const STREAM_HALF = 0.75;

function nearStream(grid: number, gx: number, gy: number): boolean {
  const centre = -3.2 + Math.sin(gy * 0.45) * 0.7 + Math.sin(gy * 0.13 + 1) * 0.5;
  return Math.abs(gx - centre) < STREAM_HALF + 0.6 && gy > -RING - 1 && gy < grid + RING + 1;
}

/**
 * The forest ring: denser further from the village, thin at the grid's edge
 * so the outermost buildings stay readable, never on the stream.
 */
export function decorLayout(grid: number, seed = 20261208): Decor[] {
  const rand = mulberry32(seed);
  const out: Decor[] = [];
  for (let gx = -RING; gx < grid + RING; gx++) {
    for (let gy = -RING; gy < grid + RING; gy++) {
      const inside = gx >= 0 && gy >= 0 && gx < grid && gy < grid;
      if (inside) continue;
      // Distance past the edge, 1 at the first ring of tiles.
      const past = Math.max(-gx, -gy, gx - grid + 1, gy - grid + 1);
      const chance = past <= 1 ? 0.12 : past <= 3 ? 0.4 : 0.7;
      if (rand() > chance) continue;
      const jx = gx + 0.15 + rand() * 0.7;
      const jy = gy + 0.15 + rand() * 0.7;
      if (nearStream(grid, jx, jy)) continue;
      const roll = rand();
      // Near the clearing: bushes, rocks and the odd birch; deeper: the wood.
      const kind: DecorKind =
        past <= 1
          ? roll < 0.45 ? 'bush' : roll < 0.65 ? 'rock' : roll < 0.75 ? 'stump' : roll < 0.9 ? 'birch' : 'rock_b'
          : roll < 0.4 ? 'pine' : roll < 0.65 ? 'pine_b' : roll < 0.8 ? 'oak' : roll < 0.9 ? 'birch' : roll < 0.96 ? 'bush' : 'rock';
      out.push({ kind, gx: jx, gy: jy, scale: 0.8 + rand() * 0.4, flip: rand() < 0.5 });
    }
  }
  return out;
}

/**
 * Decoration is drawn in two groups around the buildings: the far side of
 * the grid (gx < 0 or gy < 0, the top of the screen) before them, the near
 * side after them. Nothing outside the grid can stand between two buildings,
 * so this is the whole depth order the ring needs.
 */
export function splitByDepth(grid: number, decor: Decor[]): { back: Decor[]; front: Decor[] } {
  const back: Decor[] = [];
  const front: Decor[] = [];
  for (const d of decor) (d.gx >= grid || d.gy >= grid ? front : back).push(d);
  const depth = (d: Decor) => d.gx + d.gy;
  back.sort((a, b) => depth(a) - depth(b));
  front.sort((a, b) => depth(a) - depth(b));
  return { back, front };
}

/**
 * Trodden paths from every building's door to the Town Hall's: a gentle curve
 * in grid space. Doors face +y (the lower left of the screen), where the
 * painted buildings have theirs.
 */
export function pathCurves(placements: Placement[], townHallId: number): { gx: number; gy: number }[][] {
  const hall = placements.find((p) => p.BuildingId === townHallId);
  if (!hall) return [];
  const door = (p: Placement) => ({ gx: p.X + p.Size / 2, gy: Math.min(p.Y + p.Size + 0.4, 23.8) });
  const target = door(hall);
  const curves: { gx: number; gy: number }[][] = [];
  for (const p of placements) {
    if (p.BuildingId === townHallId) continue;
    const from = door(p);
    // Bend through a point pushed off the straight line, so paths look walked, not ruled.
    const mx = (from.gx + target.gx) / 2 + (target.gy - from.gy) * 0.15;
    const my = (from.gy + target.gy) / 2 - (target.gx - from.gx) * 0.15;
    const curve: { gx: number; gy: number }[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const u = 1 - t;
      curve.push({
        gx: u * u * from.gx + 2 * u * t * mx + t * t * target.gx,
        gy: u * u * from.gy + 2 * u * t * my + t * t * target.gy,
      });
    }
    curves.push(curve);
  }
  return curves;
}
