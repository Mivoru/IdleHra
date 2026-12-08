"""Moves reviewed Yule art from tools/assets/staging into the game.

Modul: ONE SCRIPT, SO A RE-ROLL IS ONE COMMAND. Each entry names the keyed
staging file the owner approved and where it is served. Avatars are fitted
into a 512x512 square, sitting on its bottom edge (a bust is cut off at the
chest, like Samhain's); pets, the boss and the currency are cropped to their
own outline and scaled to 512 on their longer side, like Samhain's sprites.

  python tools/assets/yule_import.py
"""
import pathlib
from PIL import Image

ST = pathlib.Path('tools/assets/staging')
OUT = pathlib.Path('client/Assets/Images/SpritesWeb/Events/yule')

AVATARS = {
    'holly_king': 'yule_avatar_holly_king_v2_key.png',
    'perchta': 'yule_avatar_perchta_v2_key.png',
    'turon_mask': 'yule_avatar_turon_mask_v1_key.png',
    'mari_lwyd_mummer': 'yule_avatar_mari_lwyd_mummer_v2_key.png',
    'frost_seer': 'yule_avatar_frost_seer_v1_key.png',
    'druid': 'yule_avatar_druid_v2_key.png',
    'snow_maiden': 'yule_avatar_snow_maiden_v2_key.png',
    'fiend': 'yule_avatar_fiend_v1_key.png',
}
# The Christmas Eve present's four (D10): Events/yule/gift/, same square fit.
GIFT_AVATARS = {
    'badnjak_bearer': 'yule_gift_avatar_badnjak_bearer_v1_key.png',
    'star_singer': 'yule_gift_avatar_star_singer_v1_key.png',
    'lucia': 'yule_gift_avatar_lucia_v1_key.png',
    'oak_king': 'yule_gift_avatar_oak_king_v1_key.png',
}
SPRITES = {
    'boss/karachun': 'yule_boss_karachun_v2_key.png',
    'pets/holly_hound': 'yule_pet_holly_hound_v1_key.png',
    'pets/badnjak_sprite': 'yule_pet_badnjak_sprite_v1_key.png',
    'pets/turon_calf': 'yule_pet_turon_calf_v2_key.png',
    'pets/wren_king': 'yule_pet_wren_king_v1_key.png',
    'pets/koleda_goat': 'yule_pet_koleda_goat_v1_key.png',
    'pets/mari_lwyd': 'yule_pet_mari_lwyd_v1_key.png',
    'pets/rimeclaw': 'yule_pet_rimeclaw_v1_key.png',
    'currency/ember': 'yule_currency_ember_v1_key.png',
}


def trimmed(path):
    im = Image.open(path).convert('RGBA')
    box = im.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox()
    return im.crop(box) if box else im


def save(im, dst):
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, 'WEBP', quality=88, method=6)
    print('wrote', dst, im.size)


for folder, table in (('avatars', AVATARS), ('gift', GIFT_AVATARS)):
  for slug, src in table.items():
    if not (ST / src).exists():
        print('missing', src)
        continue
    im = trimmed(ST / src)
    im.thumbnail((512, 512), Image.LANCZOS)
    canvas = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    canvas.paste(im, ((512 - im.width) // 2, 512 - im.height), im)
    save(canvas, OUT / folder / f'{slug}.webp')

for name, src in SPRITES.items():
    if not (ST / src).exists():
        print('missing', src)
        continue
    im = trimmed(ST / src)
    scale = 512 / max(im.size)
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    save(im, OUT / f'{name}.webp')
