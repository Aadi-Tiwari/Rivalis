"""Cabbage cousins grown for their flower buds: broccoli, a small tree, and cauliflower, white curd in a cup of leaves."""
import math
import random

from mathutils import Vector

from plantkit import (Body, Part, Seat, blade, cheeks, curve, empty, extra, face, frame, mix, rgb, shade, tube)

DRY = (rgb("#8a7c3c"), rgb("#b8964e"))
DRY_EDGE = rgb("#6f4420")
GOLDEN = 2.399963


def around(a):
    return Vector((math.cos(a), math.sin(a), 0))


def bud(part, spot, out, size, colors, rng, rings=8, segments=12):
    """One floret: a lumpy cushion, dark in the creases and pale on top."""
    pale, deep = colors
    turn, waves, own = rng.uniform(0, 6), rng.choice((4, 5)), rng.uniform(-0.12, 0.12)
    lump = lambda u, t: 1 + 0.11 * math.cos(waves * t + turn) * (1 - u * u) + 0.06 * math.cos(9 * t + u * 7 + turn)  # noqa: E731
    Body(spot, size, 0.82, lump, tilt=out.to_track_quat("Z", "Y").to_matrix()).add_to(part, lambda u, t: mix(deep, pale, 0.34 + 0.60 * u + own), rings, segments)


def skirt(leaves, stems, spec, size, rng, wilt, start_r, base_z):
    """The big blue-green leaves round the outside."""
    count = max(5, round(spec["leaves"] * (0.35 + 0.65 * size)))
    low, high = spec["splay"]
    for i in range(count):
        t = i / (count - 1)
        a = i * GOLDEN + 0.4
        ahead = max(0.0, -math.sin(a)) ** 2
        tilt = math.radians(low + (high - low) * t) * (1 - spec["clear"] * ahead) * (0.35 if wilt else 1)
        way = around(a) * math.cos(tilt) + Vector((0, 0, math.sin(tilt)))
        long = spec["spread"] * size * (1.0 - 0.15 * t) * (1 - 0.35 * ahead) * rng.uniform(0.92, 1.08)
        old = rng.uniform(0.55, 0.95) if wilt else 0.0
        rib = mix(spec["rib"], DRY[1], 0.6 * old)
        stalk = curve(around(a) * start_r + Vector((0, 0, base_z + 0.012 * t)), way, long * spec["stalk"], 0.10 + 0.3 * wilt, steps=6)
        stalk = [Vector((p.x, p.y, max(p.z, 0.012))) for p in stalk]
        thick = long * spec["stalk_width"]
        tube(stems, stalk, thick, thick * 0.7, rib, rib, sides=8)
        out = (stalk[-1] - stalk[-2]).normalized()
        if wilt:
            out.z = max(out.z, 0.10)
        colors = tuple(mix(mix(c, spec["young"], 0.45 * t), d, old) for c, d in zip(spec["leaf_colors"], DRY))
        far = long * (1 - spec["stalk"] * 0.6)
        edge = mix(mix(colors[1], rgb("#e2efcf"), 0.45), DRY_EDGE, old)
        blade(leaves, frame(stalk[-1] - out * far * 0.03, out, up=(0, -0.45, 1), roll=rng.uniform(-0.2, 0.2)), far, far * spec["broad"], lambda u, v: mix(mix(colors[0], colors[1], u * 0.65 + abs(v) * 0.35), edge, max(0.0, abs(v) * 2 - 1.2)),
              outline=spec["outline"], nu=26, half=5, droop=spec["droop"] * (1.15 - 0.6 * t) * (0.5 if wilt else 1) + 0.2 * wilt, cup=0.38, frill=0.075, waves=4, margin=0.40, twist=rng.uniform(-0.2, 0.2), phase=rng.uniform(0, 6))


def build(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, buds, front = Part(), Part(), Part(), Part()
    size = 0.22 + 0.78 * growth
    r = spec["head"] * (0.36 + 0.64 * growth)
    fade = 0.55 * wilt
    pale, deep = mix(spec["crown_colors"][0], rgb("#c9a94e"), fade), mix(spec["crown_colors"][1], rgb("#8f7a35"), fade)
    light, dark = (mix(c, DRY[1], 0.8 * fade) for c in spec["head_colors"])

    if spec["kind"] == "broccoli":
        # A stout ribbed trunk with the face, forking under a dome of buds.
        tall = spec["trunk"] * size * (0.92 if wilt else 1)
        middle = Vector((0, 0, tall))
        path = [Vector((0, 0, tall * 1.10 * t - 0.004)) for t in (i / 14 for i in range(15))]
        tube(front, path, r * 1.02, r * 1.10, mix(light, rgb("#f1f6d2"), 0.4), light, sides=44, bulge=lambda t: 1 + 0.10 * math.cos(t * 5) + 0.16 * max(0.0, t - 0.7) / 0.3)
        dome = spec["dome"] * size
        flat = 0.66 * (0.85 if wilt else 1)
        center = middle + Vector((0, 0, dome * 0.30))
        for k in range(11):  # forks
            a = k * 2 * math.pi / 11 + 0.2
            reach = dome * 0.72
            end = center + around(a) * reach + Vector((0, 0, -dome * 0.10))
            begin = middle + around(a) * r * 0.55 + Vector((0, 0, -tall * 0.10))
            tube(stems, [begin, begin.lerp(end, 0.55) + Vector((0, 0, -dome * 0.05)), end], r * 0.34, r * 0.30, light, mix(light, deep, 0.35), sides=9)
        count = round(spec["florets"] * (0.45 + 0.55 * growth))
        for i in range(count):
            up = 1 - 1.30 * (i + 0.5) / count
            a = i * GOLDEN
            ring = math.sqrt(max(0.0, 1 - up * up))
            out = Vector((math.cos(a) * ring, math.sin(a) * ring, up / flat)).normalized()
            wave = 1 + 0.07 * math.sin(a * 3 + 1) + 0.05 * math.sin(a * 5 + up * 4)
            spot = center + Vector((math.cos(a) * ring * wave, math.sin(a) * ring * wave, up * flat)) * dome * 0.86
            bud(buds, spot, out, dome * spec["floret"] * rng.uniform(0.82, 1.20), (pale, deep), rng)
        seat = Seat([front], 0, tall * 0.47, r * 0.94)
        body_skin = extra(mats, "ribbed", 0.45, 0.10)
        skirt(leaves, stems, spec, size, rng, wilt, r * 0.7, 0.010)
    else:
        # One white curd, broken into knobs everywhere but the face, held by leaves.
        flat = spec["head_squash"] * (0.90 if wilt else 1)
        center = Vector((0, -spec["forward"] * size, r * flat * 1.12))
        def knobs(up, t):
            return abs(math.sin(t * 5.5 + 2.2 * up)) * abs(math.sin(up * 9 + 0.7 * math.sin(t * 5.5)))

        head = Body(center, r, flat, lambda up, t: 0.955 + 0.055 * knobs(up, t) ** 0.6)
        head.add_to(front, lambda up, t: mix(deep, pale, 0.45 + 0.55 * min(1.0, 1.6 * knobs(up, t))), 48, 88)
        count = round(spec["florets"] * (0.5 + 0.5 * growth))
        for i in range(count):
            up = 0.99 - 1.50 * (i + 0.5) / count
            a = i * GOLDEN
            yaw = (a + math.pi / 2 + math.pi) % (2 * math.pi) - math.pi
            if math.hypot(yaw / 0.92, (up - 0.02) / 0.52) < 1:
                continue
            spot = head.at(up, a, 1.0)
            out = (spot - center).normalized()
            bud(buds, spot + out * r * 0.02, out, r * spec["floret"] * rng.uniform(0.75, 1.25), (pale, deep), rng, rings=7, segments=10)
        tube(stems, [Vector((0, center.y * 0.5, 0)), Vector((0, center.y * 0.8, center.z * 0.5))], r * 0.45, r * 0.55, dark, light, sides=14)
        seat = Seat([front], 0, center.z + r * 0.01, r * 0.84)
        body_skin = extra(mats, "curd", 0.72)
        skirt(leaves, stems, spec, size, rng, wilt, r * 0.55, 0.014)

    if not wilt:
        cheeks(front, seat, 0.32)
    face(root, seat, mix(mix(dark, rgb("#3a4a20"), 0.25), DRY[0], fade), spec["iris"], mats, worn=bool(wilt), pitch=0.10)
    for part, tag, mat in ((leaves, "leaves", mats["leaf"]), (front, "head", body_skin), (buds, "crown", extra(mats, "crumb", 0.8)), (stems, "stems", mats["fibre"])):
        if part.verts:
            part.rest()
            part.to_object(f"{name}_{tag}", mat, root)
    return shade(root)
