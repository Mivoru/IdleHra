// Modul: THE VILLAGE AT NIGHT (2026-12-09). The map follows the player's own
// clock: from late afternoon it darkens to a blue night, and what burns in
// the paintings - the forge, hearths, braziers, the shrine's fires - glows.
// During Yule every roof also carries a string of coloured lights.
//
// Nothing here is painted by hand. Both the glow and the roof line are read
// from each building's painting once, when it loads:
// - the glow is the painting's orange-red, bright pixels (fire). Lit windows
//   were tried too, but sunlit thatch has the very same hue and lit up whole
//   roofs, so windows are left out rather than guessed;
// - the roof line is the top edge of the painting's silhouette, smoothed so a
//   thin pole or a chimney does not drag the string up, and cut where it
//   meets the footprint's own dirt pad (whose edge the footprint size gives).
//
// Darkness is a per-sprite tint (multiply), not a tint on the layers: the
// glow and the lights live inside each building's node so the buildings in
// front still hide them, and a layer tint would darken them too.

export const NIGHT_TINT = 0x5f6c9a;

const DEV_NIGHT_KEY = 'folkidle.devNight';

/** 0 by day, 1 at night, eased through dusk (16:00-18:30) and dawn (6:00-8:00), local time. */
export function nightAt(date: Date): number {
  const h = date.getHours() + date.getMinutes() / 60;
  const ease = (k: number) => k * k * (3 - 2 * k);
  if (h >= 18.5 || h < 6) return 1;
  if (h >= 16) return ease((h - 16) / 2.5);
  if (h < 8) return ease(1 - (h - 6) / 2);
  return 0;
}

/**
 * A developer's override of the time of day: ?devNight=0..1 (remembered on
 * this device; ?devNight= clears it), so night can be checked at noon.
 */
export function devNight(): number | null {
  try {
    const param = new URLSearchParams(location.search).get('devNight');
    if (param !== null) {
      if (param === '') localStorage.removeItem(DEV_NIGHT_KEY);
      else localStorage.setItem(DEV_NIGHT_KEY, param);
    }
    const stored = localStorage.getItem(DEV_NIGHT_KEY);
    if (stored === null) return null;
    const value = Number(stored);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;
  } catch {
    return null;
  }
}

export function nightNow(): number {
  return devNight() ?? nightAt(new Date());
}

/** Multiplies two 0xRRGGBB colours, channel by channel. */
export function multiply(a: number, b: number): number {
  const ch = (shift: number) => Math.round((((a >> shift) & 255) * ((b >> shift) & 255)) / 255) << shift;
  return ch(16) | ch(8) | ch(0);
}

/** The tint for a night factor: white by day, NIGHT_TINT at full night. */
export function nightTint(night: number): number {
  const ch = (shift: number) => Math.round(255 + (((NIGHT_TINT >> shift) & 255) - 255) * night) << shift;
  return ch(16) | ch(8) | ch(0);
}

export const LIGHT_COLOURS = [0xff5a4a, 0xffd25a, 0x5ee08a, 0x6fa8ff, 0xffffff] as const;

export interface ArtLights {
  /** Warm glow over the painting's fires, same frame as the painting; null when it has none. */
  glow: HTMLCanvasElement | null;
  /** Points along the roof line, in the painting's pixels. */
  roof: [number, number][];
}

/**
 * Reads the fire glow and the roof line out of a building's painting.
 * `anchorX/anchorY` is the footprint centre in the painting and `size` the
 * footprint in tiles (the pad's half height is size * 32 px at the
 * paintings' scale, where a tile is 128 px wide).
 */
export function analyseArt(image: CanvasImageSource & { width: number; height: number }, anchorX: number, anchorY: number, size: number): ArtLights {
  const w = image.width, h = image.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { glow: null, roof: [] };
  ctx.drawImage(image, 0, 0);
  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return { glow: null, roof: [] }; // a tainted canvas: no lights rather than an error
  }

  // The glow mask: bright, orange-red and saturated.
  const glow = ctx.createImageData(w, h);
  let lit = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 64 || r < 200) continue;
    const m = Math.min(1, (r - 200) / 30) * Math.min(1, Math.max(0, (0.72 - g / (r + 1)) / 0.1)) * Math.min(1, Math.max(0, (0.4 - b / (r + 1)) / 0.1)) * (a / 255);
    if (m <= 0) continue;
    glow.data[i] = 255;
    glow.data[i + 1] = 170;
    glow.data[i + 2] = 70;
    glow.data[i + 3] = 255 * m;
    lit++;
  }
  let glowCanvas: HTMLCanvasElement | null = null;
  if (lit > 20) {
    ctx.clearRect(0, 0, w, h);
    ctx.putImageData(glow, 0, 0);
    // A soft halo: the mask drawn small and stretched back, smoothed, under the sharp one.
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(w / 10));
    small.height = Math.max(1, Math.round(h / 10));
    small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
    glowCanvas = document.createElement('canvas');
    glowCanvas.width = w;
    glowCanvas.height = h;
    const out = glowCanvas.getContext('2d');
    if (out) {
      out.imageSmoothingEnabled = true;
      out.globalAlpha = 1;
      for (let k = 0; k < 3; k++) out.drawImage(small, 0, 0, w, h);
      out.globalCompositeOperation = 'lighter';
      out.drawImage(canvas, 0, 0);
    }
  }

  // The roof line: each column's first solid pixel, median-smoothed.
  const top = new Float32Array(w).fill(NaN);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (data[(y * w + x) * 4 + 3] > 128) {
        top[x] = y;
        break;
      }
    }
  }
  const roof: [number, number][] = [];
  const R = 9;
  const STEP = 10;
  const padHalf = size * 32;
  for (let x = 0; x < w; x += STEP) {
    if (Number.isNaN(top[x])) continue;
    const near: number[] = [];
    for (let k = Math.max(0, x - R); k <= Math.min(w - 1, x + R); k++) if (!Number.isNaN(top[k])) near.push(top[k]);
    near.sort((a, b) => a - b);
    const med = near[near.length >> 1];
    const padEdge = anchorY - padHalf + Math.abs(x - anchorX) / 2;
    if (med < padEdge - 14 && Math.abs(top[x] - med) < 6) roof.push([x, med + 3]);
  }
  return { glow: glowCanvas, roof };
}
