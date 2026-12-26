"""Plants grown for leaves and stalks: lettuce, cabbage, kale, chard, spinach, celery, parsley.

The face sits on a real part of the plant, a big front leaf or stalk, so the outline stays that of the vegetable.
"""
import math
import random

from mathutils import Vector

import plantkit as kit

from plantkit import (OUTLINES, Body, Part, Seat, blade, cheeks, curve, empty, extra, face, frame, fuzz, mix, pillow, rgb, rib_stalk,
                      shade, tube)

DRY = (rgb("#8a7c3c"), rgb("#b8964e"))
DRY_EDGE = rgb("#6f4420")
GOLDEN = 2.399963
FRONT = -math.pi / 2


def tone(colors, edge=None, fade=0.0):
    """Leaf paint: base to tip, a lighter or darker rim, and as much autumn as `fade` asks for."""
    base, tip = (mix(c, d, fade) for c, d in zip(colors, DRY))
    rim = mix(edge, DRY_EDGE, fade) if edge else mix(tip, DRY_EDGE, fade)

    def paint(u, v):
        return mix(mix(base, tip, u * 0.65 + abs(v) * 0.35), rim, max(0.0, abs(v) * 1.9 - 1.0))

    return paint


def around(a):
    return Vector((math.cos(a), math.sin(a), 0))


def finish(name, root, mats, seat, body, spec, wilt, lid, parts, size=1.0, spread=0.40, pitch=0.10):
    if kit.FILM or not wilt:
        cheeks(body, seat, 0.35 * (1 - wilt))
    face(root, seat, lid, spec["iris"], mats, worn=wilt, size=size, spread=spread, pitch=pitch)
    for tag, (part, mat) in parts.items():
        if part.verts:
            part.rest()
            part.to_object(f"{name}_{tag}", mat, root)
    return shade(root)


def rosette(name, spec, mats, growth, ripe, wilt):
    """Lettuce, kale, chard and spinach: leaves in a spiral, with one big leaf standing in front to talk."""
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, front = Part(), Part(), Part()
    size = 0.20 + 0.80 * growth
    length, broad, stalk = spec["blade"] * size, spec["broad"], spec["stalk"] * size
    thick = spec["stalk_width"] * size
    low, high = spec["splay"]
    tiles = spec.get("tiles", 1)
    ribs = spec.get("ribs", [spec.get("rib", rgb("#dfeab8"))])
    hero_at = -spec["forward"] * size
    chosen = {k: spec[k] for k in ("outline", "frill", "waves", "margin") if k in spec}
    bend = spec["droop"]

    def tile(k):
        k %= tiles
        return (k / tiles, 0, (k + 1) / tiles, 1)

    def curls(part, turn, long, wide, bend, paint, each):
        """Kale's edge: a crowded row of small ruffs, rolled over one another right round the blade."""
        for k in range(each):
            for s in (-1, 1):
                u = 0.10 + 0.85 * (k + 0.25 * (s > 0)) / (each - 0.75)
                reach = OUTLINES[spec["outline"]](min(u, 0.985)) * wide / 2
                angle = -bend * u ** 1.3
                spot = Vector((s * reach * 0.86, long * u * math.cos(angle * 0.45), long * u * math.sin(angle * 0.45)))
                tip = max(0.0, u - 0.80) / 0.20
                way = Vector((s * (1 - 0.75 * tip), 0.35 + 0.9 * tip, rng.uniform(-0.35, 0.55)))
                ruff = wide * rng.uniform(0.27, 0.36)
                blade(part, turn @ frame(spot, way, roll=rng.uniform(-0.9, 0.9)), ruff, ruff * 1.45, paint, outline="fan", nu=9, half=2, droop=rng.uniform(-0.6, 0.9), cup=0.3,
                      frill=0.30, waves=2.0, margin=0.05, phase=rng.uniform(0, 6), uv=(0.05, 0.3, 0.45, 0.7))

    def one(a, tilt, scale, k, fade, inner=0.0, drop=1.0, nu=None):
        """A stalk and its blade, leaving the crown at azimuth `a`."""
        way = around(a) * math.cos(tilt) + Vector((0, 0, math.sin(tilt)))
        start = around(a) * spec["crown"] * size * (1.1 - 0.6 * inner) + Vector((0, 0, 0.006 + 0.012 * inner))
        rib = mix(ribs[k % len(ribs)], DRY[1], 0.6 * fade)
        long = stalk * scale
        if stalk > 0.001:
            line = curve(start, way, long, 0.10 + 0.75 * wilt, steps=7)
            line = [Vector((p.x, p.y, max(p.z, thick * 0.7))) for p in line]
            if spec.get("broad_stalk"):
                rib_stalk(stems, line, way.cross(Vector((0, 0, 1))).cross(way) * -1, thick, thick * 0.55, rib, rib, sides=14, ribs=5, taper=0.62)
            else:
                tube(stems, line, thick, thick * 0.62, mix(rib, rgb("#f4d9d6"), 0.35 * bool(spec.get("blush_root"))), rib, sides=7)
            start, way = line[-1], (line[-1] - line[-2]).normalized()
        way.z += wilt * (max(way.z, -0.05 if start.z > 0.03 else 0.12) - way.z)
        colors = tuple(mix(c, spec["young"], 0.65 * inner) for c in spec["leaf_colors"])
        colors = tuple(mix(c, rgb("#ffffff") if tiles > 1 else rgb("#c9e07a"), 0.16 * rng.random()) for c in colors)
        long = length * scale
        half = spec.get("half", 5)
        if spec.get("curls"):
            rim = tuple(mix(c, spec["edge"], 0.45) for c in colors)
            curls(leaves, frame(start, way, up=(0, -spec.get("show", 0.55), 1)), long, long * broad, bend * drop + 0.5 * wilt, tone(rim, spec["edge"], fade), spec["curls"])
        blade(leaves, frame(start - way * long * 0.02, way, up=(0, -spec.get("show", 0.55), 1), roll=rng.uniform(-0.25, 0.25)), long, long * broad * rng.uniform(0.92, 1.08), tone(colors, spec.get("edge"), fade),
              nu=nu or spec["rows"], half=half, droop=bend * drop * rng.uniform(0.8, 1.2) + 0.5 * wilt, cup=spec["cup"] * (1 + 0.6 * inner) + 0.35 * wilt,
              twist=rng.uniform(-0.2, 0.2), phase=rng.uniform(0, 6), uv=tile(k), **chosen)
        if spec.get("raised_rib"):  # the stalk runs on up the back of the blade
            turn = frame(start, way, up=(0, -spec.get("show", 0.55), 1))
            spine = [turn @ Vector((0, long * t * math.cos(bend * drop * t * 0.5), -long * t * math.sin(bend * drop * t * 0.5) + 0.002)) for t in (0, 0.2, 0.4, 0.6)]
            tube(stems, spine, thick * 0.60, thick * 0.16, rib, rib, sides=6)

    for i, (t, open_) in enumerate(kit.crowd(spec["leaves"], spec["leaves"] * (0.35 + 0.65 * growth), 6)):  # 0 outermost, 1 innermost
        a = i * GOLDEN + 0.4
        ahead = max(0.0, -math.sin(a))
        fade = rng.uniform(0.55, 0.95) * wilt if wilt or kit.FILM else 0.0
        tilt = math.radians(low + (high - low) * t)
        if ahead > 0.80 and t > spec.get("front_leaves", 0.30):
            a += math.copysign(0.75, math.cos(a))
            ahead = max(0.0, -math.sin(a))
        tilt *= 1 - spec.get("clear", 0.75) * ahead ** 2
        tilt *= 1 - 0.58 * wilt
        scale = (1.0 - 0.18 * t) * rng.uniform(0.92, 1.08) * (1 - 0.30 * ahead ** 2) * open_
        one(a, tilt, scale, i, fade, inner=t, drop=1.1 - 0.4 * t)

    # The leaf that talks.
    fade = 0.45 * wilt
    lean = Vector((0, spec.get("lean", -0.10) - 0.30 * wilt, 1)).normalized()
    foot = Vector((0, hero_at, 0.012))
    plain = Part()
    rib = mix(ribs[0], DRY[1], fade)
    tall, wide = length * spec["hero"][0] * (1 - 0.10 * wilt), length * spec["hero"][1]
    rise = stalk * spec.get("hero_stalk", 0.55) * (1 - 0.55 * wilt)
    if stalk > 0.001:
        line = [foot + lean * rise * k / 5 for k in range(6)]
        if spec.get("broad_stalk"):
            rib_stalk(stems, line, (0, -1, 0), thick * 1.7, thick * 0.9, rib, rib, sides=22, taper=0.72)
        else:
            tube(stems, line, thick * 1.35, thick, rib, rib, sides=9)
        foot = line[-1]
    colors = tuple(mix(c, spec["young"], spec.get("hero_pale", 0.30)) for c in spec["leaf_colors"])
    pillow(front, frame(foot - lean * tall * 0.03, lean, up=(0, -1, 0)), tall, wide, tone(colors, spec.get("edge"), fade), puff=spec.get("puff", 0.30), back=0.12,
           nu=spec["rows"] + 10, half=9, droop=spec.get("hero_droop", 0.25), phase=1.0, uv=tile(0), **{**chosen, **spec.get("hero_shape", {})})
    plain.verts, plain.faces = list(front.verts), list(front.faces)
    seat = Seat([plain], 0, foot.z + tall * spec["eyes"], wide * spec["face"])
    if spec.get("hero_curls"):
        rim = tuple(mix(c, spec["edge"], 0.55) for c in colors)
        curls(front, frame(foot, lean, up=(0, -1, 0)), tall, wide, spec.get("hero_droop", 0.25), tone(rim, spec["edge"], fade), spec["hero_curls"])
    if spec.get("raised_rib"):
        spine = [foot + lean * tall * t + Vector((0, -wide * 0.5 * spec.get("puff", 0.30) * min(1, t * 2.4) - 0.001, 0)) for t in (0, 0.06, 0.12, 0.18)]
        tube(stems, spine, thick * 1.0, thick * 0.35, rib, rib, sides=8)

    if spec.get("blush_root"):  # spinach is sold with a pink root crown
        Body((0, hero_at * 0.4, 0.004), spec["crown"] * size * 1.35, 0.8).add_to(stems, lambda up, t: mix(rgb("#e88a9a"), rgb("#cfe09a"), 0.5 + 0.5 * up), 8, 14)
    lid = mix(spec.get("lid") or mix(colors[1], rgb("#3a4a20"), 0.30), DRY[0], fade)
    if tiles > 1:
        lid = mix(rgb("#3f7f35"), DRY[0], fade)
    skin = extra(mats, spec["skin"], spec.get("rough", 0.55), spec.get("gloss", 0.0))
    stalks = extra(mats, "ribbed", 0.45, 0.15) if spec.get("broad_stalk") else mats["fibre"]
    return finish(name, root, mats, seat, front, spec, wilt, lid, {"leaves": (leaves, skin), "head": (front, skin), "stems": (stems, stalks)}, size=spec.get("eye", 1.0))


def cabbage(name, spec, mats, growth, ripe, wilt):
    """A tight ball of leaves wrapped over one another, sitting in a bowl of open ones."""
    rng = random.Random(name)
    root = empty(name)
    leaves, ball = Part(), Part()
    size = 0.22 + 0.78 * growth
    r = spec["head"] * (0.34 + 0.66 * growth)
    squash = 0.90 * (0.88 if wilt else 1)
    center = Vector((0, -0.022 * size, r * squash * 1.04))
    fade = 0.45 * wilt
    pale, deep = (mix(c, DRY[1], fade) for c in spec["head_colors"])

    Body(center, r * 0.97, squash).add_to(ball, lambda up, t: mix(deep, rgb("#2f4a2a"), 0.35), 14, 22)

    def wrap(a, end, half, lift, curl, tint):
        """A leaf pressed round the ball from its foot up over the top, with its edge just lifting."""
        nu, side = 20, 8
        middle, across = around(a), around(a + math.pi / 2)
        verts, faces, colors, uvs = [], [], [], []
        for i in range(nu + 1):
            u = i / nu
            phi = math.radians(-78 + (end + 78) * u)
            ridge = middle * math.cos(phi) + Vector((0, 0, math.sin(phi)))
            reach = half * math.sin(math.pi * (0.16 + 0.80 * u) ** 0.85) ** 0.55
            for j in range(-side, side + 1):
                v = j / side
                w = v * reach
                out = ridge * math.cos(w) + across * math.sin(w)
                rim = max(abs(v) ** 7, u ** 10)
                wave = 0.35 * math.sin(u * 17 + v * 5 + a * 3)
                far = r * (1 + lift + curl * rim * (1 + wave) + 0.016 * math.cos(v * 7) * (1 - rim))
                p = out * far
                verts.append(center + Vector((p.x, p.y, p.z * squash)))
                shine = mix(mix(deep, pale, tint + 0.35 * (1 - u) + 0.15 * math.cos(v * 3)), rgb("#eef8d2"), 0.55 * rim)
                colors.append(shine)
        row = 2 * side + 1
        for i in range(nu):
            for j in range(row - 1):
                k = i * row + j
                faces.append((k, k + 1, k + row + 1, k + row))
                a0, a1, b0, b1 = j / (row - 1), (j + 1) / (row - 1), i / nu, (i + 1) / nu
                uvs.append([(a0, b0), (a1, b0), (a1, b1), (a0, b1)])
        ball.add(verts, faces, colors, uvs)

    for turn, end, half, lift, curl, tint in (
            (math.pi / 2, 118, 1.25, 0.000, 0.03, 0.30), (0.15, 112, 1.15, 0.018, 0.035, 0.45), (math.pi - 0.1, 108, 1.15, 0.036, 0.035, 0.35),
            (FRONT + 1.0, 100, 1.05, 0.054, 0.045, 0.55), (FRONT - 0.95, 92, 1.05, 0.074, 0.050, 0.40), (FRONT + 0.10, 64, 0.98, 0.098, 0.055, 0.60)):
        wrap(turn, end, half, lift, curl, tint)

    count = max(5, round(spec["leaves"] * (0.35 + 0.65 * growth)))
    for i in range(count):
        t = i / (count - 1)
        a = i * GOLDEN + 0.9
        ahead = max(0.0, -math.sin(a))
        tilt = math.radians(6 + 44 * t) * (1 - 0.80 * ahead ** 1.5) * (0.35 if wilt else 1)
        way = around(a) * math.cos(tilt) + Vector((0, 0, math.sin(tilt)))
        long = spec["spread"] * size * (1.0 - 0.12 * t) * (1 - 0.22 * ahead) * rng.uniform(0.93, 1.07)
        old = rng.uniform(0.5, 0.95) if wilt else 0.0
        blade(leaves, frame(around(a) * r * 0.40 + Vector((0, -0.01, 0.010 + 0.022 * t)), way, roll=rng.uniform(-0.12, 0.12)), long, long * 1.06,
              tone(spec["leaf_colors"], spec["edge"], old), outline="fan", nu=20, half=6, droop=(0.95 - 0.45 * t) * (0.45 if wilt else 1) - 0.25 * (1 - ahead), cup=0.42, frill=0.045, waves=5, margin=0.55,
              twist=rng.uniform(-0.12, 0.12), phase=rng.uniform(0, 6))
    seat = Seat([ball], 0, center.z + r * 0.02, r * 0.86)
    skin = extra(mats, "cabbage", 0.50, 0.12)
    return finish(name, root, mats, seat, ball, spec, wilt, mix(deep, rgb("#3a4a20"), 0.25), {"leaves": (leaves, skin), "head": (ball, skin)}, size=0.92, pitch=0.12)


def leafy_top(leaves, stems, tip, way, length, spec, colors, fade, rng):
    """Celery leaf: three stalked leaflets, each cut into pointed teeth."""
    side = way.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
    paint = tone(colors, None, fade)
    for s, share in ((0, 1.0), (1, 0.78), (-1, 0.78)):
        aim = (way * (1.0 if s == 0 else 0.35) + side * s + Vector((0, 0, 0.25 - 0.9 * (fade > 0)))).normalized()
        foot = tip + aim * length * 0.28 * share
        tube(stems, [tip, foot], length * 0.035, length * 0.026, *spec["stem_colors"], sides=5)
        for turn, part in ((0.0, 1.0), (0.95, 0.72), (-0.95, 0.72)):
            out = (aim + side * turn * (1 if s == 0 else 0.6) + way * abs(turn) * 0.35 * (s != 0)).normalized()
            size = length * 0.62 * share * part * rng.uniform(0.88, 1.12)
            blade(leaves, frame(foot, out, roll=rng.uniform(-0.4, 0.4)), size, size * 0.86, paint, outline="ovate", saw=5, bite=0.34, half=2, droop=0.5 + 0.6 * (fade > 0), cup=0.30,
                  twist=rng.uniform(-0.3, 0.3))


def celery(name, spec, mats, growth, ripe, wilt):
    """A bunch of ribbed stalks held tight at the foot and leafy at the top."""
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, front, thin = Part(), Part(), Part(), Part()
    size = 0.24 + 0.76 * growth
    tall, wide = spec["stalk"] * size, spec["stalk_width"] * size
    fade = 0.5 * wilt
    foot, crown = (mix(c, DRY[1], fade) for c in spec["stem_colors"])
    white = mix(rgb("#f4f8dc"), DRY[1], 0.4 * fade)
    base = Vector((0, -0.012 * size, 0.0))

    def stalk(part, a, ring, height, lean, breadth, sides=22):
        out = around(a)
        start = base + out * ring
        line = []
        for k in range(12):
            t = k / 11
            swell = math.sin(min(1.0, t * 3.2) * math.pi / 2)  # pinched at the foot, straight above
            spread = ring * (0.35 + 0.65 * swell) + lean * height * t * t + 0.16 * wilt * height * t ** 2.5
            line.append(base + out * spread + Vector((0, 0, height * t * (1 - 0.18 * wilt * t))))
        rib_stalk(part, line, out, breadth, breadth * 0.62, white, mix(foot, crown, 0.7), ribs=8, sides=sides, taper=0.66)
        return start, line

    rings = [(9, 0.052, 0.94, 0.13, 1.0), (5, 0.026, 1.04, 0.05, 0.8)] if growth > 0.5 else [(6, 0.045, 0.95, 0.14, 1.1), (2, 0.018, 1.0, 0.04, 0.8)]
    for count, ring, share, lean, breadth in rings:
        for k in range(count):
            a = FRONT + 2 * math.pi * (k + (0 if ring > 0.03 else 0.5)) / count
            if ring > 0.03 and k == 0:
                continue  # the talking stalk stands here
            height = tall * share * rng.uniform(0.92, 1.08)
            _, line = stalk(stems, a + rng.uniform(-0.06, 0.06), ring * size, height, lean * rng.uniform(0.7, 1.2), wide * breadth * rng.uniform(0.9, 1.05))
            way = (line[-1] - line[-2]).normalized()
            out = around(a)
            colors = tuple(mix(c, spec["young"], 0.5 * (ring < 0.03)) for c in spec["leaf_colors"])
            old = rng.uniform(0.5, 0.95) if wilt else 0.0
            for side, start in ((0, 11), (1, 11), (-1, 10)):
                aim = (way + around(a + 1.4 * side) * 0.42 * abs(side) + out * 0.10 * (side == 0)).normalized()
                long = spec["top"] * size * rng.uniform(0.85, 1.10) * (1 if side == 0 else 0.80)
                twig = curve(line[start], aim, long * 0.62, 0.08 + 0.75 * wilt, steps=5)
                tube(thin, twig, wide * 0.17, wide * 0.09, crown, crown, sides=6)
                leafy_top(leaves, thin, twig[-1], (twig[-1] - twig[-2]).normalized(), long * 0.66, spec, colors, old, rng)

    # The stalk in front carries the face.
    broad = wide * 1.95
    _, line = stalk(front, FRONT, 0.056 * size, tall * 0.90, 0.03, broad, sides=34)
    old = 0.7 * wilt
    twig = curve(line[-1], (0, -0.10, 1), spec["top"] * size * 0.42, 0.2 + 0.6 * wilt, steps=4)
    tube(thin, twig, wide * 0.24, wide * 0.12, crown, crown, sides=6)
    for s in (0, 1, -1):
        leafy_top(leaves, thin, twig[-1], Vector((0.75 * s, -0.12, 1)).normalized(), spec["top"] * size * (0.60 if s == 0 else 0.5), spec, spec["leaf_colors"], old, rng)
    Body(base + Vector((0, 0, 0.004 * size)), 0.058 * size, 0.40).add_to(stems, lambda up, t: mix(rgb("#cdb98a"), white, 0.5 + 0.7 * up), 8, 20)
    seat = Seat([front], 0, tall * 0.50, broad * 1.02)
    lid = mix(mix(foot, crown, 0.5), rgb("#4d6a2a"), 0.35)
    ribbed = extra(mats, "ribbed", 0.38, 0.25)
    return finish(name, root, mats, seat, front, spec, wilt, lid, {"leaves": (leaves, extra(mats, "celery", 0.5)), "stalks": (stems, ribbed), "head": (front, ribbed), "stems": (thin, mats["fibre"])},
                  size=1.12)


def parsley(name, spec, mats, growth, ripe, wilt):
    """A bunch of thin stems, each ending in a tight curly ruff. The face looks out of the curls."""
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, front = Part(), Part(), Part()
    size = 0.26 + 0.74 * growth
    height, dome = spec["stem"] * size * (0.72 if wilt else 1), spec["dome"] * size
    green = tuple(mix(c, DRY[1], 0.6 * wilt) for c in spec["stem_colors"])
    center = Vector((0, 0, height + dome * 0.42))
    r = spec["head"] * (0.42 + 0.58 * growth)
    spot = center + Vector((0, -dome * 0.74, -dome * 0.02))

    def curl(at, out, long, fade):
        """One leaflet, so frilled that it rolls over on itself."""
        colors = tuple(mix(c, spec["young"], 0.45 * rng.random()) for c in spec["leaf_colors"])
        blade(leaves, frame(at, out, roll=rng.uniform(-1.5, 1.5)), long, long * 1.15, tone(colors, spec["edge"], fade), outline="fan", nu=16, half=3, droop=rng.uniform(0.3, 1.1), cup=0.35,
              frill=0.32, waves=2.6, margin=0.10, twist=rng.uniform(-0.5, 0.5), phase=rng.uniform(0, 6))

    count = round(spec["tufts"] * (0.22 + 0.78 * growth))
    for i in range(count):
        up = 1 - 1.42 * (i + 0.5) / count
        a = i * GOLDEN
        ring = math.sqrt(max(0.0, 1 - up * up))
        out = Vector((math.cos(a) * ring, math.sin(a) * ring, up))
        far = dome * rng.uniform(0.84, 1.06) * (1 + 0.10 * wilt * (up < 0))
        at = center + Vector((out.x * far, out.y * far, out.z * far * 0.80 - 0.30 * dome * wilt * ring))
        if at.y < spot.y + r * 0.8 and math.hypot(at.x - spot.x, (at.z - spot.z) * 0.95) < r * 1.10:
            continue
        fade = rng.uniform(0.5, 0.95) if wilt else 0.0
        foot = Vector((math.cos(a) * ring * 0.016, math.sin(a) * ring * 0.016, 0))
        if i % 3 == 0:
            middle = foot.lerp(at, 0.55) + around(a) * 0.012 * size * ring
            tube(stems, [foot, middle, at], 0.0030 * size, 0.0018 * size, *green, sides=6)
        for k in range(4):
            way = (out + around(a + k * 1.57 + 0.4) * 0.85 + Vector((0, 0, 0.15 - 0.5 * wilt))).normalized()
            curl(at - out * dome * 0.10, way, dome * rng.uniform(0.40, 0.54), fade)
    for i in range(round(15 * size)):  # bare stems at the foot, where the bunch is held
        a = i * GOLDEN
        ring = math.sqrt((i + 0.5) / 15)
        tube(stems, [around(a) * ring * 0.020 * size, around(a) * ring * 0.026 * size + Vector((0, 0, height * 0.5)), around(a) * ring * 0.055 * size + Vector((0, 0, height * 1.05))],
             0.0032 * size, 0.0024 * size, *green, sides=6)
    pale, deep = (mix(c, DRY[1], 0.5 * wilt) for c in spec["head_colors"])
    head = Body(spot + Vector((0, r * 0.55, 0)), r, 0.96)
    head.add_to(front, lambda up, t: mix(deep, pale, 0.55 + 0.4 * up), 24, 40)
    for k in range(14):  # curls that lap over the edge of the face
        a = 2 * math.pi * k / 14
        rim = head.center + Vector((math.cos(a) * r * 0.95, -r * 0.30, math.sin(a) * r * 0.92))
        curl(rim, Vector((math.cos(a), -0.45, math.sin(a))), dome * 0.36, 0.7 * wilt)
    seat = Seat([front], 0, head.center.z, r)
    skin = extra(mats, "mint", 0.6)
    return finish(name, root, mats, seat, front, spec, wilt, mix(deep, rgb("#1f3a18"), 0.3), {"leaves": (leaves, skin), "head": (front, skin), "stems": (stems, mats["fibre"])}, pitch=0.06)


KINDS = {"rosette": rosette, "cabbage": cabbage, "celery": celery, "parsley": parsley}


def build(name, spec, mats, growth, ripe, wilt):
    return KINDS[spec["kind"]](name, spec, mats, growth, ripe, wilt)
