"""Every building, every stage, on one sheet, from the files the client loads.

    python tools/village-art/contact_sheet.py [out.png]

Reads client_web/src/lib/village/art.json and public/village/*.webp - the
shipped assets, not the intermediates - so the sheet shows exactly what the
map draws. Each cell is drawn at one shared scale on grass with its
footprint's diamond, so sizes compare across buildings.
"""
import json
import os
import sys

from PIL import Image, ImageDraw

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
ART = json.load(open(os.path.join(REPO, 'client_web', 'src', 'lib', 'village', 'art.json'), encoding='utf-8'))
LABELS = {b['id']: b['label'] for b in json.load(open(os.path.join(os.path.dirname(__file__), 'buildings.json'), encoding='utf-8'))['buildings']}
SCALE = 0.5
CELL_W, CELL_H = int(576 * SCALE) + 20, int(704 * SCALE) + 20


def main(out):
    rows = list(ART.items())
    sheet = Image.new('RGBA', (CELL_W * 4 + 180, CELL_H * len(rows)), (52, 76, 36, 255))
    d = ImageDraw.Draw(sheet)
    for r, (bid, art) in enumerate(rows):
        d.text((10, r * CELL_H + CELL_H // 2), f"{LABELS.get(int(bid), art['name'])}", fill=(255, 245, 210, 255))
        for s in range(4):
            im = Image.open(os.path.join(REPO, 'client_web', 'public', 'village', f"{art['name']}_{s + 1}.webp")).convert('RGBA')
            im = im.resize((int(im.width * SCALE), int(im.height * SCALE)), Image.LANCZOS)
            ox = 180 + s * CELL_W + (CELL_W - im.width) // 2
            oy = r * CELL_H + CELL_H - im.height - 10
            sheet.alpha_composite(im, (ox, oy))
            d.text((180 + s * CELL_W + 6, r * CELL_H + 6), f'stage {s + 1}', fill=(230, 230, 230, 255))
    sheet.save(out)
    print('wrote', out)


main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, 'docs', 'design', 'screenshots', 'village', 'buildings-contact-sheet.png'))
