"""Shade fern: feathery arching fronds behind a fat fiddlehead. The face sits in the eye of the coil."""
import math
import random

from mathutils import Vector

from plantkit import Body, Part, Seat, cheeks, curve, empty, extra, face, frame, fuzz, leaf, mix, rgb, shade, tube

DRY = (rgb("#7d5a2c"), rgb("#b98a49"))


def spiral(part, start, height, coil, colors, rng, facing=0.0):
    """A fiddlehead: a stalk that rises and rolls up into a disc."""
    points = [Vector(start) + Vector((0, 0, height * t)) for t in (i / 8 for i in range(8))]
    hub = Vector(start) + Vector((math.cos(facing) * coil, math.sin(facing) * coil, height))
    for i in range(46):
        turn = i / 45 * 2.25 * 2 * math.pi
        r = coil * (1 - 0.82 * i / 45)
        out = Vector((-math.cos(turn) * math.cos(facing), -math.cos(turn) * math.sin(facing), math.sin(turn)))
        points.append(hub + out * r)
    tube(part, points, coil * 0.24, coil * 0.10, *colors, sides=8)
    fuzz(part, points[:20], coil * 0.2, 60, coil * 0.35, rgb("#c99c62"), rng)


def build(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin = Part(), Part(), Part()
    head_r = spec["head"] * (0.36 + 0.64 * growth)
    green = spec["stem_colors"]
    count = max(3, round(spec["leaves"] * growth ** 0.7))
    for i in range(count):
        a = i * 2.399 + 0.8
        front = max(0.0, -math.sin(a)) ** 2
        inner = i / count
        rise = (1.7 + 2.0 * inner) * (1 - 0.78 * front) - (1.4 + 1.2 * inner) * wilt
        length = spec["reach"] * (0.16 + 0.84 * growth) * rng.uniform(0.88, 1.1) * (1 - 0.18 * front)
        spine = curve((0.02 * math.cos(a), 0.02 * math.sin(a), 0.01), (math.cos(a), math.sin(a), max(0.2, rise)),
                      length, 0.66 + 0.25 * wilt, steps=26)
        spine = [Vector((p.x, p.y, max(0.012, p.z))) for p in spine]
        tube(stems, spine, length * 0.013, length * 0.004, *green, sides=6)
        base, tip = spec["leaf_colors"]
        tip = mix(tip, spec["young"], inner)
        if wilt:
            fade = rng.uniform(0.55, 0.98)
            base, tip = mix(base, DRY[0], fade), mix(tip, DRY[1], fade)
        for k in range(4, 27):
            t = k / 26
            along = (spine[k] - spine[k - 1]).normalized()
            sideways = along.cross(Vector((0, 0, 1)))
            sideways = sideways.normalized() if sideways.length > 1e-3 else Vector((1, 0, 0))
            size = length * 0.31 * math.sin(math.pi * (0.10 + 0.88 * t) ** 0.8) + length * 0.012
            for s in (-1, 1):
                leaf(leaves, frame(spine[k], sideways * s + along * 0.42 + Vector((0, 0, 0.06 - 0.6 * wilt)), up=(0, -0.7, 1)), size,
                     size * 0.23, mix(base, tip, t), tip, outline="strap", droop=0.45 + 0.7 * wilt, fold=0.25,
                     teeth=5, bite=0.50, nu=10, half=1, twist=rng.uniform(-0.15, 0.15))
        leaf(leaves, frame(spine[-1], spine[-1] - spine[-2]), length * 0.05, length * 0.015, base, tip,
             outline="lance", nu=4, half=1)

    if growth > 0.25:
        for k in range(round(4 * growth)):
            a = k * 1.5 + 0.4
            spiral(stems, (math.cos(a) * 0.05, 0.03 + abs(math.sin(a)) * 0.04, 0), 0.13 * growth + 0.03 * k * growth,
                   0.022 * (0.5 + growth / 2), spec["coil_colors"], rng, facing=0.0 if k % 2 else math.pi)

    pale, deep = spec["head_colors"]
    coil_dark, coil_light = spec["coil_colors"]
    if wilt:
        pale, deep = mix(pale, DRY[1], 0.6), mix(deep, DRY[0], 0.6)
        coil_dark, coil_light = mix(coil_dark, DRY[0], 0.6), mix(coil_light, DRY[1], 0.6)
    neck = 0.03 + spec["neck"] * growth * (0.7 if wilt else 1)
    outer = head_r * 1.62
    center = Vector((0, -0.075 * growth - 0.015, neck + outer))

    # One thick stalk rises at the left and rolls in on itself, a turn and three quarters, down to the face.
    line = [Vector((0.0, 0.0, 0.0)), Vector((-outer * 0.35, center.y * 0.5, neck * 0.45)), Vector((-outer * 0.82, center.y * 0.92, neck * 0.95))]
    turns, bends = 1.72, 76
    for i in range(bends):
        t = i / (bends - 1)
        a = math.pi * 1.14 - t * turns * 2 * math.pi
        far = outer + (head_r * 0.98 - outer) * t ** 0.9
        line.append(center + Vector((math.cos(a) * far, -head_r * 0.14 * t, math.sin(a) * far)))
    thick = head_r * 0.34
    tube(stems, line, thick, thick * 0.66, coil_dark, coil_light, sides=12)
    fuzz(stems, line[:26], thick * 0.9, 150, head_r * 0.28, rgb("#b9824a"), rng)
    for i in range(8, len(line) - 1):  # leaflets still rolled up, two by two along the coil
        t = i / (len(line) - 1)
        along = (line[i + 1] - line[i - 1]).normalized()
        inward = (center - line[i]).normalized()
        knob = head_r * (0.17 - 0.06 * t)
        for s, lift in ((1, 0.62), (0.2, 0.92)):
            spot = line[i] + inward * thick * 0.60 * s + Vector((0, -thick * lift * (1 - 0.30 * t), 0))
            Body(spot, knob, 0.62, tilt=along.to_track_quat("Z", "Y").to_matrix()).add_to(leaves, lambda up, th, k=0.35 + 0.5 * (i % 2): mix(deep, pale, k), 4, 7)

    head = Body(center + Vector((0, head_r * 0.25, 0)), head_r * 1.02, 1.0)
    head.add_to(skin, lambda up, theta: mix(deep, pale, 0.55 + 0.40 * up), 24, 40)
    seat = Seat([skin], center.x, center.z, head_r * 0.94)
    if not wilt:
        cheeks(skin, seat, 0.35)
    face(root, seat, mix(deep, rgb("#27401c"), 0.3), spec["iris"], mats, worn=bool(wilt), pitch=0.06)

    for part, tag, mat in ((leaves, "leaves", mats["leaf"]), (stems, "stems", mats["fibre"]), (skin, "head", extra(mats, "bud", 0.46, 0.20))):
        part.rest()
        part.to_object(f"{name}_{tag}", mat, root)
    return shade(root)
