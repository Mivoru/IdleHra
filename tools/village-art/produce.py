"""The whole village art run, one command per building set.

    python tools/village-art/produce.py RENDER_DIR [--only forge,inn] [--stages 1,2] [--force] [--dry]

For every building in buildings.json (or --only), stage by stage:
  1. prep   - the Blender render (render_building.py output in RENDER_DIR) on
              the green key, square, for Gemini;
  2. paint  - writes the stage's entry into tools/assets/gemini.json and runs
              gemini.mjs for it, UNLESS a painting already sits in staging
              (paintings cost money: --force repaints, keeping the old one as
              *_prev);
  3. post   - keys the painting out and pins it back onto the render's frame
              (stylise.py), then exports client_web/public/village/NAME_S.webp;
then rewrites client_web/src/lib/village/art.json for every building whose
four stages all exist, and a review sheet per building in RENDER_DIR/painted.

Stages run in order because stage N is painted WITH stage N-1's painting as a
reference - that is what makes four pictures read as one building growing.

Modul: ONE STYLE ANCHOR FOR THE SET (2026-12-08). Every building other than
the Forge is also given a finished Forge stage as "the same village set":
the banner alone fixes the palette but not the brushwork, outline weight and
detail density, and without a shared finished sprite the first test batch
drifted between buildings. The Forge was approved as the reference building.

A failed or empty painting never reaches the client: post refuses a stage
whose key-out left nothing, and art.json only lists complete buildings.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
STAGING = os.path.join(REPO, 'tools', 'assets', 'staging')
GEMINI_JSON = os.path.join(REPO, 'tools', 'assets', 'gemini.json')
PUBLIC = os.path.join(REPO, 'client_web', 'public', 'village')
ART_JSON = os.path.join(REPO, 'client_web', 'src', 'lib', 'village', 'art.json')
sys.path.insert(0, HERE)
import stylise  # noqa: E402

STYLE_REF = 'client/Assets/Images/SpritesWeb/Backgrounds/banner_village.webp'
SET_REF = 'client_web/public/village/forge_3.webp'
MODEL = 'gemini-3-pro-image'
# Highest level the four looks spread over. The Shrine has no practical cap
# (250); its looks spread over the first 20 levels, which is already weeks of
# the strongest account's gold.
VISUAL_MAX = {11: 20}


def painting_of(name, stage):
    for ext in ('png', 'jpg', 'webp'):
        path = os.path.join(STAGING, f'village_{name}_{stage}.{ext}')
        if os.path.exists(path):
            return path
    return None


def prompt_for(b, stage, use_prev=True):
    refs = [STYLE_REF, f'tools/assets/staging/village/{b["name"]}_{stage}_in.png']
    lines = [
        'The first image is the art-style reference: a painted Slavic fantasy village.',
        f'The second image is a rough 3D blockout of ONE building seen from an isometric game camera: {b["stages"][stage - 1]}. '
        f'The building is {b["job"]}.',
    ]
    n = 3
    if b['name'] != 'forge':
        refs.append(SET_REF)
        lines.append(f'Image {n} is a finished building from the SAME village sprite set: match its painting technique, '
                     'outline weight, palette, warm lighting from the upper left, ground pad treatment and level of detail exactly, '
                     'so the two buildings could stand side by side. Do not copy its shape.')
        n += 1
    if stage > 1 and use_prev:
        prev = painting_of(b['name'], stage - 1)
        if prev:
            refs.append(os.path.relpath(prev, REPO).replace('\\', '/'))
            lines.append(f'Image {n} is the SAME building one stage earlier, already painted: keep its materials, colours and '
                         'brushwork, so the stages read as one building that grew. This stage must look clearly more developed '
                         'at a glance, following the blockout.')
    lines += [
        'Repaint the blockout as a finished hand-painted building sprite for an isometric village-builder game, in the painting style, '
        'palette and warm light of the style reference. Slavic folk architecture: horizontal round logs with notched corners, '
        'thatch or wooden shingles, fieldstone, carved wooden ornaments - never German half-timbering with white plaster.',
        'Keep the camera angle, silhouette, proportions, position and size in the frame EXACTLY as in the blockout: the same '
        'diamond-shaped ground pad, the same roof lines, chimneys, posts and props in the same places. Every part stays inside '
        "the blockout's outline; small details may cross it by a few pixels.",
        'Add the detail the blockout lacks: hand-hewn logs, thatch or shingle texture, stone masonry, carved ornaments, soft painted shading.',
        'The whole building and its pad fit inside the image with a clear empty margin of the flat green background on every side; '
        'nothing touches or is cut by the edge of the image, and the background stays the flat green key everywhere, never black or dark. '
        'The ground under the building is a trodden dirt pad exactly the shape and size of the diamond in the blockout. '
        'No text or letters anywhere, no people, no animals, no smoke, no sky, nothing outside the pad.',
    ]
    return refs, ' '.join(lines)


def write_entry(b, stage, use_prev=True):
    manifest = json.load(open(GEMINI_JSON, encoding='utf-8'))
    refs, prompt = prompt_for(b, stage, use_prev)
    asset_id = f'village_{b["name"]}_{stage}'
    manifest['assets'] = [a for a in manifest['assets'] if a['id'] != asset_id]
    manifest['assets'].append({
        'id': asset_id, 'model': MODEL, 'key': 'pure green (#00FF00)',
        'references': refs, 'aspectRatio': '1:1', 'prompt': prompt,
    })
    with open(GEMINI_JSON, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
        f.write('\n')
    return asset_id


def paint(b, stage, force, dry, use_prev=True):
    existing = painting_of(b['name'], stage)
    if existing and not force:
        return True
    if existing:
        root, ext = os.path.splitext(existing)
        shutil.move(existing, f'{root}_prev{ext}')
    asset_id = write_entry(b, stage, use_prev)
    cmd = ['node', os.path.join(REPO, 'tools', 'assets', 'gemini.mjs'), '--only', asset_id] + (['--dry'] if dry else [])
    run = subprocess.run(cmd, cwd=REPO, capture_output=True, text=True)
    print('   ', (run.stdout.strip().splitlines() or [''])[0][:160])
    if run.returncode != 0:
        print('    FAILED:', run.stderr.strip()[:300])
        return False
    return dry or painting_of(b['name'], stage) is not None


def export(name, stage, painted_dir):
    src = os.path.join(painted_dir, f'{name}_{stage}.png')
    if not os.path.exists(src):
        return None
    im = Image.open(src)
    if im.getchannel('A').getbbox() is None:
        print(f'    {name} {stage}: empty after keying - not exported')
        return None
    os.makedirs(PUBLIC, exist_ok=True)
    dst = os.path.join(PUBLIC, f'{name}_{stage}.webp')
    im.save(dst, 'WEBP', quality=86, method=6)
    top = im.getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()[1]
    return top


def write_art_json(buildings, render_dir):
    art = {}
    for b in buildings:
        files = [os.path.join(PUBLIC, f'{b["name"]}_{s}.webp') for s in (1, 2, 3, 4)]
        meta_path = os.path.join(render_dir, f'{b["name"]}.json')
        if not all(os.path.exists(f) for f in files) or not os.path.exists(meta_path):
            continue
        meta = json.load(open(meta_path, encoding='utf-8'))
        tops = [Image.open(f).getchannel('A').point(lambda a: 255 if a > 40 else 0).getbbox()[1] for f in files]
        entry = {
            'name': b['name'], 'width': meta['width'], 'height': meta['height'],
            'anchorX': meta['anchor']['x'], 'anchorY': meta['anchor']['y'], 'tops': tops,
        }
        if b['id'] in VISUAL_MAX:
            entry['visualMax'] = VISUAL_MAX[b['id']]
        art[str(b['id'])] = entry
    with open(ART_JSON, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(art, f, indent=2)
        f.write('\n')
    print('art.json lists', ', '.join(v['name'] for v in art.values()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('render_dir')
    ap.add_argument('--only')
    ap.add_argument('--stages', default='1,2,3,4')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--dry', action='store_true')
    # Modul: a stage that came back as a COPY of its predecessor (the
    # Workshop's stage 2 repeated stage 1 nearly pixel for pixel) is repainted
    # without the previous stage as a reference; the shared Forge still holds
    # the style.
    ap.add_argument('--no-prev', action='store_true')
    args = ap.parse_args()

    allb = json.load(open(os.path.join(HERE, 'buildings.json'), encoding='utf-8'))['buildings']
    chosen = [b for b in allb if not args.only or b['name'] in args.only.split(',')]
    stages = [int(s) for s in args.stages.split(',')]
    painted_dir = os.path.join(args.render_dir, 'painted')

    for b in chosen:
        print(b['name'])
        stylise.prep(args.render_dir, b['name'])
        for stage in stages:
            if not paint(b, stage, args.force, args.dry, not args.no_prev):
                print(f'    stop {b["name"]} at stage {stage}: later stages need this one as their reference')
                break
        if args.dry:
            continue
        stylise.post(args.render_dir, b['name'], painted_dir)
        for stage in (1, 2, 3, 4):
            export(b['name'], stage, painted_dir)
    if not args.dry:
        write_art_json(allb, args.render_dir)


if __name__ == '__main__':
    main()
