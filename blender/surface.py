"""Painted skins and leaves: what each crop's surface looks like from a hand's width away.

A skin wraps a `plantkit.Body` once, so stripes, netting, scars and warts sit where they do on the real thing. Noise is
sampled in three dimensions, which keeps it from pinching at the poles. A leaf covers one blade from stalk to tip.

Each painter returns colours as a screen shows them (0..1) and a height map. Skins measure height in body radii, so the
relief has the same slope whatever size the picture is. Crops that change colour as they ripen are painted in greys
near white and take their colour from the mesh.
"""
import math
import types

import numpy as np

SKIN = (1024, 512)
LEAF = 512


def ink(code):
    return np.array([int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def lay(under, over, mask):
    """Paint `over` onto `under` where the mask is 1."""
    mask = np.clip(mask, 0, 1)[..., None]
    return under * (1 - mask) + over * mask


def step(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def noise(x, y, z, seed):
    """Smooth random values, 0..1."""
    table = np.random.default_rng(seed).random((32, 32, 32))
    out = 0.0
    cells = [np.floor(a).astype(int) for a in (x, y, z)]
    parts = [a - c for a, c in zip((x, y, z), cells)]
    parts = [f * f * (3 - 2 * f) for f in parts]
    for i in (0, 1):
        for j in (0, 1):
            for k in (0, 1):
                share = (parts[0] if i else 1 - parts[0]) * (parts[1] if j else 1 - parts[1]) * (parts[2] if k else 1 - parts[2])
                out = out + share * table[(cells[0] + i) % 32, (cells[1] + j) % 32, (cells[2] + k) % 32]
    return out


def fbm(x, y, z, seed, octaves=4):
    total = sum(noise(x * 2 ** o + 7.3 * o, y * 2 ** o, z * 2 ** o, seed + o) / 2 ** o for o in range(octaves))
    return total / sum(1 / 2 ** o for o in range(octaves))


def cells(x, y, z, seed):
    """Distance to the nearest scattered point, to the second nearest, and a random number for the nearest."""
    spots = np.random.default_rng(seed).random((16, 16, 16, 4))
    base = [np.floor(a).astype(int) for a in (x, y, z)]
    first, second, own = np.full(x.shape, 9.0), np.full(x.shape, 9.0), np.zeros(x.shape)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for k in (-1, 0, 1):
                p = spots[(base[0] + i) % 16, (base[1] + j) % 16, (base[2] + k) % 16]
                d = np.sqrt((base[0] + i + p[..., 0] - x) ** 2 + (base[1] + j + p[..., 1] - y) ** 2 + (base[2] + k + p[..., 2] - z) ** 2)
                nearer = d < first
                second = np.where(nearer, first, np.minimum(second, d))
                own = np.where(nearer, p[..., 3], own)
                first = np.where(nearer, d, first)
    return first, second, own


def globe(squash):
    """Where every pixel of a skin sits on the body, in body radii."""
    w, h = SKIN
    v, u = np.mgrid[0:h, 0:w]
    theta, polar = (u + 0.5) / w * 2 * math.pi, math.pi * (1 - (v + 0.5) / h)
    ring, up = np.sin(polar), np.cos(polar)
    return types.SimpleNamespace(t=theta, up=up, ring=ring, x=ring * np.cos(theta), y=ring * np.sin(theta), z=up * squash,
                                 grain=lambda f, s, o=3: fbm(ring * np.cos(theta) * f, ring * np.sin(theta) * f, up * squash * f, s, o))


# --- skins ------------------------------------------------------------------

def cucumber(squash=3.6):
    g = globe(squash)
    color = lay(ink("#2c6a2c"), ink("#4f9139"), step(0.35, 0.68, g.grain(2.2, 1)))
    lines = np.abs(np.sin(5 * g.t + 0.5 * (g.grain(0.9, 5) - 0.5)))
    streak = np.exp(-((1 - lines) / 0.035) ** 2) * step(1.4, -2.2, g.z + 1.6 * (g.grain(1.1, 7) - 0.5))
    color = lay(color, ink("#b6cf78"), 0.80 * streak)
    color = lay(color, ink("#c9d98a"), 0.85 * step(-2.5, -3.6, g.z + 0.5 * (g.grain(3, 9) - 0.5)))
    color = lay(color, ink("#1f5325"), 0.6 * step(2.6, 3.5, g.z))
    near, _, own = cells(g.x * 2.3, g.y * 2.3, g.z * 2.0, 11)
    wart = np.exp(-((near / 0.20) ** 2)) * (own > 0.25)
    color = lay(color, ink("#8fb457"), 0.55 * wart)
    color = lay(color, ink("#f2efcf"), 0.95 * np.exp(-((near / 0.055) ** 2)) * (own > 0.25))
    color = color * (0.93 + 0.14 * g.grain(12, 13))[..., None]
    return color, 0.130 * wart + 0.022 * np.cos(10 * g.t) + 0.010 * g.grain(9, 15)


def zucchini(squash=4.2):
    g = globe(squash)
    color = lay(ink("#2b6430"), ink("#4a8a3c"), step(0.3, 0.7, g.grain(1.6, 21)))
    ridge = np.exp(-(np.sin(2.5 * g.t + 0.4) / 0.16) ** 2)
    color = lay(color, ink("#7fae55"), 0.45 * ridge)
    near, _, own = cells(g.x * 6, g.y * 6, g.z * 3.6, 23)
    color = lay(color, ink("#c2d98e"), 0.80 * step(0.40, 0.22, near) * (own > 0.35))
    near, _, own = cells(g.x * 13, g.y * 13, g.z * 9, 25)
    color = lay(color, ink("#dbe8ae"), 0.65 * step(0.36, 0.20, near) * (own > 0.45))
    color = lay(color, ink("#9dbd62"), 0.8 * step(3.4, 4.1, g.z))
    return color, 0.004 * g.grain(14, 27) + 0.006 * ridge


def watermelon(squash=0.92):
    g = globe(squash)
    color = lay(ink("#93c763"), ink("#b9dd84"), step(0.35, 0.7, g.grain(3, 31)))
    near, second, _ = cells(g.x * 9, g.y * 9, g.z * 9, 33)
    color = lay(color, ink("#4d8f3f"), 0.55 * np.exp(-(((second - near) / 0.10) ** 2)))
    bend = 0.55 * (g.grain(2.2, 35) - 0.5) + 0.42 * (g.grain(8, 37) - 0.5)
    band = np.abs(np.sin(4.5 * g.t + bend * 3.2))
    rough = 0.35 * (g.grain(16, 39) - 0.5)
    stripe = step(0.60, 0.74, band + rough)
    dark = lay(ink("#1d5529"), ink("#2f7434"), step(0.4, 0.75, g.grain(7, 41)))
    color = lay(color, dark, stripe)
    color = lay(color, ink("#2f6d33"), 0.35 * step(0.40, 0.62, band + rough))
    color = lay(color, ink("#efe3a0"), 0.75 * step(-0.72, -0.95, g.up + 0.2 * (g.grain(3, 43) - 0.5)))
    return color, 0.003 * g.grain(10, 45) - 0.003 * stripe


def cantaloupe(squash=0.94):
    g = globe(squash)
    seam = np.exp(-(np.sin(5 * g.t) / (0.10 + 0.05 * g.grain(3, 51))) ** 2) * step(0.25, 0.45, g.ring)
    a, b, _ = cells(g.x * 5.2, g.y * 5.2, g.z * 5.2, 53)
    c, d, _ = cells(g.x * 11 + 3, g.y * 11, g.z * 11, 55)
    thick = 0.07 + 0.07 * g.grain(3, 57)
    cork = np.maximum(np.exp(-(((b - a) / thick) ** 2)), 0.80 * np.exp(-(((d - c) / 0.10) ** 2)) * step(0.35, 0.6, g.grain(2.4, 59)))
    cork = cork * (1 - 0.9 * seam)
    tone = 0.76 + 0.10 * g.grain(6, 61)
    color = np.stack([tone, tone * 0.98, tone * 0.86], -1)
    color = lay(color, np.array([1.0, 0.97, 0.86]), cork)
    color = lay(color, np.array([0.60, 0.70, 0.46]), 0.70 * seam)
    return color, 0.032 * cork + 0.006 * g.grain(14, 63)


def pumpkin(squash=0.78):
    g = globe(squash)
    fibre = fbm(g.x * 16, g.y * 16, g.z * 1.6, 71, 3)
    tone = 0.86 + 0.16 * fibre + 0.08 * (g.grain(3, 73) - 0.5)
    color = np.stack([tone, tone * 0.985, tone * 0.95], -1)
    near, _, own = cells(g.x * 14, g.y * 14, g.z * 14, 75)
    color = lay(color, np.array([1.0, 0.98, 0.86]), 0.55 * step(0.26, 0.10, near) * (own > 0.55))
    color = lay(color, np.array([0.72, 0.62, 0.42]), 0.5 * step(0.62, 0.80, g.grain(5, 77)) * step(0.2, 0.9, g.up))
    return color, 0.012 * fibre + 0.005 * g.grain(18, 79)


# A picture can only darken the mesh colour, so pale pores need flesh that is darker than white. `fleshed` lightens the
# mesh colour by the same amount, and the fruit keeps its hue.
FLESH = {"tomato": (0.80, 0.37, 0.32), "pepper": (0.86, 0.62, 0.44), "aubergine": (0.72, 0.58, 0.76)}


def fleshed(color, kind):
    return tuple(min(1.0, c / f) for c, f in zip(color, FLESH[kind])) + (1.0,)


def pores(g, count, size, share, seed, tall=1.0):
    """Tiny round marks, `share` of them present, each with its own strength."""
    near, _, own = cells(g.x * count, g.y * count, g.z * count * tall, seed)
    return np.exp(-((near / size) ** 2)) * np.clip((own - 1 + share) / share, 0, 1) ** 0.5


def flesh_of(kind, g, seed, soft):
    """Even flesh with slow changes of tone. `soft` is how far the tone wanders."""
    tone = 1 + soft * (g.grain(1.7, seed) - 0.5) + 0.8 * soft * (g.grain(6, seed + 4) - 0.5) + 0.9 * soft * (g.grain(19, seed + 6) - 0.5)
    warm = 1 + 0.5 * soft * (g.grain(2.6, seed + 8) - 0.5)
    return np.array(FLESH[kind]) * np.stack([tone, tone * warm, tone * (2 - warm)], -1)


def tomato(squash=0.84):
    g = globe(squash)
    color = flesh_of("tomato", g, 85, 0.22)
    rays = fbm(np.cos(g.t) * 9, np.sin(g.t) * 9, g.up * 0.8, 83, 3)
    fine = fbm(np.cos(g.t) * 26, np.sin(g.t) * 26, g.up * 1.6, 84, 3)
    color = lay(color, np.array([1.0, 0.86, 0.62]), 0.50 * step(0.45, 0.72, rays) * step(0.25, 0.85, g.up))
    color = lay(color, np.array([0.96, 0.62, 0.50]), 0.45 * step(0.52, 0.74, fine) * step(-0.75, 0.45, g.up))
    dots = np.maximum(pores(g, 12, 0.17, 0.75, 81), 0.75 * pores(g, 23, 0.21, 0.65, 82))
    color = lay(color, np.array([1.0, 0.95, 0.72]), 0.95 * dots)
    color = lay(color, np.array([0.62, 0.52, 0.34]), 0.8 * step(-0.965, -0.995, g.up + 0.012 * (rays - 0.5)))
    return color, 0.0040 * g.grain(8, 87) + 0.0020 * g.grain(27, 88) + 0.0030 * dots


def pepper(squash=1.18):
    g = globe(squash)
    color = flesh_of("pepper", g, 405, 0.24)
    streak = fbm(np.cos(g.t) * 8, np.sin(g.t) * 8, g.up * 0.7, 401, 3)
    fine = fbm(np.cos(g.t) * 30, np.sin(g.t) * 30, g.up * 1.5, 402, 3)
    color = lay(color, np.array([0.80, 0.46, 0.34]), 0.16 * step(0.46, 0.80, streak))
    color = lay(color, np.array([0.98, 0.84, 0.62]), 0.12 * step(0.50, 0.80, fine))
    dots = np.maximum(pores(g, 11, 0.13, 0.60, 403), 0.7 * pores(g, 22, 0.19, 0.55, 404))
    color = lay(color, np.array([1.0, 0.98, 0.86]), 0.85 * dots)
    wrinkle = fbm(np.cos(g.t) * 15, np.sin(g.t) * 15, g.up * 2.4, 407, 2) * step(0.45, 0.95, np.abs(g.up))
    return color, 0.0030 * streak + 0.0050 * wrinkle + 0.0020 * g.grain(26, 409) + 0.0026 * dots


def berrybloom(squash=0.9):
    g = globe(squash)
    dust = step(0.36, 0.64, g.grain(2.6, 91)) * (0.65 + 0.35 * g.grain(14, 93))
    color = lay(np.array([0.70, 0.72, 0.86]), np.array([1.0, 1.0, 1.0]), dust)
    scratch = step(0.66, 0.74, fbm(g.x * 9, g.y * 9, g.z * 3, 95, 3))
    return lay(color, np.array([0.58, 0.60, 0.80]), 0.6 * scratch), 0.004 * dust


SEEDS = 170


def strawberry(squash=1.18):
    g = globe(squash)
    pit = np.zeros(g.up.shape)
    for i in range(SEEDS):
        up, theta = 0.93 - 1.88 * (i + 0.5) / SEEDS, i * 2.39996
        ring = math.sqrt(1 - up * up)
        d2 = (g.x - ring * math.cos(theta)) ** 2 + (g.y - ring * math.sin(theta)) ** 2 + ((g.up - up) * 0.9) ** 2
        pit = np.maximum(pit, np.exp(-d2 / 0.0050))
    tone = 0.95 + 0.06 * g.grain(4, 101)
    color = np.stack([tone, tone, tone], -1)
    color = lay(color, np.array([0.74, 0.55, 0.55]), 0.85 * pit)
    return color, -0.060 * pit + 0.004 * g.grain(12, 103)


def potato(squash=1.2):
    g = globe(squash)
    color = lay(ink("#c2935a"), ink("#dfba82"), step(0.30, 0.72, g.grain(1.8, 111)))
    russet = step(0.46, 0.66, g.grain(7, 113))
    color = lay(color, ink("#a2713f"), 0.60 * russet)
    a, b, own = cells(g.x * 8, g.y * 8, g.z * 8, 115)
    crack = np.exp(-(((b - a) / 0.07) ** 2)) * step(0.42, 0.62, g.grain(2.5, 117))
    color = lay(color, ink("#7d5430"), 0.55 * crack)
    near, _, own = cells(g.x * 11, g.y * 11, g.z * 11, 119)
    color = lay(color, ink("#6f4a2a"), 0.75 * step(0.24, 0.10, near) * (own > 0.55))
    color = lay(color, ink("#5a3d28"), 0.70 * step(0.50, 0.72, g.grain(4, 121) + 0.24 * np.clip(-g.up, 0, 1)))
    return color, 0.022 * g.grain(7, 113) - 0.016 * crack


def sweetpotato(squash=2.3):
    g = globe(squash)
    color = lay(ink("#a8473d"), ink("#c96a4c"), step(0.28, 0.72, g.grain(1.6, 131)))
    vein = fbm(g.x * 11, g.y * 11, g.z * 0.9, 133, 3)
    color = lay(color, ink("#7c2a32"), 0.55 * step(0.52, 0.72, vein))
    dash = step(0.63, 0.72, fbm(g.x * 2.2, g.y * 2.2, g.z * 9, 135, 2)) * step(0.45, 0.60, g.grain(3, 137))
    color = lay(color, ink("#54191f"), 0.85 * dash)
    near, _, own = cells(g.x * 9, g.y * 9, g.z * 6, 139)
    color = lay(color, ink("#e09a78"), 0.6 * step(0.26, 0.10, near) * (own > 0.6))
    color = lay(color, ink("#5a3a2a"), 0.55 * step(0.54, 0.74, g.grain(4, 141) + 0.12 * np.clip(-g.up, 0, 1)))
    return color, 0.020 * vein - 0.035 * dash + 0.008 * g.grain(12, 143)


def carrot(squash=2.6):
    g = globe(squash)
    color = lay(ink("#ee7415"), ink("#ff9a38"), step(0.30, 0.72, fbm(g.x * 7, g.y * 7, g.z * 0.8, 151, 3)))
    ring = fbm(g.x * 1.5, g.y * 1.5, g.z * 8, 153, 2)
    scar = step(0.64, 0.70, ring) * step(0.40, 0.55, g.grain(2.2, 155))
    color = lay(color, ink("#b04d0c"), 0.80 * scar)
    color = lay(color, ink("#ffc27c"), 0.55 * step(0.60, 0.64, ring) * (1 - scar))
    color = lay(color, ink("#7f8f3a"), 0.85 * step(0.90, 0.985, g.up + 0.05 * (g.grain(6, 157) - 0.5)))
    return color, 0.018 * ring - 0.040 * scar + 0.006 * g.grain(10, 159)


def beet(squash=0.95):
    g = globe(squash)
    color = lay(ink("#5c1632"), ink("#8e2a54"), step(0.30, 0.72, g.grain(2.0, 161)))
    line = fbm(g.x * 1.6, g.y * 1.6, g.z * 13, 163, 3)
    color = lay(color, ink("#3f0d22"), 0.60 * step(0.56, 0.72, line))
    cork = step(0.50, 0.66, g.grain(7, 165) + 0.34 * np.clip(g.up - 0.45, 0, 1))
    color = lay(color, ink("#8d6a58"), 0.75 * cork * step(0.15, 0.75, g.up))
    color = lay(color, ink("#4d3328"), 0.60 * step(0.56, 0.74, g.grain(5, 167) + 0.12 * np.clip(-g.up, 0, 1)))
    return color, 0.018 * line + 0.022 * cork + 0.010 * g.grain(9, 169)


def radish(squash=1.0):
    g = globe(squash)
    color = lay(ink("#d91f49"), ink("#f04a6c"), step(0.30, 0.75, g.grain(2.4, 171)))
    streak = fbm(np.cos(g.t) * 7, np.sin(g.t) * 7, g.up * 1.2, 173, 3)
    color = lay(color, ink("#fdf4ef"), step(-0.46, -0.72, g.up + 0.34 * (streak - 0.5)))
    near, _, own = cells(g.x * 12, g.y * 12, g.z * 12, 175)
    color = lay(color, ink("#ffd3da"), 0.45 * step(0.22, 0.08, near) * (own > 0.6))
    return color, 0.003 * g.grain(6, 177)


def turnip(squash=0.85):
    g = globe(squash)
    color = lay(ink("#efe6d6"), ink("#fdf9f0"), step(0.30, 0.70, g.grain(2.0, 181)))
    streak = fbm(np.cos(g.t) * 5, np.sin(g.t) * 5, g.up * 1.0, 183, 4)
    top = step(-0.02, 0.20, g.up + 0.42 * (streak - 0.5))
    violet = lay(ink("#8d2a7c"), ink("#b857a4"), step(0.35, 0.72, g.grain(3, 185)))
    color = lay(color, violet, top)
    ring = fbm(g.x * 1.2, g.y * 1.2, g.z * 14, 187, 2)
    color = lay(color, ink("#b79a76"), 0.60 * step(0.62, 0.72, ring) * step(0.0, -0.5, g.up))
    color = lay(color, ink("#7f8a4a"), 0.7 * step(0.90, 0.98, g.up))
    return color, 0.008 * ring + 0.004 * g.grain(8, 189)


def onion(squash=0.92):
    g = globe(squash)
    color = lay(ink("#bf7a30"), ink("#e3ab5e"), step(0.28, 0.72, g.grain(1.6, 191)))
    wander = 1.1 * (fbm(np.cos(g.t) * 2, np.sin(g.t) * 2, g.up * 1.4, 193, 3) - 0.5)
    line = np.exp(-(np.sin(15 * g.t + wander * 4) / 0.20) ** 2)
    color = lay(color, ink("#8a4c1c"), 0.62 * line)
    fine = np.exp(-(np.sin(45 * g.t + wander * 9) / 0.30) ** 2)
    color = lay(color, ink("#a5642a"), 0.30 * fine)
    flake = step(0.55, 0.57, fbm(np.cos(g.t) * 2.6, np.sin(g.t) * 2.6, g.up * 2.0, 195, 3) + 0.10 * g.up)
    color = lay(color, color * 0.80 + 0.03, 0.9 * flake)
    color = lay(color, ink("#f2dca8"), 0.35 * step(0.62, 0.80, g.grain(3, 197)))
    color = lay(color, ink("#c9b08a"), 0.8 * step(-0.90, -0.97, g.up))
    return color, 0.012 * line + 0.004 * fine + 0.020 * flake


def garlic(squash=0.94):
    g = globe(squash)
    color = lay(ink("#e9dfd2"), ink("#fffaf1"), step(0.25, 0.65, g.grain(2.2, 201)))
    streak = fbm(np.cos(g.t) * 12, np.sin(g.t) * 12, g.up * 1.3, 203, 3)
    color = lay(color, ink("#a3709f"), 0.62 * step(0.54, 0.70, streak) * step(-0.95, -0.2, g.up))
    line = np.exp(-(np.sin(26 * g.t + 2 * (g.grain(1.5, 205) - 0.5)) / 0.22) ** 2)
    color = lay(color, ink("#cdbfae"), 0.45 * line)
    color = lay(color, ink("#c2a583"), 0.7 * step(-0.86, -0.96, g.up))
    return color, 0.008 * line + 0.008 * streak


def aubergine(squash=1.6):
    g = globe(squash)
    color = flesh_of("aubergine", g, 213, 0.20)
    streak = fbm(np.cos(g.t) * 6, np.sin(g.t) * 6, g.up * 0.8, 211, 3)
    fine = fbm(np.cos(g.t) * 28, np.sin(g.t) * 28, g.up * 1.2, 212, 3)
    color = lay(color, np.array([0.92, 0.74, 0.86]), 0.40 * step(0.48, 0.76, streak))
    color = lay(color, np.array([0.58, 0.46, 0.66]), 0.45 * step(0.55, 0.78, fine))
    dots = np.maximum(pores(g, 10, 0.12, 0.50, 215), 0.7 * pores(g, 20, 0.18, 0.45, 216))
    color = lay(color, np.array([1.0, 0.98, 0.98]), 0.75 * dots)
    return color, 0.0020 * g.grain(4, 213) + 0.0024 * fine + 0.0009 * dots


def pea(squash=1.0):
    g = globe(squash)
    tone = 0.90 + 0.10 * g.grain(3, 221)
    a, b, _ = cells(g.x * 3.2, g.y * 3.2, g.z * 3.2, 223)
    dent = np.exp(-(((b - a) / 0.16) ** 2))
    return np.stack([tone, tone, tone * 0.96], -1) * (1 - 0.05 * dent)[..., None], -0.010 * dent


def beanskin(squash=6.0):
    g = globe(squash)
    tone = 0.80 + 0.22 * g.grain(1.6, 231) + 0.10 * (g.grain(7, 237) - 0.5)
    color = np.stack([tone, tone, tone * 0.90], -1)
    vein = fbm(np.cos(g.t) * 4, np.sin(g.t) * 4, g.z * 0.55, 239, 3)
    color = lay(color, np.array([0.98, 1.0, 0.80]), 0.45 * step(0.52, 0.72, vein))
    near, _, own = cells(g.x * 5, g.y * 5, g.z * 3, 233)
    color = lay(color, np.array([1.0, 1.0, 0.86]), 0.6 * step(0.3, 0.1, near) * (own > 0.5))
    near, _, own = cells(g.x * 11, g.y * 11, g.z * 8, 234)
    down = step(0.30, 0.10, near) * (own > 0.4)
    color = lay(color, np.array([0.62, 0.74, 0.48]), 0.40 * down)
    seam = np.exp(-(np.sin((g.t - 0.2) / 2) / 0.05) ** 2)
    return lay(color, np.array([0.72, 0.80, 0.55]), 0.8 * seam), 0.014 * g.grain(7, 235) + 0.010 * down + 0.012 * vein


def bud(squash=1.0):
    """The soft middle of a flower or a young shoot: fine down over a grain that runs from the crown."""
    g = globe(squash)
    tone = 0.90 + 0.14 * (g.grain(2.4, 421) - 0.5) + 0.10 * (g.grain(9, 423) - 0.5)
    color = np.stack([tone, tone * 0.985, tone * 0.96], -1)
    grain = fbm(np.cos(g.t) * 18, np.sin(g.t) * 18, g.up * 2.6, 425, 3)
    color = lay(color, np.array([0.80, 0.76, 0.70]), 0.28 * step(0.52, 0.76, grain))
    dots = np.maximum(pores(g, 13, 0.18, 0.7, 427), 0.8 * pores(g, 24, 0.22, 0.6, 429))
    color = lay(color, np.array([1.0, 1.0, 0.97]), 0.75 * dots)
    return color, 0.0028 * grain + 0.0050 * dots + 0.0026 * g.grain(26, 431)


def curd(squash=0.9):
    """Cauliflower between its knobs: a tight, dull crumb."""
    g = globe(squash)
    near, _, own = cells(g.x * 24, g.y * 24, g.z * 24, 441)
    bead = np.exp(-((near / 0.42) ** 2)) * (0.6 + 0.4 * own)
    tone = 0.90 + 0.10 * (g.grain(3, 443) - 0.5) + 0.10 * bead
    return np.stack([tone, tone * 0.99, tone * 0.955], -1), 0.0060 * bead + 0.012 * g.grain(5, 447)


# --- leaves -----------------------------------------------------------------

def _noise2(count, seed, stretch=1.0):
    v, u = np.mgrid[0:LEAF, 0:LEAF] / LEAF
    return fbm(u * count, v * count * stretch, np.full(u.shape, 0.37), seed, 4)


def _net(count, seed, wide):
    v, u = np.mgrid[0:LEAF, 0:LEAF] / LEAF
    a, b, _ = cells(u * count, v * count, np.full(u.shape, 0.5), seed)
    return np.exp(-(((b - a) / wide) ** 2)), a


def _leaf(mid, pairs, slope, bow, wide, puff, net=0, pale=0.8, crease=0.35, light="#f2f6cf", low="#8fae62", high="#c9dd97", seed=0, painted=False):
    """One blade. `pairs` side veins leave the midrib at `slope` and curve by `bow`; `puff` swells the skin between them."""
    v, u = np.mgrid[0:LEAF, 0:LEAF] / LEAF
    x = np.abs(u * 2 - 1)
    side = np.where(u < 0.5, 0.0, 0.5)
    warp = 0.055 * (_noise2(5, 301 + seed) - 0.5)
    rib = np.exp(-((x / (mid * (1.12 - v) + 0.006)) ** 2))
    phase = (v + warp - slope * x ** bow) * pairs + side * 0.35
    gap = np.abs(((phase + 0.5) % 1) - 0.5) / pairs
    vein = np.exp(-((gap / (wide * (1.15 - 0.75 * x))) ** 2)) * (1 - 0.35 * x)
    swell = np.sin(np.pi * np.clip(np.abs((phase % 1)), 0, 1)) ** 0.7 * np.clip(1 - x ** 5, 0, 1) * np.clip(x * 9, 0, 1)
    height = puff * (0.7 * swell + 0.3 * _noise2(9, 303 + seed)) - 0.55 * crease * vein - crease * rib
    lines = np.maximum(rib, vein)
    if net:
        mesh, _ = _net(net, 305 + seed, 0.10)
        height = height - 0.45 * crease * mesh * (1 - lines) + 0.35 * puff * (1 - mesh) * (net > 8)
        lines = np.maximum(lines, 0.38 * mesh)
    color = lay(ink(low), ink(high), step(0.25, 0.75, _noise2(4, 307 + seed) * 0.6 + 0.4 * swell))
    color = color * (0.94 + 0.12 * _noise2(34, 309 + seed))[..., None]
    if painted:
        return lay(color, ink(light), pale * lines), height * 5
    grey = color.mean(-1, keepdims=True)
    color = grey * 0.35 + color * 0.65
    color = color / color.max() * 0.94
    return lay(color, ink(light), pale * lines), height * 5


LEAVES = {
    "basil": lambda: _leaf(0.045, 5, 0.42, 1.5, 0.007, 3.4, pale=0.45, crease=1.5, seed=1),
    "mint": lambda: _leaf(0.05, 9, 0.30, 1.2, 0.008, 2.0, net=17, pale=0.60, crease=1.9, seed=2),
    "spinach": lambda: _leaf(0.05, 5, 0.46, 1.1, 0.007, 2.2, net=8, pale=0.62, crease=0.7, seed=3),
    "kale": lambda: _leaf(0.10, 7, 0.40, 1.0, 0.011, 1.8, net=22, pale=0.92, crease=0.8, seed=4),
    "lettuce": lambda: _leaf(0.17, 6, 0.62, 0.9, 0.010, 1.0, net=26, pale=0.75, crease=0.40, light="#fbffe2", seed=5),
    "cabbage": lambda: _leaf(0.13, 5, 0.70, 0.85, 0.016, 1.3, net=11, pale=0.95, crease=-0.8, light="#fbfff0", seed=6),
    "celery": lambda: _leaf(0.06, 4, 0.40, 1.0, 0.010, 1.4, net=14, pale=0.55, crease=1.2, seed=7),
    "beetleaf": lambda: _leaf(0.10, 6, 0.42, 1.0, 0.012, 2.2, pale=1.0, crease=1.0, light="#d2215c", low="#2f7431", high="#66a642", seed=8, painted=True),
}


def _chard():
    """Three blades side by side, so one plant can carry pink, gold and white stalks."""
    maps = [_leaf(0.13, 7, 0.42, 1.0, 0.015, 3.6, net=15, pale=1.0, crease=1.3, light=light, low="#276b2e", high="#5fa53f", seed=9, painted=True)
            for light in ("#ea2f6e", "#ffb41f", "#fdf3df")]
    return np.concatenate([m[0] for m in maps], 1), np.concatenate([m[1] for m in maps], 1)


LEAVES["chard"] = _chard

SKINS = {f.__name__: f for f in (cucumber, zucchini, watermelon, cantaloupe, pumpkin, tomato, pepper, berrybloom, strawberry, potato,
                                 sweetpotato, carrot, beet, radish, turnip, onion, garlic, aubergine, pea, beanskin, bud, curd)}


def ribbed():
    """Celery stalk: strings run the whole length."""
    v, u = np.mgrid[0:LEAF, 0:LEAF] / LEAF
    wide = np.abs(np.sin(u * 11 * math.pi + 0.6 * (_noise2(3, 401, 0.2) - 0.5)))
    fine = fbm(u * 70, v * 3, np.zeros(u.shape), 403, 3)
    tone = 0.80 + 0.17 * wide ** 0.7 + 0.08 * (fine - 0.5)
    return np.stack([tone, tone, tone * 0.93], -1), 5.0 * wide ** 0.6 + 1.4 * fine


def make(kind):
    """Colour and normal pictures for one surface."""
    if kind in SKINS:
        color, height = SKINS[kind]()
        w, h = SKIN
        polar = math.pi * (1 - (np.arange(h) + 0.5) / h)
        ring = np.maximum(np.sin(polar), 0.12)[:, None]
        du = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 * w / (2 * math.pi * ring)
        squash = SKINS[kind].__defaults__[0]
        dv = np.gradient(height, axis=0) * h / (math.pi * max(1.0, squash * 0.8))
    else:
        color, height = ribbed() if kind == "ribbed" else LEAVES[kind]()
        dv, du = np.gradient(height)
    normal = np.stack([-du, -dv, np.ones_like(du)], -1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return np.clip(color, 0, 1), normal * 0.5 + 0.5


KINDS = {*SKINS, *LEAVES, "ribbed"}
