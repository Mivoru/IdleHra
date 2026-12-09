"""The village decorations the shop sells (VillageDecorations.Catalog).

    python tools/village-art/decor.py [--only well,cart] [--force] [--dry]

The same recipe as env.py: Gemini paints each piece on a magenta key with the
village banner and a finished building as references, the key comes out, the
piece is trimmed and sized for the map (a tile is 128 px wide), and written to
client_web/public/village/decor/NAME.webp. Pieces the surroundings already
painted (birch, spruce, bush, stone) are reused from village/env rather than
paid for twice. Path tiles have no picture: the map draws them as ground.

Then client_web/src/lib/village/decorArt.json is rewritten with every piece
that exists - its size and the point that stands on the footprint's centre -
and the map draws the rest as placeholder shapes until they land.

Owner, 2026-12-08: art through this pipeline, at most $5 for the set.
"""
import argparse
import json
import os
import sys
import time

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(REPO, 'client_web', 'public', 'village', 'decor')
ENV_OUT = os.path.join(REPO, 'client_web', 'public', 'village', 'env')
MANIFEST = os.path.join(REPO, 'client_web', 'src', 'lib', 'village', 'decorArt.json')
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(REPO, 'tools', 'assets'))
import env  # noqa: E402
import keyout  # noqa: E402

# kind: (prompt, 'h' to size by height or 'w' by width, target px, anchor fraction from the top)
# Upright pieces stand on their base (anchor near the bottom); flat ground
# pieces are centred on the footprint (anchor near the middle).
# Event collections (package 4): image 3 is the event's own art, so a
# collection reads as one set and as that event's, without leaving the
# village's painted style (images 1 and 2 still lead).
EVENT_REF = {
    'samhain': 'client/Assets/Images/SpritesWeb/Events/samhain/currency/pumpkin.webp',
    'yule': 'client/Assets/Images/SpritesWeb/Events/yule/currency/ember.webp',
}
EVENT_OF = {
    'harvest_lantern': 'samhain',
    'straw_guardian': 'samhain',
    'harvest_bonfire': 'samhain',
    'snow_lantern': 'yule',
    'winter_feast_table': 'yule',
    'decorated_spruce': 'yule',
    # spring and kupala have no event art yet; the village references lead.
}

PIECES = {
    'harvest_lantern': ('A small Samhain lantern carved from a big turnip-like root vegetable, a grinning face cut into it glowing warm orange from a candle inside, standing on a flat stone.', 'h', 66, 0.88),
    'straw_guardian': ('A tall straw harvest guardian figure: a scarecrow-like effigy bound from wheat sheaves on a wooden pole, arms of straw, a carved pumpkin head, a ragged dark cloak and a sickle at its belt, on a little mound of autumn earth with fallen leaves; folk-ritual, slightly eerie but friendly.', 'h', 190, 0.9),
    'harvest_bonfire': ('A ring of stones around a crackling autumn harvest bonfire, flames rising from crossed logs, two small carved pumpkin lanterns and a sheaf of wheat beside it, a few fallen orange leaves; a festive gathering fire.', 'w', 220, 0.86),
    'snow_lantern': ('A small Slavic winter lantern: a wrought-iron lantern with a warm glowing candle, standing on a little carved wooden post, a cap of fresh snow on its roof and a sprig of holly with red berries tied to it.', 'h', 80, 0.88),
    'winter_feast_table': ('A long rustic wooden feast table for a Yule midwinter celebration, laid with round loaves, a roast, honey cakes and clay mugs, two candles and pine sprigs on it, two log benches beside it, a dusting of snow on the edges.', 'w', 220, 0.8),
    'decorated_spruce': ('A tall village spruce decorated for Yule: straw stars, red apples, small wooden ornaments and red ribbons hung on its branches, a straw-star topper, snow on the boughs, a little ring of snow and a few wrapped bundles at its foot.', 'h', 230, 0.92),
    'egg_basket': ('A woven wicker basket full of hand-painted spring eggs in folk patterns (red, yellow, blue), a few spring flowers and green sprigs tucked in, standing on fresh grass.', 'w', 90, 0.84),
    'flower_arch': ('A rustic wooden arch woven over with spring flowers and green birch twigs, ribbons hanging from it, standing on a little patch of grass with daisies.', 'h', 190, 0.9),
    'willow_garland': ('A Slavic spring celebration piece: a tall pole with a woven willow-and-birch garland wreath, colourful ribbons and painted eggs hanging from it, on a little grassy mound with spring flowers.', 'h', 190, 0.9),
    'wreath_stand': ('A small wooden stand holding a woven midsummer Kupala flower wreath of field flowers and herbs, a short candle in its middle, on a patch of summer grass.', 'h', 100, 0.86),
    'ribbon_maypole': ('A tall birch maypole with a green crown of leaves and flowers at its top and long colourful ribbons streaming down, on a little round of trodden summer grass.', 'h', 240, 0.92),
    'kupala_bonfire': ('A midsummer Kupala night bonfire: a ring of stones around a tall crackling fire of crossed logs, floating flower wreaths and a few candles on the grass beside it, fern fronds; a magical festive gathering fire.', 'w', 220, 0.86),
    'wattle_fence': ('A short straight section of a woven wattle fence of willow rods between three stakes, running diagonally.', 'w', 122, 0.82),
    'bench': ('A simple rustic wooden bench of split logs on two stumps.', 'w', 100, 0.84),
    'hay_bales': ('Two round golden hay bales, one leaning on the other, a little loose straw at their foot.', 'w', 112, 0.84),
    'log_pile': ('A neat stack of cut firewood logs, round ends facing the viewer, on two rails.', 'w', 116, 0.84),
    'cottage': ('A small Slavic peasant cottage of logs with a steep thatched roof, a little door and one shuttered window, a chimney.', 'w', 236, 0.86),
    'well': ('A village well: a round stone wall, a wooden roof on two posts, a windlass with a rope and bucket.', 'h', 150, 0.9),
    'vegetable_patch': ('A square vegetable garden bed seen from the high isometric angle: rows of cabbages, carrots and onions in dark soil, a low wattle edge.', 'w', 244, 0.55),
    'carved_idol': ('A carved wooden pagan idol of a Slavic god: a tall post with a stern bearded face and a round cap, on a small mound.', 'h', 170, 0.92),
    'beehives': ('Two old straw skep beehives on a low wooden stand, a few bees.', 'w', 112, 0.84),
    'cart': ('A wooden peasant hay cart with two big spoked wheels, shafts resting on the ground, a little hay inside.', 'w', 124, 0.82),
    'pond': ('A small village pond seen from the high isometric angle: clear blue water, reeds and lily pads, a muddy grassy bank all round.', 'w', 246, 0.55),
    'footbridge': ('A short wooden plank footbridge with a simple rail on one side, running diagonally.', 'w', 124, 0.62),
    'palisade': ('A section of a palisade wall of sharpened upright logs lashed together, running diagonally.', 'h', 150, 0.88),
    'wayside_shrine': ('A wooden wayside shrine: a carved post with a small gabled roof sheltering a painted icon niche, a few flowers at its foot.', 'h', 170, 0.92),
    'market_stall': ('A small market stall with a striped red-and-cream cloth awning on wooden poles and a counter of baskets with apples and bread.', 'w', 126, 0.86),
    'stone_wall': ('A low dry-stone wall section of rough grey fieldstones with moss, running diagonally.', 'w', 124, 0.8),
    'watchtower': ('A tall wooden watchtower of logs on four legs with a ladder, a railed lookout platform and a pointed shingle roof.', 'h', 380, 0.93),
    'founder_statue': ('A weathered stone statue of the village founder, a bearded man in a cloak holding a staff, on a square plinth.', 'h', 220, 0.92),
    'fountain': ('A round carved stone fountain basin with a central pillar, water spilling into the basin.', 'w', 228, 0.72),
    'flower_bed': ('A small round flower bed seen from the high isometric angle: red poppies, blue cornflowers and white daisies in a ring of stones.', 'w', 118, 0.58),
}

# Already painted for the forest ring: kind -> (env file, 'h' or 'w', target px, anchor).
REUSED = {
    'birch': ('birch', 'h', 200, 0.94),
    'spruce': ('pine_b', 'h', 210, 0.94),
    'bush': ('bush', 'w', 84, 0.85),
    'stone': ('rock', 'w', 70, 0.8),
}


def size_to(im, mode, target):
    if mode == 'h':
        scale = target / im.height
    else:
        scale = target / im.width
    return im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)


def finish(name, mode, target):
    src = env.painting(f'village_decor_{name}')
    if not src:
        return False
    os.makedirs(OUT, exist_ok=True)
    tmp = os.path.join(OUT, f'_{name}.png')
    keyout.keyout(src, tmp, keyout.sampled_key(src))
    im = Image.open(tmp).convert('RGBA')
    os.remove(tmp)
    bb = im.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()
    if not bb:
        print(f'    {name}: nothing left after the key-out - not written')
        return False
    im = im.crop(bb)
    corner_alpha = [im.getpixel(p)[3] for p in ((0, 0), (im.width - 1, 0))]
    if max(corner_alpha) > 200 and im.width > 0.95 * Image.open(src).width:
        print(f'    {name}: the background did not key out - not written')
        return False
    im = size_to(im, mode, target)
    im.save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=86, method=6)
    print(f'    {name}.webp {im.width}x{im.height}')
    return True


def reuse(name, source, mode, target):
    src = os.path.join(ENV_OUT, f'{source}.webp')
    if not os.path.exists(src):
        print(f'    {name}: village/env/{source}.webp is missing - not written')
        return
    os.makedirs(OUT, exist_ok=True)
    im = size_to(Image.open(src).convert('RGBA'), mode, target)
    im.save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=86, method=6)
    print(f'    {name}.webp {im.width}x{im.height} (from env/{source})')


def write_manifest():
    """Every piece whose file exists: frame size and the ground point under the footprint's centre."""
    anchors = {k: v[3] for k, v in PIECES.items()} | {k: v[3] for k, v in REUSED.items()}
    out = {}
    for name in sorted(anchors):
        path = os.path.join(OUT, f'{name}.webp')
        if not os.path.exists(path):
            continue
        w, h = Image.open(path).size
        out[name] = {'width': w, 'height': h, 'anchorX': round(w / 2), 'anchorY': round(h * anchors[name])}
    with open(MANIFEST, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(out, f, indent=2)
        f.write('\n')
    print(f'decorArt.json: {len(out)} pieces')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()
    wanted = set(a.only.split(',')) if a.only else None
    for name, (source, mode, target, _) in REUSED.items():
        if wanted is None or name in wanted:
            print(name)
            if not a.dry:
                reuse(name, source, mode, target)
    for name, (prompt, mode, target, _) in PIECES.items():
        if wanted is not None and name not in wanted:
            continue
        print(name)
        if not a.dry and env.painting(f'village_decor_{name}') is None:
            # The image model rate-limits a burst (429 after six on 2026-12-08); a refused call costs nothing.
            time.sleep(25)
        event = EVENT_OF.get(name)
        lead = 'Image 1 is the art-style reference; image 2 is a finished building from the same sprite set.'
        refs = [env.STYLE_REF, env.SET_REF]
        if event:
            lead += (' Image 3 is art from a seasonal event of the game; borrow only its festive motifs and palette accents,'
                     ' keep the painting technique of images 1 and 2.')
            refs.append(EVENT_REF[event])
        ok = env.paint(f'village_decor_{name}', f'{lead} {prompt} {env.SHARED}', refs, 'pure magenta (#FF00FF)', a.force, a.dry)
        if ok and not a.dry:
            finish(name, mode, target)
    if not a.dry:
        write_manifest()


if __name__ == '__main__':
    main()
