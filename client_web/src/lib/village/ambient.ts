// Modul: LIVING DECORATIONS (task 139, 2026-12-09). The owner asked for the
// bonfire and the fountain to move. No new art: the painted piece stays as it
// is and a small Graphics drawn over it is redrawn each frame of the map's
// ambient timer - flame tongues that flicker plus rising sparks for a fire,
// falling droplets and spreading ripples for water. The overlay lives inside
// the piece's own node, so a building standing in front of the bonfire still
// hides its flames (the chimney smoke, which sits in a layer above the
// village, does not have that property).
//
// Points are offsets in world pixels from the piece's ground anchor (the
// point under its footprint's centre), measured on the paintings in
// client_web/public/village/decor/. A mirrored piece (odd quarter turn)
// mirrors x. Kinds with no painting (kupala_bonfire) use the same offsets
// against their placeholder shape.

import type { Graphics } from 'pixi.js';

export type AmbientKind =
  | { type: 'fire'; x: number; y: number; width: number; height: number }
  | {
      type: 'water';
      /** Spout mouths, where each stream leaves the column. */
      spouts: [number, number][];
      /** Where each stream meets the basin, same order as spouts. */
      lands: [number, number][];
      /** Basin surface: centre and half-axes, for the ripples. */
      pool: { x: number; y: number; rx: number; ry: number };
    };

export const AMBIENT: Readonly<Record<string, AmbientKind>> = {
  // harvest_bonfire.webp: logs meet at (108, 90) of a 220x187 frame anchored
  // at (110, 161); the painted flames reach ~70 px above that.
  harvest_bonfire: { type: 'fire', x: -2, y: -74, width: 56, height: 66 },
  kupala_bonfire: { type: 'fire', x: 0, y: -22, width: 44, height: 50 },
  // fountain.webp (228x186, anchor 114,134): two bronze spouts on the column.
  fountain: {
    type: 'water',
    spouts: [[-22, -89], [18, -88]],
    lands: [[-26, -44], [22, -46]],
    pool: { x: 0, y: -54, rx: 54, ry: 24 },
  },
};

export function ambientOf(kind: string): AmbientKind | undefined {
  return AMBIENT[kind];
}

/** One animated overlay on the map: the Graphics to redraw and where it sits. */
export interface AmbientSlot {
  g: Graphics;
  kind: AmbientKind;
  x: number;
  y: number;
  mirror: boolean;
  /** A per-piece phase, so two bonfires do not flicker in step. */
  seed: number;
}

// A cheap deterministic noise: sum of two sines at unrelated rates.
function wobble(t: number, seed: number): number {
  return Math.sin(t * 7.3 + seed) * 0.6 + Math.sin(t * 12.9 + seed * 2.1) * 0.4;
}

export function drawAmbient(slot: AmbientSlot, time: number): void {
  const { g, kind } = slot;
  g.clear();
  const m = slot.mirror ? -1 : 1;
  const t = time + slot.seed;
  if (kind.type === 'fire') {
    const bx = slot.x + kind.x * m;
    const by = slot.y + kind.y;
    // Three tongues over the painted fire, each swaying and stretching on
    // its own phase; drawn additive-light (low alpha, warm colours) so they
    // read as glow on the painting rather than a sticker over it.
    const tongues: [number, number, number][] = [
      [-0.3, 0.75, 0xff7a1a],
      [0.28, 0.7, 0xff9a2a],
      [0, 1, 0xffc040],
    ];
    tongues.forEach(([dx, tall, color], i) => {
      const sway = wobble(t, i * 1.7) * kind.width * 0.12;
      const h = kind.height * tall * (0.85 + 0.15 * wobble(t * 1.3, i + 4));
      const w = kind.width * (i === 2 ? 0.22 : 0.18);
      const x = bx + dx * kind.width;
      g.moveTo(x - w, by)
        .quadraticCurveTo(x - w * 0.9 + sway * 0.4, by - h * 0.55, x + sway, by - h)
        .quadraticCurveTo(x + w * 0.9 + sway * 0.4, by - h * 0.55, x + w, by)
        .closePath()
        .fill({ color, alpha: 0.42 + 0.12 * wobble(t * 2, i) });
    });
    // The glow on the ground and the stones breathes with the flames.
    g.ellipse(bx, by + 6, kind.width * 0.9, kind.width * 0.35).fill({
      color: 0xffa040,
      alpha: 0.1 + 0.05 * wobble(t * 1.6, 9),
    });
    // Sparks: each rises, drifts and fades over its own life, then restarts.
    const SPARKS = 7;
    const LIFE = 1.6;
    for (let i = 0; i < SPARKS; i++) {
      const age = (time + (i * LIFE) / SPARKS + slot.seed) % LIFE;
      const k = age / LIFE;
      const lane = ((i * 37) % 11) / 10 - 0.5;
      const x = bx + lane * kind.width * 0.8 + Math.sin(age * 5 + i) * 5;
      const y = by - kind.height * 0.4 - k * kind.height * 1.2;
      g.circle(x, y, 2.2 * (1 - k * 0.5)).fill({ color: 0xffd36a, alpha: 0.9 * (1 - k) });
    }
    return;
  }

  // Water: droplets run down each stream's arc, the basin ripples under
  // each landing point, and a faint glint slides across the pool.
  const DROPS = 6;
  const FALL = 0.7;
  kind.spouts.forEach(([sx, sy], n) => {
    const [lx, ly] = kind.lands[n];
    const x0 = slot.x + sx * m;
    const y0 = slot.y + sy;
    const x1 = slot.x + lx * m;
    const y1 = slot.y + ly;
    for (let i = 0; i < DROPS; i++) {
      const k = ((time + (i * FALL) / DROPS + n * 0.13) % FALL) / FALL;
      // A short horizontal throw, then gravity: x eases out, y eases in.
      const x = x0 + (x1 - x0) * Math.sqrt(k);
      const y = y0 + (y1 - y0) * k * k;
      g.circle(x, y, 1.8).fill({ color: 0xe8f6ff, alpha: 0.85 });
    }
    const RINGS = 2;
    const SPREAD = 1.2;
    for (let i = 0; i < RINGS; i++) {
      const k = ((time + (i * SPREAD) / RINGS + n * 0.4) % SPREAD) / SPREAD;
      g.ellipse(x1, y1, 4 + k * 14, 2 + k * 6).stroke({ width: 1.4, color: 0xffffff, alpha: 0.55 * (1 - k) });
    }
  });
  const pool = kind.pool;
  const gx = slot.x + (pool.x + Math.sin(time * 0.6 + slot.seed) * pool.rx * 0.5) * m;
  const gy = slot.y + pool.y + Math.cos(time * 0.6 + slot.seed) * pool.ry * 0.4;
  g.ellipse(gx, gy, 10, 3).fill({ color: 0xffffff, alpha: 0.18 + 0.1 * Math.sin(time * 2.3) });
}
