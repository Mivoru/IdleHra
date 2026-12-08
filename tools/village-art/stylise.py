"""Turn Blender blockouts into painted village sprites with Gemini, and back.

    python tools/village-art/stylise.py prep  RENDER_DIR NAME
        RENDER_DIR/NAME_<stage>.png (from render_building.py) -> square inputs
        on the green key in tools/assets/staging/village/, for gemini.mjs.
    (then: node tools/assets/gemini.mjs --only village_NAME_1   ... one stage at a time)
    python tools/village-art/stylise.py post  RENDER_DIR NAME OUT_DIR
        tools/assets/staging/village_NAME_<stage>.(png|jpg) -> key removed, scaled
        and placed back onto the render's own frame -> OUT_DIR/NAME_<stage>.png,
        plus OUT_DIR/NAME_review.png (all stages on grass, with the tile grid).

Modul: THE RENDER'S FRAME IS THE TRUTH (2026-12-07). The map draws every
stage of a building at one anchor (render_building.py's NAME.json), so the
stages must not drift when a building levels up. Gemini keeps a reference's
framing only roughly - it shifts and rescales freely (the first Forge came
back 20% larger in its frame). `post` puts the painting back: the painted
building's bounding box is scaled to the blockout's width and its bottom
centre (the front corner of the dirt pad, which sits on the tile grid) is
pinned to the blockout's. A painting that grew sideways (a prop beside the
pad) would shrink the building and one that changed shape would stand too
tall or too flat, so the height against the blockout is reported and more
than 12% off is flagged for a human look rather than silently accepted.
"""
import json
import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
STAGING = os.path.join(REPO, 'tools', 'assets', 'staging')
sys.path.insert(0, os.path.join(REPO, 'tools', 'assets'))
import keyout  # noqa: E402  (the key helpers gemini.mjs already uses)

GREEN = (0, 255, 0)
STAGES = (1, 2, 3, 4)


def square_offset(w, h):
    side = max(w, h)
    return side, (side - w) // 2, (side - h) // 2


def prep(render_dir, name):
    out_dir = os.path.join(STAGING, 'village')
    os.makedirs(out_dir, exist_ok=True)
    for stage in STAGES:
        src = Image.open(os.path.join(render_dir, f'{name}_{stage}.png')).convert('RGBA')
        side, ox, oy = square_offset(*src.size)
        floor = Image.new('RGBA', (side, side), GREEN + (255,))
        floor.alpha_composite(src, (ox, oy))
        dst = os.path.join(out_dir, f'{name}_{stage}_in.png')
        floor.convert('RGB').save(dst)
        print('wrote', os.path.relpath(dst, REPO))


def post(render_dir, name, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    meta = json.load(open(os.path.join(render_dir, f'{name}.json'), encoding='utf-8'))
    results = []
    for stage in STAGES:
        # gemini.mjs keeps whatever format the model answered in (usually JPEG).
        candidates = [os.path.join(STAGING, f'village_{name}_{stage}.{ext}') for ext in ('png', 'jpg', 'webp')]
        painted_path = next((c for c in candidates if os.path.exists(c)), None)
        if not painted_path:
            print('missing', candidates[0])
            continue
        render = Image.open(os.path.join(render_dir, f'{name}_{stage}.png')).convert('RGBA')
        w, h = render.size
        side, ox, oy = square_offset(w, h)

        keyed = os.path.join(out_dir, f'_{name}_{stage}_keyed.png')
        # keyout.keyout returns the painting cropped to what survived the key.
        keyout.keyout(painted_path, keyed, keyout.sampled_key(painted_path))
        painted = Image.open(keyed).convert('RGBA')
        os.remove(keyed)

        # Drop faint specks the key left behind before measuring the box.
        pb = painted.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()
        rb = render.getchannel('A').getbbox()
        if not pb:
            print(f'stage {stage}: nothing left after keying')
            continue
        obj = painted.crop(pb)
        # Modul: REFUSE A BROKEN PAINTING (2026-12-08). Two failures came back
        # from the first batch: a model that painted its own dark backdrop
        # (the key-out keeps it as a black slab behind the building) and one
        # that zoomed in until the building ran off the image (the key-out
        # keeps a cut-off building). Either one silently becomes a sprite, so
        # both are measured and the stage is not written.
        problem = check_painting(painted_path, obj)
        if problem:
            print(f'stage {stage}: REFUSED - {problem}; repaint it (produce.py --force --stages {stage})')
            continue
        scale = (rb[2] - rb[0]) / obj.width
        obj = obj.resize((max(1, round(obj.width * scale)), max(1, round(obj.height * scale))), Image.LANCZOS)
        out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        cx = (rb[0] + rb[2]) / 2
        out.alpha_composite(obj, (round(cx - obj.width / 2), rb[3] - obj.height))
        dst = os.path.join(out_dir, f'{name}_{stage}.png')
        out.save(dst)
        # The painting's height against the blockout's: a building that came back
        # much taller or flatter than its blockout changed shape, not just size.
        ratio = obj.height / (rb[3] - rb[1])
        flag = '' if abs(ratio - 1) <= 0.12 else '   <- LOOK: height differs from the blockout by more than 12%'
        print(f'stage {stage}: scaled x{scale:.3f}, height {ratio:.2f} of the blockout{flag}')
        if obj.height > h:
            print(f'stage {stage}: taller than the frame, top cut off   <- LOOK')
        results.append(out)

    json.dump(meta, open(os.path.join(out_dir, f'{name}.json'), 'w', encoding='utf-8'), indent=2)
    if results:
        review(results, meta, os.path.join(out_dir, f'{name}_review.png'))


def check_painting(painted_path, obj):
    """None if the keyed painting looks like a whole building on the key, else what is wrong."""
    alpha = obj.getchannel('A')
    opaque = [p for p, a in zip(obj.convert('RGB').get_flattened_data(), alpha.get_flattened_data()) if a > 200]
    if not opaque:
        return 'nothing left after the key-out'
    dark = sum(1 for r, g, b in opaque if r + g + b < 110) / len(opaque)
    # Good paintings measured 2-8% under this line (outlines, shadows); both
    # backdrops measured 45%+.
    if dark > 0.2:
        return f'{dark:.0%} of it is near-black (a painted backdrop, not the key)'
    src = Image.open(painted_path).convert('RGB')
    w, h = src.size
    key = keyout.sampled_key(painted_path)
    # Any edge strip that is not the key colour means the painting ran off the image.
    for name, box in (('left', (0, 0, 3, h)), ('right', (w - 3, 0, w, h)), ('top', (0, 0, w, 3)), ('bottom', (0, h - 3, w, h))):
        strip = list(src.crop(box).get_flattened_data())
        off = sum(1 for c in strip if sum(abs(c[i] - key[i]) for i in range(3)) > 120) / len(strip)
        if off > 0.05:
            return f'the painting touches the {name} edge ({off:.0%} of it is not the key)'
    return None


def review(images, meta, dst):
    """Every stage side by side on grass, over the tile grid it must sit on."""
    w, h = images[0].size
    sheet = Image.new('RGBA', (w * len(images), h), (61, 90, 42, 255))
    draw = ImageDraw.Draw(sheet)
    tile = meta['tilePx']
    ax, ay = meta['anchor']['x'], meta['anchor']['y']
    for i, im in enumerate(images):
        # Grid lines of a 5x5 patch centred on the anchor (the footprint's middle).
        cx = i * w + ax
        for k in range(-3, 4):
            for (x0, y0, x1, y1) in (
                (k * tile / 2 - 3 * tile / 2, k * tile / 4 + 3 * tile / 4, k * tile / 2 + 3 * tile / 2, k * tile / 4 - 3 * tile / 4),
                (k * tile / 2 - 3 * tile / 2, -k * tile / 4 - 3 * tile / 4, k * tile / 2 + 3 * tile / 2, -k * tile / 4 + 3 * tile / 4),
            ):
                draw.line((cx + x0, ay + y0, cx + x1, ay + y1), fill=(80, 112, 58, 255), width=1)
        sheet.alpha_composite(im, (i * w, 0))
    sheet.save(dst)
    print('review sheet', dst)


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'prep' and len(sys.argv) == 4:
        prep(sys.argv[2], sys.argv[3])
    elif cmd == 'post' and len(sys.argv) == 5:
        post(sys.argv[2], sys.argv[3], sys.argv[4])
    else:
        print(__doc__)
        sys.exit(2)
