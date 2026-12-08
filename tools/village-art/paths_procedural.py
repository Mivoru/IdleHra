"""Interim path textures for the village map, drawn in code (no image API).

    python tools/village-art/paths_procedural.py

Writes client_web/public/village/env/path_dirt.webp and path_stone.webp.

Modul: STOPGAP (task 139, 2026-12-08). The painted textures come from
env.py (`--only path_dirt,path_stone`, Gemini), which was refused with a
429 "monthly spending cap" the night the soft path edges shipped. The owner
chose these over flat colour until then. Running env.py later overwrites the
same two files; nothing else needs to change.

Every element is drawn TOROIDALLY - a pebble near an edge is drawn again on
the opposite side, and the tone noise is a tiled grid upscaled and cropped -
so each texture repeats with no seam. env.py's half-offset blend is not used
here: on discrete stones it leaves translucent double images.
"""
import math
import os
import random

from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'client_web', 'public', 'village', 'env')
S = 512


def wrap_noise(seed, cells):
    """Smooth value noise that tiles: a 3x3 copy of the grid, upscaled, middle cropped."""
    r = random.Random(seed)
    small = Image.new('L', (cells, cells))
    small.putdata([r.randint(0, 255) for _ in range(cells * cells)])
    big = Image.new('L', (cells * 3, cells * 3))
    for i in range(3):
        for j in range(3):
            big.paste(small, (i * cells, j * cells))
    big = big.resize((S * 3, S * 3), Image.BICUBIC).filter(ImageFilter.GaussianBlur(S / cells / 3))
    return big.crop((S, S, 2 * S, 2 * S))


def toroidal(draw_one, x, y, reach=40):
    """Calls draw_one(X, Y) for every copy of (x, y) that reaches into the tile."""
    for ox in (-S, 0, S):
        for oy in (-S, 0, S):
            X, Y = x + ox, y + oy
            if -reach < X < S + reach and -reach < Y < S + reach:
                draw_one(X, Y)


def tone(seed_a, seed_b, dark, light):
    a, b = wrap_noise(seed_a, 6), wrap_noise(seed_b, 20)
    mix = Image.blend(a, b, 0.4)
    return Image.composite(Image.new('RGB', (S, S), light), Image.new('RGB', (S, S), dark), mix)


def dirt():
    r = random.Random(7)
    im = tone(1, 2, (110, 82, 50), (172, 136, 90))
    d = ImageDraw.Draw(im, 'RGBA')
    for _ in range(700):  # brush dabs, flattened like the ground plane
        x, y = r.random() * S, r.random() * S
        w = r.uniform(8, 26)
        h = w * r.uniform(0.3, 0.55)
        c = r.choice([(92, 66, 40, 45), (188, 152, 106, 40), (138, 104, 66, 45)])
        toroidal(lambda X, Y: d.ellipse((X - w, Y - h, X + w, Y + h), fill=c), x, y)
    for _ in range(90):  # pebbles, lit from the upper left
        x, y = r.random() * S, r.random() * S
        w = r.uniform(2.5, 6.5)
        h = w * r.uniform(0.6, 0.85)
        g = r.randint(118, 166)

        def pebble(X, Y):
            d.ellipse((X - w + 1, Y - h + 2, X + w + 1, Y + h + 2), fill=(58, 42, 26, 100))
            d.ellipse((X - w, Y - h, X + w, Y + h), fill=(g, g - 8, g - 22, 255))
            d.ellipse((X - w * 0.6, Y - h * 0.7, X, Y - h * 0.1), fill=(236, 226, 206, 100))
        toroidal(pebble, x, y)
    for _ in range(110):  # dry grass blades
        x, y = r.random() * S, r.random() * S
        a = r.uniform(0, math.pi)
        length = r.uniform(4, 10)
        toroidal(lambda X, Y: d.line((X, Y, X + math.cos(a) * length, Y + math.sin(a) * length),
                                     fill=(150, 140, 70, 110), width=1), x, y)
    return im.filter(ImageFilter.GaussianBlur(0.6))


def stone():
    r = random.Random(11)
    im = tone(3, 4, (70, 58, 42), (112, 96, 72))  # earth in the joints
    d = ImageDraw.Draw(im, 'RGBA')
    cobbles = []
    for _ in range(6000):
        x, y = r.random() * S, r.random() * S
        rad = r.uniform(13, 22)

        def apart(a, b, c):
            dx = min(abs(x - a), S - abs(x - a))
            dy = min(abs(y - b), S - abs(y - b))
            return dx * dx + dy * dy > (rad + c + 2) ** 2
        if all(apart(*c) for c in cobbles):
            cobbles.append((x, y, rad))
    for x, y, rad in cobbles:
        g = r.randint(112, 162)
        warm = r.randint(0, 16)
        moss = r.random() < 0.22
        sx, sy = rad * r.uniform(0.85, 1.1), rad * r.uniform(0.7, 0.9)

        def cobble(X, Y):
            d.ellipse((X - sx + 2, Y - sy + 3, X + sx + 2, Y + sy + 3), fill=(36, 28, 20, 150))
            d.ellipse((X - sx, Y - sy, X + sx, Y + sy), fill=(g + warm, g + warm // 2, g - 8, 255))
            d.ellipse((X - sx * 0.75, Y - sy * 0.8, X + sx * 0.15, Y - sy * 0.05), fill=(232, 226, 210, 60))
            if moss:
                d.ellipse((X - sx * 0.95, Y + sy * 0.25, X - sx * 0.2, Y + sy * 0.95), fill=(90, 116, 56, 110))
        toroidal(cobble, x, y)
    return im.filter(ImageFilter.GaussianBlur(0.7))


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, make in (('path_dirt', dirt), ('path_stone', stone)):
        make().save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=82, method=6)
        print(f'    {name}.webp')


if __name__ == '__main__':
    main()
