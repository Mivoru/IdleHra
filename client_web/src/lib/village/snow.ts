// Modul: THE VILLAGE UNDER SNOW (Yule, 2026-12-09). Colours for the snowy
// ground and the frozen stream, and the falling flakes. The flakes are drawn
// on the map's ambient timer (20 fps, off for reduced motion) as sprites on
// the stage, above the world, in screen pixels. The snowy ground is one small
// canvas texture made here. Each flake's path is a pure function of its
// index and the time: no state to keep between frames, nothing to reset when
// the view pans or zooms.
export const SNOW = {
  woodAlpha: 1,
  ringAlpha: 0.95,
  clearingAlpha: 0.82,
  ice: 0xb9d3dd,
  iceLight: 0xe6f2f6,
  woodTint: 0xcfd9e2,
  flakes: 90,
} as const;

/**
 * A seamless snow texture: soft blue-grey drifts on white, thinning to almost
 * nothing in the hollows so the grass shows through in patches. Every wave has
 * a whole number of periods across the square, so the fill tiles without a
 * seam, as the painted grass does.
 */
export function snowCanvas(size = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const image = ctx.createImageData(size, size);
  const waves = [
    [2, 4, 0.0, 1.0], [6, -2, 1.3, 0.7], [-4, 6, 2.1, 0.6], [8, 10, 0.4, 0.35],
    [14, -6, 2.7, 0.25], [-12, 16, 1.9, 0.18], [22, 18, 0.8, 0.1],
  ];
  const total = waves.reduce((sum, w) => sum + w[3], 0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let n = 0;
      for (const [fx, fy, phase, amp] of waves) n += amp * Math.sin((2 * Math.PI * (fx * x + fy * y)) / size + phase);
      const t = (n / total + 1) / 2; // 0 hollow .. 1 drift
      // Drifts are white, their lee a cool blue-grey.
      const shade = 0.76 + 0.24 * Math.min(1, t * 1.3);
      const i = (y * size + x) * 4;
      image.data[i] = Math.min(255, 255 * (shade - 0.04));
      image.data[i + 1] = Math.min(255, 255 * (shade - 0.01));
      image.data[i + 2] = Math.min(255, 255 * (shade + 0.03));
      // The deepest hollows (t below ~0.3) show the grass; the rest is covered.
      const cover = Math.min(1, Math.max(0, (t - 0.22) / 0.14));
      image.data[i + 3] = 255 * cover;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** A repeatable pseudo-random number in [0, 1) for a flake index and a channel. */
function hash(i: number, salt: number): number {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** A soft white dot, the one texture every flake shares. */
export function flakeCanvas(size = 16): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const r = size / 2;
  const glow = ctx.createRadialGradient(r, r, 0, r, r, r);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.55, 'rgba(255,255,255,0.9)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/** What one flake needs set each frame; a Pixi Sprite fits. */
export interface Flake {
  x: number;
  y: number;
  alpha: number;
  scale: { set(value: number): void };
}

/**
 * Moves the flakes over a screen of w x h pixels. The flakes are sprites
 * made once and only moved, not shapes rebuilt each frame: drawing 90 circles
 * per frame cost a phone-speed CPU about a sixth of its time (measured
 * 2026-12-09, 4x throttle), moving sprites costs next to nothing.
 */
export function moveFlakes(flakes: readonly Flake[], time: number, w: number, h: number, flakeSize: number): void {
  flakes.forEach((flake, i) => {
    const near = hash(i, 1); // 0 far .. 1 near: bigger, faster, brighter
    const speed = 0.06 + near * 0.08; // screen heights per second
    const fy = (hash(i, 2) + time * speed) % 1;
    const sway = Math.sin(time * (0.6 + hash(i, 3)) + i) * 0.015;
    const fx = (hash(i, 4) + sway + fy * 0.05 + 1) % 1;
    flake.x = fx * w;
    flake.y = fy * h;
    flake.alpha = 0.45 + near * 0.45;
    flake.scale.set(((2.4 + near * 3.6) * 1.4) / flakeSize);
  });
}
