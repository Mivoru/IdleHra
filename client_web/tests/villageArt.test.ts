// Modul: THE VILLAGE ART IS CHECKED, NOT TRUSTED (2026-12-08). art.json and
// the webp files under public/village/ are written by tools/village-art; this
// is the guard that a building on the map has every stage, that each file is
// a real image of the frame size its anchor was measured in, and that it has
// an alpha channel - a painting whose key-out failed is an opaque square,
// which would cover its neighbours. WebP headers are read directly (VP8X
// carries the canvas size and an alpha flag), so no image library is needed.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BUILDINGS } from '../src/lib/net/commands';
import { VILLAGE_ART } from '../src/lib/village/art';
import { ENV_ART } from '../src/lib/village/envArt';

const PUBLIC = join(__dirname, '..', 'public');

interface WebpInfo {
  width: number;
  height: number;
  alpha: boolean;
}

function readWebp(path: string): WebpInfo {
  const b = readFileSync(path);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') throw new Error(`${path}: not a WebP file`);
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const flags = b[20];
    const width = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
    const height = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
    return { width, height, alpha: (flags & 0x10) !== 0 };
  }
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, alpha: ((bits >> 28) & 1) === 1 };
  }
  // Plain lossy VP8: no alpha channel at all.
  return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, alpha: false };
}

describe('village building art', () => {
  it('every building on the map has painted art', () => {
    const missing = BUILDINGS.filter((b) => !VILLAGE_ART[b.id]).map((b) => b.name);
    expect(missing).toEqual([]);
  });

  for (const [id, art] of Object.entries(VILLAGE_ART)) {
    it(`${art.name} (${id}): four stages, frame-sized, with alpha, anchor inside`, () => {
      expect(art.anchorX).toBeGreaterThan(0);
      expect(art.anchorX).toBeLessThan(art.width);
      expect(art.anchorY).toBeGreaterThan(0);
      expect(art.anchorY).toBeLessThan(art.height);
      expect(art.tops).toHaveLength(4);
      for (let stage = 1; stage <= 4; stage++) {
        const path = join(PUBLIC, 'village', `${art.name}_${stage}.webp`);
        expect(existsSync(path), path).toBe(true);
        expect(statSync(path).size).toBeGreaterThan(2000);
        const info = readWebp(path);
        expect(info, path).toEqual({ width: art.width, height: art.height, alpha: true });
        // Paint starts above the anchor (a building stands up from its footprint) and inside the frame.
        expect(art.tops[stage - 1]).toBeGreaterThanOrEqual(0);
        expect(art.tops[stage - 1]).toBeLessThan(art.anchorY);
      }
    });
  }

  it('no stray building files that nothing loads', () => {
    const expected = new Set(Object.values(VILLAGE_ART).flatMap((a) => [1, 2, 3, 4].map((s) => `${a.name}_${s}.webp`)));
    const present = readdirSync(join(PUBLIC, 'village')).filter((f) => f.endsWith('.webp'));
    expect(present.filter((f) => !expected.has(f))).toEqual([]);
  });
});

describe('village surroundings art', () => {
  it('the grass texture is a power-of-two square (it repeats)', () => {
    const path = join(PUBLIC, ENV_ART.grass);
    if (!existsSync(path)) return; // not painted yet: the map falls back to flat colour
    const info = readWebp(path);
    expect(info.width).toBe(info.height);
    expect(Math.log2(info.width) % 1).toBe(0);
  });

  for (const [kind, art] of Object.entries(ENV_ART.decor)) {
    it(`${kind}: transparent when present`, () => {
      const path = join(PUBLIC, art.url);
      if (!existsSync(path)) return; // drawn as a silhouette until painted
      const info = readWebp(path);
      expect(info.alpha, path).toBe(true);
      expect(info.height).toBeGreaterThan(20);
    });
  }
});
