"""The village surroundings: the grass the clearing is painted with, and the
trees, bushes and rocks of the forest ring.

    python tools/village-art/env.py [--only grass,pine] [--force] [--dry]

Paints each piece with Gemini (gemini.mjs, same style references as the
buildings), keys vegetation and rocks out of a MAGENTA background (they are
green themselves, so the buildings' green key would eat them), trims and
scales each to its map size and writes client_web/public/village/env/NAME.webp.
The grass is a texture, not a sprite: it is made seamless here by blending it
with a half-offset copy of itself, so the map can repeat it with no seam.

client_web/src/lib/village/envArt.ts lists what the map loads; anything not
yet painted is drawn as a plain silhouette, so this can run piece by piece.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
STAGING = os.path.join(REPO, 'tools', 'assets', 'staging')
GEMINI_JSON = os.path.join(REPO, 'tools', 'assets', 'gemini.json')
OUT = os.path.join(REPO, 'client_web', 'public', 'village', 'env')
sys.path.insert(0, os.path.join(REPO, 'tools', 'assets'))
import keyout  # noqa: E402

STYLE_REF = 'client/Assets/Images/SpritesWeb/Backgrounds/banner_village.webp'
SET_REF = 'client_web/public/village/forge_3.webp'
MODEL = 'gemini-3-pro-image'
SHARED = ('Painted to sit beside the buildings of image 2 in an isometric village-builder game: the same hand-painted technique, '
          'outline weight, warm light from the upper left and level of detail; seen from the same high three-quarter isometric angle. '
          'Exactly one object, whole, centred, standing on the ground with a small soft contact shadow, a clear empty margin on every side. '
          'Background: one perfectly flat solid pure magenta (#FF00FF) colour filling the whole image, no gradient, no floor, no other objects. '
          'No text.')

# name: (prompt, target height in px on the map at zoom 1)
PIECES = {
    'pine': ('A tall dark-green spruce tree of the Slavic forest, a straight brown trunk, layered drooping branches, a pointed top.', 330),
    'pine_b': ('A younger, bushier fir tree, dense dark-green needles, slightly asymmetric, a short trunk visible at the base.', 270),
    'birch': ('A slender white birch tree with black bark markings and a light airy crown of yellow-green leaves.', 290),
    'oak': ('A broad old oak tree with a thick gnarled trunk and a rounded, full crown of deep green leaves.', 300),
    'bush': ('A low rounded green shrub with a few small red berries.', 80),
    'rock': ('A mossy grey boulder, rounded, with a few tufts of grass at its foot.', 70),
    'rock_b': ('A cluster of two or three smaller grey stones with moss.', 52),
    # The figure at a running upgrade (task 139 point 3): the map sways it and
    # swings nothing else, so the hammer is painted raised mid-blow.
    'builder': ('A small Slavic village carpenter seen from the side three-quarter view, facing left: a linen shirt with a red embroidered collar, a leather apron, '
                'bast shoes, a short beard and a felt cap, both hands raising a wooden mallet over his shoulder mid-swing; a cheerful working figure.', 140),
    'stump': ('An old tree stump with roots, an axe-cut top showing rings, a little moss.', 50),
}

GRASS_PROMPT = ('A seamless, tileable top-down texture of a meadow ground for a painted fantasy village game: short green grass '
                'with subtle variation in tone, a few tiny wildflowers and small pebbles, soft hand-painted brushwork in the palette of the '
                'reference image, evenly lit, no strong shadows, no paths, no objects, no perspective - viewed straight from above, '
                'filling the whole image edge to edge.')

# Modul: PATH TEXTURES (task 139). Seamless top-down fills for the player's
# path tiles, tiled across the path's shape by VillageMap like the grass;
# the soft edge into the grass is drawn there, not baked here.
PATHS = {
    'path_dirt': ('A seamless, tileable top-down texture of a trodden earth footpath for a painted fantasy village game: packed warm '
                  'brown dirt with faint cart ruts, a few small pebbles and dry grass blades, soft hand-painted brushwork in the palette '
                  'of the reference image, evenly lit, no strong shadows, no borders, no grass edges, no objects, no perspective - viewed '
                  'straight from above, filling the whole image edge to edge.'),
    'path_stone': ('A seamless, tileable top-down texture of an old cobblestone village lane for a painted fantasy game: rounded grey '
                   'and warm-grey cobbles of uneven size, earth and a little moss in the joints, soft hand-painted brushwork in the '
                   'palette of the reference image, evenly lit, no strong shadows, no borders, no objects, no perspective - viewed '
                   'straight from above, filling the whole image edge to edge.'),
}


def painting(asset_id):
    for ext in ('png', 'jpg', 'webp'):
        p = os.path.join(STAGING, f'{asset_id}.{ext}')
        if os.path.exists(p):
            return p
    return None


def entry(asset_id, prompt, refs, key):
    m = json.load(open(GEMINI_JSON, encoding='utf-8'))
    m['assets'] = [a for a in m['assets'] if a['id'] != asset_id]
    a = {'id': asset_id, 'model': MODEL, 'references': refs, 'aspectRatio': '1:1', 'prompt': prompt, 'noStyle': True}
    if key:
        a['key'] = key
    m['assets'].append(a)
    with open(GEMINI_JSON, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(m, f, indent=2, ensure_ascii=False)
        f.write('\n')


def paint(asset_id, prompt, refs, key, force, dry):
    old = painting(asset_id)
    if old and not force:
        return True
    if old:
        root, ext = os.path.splitext(old)
        shutil.move(old, f'{root}_prev{ext}')
    entry(asset_id, prompt, refs, key)
    run = subprocess.run(['node', 'tools/assets/gemini.mjs', '--only', asset_id] + (['--dry'] if dry else []),
                         cwd=REPO, capture_output=True, text=True)
    print('   ', (run.stdout.strip().splitlines() or [''])[0][:150])
    if run.returncode != 0:
        print('    FAILED:', run.stderr.strip()[:300])
        return False
    return True


def seamless(im):
    """Blend with a half-offset copy: the copy's seams sit where the original shows, and the other way round."""
    w, h = im.size
    shifted = ImageChops.offset(im, w // 2, h // 2)
    mask = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse((w * 0.12, h * 0.12, w * 0.88, h * 0.88), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(w * 0.12))
    return Image.composite(im, shifted, mask)


def finish_texture(name='grass'):
    src = painting(f'village_env_{name}')
    if not src:
        return
    im = Image.open(src).convert('RGB').resize((512, 512), Image.LANCZOS)
    im = seamless(im)
    os.makedirs(OUT, exist_ok=True)
    im.save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=82, method=6)
    print(f'    {name}.webp')


def finish_piece(name, target_h):
    src = painting(f'village_env_{name}')
    if not src:
        return
    tmp = os.path.join(OUT, f'_{name}.png')
    os.makedirs(OUT, exist_ok=True)
    keyout.keyout(src, tmp, keyout.sampled_key(src))
    im = Image.open(tmp).convert('RGBA')
    os.remove(tmp)
    bb = im.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()
    if not bb:
        print(f'    {name}: nothing left after the key-out - not written')
        return
    im = im.crop(bb)
    corner_alpha = [im.getpixel(p)[3] for p in ((0, 0), (im.width - 1, 0))]
    if max(corner_alpha) > 200 and im.width > 0.95 * Image.open(src).width:
        print(f'    {name}: the background did not key out - not written')
        return
    scale = target_h / im.height
    im = im.resize((max(1, round(im.width * scale)), target_h), Image.LANCZOS)
    im.save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=86, method=6)
    print(f'    {name}.webp {im.width}x{im.height}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    names = ['grass', *PATHS, *PIECES]
    chosen = [n for n in names if not a.only or n in a.only.split(',')]
    for n in chosen:
        print(n)
        if n == 'grass':
            ok = paint('village_env_grass', GRASS_PROMPT, [STYLE_REF], None, a.force, a.dry)
            if ok and not a.dry:
                finish_texture()
        elif n in PATHS:
            ok = paint(f'village_env_{n}', PATHS[n], [STYLE_REF], None, a.force, a.dry)
            if ok and not a.dry:
                finish_texture(n)
        else:
            prompt, target = PIECES[n]
            ok = paint(f'village_env_{n}', f'Image 1 is the art-style reference; image 2 is a finished building from the same sprite set. {prompt} {SHARED}',
                       [STYLE_REF, SET_REF], 'pure magenta (#FF00FF)', a.force, a.dry)
            if ok and not a.dry:
                finish_piece(n, target)


if __name__ == '__main__':
    main()
