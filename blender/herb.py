"""Bushy herbs with leaves in opposite pairs: basil and mint.

The head is the tip of a sprig, the part people pick: one big leaf hangs in front and carries the face, with its
neighbours crossed behind it.
"""
import math
import random

from mathutils import Vector

from plantkit import Part, Seat, blade, cheeks, curve, empty, extra, face, frame, leaf, mix, pillow, rgb, shade, tube

DRY = (rgb("#5d5428"), rgb("#94803f"))
DRY_EDGE = rgb("#4a321a")


def build(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, front, petals = Part(), Part(), Part(), Part()
    height = spec["height"] * growth * (0.85 if wilt else 1)
    green = tuple(mix(c, DRY[1], 0.5 * wilt) for c in spec["stem_colors"])
    shape = {k: spec[k] for k in ("outline", "saw", "bite") if k in spec}

    def tint(young, fade):
        base, tip = (mix(c, spec["young"], young) for c in spec["leaf_colors"])
        base, tip = mix(base, DRY[0], fade), mix(tip, DRY[1], fade)
        rim = mix(mix(tip, spec["young"], 0.35), DRY_EDGE, fade)
        return lambda u, v: mix(mix(base, tip, u * 0.55 + abs(v) * 0.35), rim, max(0.0, abs(v) * 2.2 - 1.4))

    def one(at, way, long, young, up=(0, 0, 1), roll=0.0, fine=False):
        fade = rng.uniform(0.55, 0.95) if wilt else 0.0
        blade(leaves, frame(at, way, up=up, roll=roll + rng.uniform(-0.12, 0.12)), long, long * spec["broad"] * rng.uniform(0.94, 1.06), tint(young, fade), dome=spec["dome"] * (0.4 if wilt else 1),
              cup=0.5 * wilt, droop=spec["droop"] * rng.uniform(0.85, 1.15) + 0.4 * wilt, nu=14 if fine else 9, half=5 if fine else 3, twist=rng.uniform(-0.15, 0.15), **shape)

    def dress(points, pairs, size, thick):
        """Hang pairs of leaves along one shoot, each pair turned a quarter from the last."""
        last = len(points) - 1
        tube(stems, points, thick, thick * 0.62, *green, sides=4)
        for k in range(pairs):
            t = 0.30 + 0.70 * k / max(1, pairs - 1) if pairs > 1 else 0.9
            i = max(1, round(t * last))
            along = (points[i] - points[i - 1]).normalized()
            first = along.cross(Vector((math.cos(k * 1.57 + 0.5), math.sin(k * 1.57 + 0.5), 0.1))).normalized()
            for s in (-1, 1):
                long = size * (1.10 - 0.40 * t) * rng.uniform(0.88, 1.12)
                way = first * s + along * (0.35 - 0.2 * wilt) + Vector((0, 0, -1.1 * wilt))
                foot = points[i] + first * s * long * 0.14
                tube(stems, [points[i], (points[i] + foot) / 2, foot], thick * 0.38, thick * 0.30, *green, sides=5)
                one(foot, way, long, 0.55 * t, up=(0, -0.35, 1))

    flop = 0.10 * wilt * height
    trunk = [Vector((0.02 * height * math.sin(t * 6) + flop * t * t, 0.012 * height * math.cos(t * 5), height * t)) for t in (i / 14 for i in range(15))]
    size = spec["leaf"] * (0.42 + 0.58 * growth)
    dress(trunk[:13], max(2, round(4 * growth + 1)), size, 0.0036 + 0.0046 * growth)

    shoots = round(spec["shoots"] * max(0.0, growth - 0.12) / 0.88)
    for k in range(shoots):
        t = 0.10 + 0.46 * k / max(1, shoots - 1)
        a = k * 2.399 + 0.9
        ahead = max(0.0, -math.sin(a)) ** 2
        out = Vector((math.cos(a), math.sin(a), 0.80 - 1.05 * wilt - 0.35 * ahead))
        reach = spec["spread"] * growth * rng.uniform(1.0, 1.3) * (1.15 - 0.45 * t)
        arm = curve(trunk[round(t * 14)], out, reach, -0.35 + 1.0 * wilt, steps=12)
        dress(arm, max(2, round(4 * growth)), size * 0.92, 0.0028 + 0.0025 * growth)
        if spec.get("spikes") and growth > 0.9 and k in spec["spikes"]:  # mint flowers: soft lilac whorls
            spike = curve(arm[-1], (0.12 * math.cos(a), 0.12 * math.sin(a), 1), 0.115, 0.2 * wilt, steps=12)
            tube(stems, spike, 0.0024, 0.0014, *green, sides=5)
            for ring in range(2, 13, 2):
                for n in range(8):
                    b = n * math.pi / 4 + ring
                    r = 0.0105 * (1.15 - ring / 20)
                    leaf(petals, frame(spike[ring] + Vector((math.cos(b), math.sin(b), 0)) * 0.004, (math.cos(b), math.sin(b), 0.5)), r, r * 0.85, spec["flower"], mix(spec["flower"], rgb("#ffffff"), 0.6), outline="heart", droop=0.9, nu=4, half=1)

    # The sprig on top.
    s = 0.36 + 0.64 * growth
    big = spec["top"] * s
    knot = trunk[-1] + Vector((0, -0.012 * s, big * (0.70 if not wilt else 0.52)))
    tube(stems, [trunk[12], trunk[-1] + Vector((0, 0.010 * s, 0.01)), knot + Vector((0, 0.012 * s, 0))], 0.0050 * s, 0.0044 * s, *green, sides=4)
    sag = 0.75 * wilt
    for x in (-1, 1):  # the pair across, then the pair behind
        one(knot + Vector((x * 0.010 * s, 0, 0)), Vector((x, -0.35, 0.18 - sag)), big * 0.94, 0.25, up=(0, -0.85, 1), fine=True)
        one(knot + Vector((x * 0.006 * s, 0.012 * s, 0.004 * s)), Vector((x * 0.62, 0.55, 0.62 - sag)), big * 0.80, 0.45, up=(0, -0.9, 0.6), fine=True)
        one(knot + Vector((x * 0.004 * s, -0.002 * s, 0.012 * s)), Vector((x * 0.55, -0.30, 1.0 - sag)), big * 0.42, 0.85, up=(0, -1, 0.2), fine=True)
        one(knot + Vector((x * 0.009 * s, 0.004 * s, -big * 0.28)), Vector((x * 0.9, 0.10, -0.55 - 0.4 * wilt)), big * 0.78, 0.10, up=(0, -0.9, 0.5), fine=True)
    one(knot + Vector((0, 0.004 * s, 0.014 * s)), Vector((0.1, 0.25, 1.0 - sag)), big * 0.36, 1.0, up=(0, -1, 0), fine=True)

    fade = 0.45 * wilt
    way = Vector((0, -0.30, -1)).normalized()
    pillow(front, frame(knot + Vector((0, -0.012 * s, 0.010 * s)), way, up=(0, -1, 0.3)), big * spec["hero"][0], big * spec["hero"][1], tint(0.30, fade), puff=spec["puff"], back=0.12,
           droop=0.30, nu=24, half=9, **shape)
    seat = Seat([front], 0, knot.z - big * spec["hero"][0] * spec["eyes"], big * spec["face"])
    if not wilt:
        cheeks(front, seat, 0.32)
    lid = mix(mix(spec["leaf_colors"][1], rgb("#1f3a18"), 0.25), DRY[0], fade)
    face(root, seat, lid, spec["iris"], mats, worn=bool(wilt), pitch=0.06)

    skin = extra(mats, spec["skin"], spec["rough"], spec["gloss"])
    for part, tag, mat in ((leaves, "leaves", skin), (front, "head", skin), (stems, "stems", mats["fibre"]), (petals, "flowers", mats["matte"])):
        if part.verts:
            part.rest()
            part.to_object(f"{name}_{tag}", mat, root)
    return shade(root)
