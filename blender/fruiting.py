"""Upright plants with hanging fruit: tomato, pepper, eggplant. Blueberries borrow `fruit` from here."""
import math
import random

from mathutils import Matrix, Vector

import plantkit as kit
from plantkit import (Body, Part, Seat, barrel, cheeks, curve, empty, extra, face, frame, fuzz, leaf, mix, ramp, rgb,
                      shade, tube)
from surface import FLESH, fleshed

DRY_LEAF = (rgb("#7d7431"), rgb("#c09a4a"))
DRY_EDGE = rgb("#7a4a22")
STEM = (rgb("#5d7f38"), rgb("#93b355"))
WOOD = (rgb("#a5764a"), rgb("#d0a36c"))
TWINE = rgb("#cdb07a")


def smooth(_up, _theta):
    return 0.0


def tomato_shape(rng):
    """Squat, with uneven folds that run down from the stem."""
    folds = sorted(rng.uniform(-0.25, 0.25) + k * 2 * math.pi / 7 for k in range(7))
    deep = [rng.uniform(0.55, 1.2) for _ in folds]

    def crease(up, theta):
        near = max(d * math.exp(-((math.sin((theta - f) / 2) * 2 / 0.17) ** 2)) for f, d in zip(folds, deep))
        wide = max(d * math.exp(-((math.sin((theta - f) / 2) * 2 / 0.30) ** 2)) for f, d in zip(folds, deep))
        shoulder = max(0.0, min(1.0, (up + 0.30) / 0.95)) ** 1.4
        return shoulder * near + 0.16 * (1 - shoulder) * wide

    def profile(up, theta):
        return 1 + 0.03 * math.cos(2 * theta + 1) - 0.105 * crease(up, theta)
    return dict(squash=0.80, profile=profile, dimple=0.27), crease


def bell_shape(rng):
    """Blocky, with four lobes that show most at the shoulders and end in four feet."""
    turn = math.pi / 4 + rng.uniform(-0.15, 0.15)

    def lobes(theta):
        return abs(math.cos(2 * (theta + turn))) ** 0.55

    def crease(up, theta):
        return (0.50 + 0.50 * abs(up) ** 1.5) * (1 - lobes(theta))

    def profile(up, theta):
        return barrel(up, 3.0) * (1 - 0.17 * (0.5 - 0.5 * up)) * (1.04 - 0.20 * crease(up, theta))

    def feet(p):
        low = max(0.0, -p.z / 1.18 - 0.62) / 0.38
        high = max(0.0, p.z / 1.18 - 0.60) / 0.40
        reach, lobe = math.hypot(p.x, p.y), lobes(math.atan2(p.y, p.x))
        return Vector((p.x, p.y, p.z + 0.30 * low * (1 - lobe * min(1.0, reach / 0.45)) + 0.05 * high * lobe * min(1.0, reach / 0.5)))
    return dict(squash=1.18, profile=profile, dimple=0.42, warp=feet), crease


def egg_shape(_rng):
    """Pear-shaped: narrow at the cap, heavy at the bottom."""
    def profile(up, theta):
        return 1.0 - 0.40 * max(0.0, (up + 0.15) / 1.15) ** 0.9 + 0.05 * max(0.0, -up)
    return dict(squash=1.62, profile=profile, dimple=0.0), smooth


def berry_shape(_rng):
    return dict(squash=0.90, profile=lambda up, theta: 1 + 0.012 * math.cos(5 * theta) * max(0.0, up), dimple=0.16), smooth


SHAPES = {"tomato": tomato_shape, "bell": bell_shape, "egg": egg_shape, "berry": berry_shape}


SKINS = {"tomato": ("tomato", 0.24, 0.50), "bell": ("pepper", 0.24, 0.50), "egg": ("aubergine", 0.16, 0.70), "berry": ("berrybloom", 0.55, 0.0)}


def withered(colors, wilt):
    return tuple(mix(fresh, dry, wilt) for fresh, dry in zip(colors, DRY_LEAF))


def scorched(tip, wilt):
    """The leaf's rim. A fresh leaf has none, but a film has to fade it in."""
    return mix(tip, DRY_EDGE, wilt) if kit.FILM else DRY_EDGE if wilt else None


def fruit(skin, green, spec, center, radius, ripe, wilt, rng, detail=1.0, tilt=None):
    colors = spec["fruit_colors"]
    flesh = ramp(colors, ripe)
    flesh = mix(flesh, rgb("#7a4a2a"), 0.40 * wilt)
    shoulder = mix(flesh, colors[0], 0.55 * (1 - ripe) + 0.20)
    streaks = rng.uniform(0, 6)

    skin_kind = SKINS[spec["fruit_shape"]][0]
    shape, crease = SHAPES[spec["fruit_shape"]](rng)

    def paint(up, theta):
        color = tinted(up, theta)
        return fleshed(color, skin_kind) if skin_kind in FLESH else color

    def tinted(up, theta):
        color = mix(flesh, shoulder, (up - 0.30) * 1.7)
        color = mix(color, mix(shoulder, rgb("#4a2412"), 0.35), min(0.55, 0.60 * crease(up, theta)))
        ray = max(0.0, up - 0.25) * (0.5 + 0.5 * math.sin(theta * 17 + streaks))
        color = mix(color, shoulder, ray * 0.55)
        color = mix(color, mix(flesh, rgb("#5a2015"), 0.5), max(0.0, -up - 0.55) * 0.5)
        if spec["fruit_shape"] == "berry":  # dusty bloom on the skin
            return mix(flesh, rgb("#a9b8ea"), 0.34 * ripe)
        if spec["fruit_shape"] == "egg":  # pale where the cap kept the sun off
            color = mix(flesh, rgb("#c9a9c8"), 0.65 * max(0.0, (up - 0.80) / 0.20) * ripe)
        return mix(color, rgb("#6b4a2a"), 1.0 if up < -0.992 else 0.0)

    shape["squash"] *= 1 - 0.14 * wilt
    body = Body(center, radius, tilt=tilt, **shape)
    fine = 1.5 if detail > 0.7 and spec["fruit_shape"] in ("tomato", "bell") else 1.0
    body.add_to(skin, paint, rings=round(24 * detail * fine), segments=round(40 * detail * fine))

    crown = body.at(1.0, 0)
    big = detail > 0.7
    turn = tilt or Matrix.Identity(3)
    if spec["fruit_shape"] == "berry":  # the ragged crown a blueberry keeps from its flower
        rim = mix(flesh, rgb("#1c1f3f"), 0.55)
        well = body.at(1.0, 0)
        for k in range(5):
            a = 2 * math.pi * k / 5 + 0.3
            out = Vector((math.cos(a), math.sin(a), 0))
            leaf(skin, frame(well + turn @ (out * radius * 0.24 + Vector((0, 0, radius * 0.08))), turn @ (out * 0.85 + Vector((0, 0, 0.9))), up=turn @ Vector((0, 0, 1))), radius * 0.40, radius * 0.36, rim,
                 mix(rim, flesh, 0.6), outline="heart", droop=0.9, fold=0.25, nu=6 if big else 3, half=2 if big else 1)
        if big:
            Body(well + turn @ Vector((0, 0, radius * 0.035)), radius * 0.21, 0.3, tilt=turn).add_to(skin, lambda up, t: rgb("#2a2338"), 5, 14)
        return body, crown
    sepal = withered((rgb("#4c7d34"), rgb("#86b64c")), wilt)
    kind = spec["fruit_shape"]
    if kind == "egg":  # a thick cap that hugs the shoulders and ends in points
        sepal = withered((rgb("#5f8a3f"), rgb("#7da74e")), wilt)
        count = 5
        for k in range(count):
            a = 2 * math.pi * k / count + 0.3
            out = Vector((math.cos(a), math.sin(a), 0.10))
            leaf(green, frame(crown + Vector((0, 0, radius * 0.05)), out), radius * (1.06 if big else 0.95), radius * 0.80, *sepal, outline="ovate", droop=1.75, fold=-0.25, twist=rng.uniform(-0.15, 0.15),
                 nu=12 if big else 6, half=3 if big else 1)
        stub = [crown + Vector((radius * 0.35 * t * t, 0, radius * (0.75 * t - 0.05))) for t in (i / 6 for i in range(7))]
        tube(green, stub, radius * 0.24, radius * 0.15, *sepal, sides=10 if big else 6, bulge=lambda t: 1 + 0.6 * (1 - t) ** 3)
        return body, crown
    if kind == "bell":  # a flat five-cornered cap and a stout bent stem
        stub = [crown + Vector((radius * 0.30 * t * t, radius * 0.10 * t, radius * (0.80 * t - 0.02))) for t in (i / 7 for i in range(8))]
        tube(green, stub, radius * 0.40, radius * 0.17, *sepal, sides=10 if big else 5, bulge=lambda t: 1 if t < 0.02 else 0.52 + 0.45 * max(0.0, t - 0.75) / 0.25)
        return body, crown
    count = 6 if big else 5
    for k in range(count):
        a = 2 * math.pi * k / count + rng.uniform(-0.15, 0.15)
        out = Vector((math.cos(a), math.sin(a), 0.75))
        leaf(green, frame(crown, out), radius * rng.uniform(1.0, 1.25), radius * 0.27, *sepal, outline="lance", droop=1.7 - 0.5 * wilt, fold=0.35, twist=rng.uniform(-0.9, 0.9), nu=12 if big else 5, half=1)
    if big:  # the stem breaks at a knuckle, the way it does on the vine
        stub = [crown + Vector((radius * 0.42 * t * t, 0.10 * radius * t, radius * (0.62 * t - 0.03))) for t in (i / 8 for i in range(9))]
        tube(green, stub, radius * 0.075, radius * 0.060, *sepal, sides=8, bulge=lambda t: 1 + 0.75 * math.exp(-(((t - 0.62) / 0.10) ** 2)) + 0.5 * (1 - t) ** 4)
    return body, crown


def flower(green, petals, center, size, spec, rng):
    """Nodding five-petal star with a yellow cone."""
    down = Vector((rng.uniform(-0.3, 0.3), -0.6, -0.55)).normalized()
    side = down.cross(Vector((0, 0, 1))).normalized()
    upward = side.cross(down)
    tint = spec["flower"]
    for k in range(5):
        a = 2 * math.pi * k / 5
        out = side * math.cos(a) + upward * math.sin(a)
        leaf(petals, frame(center, out - down * 0.35, up=down), size, size * 0.42, mix(tint, rgb("#ffffff"), 0.25),
             tint, outline="lance", droop=-0.5, fold=0.15, nu=6, half=1)
        leaf(green, frame(center - down * size * 0.08, out * 0.8 - down * 0.7), size * 0.6, size * 0.16,
             STEM[0], STEM[1], outline="lance", droop=0.2, nu=4, half=1)
    tube(petals, [center, center + down * size * 0.35, center + down * size * 0.62], size * 0.13, size * 0.05,
         rgb("#f0b51e"), rgb("#e08f12"), sides=8)


def compound_leaf(part, stems, start, azimuth, length, wilt, tint, rng):
    """Tomato leaf: three pairs of toothed leaflets, tiny ones between them, and one at the tip."""
    base, tip = tint
    out = Vector((math.cos(azimuth), math.sin(azimuth), 0.62 - 1.0 * wilt + rng.uniform(-0.1, 0.1)))
    rachis = curve(start, out, length, 0.52 + 0.55 * wilt, steps=12)
    tube(stems, rachis, length * 0.024, length * 0.008, STEM[0], STEM[1], sides=6,
         bulge=lambda t: 1 + 0.9 * math.exp(-((t / 0.05) ** 2)))
    droop, fold = 0.75 + 0.7 * wilt, 0.38 + 0.7 * wilt
    edge = scorched(tip, wilt)
    for t, scale in ((0.30, 0.27), (0.43, 0.09), (0.56, 0.36), (0.70, 0.09), (0.82, 0.33)):
        i = round(t * 12)
        along = (rachis[min(i + 1, 12)] - rachis[i - 1]).normalized()
        sideways = along.cross(Vector((0, 0, 1))).normalized()
        small = scale < 0.1
        for s in (-1, 1):
            size = length * scale * rng.uniform(0.85, 1.12)
            aim = sideways * s + along * rng.uniform(0.35, 0.65) + Vector((0, 0, 0.18 - 0.9 * wilt))
            leaf(part, frame(rachis[i], aim, roll=rng.uniform(-0.2, 0.2)), size, size * 0.74, base, tip,
                 droop=droop * rng.uniform(0.8, 1.2), fold=fold, teeth=1 if small else 4, bite=0.42,
                 ruffle=0 if small else 0.05, twist=rng.uniform(-0.45, 0.45), edge=edge,
                 nu=5 if small else 12, half=1 if small else 3, phase=rng.uniform(0, 6))
    end = (rachis[-1] - rachis[-2]).normalized()
    leaf(part, frame(rachis[-1], end), length * 0.46, length * 0.35, base, tip, droop=droop, fold=fold,
         teeth=5, bite=0.42, ruffle=0.05, twist=rng.uniform(-0.3, 0.3), edge=edge, nu=15, half=3)


def simple_leaf(part, stems, start, azimuth, length, wilt, tint, rng):
    """Pepper and eggplant: one smooth blade on a short stalk."""
    out = Vector((math.cos(azimuth), math.sin(azimuth), 0.7 - 1.1 * wilt))
    stalk = curve(start, out, length * 0.38, 0.4 + 0.5 * wilt, steps=6)
    tube(stems, stalk, length * 0.026, length * 0.016, STEM[0], STEM[1], sides=6)
    aim = (stalk[-1] - stalk[-2]).normalized() + Vector((0, 0, 0.15 - 0.6 * wilt))
    leaf(part, frame(stalk[-1], aim, roll=rng.uniform(-0.25, 0.25)), length * 0.85, length * 0.48, *tint,
         droop=0.8 + 0.6 * wilt, fold=0.30 + 0.6 * wilt, ruffle=0.05, waves=3,
         twist=rng.uniform(-0.3, 0.3), edge=scorched(tint[1], wilt), nu=14, half=4,
         phase=rng.uniform(0, 6))


def build(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals, props = Part(), Part(), Part(), Part(), Part()
    height = spec["height"] * growth * (1 - 0.14 * wilt)
    head_r = spec["head"] * (0.30 + 0.70 * growth)

    stem = []
    for i in range(25):
        t = i / 24
        flop = 0.16 * wilt * t * t * height
        stem.append(Vector((0.022 * height * math.sin(t * 7) + flop * 1.6,
                            0.016 * height * math.cos(t * 5) - 0.016 * height - flop, height * t)))
    thick = 0.0045 + 0.0125 * growth
    knuckles = lambda t: 1 + 0.16 * abs(math.sin(t * 24 * math.pi / 2)) ** 6  # noqa: E731
    tube(stems, stem, thick, thick * 0.55, STEM[0], STEM[1], sides=12, bulge=knuckles)
    fuzz(stems, stem, thick * 0.8, 420 if kit.FILM else round(420 * growth), 0.010 + 0.004 * growth, rgb("#cfe0a4"), rng)

    if spec.get("stake") and (growth > 0.5 or kit.FILM):
        post = [Vector((-0.05, 0.05, (spec["height"] if kit.FILM else height) * z)) for z in (0, 0.25, 0.5, 0.75, 0.93)]
        tube(props, post, 0.012, 0.011, *WOOD, sides=8)
        twine = 0.0028 * (kit.unfold(growth, 0.45, 0.2) * max(0.02, 1 - 4 * wilt) if kit.FILM else 1)
        for t in () if wilt and not kit.FILM else (0.34, 0.66):
            i = round(t * 24)
            middle = (stem[i] + Vector((-0.05, 0.05, stem[i].z))) / 2
            span = (stem[i] - middle).length + thick + 0.006
            for turn in range(2):
                loop = [middle + Vector((math.cos(a) * span, -math.sin(a) * span * 0.55 + math.cos(a) * -0.012,
                                         turn * 0.007)) for a in (k * math.pi / 8 for k in range(17))]
                tube(props, loop, twine, twine, TWINE, TWINE, sides=6)

    make_leaf = compound_leaf if spec["leaf_type"] == "compound" else simple_leaf
    for i, (place, open_) in enumerate(kit.crowd(spec["leaves"], spec["leaves"] * growth ** 0.8, 3)):
        t = 0.14 + 0.74 * place
        size = spec["leaf"] * (0.22 + 0.78 * growth) * (1.12 - 0.75 * abs(t - 0.42)) * rng.uniform(0.9, 1.1) * open_
        age = 1 - t
        tint = tuple(mix(c, rgb("#93a83c"), 0.20 * age * rng.random()) for c in spec["leaf_colors"])
        if wilt or kit.FILM:
            tint = tuple(mix(fresh, mix(dry, fresh, 0.30 * rng.random() * t), wilt) for dry, fresh in zip(DRY_LEAF, tint))
        make_leaf(leaves, stems, kit.along(stem, t), i * 2.399 + 0.6, size, wilt, tint, rng)

    trusses = spec["trusses"] if kit.FILM else round(spec["trusses"] * max(0.0, growth - 0.35) / 0.65)
    for k in range(trusses):
        open_ = kit.unfold(growth, 0.30 + 0.12 * k, 0.34) if kit.FILM else 1.0
        t = 0.26 + 0.46 * k / max(1, trusses - 1)
        a = -math.pi / 2 + (-1) ** k * rng.uniform(0.25, 0.8)
        reach = spec["fruit_r"] * 5.2 * open_
        arm = curve(kit.along(stem, t), (math.cos(a), math.sin(a), 0.42), reach, 1.05, steps=9)
        tube(stems, arm, 0.0052 * open_, 0.0036 * open_, STEM[0], STEM[1], sides=7,
             bulge=lambda t: 1 + 0.5 * math.exp(-(((t - 0.5) / 0.05) ** 2)))
        for n in range(spec["per_truss"]):
            hang = arm[4 + round(5 * n / max(1, spec["per_truss"] - 1))]
            size = spec["fruit_r"] * rng.uniform(0.80, 1.12) * (1.05 - 0.13 * n) * open_
            side = (n % 2 * 2 - 1) * size * 0.75
            shape_drop = 1.5 if spec["fruit_shape"] == "egg" else 0.9
            low = hang + Vector((side * math.sin(a), -abs(side) * 0.5, -size * shape_drop - 0.012 * open_))
            local = max(0.0, min(1.0, ripe * 1.15 - 0.22 * n - 0.10 * k + rng.uniform(0, 0.12)))
            _, crown = fruit(skin, leaves, spec, low, size, local, wilt, rng, detail=0.55)
            tube(stems, [hang, (hang + crown) / 2 + Vector((0, 0, 0.004)), crown], 0.0034 * open_, 0.0038 * open_,
                 STEM[0], STEM[1], sides=6)
        if kit.FILM or not wilt:
            tail = curve(arm[5], (math.cos(a + 0.9), math.sin(a + 0.9), 0.5), reach * 0.55, 0.8, steps=5)
            tube(stems, tail, 0.003 * open_, 0.002 * open_, STEM[0], STEM[1], sides=5)
            flower(leaves, petals, tail[-1], 0.026 * open_ * (1 - 0.6 * wilt), spec, rng)

    if growth < 0.15 or kit.FILM:
        seed = 1.004 - kit.unfold(growth, 0.12, 0.25) if kit.FILM else 1.0
        for s in (-1, 1):  # seed leaves
            leaf(leaves, frame(stem[10], (s, -0.25, 0.35)), 0.055 * seed, 0.020 * seed, *spec["leaf_colors"],
                 outline="lance", droop=0.4, fold=0.1, nu=8, half=2)

    neck = stem[-1] + Vector((0, -head_r * 0.12, head_r * (0.66 - 0.25 * wilt)))
    root["head_from"] = [len(skin.verts), len(leaves.verts)]
    root["neck"], root["head_r"] = stem[-1], head_r
    head, _ = fruit(skin, leaves, spec, neck, head_r, ripe, wilt, rng)
    seat = Seat([skin], neck.x, neck.z + head_r * spec.get("eyes", 0.0), head_r * spec.get("face", 0.95))
    if kit.FILM or not wilt:
        cheeks(skin, seat, 0.35 * (1 - wilt))
    lid = mix(ramp(spec["fruit_colors"], ripe), rgb("#4a1f14"), 0.30)
    face(root, seat, lid, spec["iris"], mats, worn=wilt)

    leaves.to_object(f"{name}_leaves", mats["pinnate"], root)
    stems.to_object(f"{name}_stems", mats["fibre"], root)
    skin.to_object(f"{name}_fruit", extra(mats, *SKINS[spec["fruit_shape"]]), root)
    if petals.verts:
        petals.to_object(f"{name}_flowers", mats["matte"], root)
    if props.verts:
        props.to_object(f"{name}_stake", mats["wood"], root)
    return shade(root)
