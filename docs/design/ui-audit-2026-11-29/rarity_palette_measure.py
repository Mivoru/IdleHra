"""Rarity palette measurement: CIEDE2000 between tiers and vs semantic colours,
WCAG contrast on the dark panel, and the same under simulated deuteranopia /
protanopia (Machado 2009, severity 1.0)."""
import math, itertools, sys, json

def hex2rgb(h): return [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
def lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def unlin(c): return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055

def lab(rgb):
    r, g, b = map(lin, rgb)
    X = (r * .4124 + g * .3576 + b * .1805) / .95047
    Y = r * .2126 + g * .7152 + b * .0722
    Z = (r * .0193 + g * .1192 + b * .9505) / 1.08883
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    return 116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))

def de2000(l1, l2):
    L1, a1, b1 = l1; L2, a2, b2 = l2
    C1 = math.hypot(a1, b1); C2 = math.hypot(a2, b2); Cb = (C1 + C2) / 2
    G = 0.5 * (1 - math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)))
    a1p, a2p = a1 * (1 + G), a2 * (1 + G)
    C1p, C2p = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h1p = math.degrees(math.atan2(b1, a1p)) % 360; h2p = math.degrees(math.atan2(b2, a2p)) % 360
    dLp = L2 - L1; dCp = C2p - C1p
    dh = h2p - h1p
    if C1p * C2p == 0: dh = 0
    elif dh > 180: dh -= 360
    elif dh < -180: dh += 360
    dHp = 2 * math.sqrt(C1p * C2p) * math.sin(math.radians(dh / 2))
    Lbp = (L1 + L2) / 2; Cbp = (C1p + C2p) / 2
    if C1p * C2p == 0: hbp = h1p + h2p
    elif abs(h1p - h2p) <= 180: hbp = (h1p + h2p) / 2
    elif h1p + h2p < 360: hbp = (h1p + h2p + 360) / 2
    else: hbp = (h1p + h2p - 360) / 2
    T = 1 - .17 * math.cos(math.radians(hbp - 30)) + .24 * math.cos(math.radians(2 * hbp)) + .32 * math.cos(math.radians(3 * hbp + 6)) - .2 * math.cos(math.radians(4 * hbp - 63))
    dth = 30 * math.exp(-((hbp - 275) / 25) ** 2)
    Rc = 2 * math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7))
    Sl = 1 + .015 * (Lbp - 50) ** 2 / math.sqrt(20 + (Lbp - 50) ** 2)
    Sc = 1 + .045 * Cbp; Sh = 1 + .015 * Cbp * T
    Rt = -math.sin(math.radians(2 * dth)) * Rc
    return math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))

MACHADO = {
    'deutan': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
    'protan': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
}
def sim(rgb, kind):
    l = [lin(c) for c in rgb]; m = MACHADO[kind]
    out = [min(1, max(0, sum(m[i][j] * l[j] for j in range(3)))) for i in range(3)]
    return [unlin(c) for c in out]

def lum(rgb):
    r, g, b = map(lin, rgb); return .2126 * r + .7152 * g + .0722 * b
def contrast(a, b):
    la, lb = lum(a), lum(b); return (max(la, lb) + .05) / (min(la, lb) + .05)

NAMES = ['Normal', 'Common', 'Uncommon', 'Rare', 'Ultra Rare', 'Epic', 'Legendary', 'Mythic', 'Relic', 'Ancient', 'Divine', 'Demonic', 'Godly', 'Transcendent']
SEMANTIC = {'danger': 'd1503c', 'gold': 'e8c13a', 'good': '86b556', 'warn': 'd9a134', 'diamond': '8fd3ff',
            'sec-combat': 'e0574a', 'sec-gather': '7cb854', 'sec-hero': 'a77de6', 'sec-make': '5b9de6', 'sec-community': '3fbfa6'}
import os
PANEL = os.environ.get('PANEL','1c1712')

def report(pal, title, semantic=SEMANTIC, panel=PANEL):
    labs = [lab(hex2rgb(h)) for h in pal]
    print(f'\n=== {title}')
    adj = [de2000(labs[i], labs[i + 1]) for i in range(13)]
    allp = min((de2000(labs[i], labs[j]), NAMES[i], NAMES[j]) for i, j in itertools.combinations(range(14), 2))
    print('adjacent dE2000:', ' '.join(f'{NAMES[i][:6]}>{NAMES[i+1][:6]} {adj[i]:.1f}' for i in range(13)))
    print(f'min adjacent {min(adj):.1f}; min any pair {allp[0]:.1f} ({allp[1]} / {allp[2]})')
    for kind in ('deutan', 'protan'):
        sl = [lab(sim(hex2rgb(h), kind)) for h in pal]
        a = [de2000(sl[i], sl[i + 1]) for i in range(13)]
        print(f'{kind}: min adjacent {min(a):.1f} ({NAMES[a.index(min(a))]}>{NAMES[a.index(min(a))+1]}), adjacent < 10: {sum(x < 10 for x in a)}')
    sem = []
    for i, h in enumerate(pal):
        for k, s in semantic.items():
            d = de2000(labs[i], lab(hex2rgb(s)))
            if d < 12: sem.append(f'{NAMES[i]}~{k} {d:.1f}')
    print('collisions with semantic colours (dE2000 < 12):', ', '.join(sem) or 'none')
    cr = [contrast(hex2rgb(h), hex2rgb(panel)) for h in pal]
    print('contrast on panel min %.2f (%s)' % (min(cr), NAMES[cr.index(min(cr))]))

CURRENT = ['9aa0a6', 'b7c0c8', '7bc96f', '4aa3df', '4f7fe0', '7a5cd6', '9b4fd6', 'c44fd6', 'd64f9b', 'e0553f', 'e8863a', 'e8c13a', '6fe8d8', 'ff5edb']
# Proposal: keep the ladder's familiar order (grey > white > green > blue > purple > ... ),
# spread hue AND lightness so neighbours differ in two dimensions, move Ancient off the
# danger red (to a deep crimson-rose would still clash) into antique bronze-copper,
# move Demonic off currency gold into blood-orange-crimson, keep Godly cyan and
# Transcendent as the brightest.
PROPOSAL = ['8b9096', 'e8e3d6', '6fd25a', '3ab0ff', '5f6bff', 'a678ff', 'e45cf0', 'ff6f9c', 'c79b6a', 'f08a3c', 'fff07a', 'c8263a', '5ff0e0', 'ffffff']
if __name__ == '__main__':
    report(CURRENT, 'CURRENT dark ramp')
    pal = sys.argv[1].split(',') if len(sys.argv) > 1 else PROPOSAL
    report(pal, 'PROPOSAL dark ramp')
