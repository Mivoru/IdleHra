"""Targeted repairs of individual served sprites, after a visual review.

The 2026-12-20 review (owner: "check whether everything is cut out properly,
no white left, not jagged, not too dark to see") found three kinds of damage
that clean_sprites.py and polish_sprites.py cannot see, because both judge a
pixel by itself and these are judged by WHERE the pixel is:

  dehalo  A glow painted on the white generation background was keyed half
          way: pale, colourless puffs hang OUTSIDE the silhouette on one side
          (magus_trousers left, magus_slippers right, obsidian_greaves left).
          Pale pixels that are not within a few pixels of the solid, coloured
          body are dropped. Shaded white INSIDE the body (fur, bone, a
          highlight) is next to the body by definition, so it stays.

  rim     A dark item (Ebon, Ironwood, Voidbark wood, obsidian) on the game's
          dark tile is a silhouette nobody can read. A soft, warm light rim
          outside the silhouette separates it from the tile, the way the
          painted outline already does on the lighter items. Applied only to
          the files named, never by a brightness threshold, so no sprite that
          reads well changes.

Every write is atomic, keeps the canvas size, and uses the same WebP settings
as clean_sprites.py. Not idempotent for `rim` (a second pass thickens it), so
the list below is the record of what was done; do not re-run on the same file.

RECORD (2026-12-20). clean_sprites.py rewrites master-derived files from
client/Assets/Images/Sprites and would undo these; re-apply them after it:

  dehalo (defaults)        Tools&Equipment/TIER 3 .../magus_trousers, magus_slippers,
                           magus_wraps, obsidian_greaves, runic_talisman
  dehalo --reach 2 --sat 0.45            TIER 5 .../doom_chausses
  (Ranged Weapons/Void Shadow longbow had an interim
                           dehalo --enclosed --reach 0 --sat 0.40; superseded the
                           same day by the Gemini redraw void_shadow_longbow_fix
                           v2, now the master - nothing to re-apply)
  rim                      fishing rods/Ironwood, Ebon, Voidbark fishing rod;
                           axes/Ebon axe, Ironwood axe; pickaxes/Ebon pickaxe;
                           Melee weapons/obsidian cleaver;
                           Locations/03/Materials&rest/Absidian
  rim --radius 5           Ranged Weapons/Void Shadow longbow (after the
                           redraw: a thin black-violet bow vanished on the
                           dark tile at 32-48 px; radius 2 does not survive
                           the ~10x downscale of a 512 px sprite, 8 blurs)

RECORD (2026-12-21, docs/art_audit.md):

  rim                      TIER 2 .../hunter_breeches, hunter_cowl,
                           hunter_treads, hunter_vest, hunter_bracers;
                           fishing rods/Acatia fishing rod;
                           Potions/ironbark_brew_defensive_potion_consumable
  rim --radius 3           Locations/01/Monsters/Wild Boar (the darkest
                           sprite on the dark tile; a region-1 monster)

Run:  python tools/fix_sprites.py dehalo [--reach N] [--sat X] [--enclosed] <file.webp>...
      python tools/fix_sprites.py rim [--radius N] <file.webp>...
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

WEBP_QUALITY = 90
WEBP_ALPHA_QUALITY = 100


def lum_sat(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    lum = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    mx, mn = rgb.max(axis=-1), rgb.min(axis=-1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
    return lum, sat


def dilate(mask: np.ndarray, radius: int) -> np.ndarray:
    img = Image.fromarray((mask * 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.MaxFilter(2 * radius + 1))) > 127


def dehalo(img: Image.Image, reach: int = 3, sat_max: float = 0.30, enclosed: bool = False) -> tuple[Image.Image, int]:
    a = np.asarray(img.convert("RGBA")).astype(np.float32)
    rgb, alpha = a[..., :3], a[..., 3]
    lum, sat = lum_sat(rgb)
    pale = (lum > 165) & (sat < sat_max)
    body = (alpha >= 200) & ~pale
    near = dilate(body, reach)
    candidate = pale & ~near & (alpha > 0)
    # Only what the OUTSIDE reaches through pale pixels: a highlight on a
    # tooth or a bone is enclosed by the body, and dropping it punched holes
    # in hunter_amulet and Bear stew on the first try. --enclosed lifts this
    # for a white fill the outline closes in (Void Shadow longbow: the space
    # between limbs and string), and is for a file checked by eye only.
    passable = candidate | (alpha <= 16)
    reached = alpha <= 16
    while True:
        grown = dilate(reached, 1) & passable
        if grown.sum() == reached.sum():
            break
        reached = grown
    drop = candidate if enclosed else candidate & reached
    out = a.copy()
    out[..., 3][drop] = 0
    return Image.fromarray(out.astype(np.uint8), "RGBA"), int(drop.sum())


def rim(img: Image.Image, radius: int = 2, strength: float = 0.7,
        colour: tuple[int, int, int] = (238, 226, 200)) -> Image.Image:
    rgba = img.convert("RGBA")
    alpha = rgba.getchannel("A")
    grown = alpha.filter(ImageFilter.MaxFilter(2 * radius - 1)).filter(ImageFilter.GaussianBlur(radius * 0.6))
    halo = np.asarray(grown).astype(np.float32) * strength
    layer = np.zeros((rgba.height, rgba.width, 4), np.uint8)
    layer[..., :3] = colour
    layer[..., 3] = np.clip(halo, 0, 255).astype(np.uint8)
    base = Image.fromarray(layer, "RGBA")
    base.alpha_composite(rgba)
    return base


def save(img: Image.Image, path: Path) -> None:
    tmp = path.with_name(path.name + ".tmp")
    img.save(tmp, "WEBP", quality=WEBP_QUALITY, alpha_quality=WEBP_ALPHA_QUALITY, method=6)
    os.replace(tmp, path)


def main() -> int:
    if len(sys.argv) < 3 or sys.argv[1] not in ("dehalo", "rim"):
        print(__doc__)
        return 2
    op = sys.argv[1]
    args = sys.argv[2:]
    opts = {"reach": 3, "sat_max": 0.30}
    rim_radius = 2
    while args and args[0] in ("--reach", "--sat", "--enclosed", "--radius"):
        if args[0] == "--radius":
            rim_radius = int(args[1])
            args = args[2:]
            continue
        if args[0] == "--enclosed":
            opts["enclosed"] = True
            args = args[1:]
            continue
        opts["reach" if args[0] == "--reach" else "sat_max"] = float(args[1])
        args = args[2:]
    opts["reach"] = int(opts["reach"])
    for name in args:
        path = Path(name)
        img = Image.open(path)
        if op == "dehalo":
            fixed, dropped = dehalo(img, **opts)
            save(fixed, path)
            print(f"dehalo {path.name}: {dropped} px dropped")
        else:
            save(rim(img, radius=rim_radius), path)
            print(f"rim r{rim_radius} {path.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
