"""Cuts sprites out of their white-background originals again, properly.

WHY (2026-12-22, owner: "white left inside the vines and the smoke, and the
cut looks like Photoshop's magic wand"). The first cut (ops/tools/
generate_sprites.py) decided per pixel: background or not. That left three
kinds of damage which later passes could only patch:

  holes    background enclosed by the art (between vines, inside a smoke curl)
           stayed white, because a fill from the border never reaches it;
  specks   JPEG noise next to the art survived as opaque pale dots;
  jaggies  a yes/no edge has no partly transparent pixels, and the ones it
           kept still carried the white they had been blended with.

This works from client/Assets/Images/WithWhiteBackground, where the art is
intact, and computes how MUCH of each edge pixel is art:

  1. Paper = near-white pixels joined to the border, plus enclosed flat white
     areas. Painted white (bone, fur, an eye) is shaded or tiny, so it stays.
  2. In a thin band along the paper, alpha is solved from
         seen = art * a + white * (1 - a)
     with the art's colour taken from the nearest solid pixel inside.
  3. Pale tint that fades out into the paper (a glow) has no solid colour to
     borrow; it becomes a transparent layer of its own hue instead of a pale
     opaque smudge.
  4. Islands of a few pixels are dropped, and the result is scaled to 512 px
     with premultiplied alpha, so no white can leak back in at the edge.

Run:  python tools/recut_sprites.py <original> <out.webp> [--keep-holes] [--hole-min N]
      python tools/recut_sprites.py --recorded      (every sprite in RECUT)
"""

from __future__ import annotations

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

REPO = Path(__file__).resolve().parent.parent
IMAGES = REPO / "client" / "Assets" / "Images"
ORIGINALS = IMAGES / "WithWhiteBackground"
SERVED = IMAGES / "SpritesWeb"
# Pet and Halloween originals live only on the owner's PC, beside the repo's.
EXTRA = Path(os.environ.get("FOLKIDLE_ORIGINALS", IMAGES))
RECORD = Path(__file__).with_name("recut_sprites.json")

LONG_EDGE = 512
PAPER = 14          # max distance from white (0-255) that still counts as paper
HOLE_MEAN = 6.5     # an enclosed area is paper only when it is this white on average
HOLE_MIN = 45       # and at least this many pixels of a 2048 px original
BAND = 4            # width of the solved edge, px of the original
NECK = 5            # half-width of the narrowest gap a glow may pass through
ISLAND_MIN = 260    # smaller loose pieces are noise


def matte(rgb: np.ndarray, holes: bool = True, hole_min: int = HOLE_MIN, island_min: int = ISLAND_MIN,
          glow_ink: int = 110, neck: int = NECK, hole_mean: float = HOLE_MEAN) -> np.ndarray:
    scale = (max(rgb.shape[:2]) / 2048) ** 2
    hole_min, island_min = max(6, int(hole_min * scale)), max(12, int(island_min * scale))
    rgb = rgb.astype(np.float32)
    ink = 255.0 - rgb.min(axis=-1)             # 0 on paper, 255 on black

    near = ink <= PAPER
    labels, n = ndi.label(near)
    border = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    is_paper = np.zeros(n + 1, bool)
    is_paper[border] = True
    if holes and n:
        idx = np.arange(1, n + 1)
        area = ndi.sum_labels(near, labels, idx)
        mean = ndi.mean(ink, labels, idx)
        is_paper[1:] |= (area >= hole_min) & (mean <= hole_mean)
    is_paper[0] = False
    paper = is_paper[labels]

    # The glow: pale, joined to the paper, and not yet a drawn line.
    pale = (ink < glow_ink) & ~paper
    # It has to reach the paper through an opening: a pale face (a silver bar,
    # a tooth) touches it only through a hairline gap in its ink outline.
    r = max(2, round(neck * max(rgb.shape[:2]) / 2048))
    lab, k = ndi.label(ndi.distance_transform_edt(pale | paper) > r)
    joined = np.zeros(k + 1, bool)
    joined[np.unique(lab[paper])] = True
    joined[0] = False
    glow = pale & (ndi.distance_transform_edt(~joined[lab]) <= r + 2)
    depth = ndi.distance_transform_edt(~paper)

    solid = ~paper & ~glow & (depth > BAND)
    if not solid.any():
        solid = ~paper & (depth > 1)
    band = ~paper & ~solid
    # Colour of the nearest solid pixel.
    iy, ix = ndi.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    far = ndi.distance_transform_edt(~solid)
    fg = rgb[iy, ix]
    span = 255.0 - fg
    a_edge = ((255.0 - rgb) * span).sum(-1) / np.maximum((span * span).sum(-1), 1.0)
    a_glow = ink / 255.0
    use_edge = band & (far <= BAND + 2)
    alpha = np.where(paper, 0.0, 1.0)
    alpha[use_edge] = np.clip(a_edge[use_edge], 0, 1)
    loose = band & ~use_edge
    alpha[loose] = np.where(glow, np.clip(a_glow * 1.35, 0, 1), 1.0)[loose]
    # A pixel darker than its neighbour inside is an outline, i.e. all art.
    alpha[band & (ink > 190)] = np.maximum(alpha, np.clip((ink - 60) / 150, 0, 1))[band & (ink > 190)]

    a = alpha[..., None]
    out = np.where(a > 0.02, (rgb - 255.0 * (1 - a)) / np.maximum(a, 0.02), 0)
    out = np.clip(out, 0, 255)

    lab, n = ndi.label(alpha > 0.12, structure=np.ones((3, 3)))
    if n > 1:
        idx = np.arange(1, n + 1)
        area = ndi.sum_labels(alpha, lab, idx)
        alpha[np.concatenate([[False], area < island_min])[lab]] = 0
    alpha[alpha < 0.03] = 0
    return np.dstack([out, alpha * 255.0])


def lift(img: Image.Image, gamma: float) -> Image.Image:
    """Raises the mid-tones of art too dark for the game's dark tile.

    A light rim did this job before, and read as a wire around the item. Here
    the wood and metal themselves get lighter: hue kept, black ink lines kept
    (a gamma leaves 0 at 0), and a faint wide glow of the item's own colour
    lifts the silhouette off the tile.
    """
    a = np.asarray(img).astype(np.float32)
    rgb, al = a[..., :3] / 255.0, a[..., 3:] / 255.0
    lum = (rgb * [0.2126, 0.7152, 0.0722]).sum(-1, keepdims=True)
    gain = np.power(np.maximum(lum, 1e-4), gamma) / np.maximum(lum, 1e-4)
    gain = np.where(lum < 0.03, 1 + (gain - 1) * lum / 0.03, gain)
    rgb = np.clip(rgb * gain, 0, 1)
    mean = (rgb * al).sum((0, 1)) / max(al.sum(), 1)
    tint = np.clip(mean / max(mean.max(), 1e-3) * 0.75 + 0.1, 0, 1)
    halo = ndi.gaussian_filter(al[..., 0], 7) * 0.42
    oa = al[..., 0] + halo * (1 - al[..., 0])
    col = (rgb * al + tint * (halo * (1 - al[..., 0]))[..., None]) / np.maximum(oa, 1e-3)[..., None]
    return Image.fromarray((np.dstack([np.clip(col, 0, 1), oa]) * 255).round().astype(np.uint8), "RGBA")


def shrink(rgba: np.ndarray, long_edge: int = LONG_EDGE) -> Image.Image:
    """Crop to the art and scale down in premultiplied colour."""
    ys, xs = np.where(rgba[..., 3] > 40)
    rgba = rgba[max(0, ys.min() - 4): ys.max() + 5, max(0, xs.min() - 4): xs.max() + 5]
    a = rgba[..., 3:] / 255.0
    pre = np.dstack([rgba[..., :3] * a, rgba[..., 3]])
    h, w = pre.shape[:2]
    k = min(1.0, long_edge / max(h, w))
    size = (max(1, round(w * k)), max(1, round(h * k)))
    ch = [np.asarray(Image.fromarray(pre[..., i].astype(np.float32)).resize(size, Image.LANCZOS)) for i in range(4)]
    al = np.clip(ch[3], 0, 255)
    col = [np.where(al > 1, np.clip(c / np.maximum(al / 255.0, 1e-3), 0, 255), 0) for c in ch[:3]]
    return Image.fromarray(np.dstack(col + [al]).round().astype(np.uint8), "RGBA")


def save(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    img.save(tmp, "WEBP", quality=90, alpha_quality=100, method=6)
    os.replace(tmp, path)


def recut(src: Path, dst: Path, lift_gamma: float = 0, half: str = "", **opts) -> str:
    rgb = np.asarray(Image.open(src).convert("RGB"))
    if half:  # a painting of a pair: cut in the emptiest column near the middle
        w = rgb.shape[1]
        ink = (255 - rgb.min(axis=-1).astype(int)).clip(PAPER) .sum(0)
        lo = int(w * 0.4)
        mid = lo + int(np.argmin(np.convolve(ink[lo:int(w * 0.6)], np.ones(9), "same")[4:-4])) + 4
        rgb = rgb[:, :mid] if half == "left" else rgb[:, mid:]
    img = shrink(matte(rgb, **opts))
    save(lift(img, lift_gamma) if lift_gamma else img, dst)
    return dst.stem


def _job(args):
    src, dst, opts = args
    return recut(Path(src), Path(dst), **opts)


def main() -> int:
    args = sys.argv[1:]
    if args[:1] == ["--recorded"]:
        out = Path(args[1]) if len(args) > 1 else SERVED
        record = json.loads(RECORD.read_text(encoding="utf-8"))
        jobs = []
        for rel, opts in record.items():
            opts = dict(opts)
            name = opts.pop("src", None)
            tries = [IMAGES / name, EXTRA / name] if name else [ORIGINALS / (rel + e) for e in (".png", ".jpg")]
            src = next((p for p in tries if p.exists()), None)
            if src is None:
                print("no original here, left alone:", rel)
                continue
            jobs.append((str(src), str(out / (rel + ".webp")), opts))
        with ProcessPoolExecutor(max_workers=8) as pool:
            for name in pool.map(_job, jobs):
                print("recut", name)
        return 0
    if len(args) < 2:
        print(__doc__)
        return 2
    opts = {"holes": "--keep-holes" not in args}
    if "--hole-min" in args:
        opts["hole_min"] = int(args[args.index("--hole-min") + 1])
    print("recut", recut(Path(args[0]), Path(args[1]), **opts))
    return 0


if __name__ == "__main__":
    sys.exit(main())
