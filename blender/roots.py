"""Roots and bulbs with a leafy top: carrot, beet, radish, turnip, onion, garlic.

Each one stands half out of the ground, because the part under the soil is what tells them apart: a long cone, a globe
with a rat's tail, a flat top with a purple cap, a papery bulb with a beard.
"""
import math
import random

from mathutils import Matrix, Vector

import plantkit as kit

from plantkit import (Body, Part, Seat, blade, cheeks, curve, empty, extra, face, frame, leaf, mix, rgb, shade, tube)

DRY = (rgb("#8a7c3c"), rgb("#b8964e"))
DRY_EDGE = rgb("#6f4420")
SOIL = (rgb("#4a2f20"), rgb("#7a5338"))
WHITE = rgb("#ffffff")
GOLDEN = 2.399963


def around(a):
    return Vector((math.cos(a), math.sin(a), 0))


def outline(shape):
    """Turn a half-width curve, 0 at the top to 1 at the foot, into a Body profile."""
    def profile(up, _theta):
        return shape((1 - up) / 2) / max(math.sqrt(max(0.0, 1 - up * up)), 1e-3)
    return profile


def carrot_shape(s):
    return (min(1.0, s / 0.07) ** 0.5) * (1 - 0.30 * s - 0.70 * s ** 2.4) * 0.98 + 0.012


def beet_shape(s):
    return math.sqrt(max(0.0, 1 - (2 * s - 1) ** 2)) * (1 - 0.16 * max(0.0, s - 0.55)) + 0.10 * max(0.0, s - 0.86) / 0.14


def radish_shape(s):
    return math.sqrt(max(0.0, 1 - (2 * s - 1) ** 2)) * (1 - 0.22 * max(0.0, s - 0.5)) + 0.06 * max(0.0, s - 0.88) / 0.12


def turnip_shape(s):
    round_top = math.sqrt(max(0.0, 1 - (1 - min(1.0, s / 0.42)) ** 2.4))
    return round_top * (1 - (max(0.0, s - 0.34) / 0.66) ** 1.5) ** 0.72 + 0.03


def onion_shape(s):
    neck = 0.16 + 0.10 * (1 - min(1.0, s / 0.1))
    belly = math.sqrt(max(0.0, 1 - (2 * min(1.0, max(0.0, s - 0.09) / 0.91) - 1) ** 2))
    return max(neck * (s < 0.2), belly ** (1.5 if s < 0.5 else 0.8))


SHAPES = {"carrot": carrot_shape, "beet": beet_shape, "radish": radish_shape, "turnip": turnip_shape, "onion": onion_shape}


def soil(part, radius, rng, tall=0.22):
    """A little heap the root has pushed its way out of."""
    Body((0, 0, 0), radius, tall, lambda up, t: 1 + 0.07 * math.sin(t * 5 + 1) + 0.04 * math.sin(t * 11)).add_to(part, lambda up, t: mix(*SOIL, 0.40 + 0.35 * up + 0.12 * math.sin(t * 13 + up * 21)), 10, 28)
    for _ in range(30):
        a, r = rng.uniform(0, 2 * math.pi), math.sqrt(rng.uniform(0.15, 1.25))
        spot = Vector((math.cos(a) * r * radius, math.sin(a) * r * radius, tall * radius * math.sqrt(max(0.0, 1 - r * r))))
        Body(spot, radius * rng.uniform(0.03, 0.085), 0.75).add_to(part, lambda up, t, k=rng.random(): mix(*SOIL, 0.25 + 0.7 * k), 4, 6)


def cut_blade(part, matrix, long, wide, colors, fade, teeth, rng, depth=0.72, half=1):
    """Narrow leaflet cut nearly to the rib: carrot tops."""
    base, tip = (mix(c, d, fade) for c, d in zip(colors, DRY))
    leaf(part, matrix, long, wide, base, tip, outline="lance", droop=0.5, teeth=teeth, bite=depth, nu=teeth * 2, half=half, twist=rng.uniform(-0.3, 0.3))


def feathers(leaves, stems, line, long, colors, green, fade, rng):
    """A carrot frond: branches of branches, each ending in fine cut leaflets."""
    last = len(line) - 1
    for i in range(3, last + 1):
        t = i / last
        along = (line[i] - line[i - 1]).normalized()
        side = along.cross(Vector((0, -0.5, 1)))
        side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
        for s in (-1, 1):
            size = long * 0.36 * math.sin(math.pi * min(1, t * 0.80 + 0.14)) * rng.uniform(0.85, 1.15)
            twig = curve(line[i], side * s + along * 0.75, size, 0.25 + 0.5 * (min(1, fade / 0.55) if kit.FILM else fade > 0), steps=4)
            tube(stems, twig, size * 0.022, size * 0.012, *green, sides=4)
            for k in (1, 3):
                for m in (-1, 1):
                    way = (twig[k + 1] - twig[k]).normalized() + (along if m > 0 else -along * 0.6 + side * s * 0.5) * 0.9
                    cut_blade(leaves, frame(twig[k], way, up=(0, -0.5, 1)), size * (0.54 - 0.09 * k), size * 0.30, colors, fade, 3, rng)
            cut_blade(leaves, frame(twig[-1], twig[-1] - twig[-2], up=(0, -0.5, 1)), size * 0.34, size * 0.22, colors, fade, 3, rng)
    cut_blade(leaves, frame(line[-1], line[-1] - line[-2], up=(0, -0.5, 1)), long * 0.16, long * 0.09, colors, fade, 4, rng)


def build(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, ground, beard = Part(), Part(), Part(), Part(), Part()
    kind = spec["kind"]
    size = 0.26 + 0.74 * growth
    r = spec["head"] * (0.36 + 0.64 * growth)
    squash = spec["head_squash"] * (1 - 0.06 * wilt)
    fade = 0.42 * wilt
    shade_of = mix(WHITE, rgb("#b59a72"), 1.1 * fade)
    low = spec["sunk"] * r * squash * 2  # how much of it is still in the ground
    tail = spec.get("tail", 0.0) * size
    center = Vector((0, 0, r * squash - low + tail * 0.62))

    if kind == "garlic":
        cloves = 7

        def profile(up, theta):
            s = (1 - up) / 2
            belly = math.sqrt(max(0.0, 1 - (2 * s ** 1.45 - 1) ** 2))
            bulb = belly ** (1.0 + 0.9 * max(0.0, 0.42 - s) / 0.42) if s < 0.42 else belly ** 0.85
            bulge = abs(math.cos((theta + math.pi / 2) * cloves / 2)) ** 0.6
            deep = 0.24 * math.sin(math.pi * min(1.0, s * 1.02)) ** 0.8
            return max(bulb, 0.22 * (s < 0.4)) / max(math.sqrt(max(0.0, 1 - up * up)), 1e-3) * (1 + 0.04 - deep * (1 - bulge))
    else:
        base = outline(SHAPES[kind])
        lumps = spec.get("lumps", 0.0)

        def profile(up, theta):
            return base(up, theta) * (1 + lumps * (math.sin(theta * 3 + up * 4 + 1) + 0.6 * math.sin(theta * 5 - up * 7)))

    bow = spec.get("bow", 0.0)
    body = Body(center, r, squash, profile, warp=(lambda p: Vector((p.x + bow * (p.z / squash - 0.4) ** 2 * r / r, p.y, p.z))) if bow else None)
    body.add_to(skin, lambda up, t: shade_of, 44, 48)
    foot, crown = body.at(-1, 0), body.at(1, 0)

    if tail:  # the thin root below the globe
        thick = r * spec["tail_width"]
        line = [foot + Vector((0.10 * tail * math.sin(t * 4), 0, r * 0.05 - (tail + low) * t)) for t in (i / 10 for i in range(11))]
        tube(beard, line, thick, thick * 0.12, *(mix(c, DRY[1], fade) for c in spec["tail_colors"]), sides=9, bulge=lambda t: 1 + 0.5 * math.exp(-((t / 0.10) ** 2)))
        for k in range(spec.get("hairs", 5)):
            at = line[2 + k % 7]
            a = k * GOLDEN
            tube(beard, curve(at, (math.cos(a), math.sin(a), -0.1), r * rng.uniform(0.25, 0.5), 0.8, steps=4), thick * 0.14, thick * 0.04, *spec["tail_colors"], sides=4)
    if spec.get("beard"):  # onions and garlic keep a tuft of string roots
        for k in range(round(spec["beard"] * (0.4 + 0.6 * growth))):
            a = k * GOLDEN
            start = foot + around(a) * r * 0.16 * math.sqrt((k % 9) / 9) + Vector((0, 0, r * 0.05))
            line = curve(start, around(a) * rng.uniform(0.7, 1.5) + Vector((0, 0, -0.35)), r * rng.uniform(0.55, 1.05), 0.55, steps=6)
            line = [Vector((p.x + 0.03 * r * math.sin(i * 1.9 + k), p.y + 0.03 * r * math.cos(i * 1.7 + k), max(p.z, r * 0.16 * (1 - i / 6) + 0.004))) for i, p in enumerate(line)]
            tube(beard, line, r * 0.026, r * 0.010, rgb("#fbf4de"), rgb("#e6d6ae"), sides=4)
    if spec.get("scars"):  # rings of old leaf stubs round the crown
        for k in range(spec["scars"]):
            a = k * GOLDEN
            at = body.at(1 - 0.10 * rng.uniform(0.2, 1.4), a)
            tube(stems, [at, at + around(a) * r * 0.05 + Vector((0, 0, r * rng.uniform(0.08, 0.18)))], r * 0.055, r * 0.040, mix(spec["rib"], SOIL[1], 0.4), mix(spec["rib"], SOIL[1], 0.6), sides=5)
    soil(ground, max(0.035, r * spec["heap"]), rng)

    # Papery neck for the bulbs, with skins peeling off it.
    if spec.get("neck"):
        long = spec["neck"] * r
        line = [crown + Vector((0.05 * r * math.sin(t * 5), 0, -0.10 * r + long * t)) for t in (i / 8 for i in range(9))]
        paper = tuple(mix(c, DRY[1], fade) for c in spec["paper"])
        tube(stems, line, r * spec["neck_width"], r * spec["neck_width"] * 0.62, paper[0], mix(paper[1], spec["leaf_colors"][0], 0.55), sides=16, bulge=lambda t: 1 - 0.28 * math.sin(math.pi * min(1, t * 1.15)))
        for k in range(spec.get("peels", 0)):  # loose skins
            a = -math.pi / 2 + (1 if k % 2 else -1) * (1.05 + 0.42 * (k // 2))
            at = body.at(0.93, a, 1.01)
            leaf(stems, frame(at, around(a) * 0.45 + Vector((0, 0, 1.0)), up=around(a) * -1), r * rng.uniform(0.5, 0.8), r * 0.42, paper[0], mix(paper[1], WHITE, 0.3), outline="ovate", droop=-0.8, fold=0.6, nu=8, half=2,
                 twist=rng.uniform(-0.6, 0.6))
        shoot = line[4:8]
    else:
        shoot = None
    if kind == "garlic" and growth > 0.5:  # one clove has come away
        side = Matrix.Rotation(1.15, 3, "Y")
        for s, turn in ((1, side), (-1, Matrix.Rotation(-1.25, 3, "Y"))):
            Body((s * r * 1.75, -r * 0.55, r * 0.30), r * 0.33, 1.75, lambda up, t: (1 - 0.55 * max(0.0, up) ** 1.4) * (1 + 0.10 * math.cos(3 * t)), tilt=turn).add_to(skin, lambda up, t: shade_of, 14, 18)

    # Tops.
    long = spec["spread"] * size
    lowest, highest = spec["splay"]
    green = tuple(mix(c, DRY[0], 1.2 * fade) for c in (spec["rib"], mix(spec["rib"], spec["leaf_colors"][0], 0.4)))
    for i, (t, open_) in enumerate(kit.crowd(spec["leaves"], spec["leaves"] * (0.35 + 0.65 * growth), 4)):
        a = i * GOLDEN + 0.4
        if wilt and not kit.FILM and math.sin(a) < -0.25:
            a = -a
        ahead = max(0.0, -math.sin(a)) ** 2
        tilt = math.radians(lowest + (highest - lowest) * t)
        tilt += (math.radians(88) - tilt) * 0.55 * ahead
        tilt *= 1 - 0.45 * wilt * (1 - 0.8 * ahead if kit.FILM else 1)  # the front ones may not hang over the face
        way = around(a) * math.cos(tilt) + Vector((0, 0, math.sin(tilt)))
        reach = long * (1.0 - 0.22 * t) * rng.uniform(0.90, 1.08) * open_
        old = rng.uniform(0.55, 0.95) * wilt if wilt or kit.FILM else 0.0
        young = tuple(mix(c, rgb("#c9e07a"), 0.25 * t) for c in spec["leaf_colors"])
        start = shoot[i % len(shoot)] if shoot else crown + around(a) * r * spec["crown"] * (1 - 0.7 * t) + Vector((0, 0, -0.03 * r))
        if spec["top"] == "strap":  # garlic
            paint = (mix(young[0], DRY[0], old), mix(young[1], DRY[1], old))
            blade(leaves, frame(start, way, up=(0, -0.7, 1)), reach, reach * spec["broad"], paint, outline="strap", nu=18, half=2, cup=0.55, droop=spec["droop"] * rng.uniform(0.7, 1.3) + 0.8 * wilt, twist=rng.uniform(-0.5, 0.5))
            continue
        if spec["top"] == "pipe":  # onion: hollow, pointed, a little blue
            line = curve(start, way, reach, 0.16 + 0.75 * wilt, steps=12)
            line = [Vector((p.x, p.y, max(p.z, 0.010))) for p in line]
            thick = reach * spec["stalk_width"]
            tube(leaves, line, thick, thick * 0.10, mix(mix(young[0], rgb("#e9efc4"), 0.4), DRY[0], old), mix(young[1], DRY[1], old), sides=10, bulge=lambda t: 0.72 + 0.55 * math.sin(math.pi * min(1.0, t * 1.02)) ** 0.8)
            continue
        stalk = reach * spec["stalk"]
        line = curve(start, way, stalk, 0.12 + 0.75 * wilt, steps=10)
        line = [Vector((p.x, p.y, max(p.z, 0.010))) for p in line]
        thick = reach * spec["stalk_width"]
        tube(stems, line, thick, thick * 0.55, green[0], green[1], sides=8, bulge=lambda t: 1 + 0.5 * math.exp(-((t / 0.08) ** 2)))
        if spec["top"] == "feather":
            feathers(leaves, stems, line, reach, young, green, old, rng)
            continue
        out = (line[-1] - line[-2]).normalized()
        tint = tuple(mix(c, WHITE, spec.get("painted", 0.0)) for c in young)
        paint = (mix(tint[0], DRY[0], old), mix(tint[1], DRY[1], old))
        far = reach * (1 - spec["stalk"] * 0.6)
        wide = far * spec["broad"] * rng.uniform(0.92, 1.08)
        turn = frame(line[-1] - out * far * 0.03, out, up=(0, -0.75, 1), roll=rng.uniform(-0.25, 0.25))
        droop = spec["droop"] * rng.uniform(0.8, 1.2) + 0.5 * wilt
        blade(leaves, turn, far, wide, paint, outline=spec["outline"], nu=spec.get("rows", 26), half=4, droop=droop, cup=0.28, frill=spec.get("frill", 0.0), waves=spec.get("waves", 4), margin=0.35, phase=rng.uniform(0, 6), twist=rng.uniform(-0.2, 0.2))
        for k in range(spec.get("lobes", 0)):  # radish and turnip leaves have loose lobes down the stalk
            for s in (-1, 1):
                at = line[9 - 2 * k]
                small = wide * (0.50 - 0.10 * k)
                side = out.cross(Vector((0, -0.75, 1))).normalized()
                blade(leaves, frame(at, side * s + out * 0.55, up=(0, -0.75, 1)), small, small * 0.62, paint, outline="ovate", saw=3, bite=0.25, half=2, droop=0.5, cup=0.2)

    seat = Seat([skin], center.x + body.at(spec["eyes"], -math.pi / 2).x - center.x, center.z + r * squash * spec["eyes"], r * spec["face"])
    if kit.FILM or not wilt:
        cheeks(skin, seat, 0.40 * (1 - wilt), spec.get("blush", rgb("#ff8f7a")))
    face(root, seat, mix(spec["lid"], DRY[0], fade), spec["iris"], mats, worn=wilt, size=spec.get("eye", 1.0), pitch=0.10)
    for part, tag, mat in ((leaves, "leaves", extra(mats, spec["leaf_skin"], 0.5, 0.1) if spec.get("leaf_skin") else mats["leaf"]), (skin, "head", extra(mats, kind, spec["rough"], spec["gloss"])),
                           (stems, "stems", mats["fibre"]), (beard, "root", mats["fibre"]), (ground, "soil", mats["matte"])):
        if part.verts:
            part.rest()
            part.to_object(f"{name}_{tag}", mat, root)
    return shade(root, keep=("_root",))
