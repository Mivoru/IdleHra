// A picture turning to dust and blowing away, grain by grain.
//
// Modul: LAYERS OF GRAINS, NOT MOVING PARTICLES (owner, 2026-12-23: "like the
// snap in Avengers"). The picture is dealt out, grain by grain, to a few
// canvases that lie exactly on top of each other. At rest they add up to the
// whole picture; when they drift apart one after another it crumbles from one
// side to the other. The browser moves a couple of dozen layers with transform
// and opacity instead of a script moving thousands of particles every frame.
//
// Modul: THE PICTURE'S PIXELS ARE NEVER READ. In the phone app the artwork
// comes from another origin, and getImageData on it throws. Each layer is the
// picture cut by a mask of our own, which needs no reading.

/** Canvas pixels a side. The scene shows a monster at about this size. */
export const DUST_SIZE = 320;
/** Pixels a side of one grain. */
export const GRAIN = 2;
/** Layers that let go at the same moment, each on a path of its own. */
export const PATHS = 2;
/** How ragged the crumbling edge is, as a share of the picture's width. */
const RAGGED = 0.28;

/** A fixed noise in [0, 1): the same picture crumbles the same way each time. */
export function grainNoise(x: number, y: number, salt: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Which layer the grain in column `gx`, row `gy` belongs to: 0 lets go first. */
export function layerOf(gx: number, gy: number, columns: number, steps: number): number {
  const edge = (gx / columns) * (1 - RAGGED) + grainNoise(gx, gy, 1) * RAGGED;
  const step = Math.min(steps - 1, Math.floor(edge * steps));
  return step * PATHS + (grainNoise(gx, gy, 2) < 0.5 ? 0 : 1);
}

function canvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = DUST_SIZE;
  c.height = DUST_SIZE;
  return c;
}

const masks = new Map<number, HTMLCanvasElement[]>();

function masksFor(steps: number): HTMLCanvasElement[] {
  const known = masks.get(steps);
  if (known) return known;
  const side = DUST_SIZE / GRAIN;
  const made = Array.from({ length: steps * PATHS }, canvas);
  const data = made.map(() => new ImageData(DUST_SIZE, DUST_SIZE));
  for (let gy = 0; gy < side; gy++) {
    for (let gx = 0; gx < side; gx++) {
      const pixels = data[layerOf(gx, gy, side, steps)].data;
      for (let y = 0; y < GRAIN; y++) {
        for (let x = 0; x < GRAIN; x++) pixels[((gy * GRAIN + y) * DUST_SIZE + gx * GRAIN + x) * 4 + 3] = 255;
      }
    }
  }
  made.forEach((c, i) => c.getContext('2d')?.putImageData(data[i], 0, 0));
  masks.set(steps, made);
  return made;
}

/** The picture dealt out to `steps * PATHS` canvases, in the order they let go. */
export function dustLayers(img: HTMLImageElement, steps: number): HTMLCanvasElement[] {
  // object-fit: contain, as the live portrait is drawn.
  const scale = DUST_SIZE / Math.max(img.naturalWidth, img.naturalHeight, 1);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  // Scaled once: drawing the full-size artwork for every layer costs far more.
  const small = canvas();
  small.getContext('2d')?.drawImage(img, (DUST_SIZE - w) / 2, (DUST_SIZE - h) / 2, w, h);
  return masksFor(steps).map((mask) => {
    const c = canvas();
    const ctx = c.getContext('2d');
    if (!ctx) return c;
    ctx.drawImage(small, 0, 0);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);
    return c;
  });
}
