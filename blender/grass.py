"""Narrow leaves and ground cover: sweet corn, lawn grass, clover."""
import math
import random

from mathutils import Matrix, Vector

from plantkit import Body, Part, Seat, barrel, cheeks, curve, empty, extra, face, frame, leaf, mix, rgb, shade, tube, with_blush

DRY = (rgb("#94803c"), rgb("#cdab62"))
DRY_EDGE = rgb("#7a5226")
GOLDEN = 2.399963


def tired(colors, amount):
    return tuple(mix(c, d, amount) for c, d in zip(colors, DRY))


def silk(part, start, count, long, colors, rng, lean=(0, -0.5)):
    """The hair on an ear of corn. Every kernel has one thread."""
    for _ in range(count):
        a = rng.uniform(0, 2 * math.pi)
        out = Vector((math.cos(a) * 0.7 + lean[0], math.sin(a) * 0.5 + lean[1], rng.uniform(0.9, 1.5)))
        size = long * rng.uniform(0.6, 1.1)
        line = curve(start + Vector((math.cos(a), math.sin(a), 0)) * long * 0.05, out, size, rng.uniform(1.1, 1.9), steps=6)
        wave = rng.uniform(0, 6)
        line = [p + Vector((math.sin(i * 1.3 + wave), math.cos(i * 1.1 + wave), 0)) * size * 0.035 * i / 6 for i, p in enumerate(line)]
        tube(part, line, long * 0.013, long * 0.007, *colors, sides=3)


def corn(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, hair = Part(), Part(), Part(), Part()
    height = spec["height"] * growth * (0.88 if wilt else 1)
    head_r = spec["head"] * (0.30 + 0.70 * growth)
    squash = spec["head_squash"] * (0.95 if wilt else 1)
    green = tired(spec["stem_colors"], 0.65) if wilt else spec["stem_colors"]
    stalk_top = height * 0.86
    joints = 9
    stem = [Vector((0.012 * height * math.sin(t * 4) + 0.10 * wilt * height * t * t, 0.02 * growth + 0.006 * math.cos(t * 6), stalk_top * t)) for t in (i / 36 for i in range(37))]
    thick = 0.004 + 0.012 * growth
    tube(stems, stem, thick, thick * 0.55, *green, sides=12, bulge=lambda t: 1 + 0.22 * math.exp(-((((t * joints) % 1 - 0.5) / 0.07) ** 2)))
    for k in range(6 if growth > 0.3 else 0):  # brace roots
        a = k * math.pi / 3
        tube(stems, [stem[1] + Vector((0, 0, 0.02)), Vector((math.cos(a) * thick * 2.6, math.sin(a) * thick * 2.6 + 0.02, -0.004))], thick * 0.22, thick * 0.16, *green, sides=5)

    count = max(4, round(spec["leaves"] * growth ** 0.6))
    for i in range(count):
        t = 0.10 + 0.86 * i / (count - 1)
        side = 1 if i % 2 else -1
        a = (0 if side > 0 else math.pi) + rng.uniform(-0.45, 0.45) + 0.25 * side
        at = stem[round(t * 36)]
        size = spec["leaf"] * (0.24 + 0.76 * growth) * (1.05 - 0.9 * abs(t - 0.45) ** 1.4) * rng.uniform(0.92, 1.08)
        colors, edge = spec["leaf_colors"], None
        if wilt:
            colors, edge = tired(colors, rng.uniform(0.55, 0.95)), DRY_EDGE
        sheath = [stem[max(0, round(t * 36) - 3)], at + Vector((0, 0, 0.004))]
        tube(stems, sheath, thick * 1.02, thick * 1.25, *green, sides=10)
        way = Vector((math.cos(a), math.sin(a), 1.75 - 1.2 * wilt + 0.6 * t))
        leaf(leaves, frame(at + Vector((math.cos(a), math.sin(a), 0)) * thick * 0.8, way, roll=rng.uniform(-0.15, 0.15)), size, size * 0.165 + 0.004, *colors, outline="strap",
             droop=(1.95 + 0.7 * wilt) * rng.uniform(0.85, 1.12), fold=0.42, ruffle=0.10, waves=5, twist=rng.uniform(-0.5, 0.5), edge=edge, nu=26, half=3, phase=rng.uniform(0, 6))

    if growth > 0.55:  # tassel
        straw = (rgb("#c9b25c"), rgb("#ead68c")) if not wilt else tired((rgb("#b59a50"), rgb("#cdb573")), 0.5)
        top = stem[-1]
        long = height * 0.15
        for k in range(12):
            a = k * GOLDEN
            way = Vector((0, 0, 1)) if k == 0 else Vector((math.cos(a) * 0.75, math.sin(a) * 0.75, 1.25))
            size = long * (0.85 if k == 0 else rng.uniform(0.70, 0.90))
            spike = curve(top + Vector((0, 0, 0 if k == 0 else long * 0.028 * (k % 5))), way, size, 0.0 if k == 0 else 0.35 + 0.4 * wilt, steps=9)
            tube(stems, spike, 0.0028, 0.0014, green[1], straw[0], sides=5)
            for i in range(2, 10):
                for m in range(3):
                    b = m * 2.09 + i
                    leaf(hair, frame(spike[i], (math.cos(b), math.sin(b), 0.7 - 0.6 * wilt)), 0.030, 0.0120, straw[0], mix(straw[1], rgb("#b9788a"), 0.35 * (m == 0)), outline="lance", droop=0.6, nu=3, half=1)

    husk = tuple(mix(c, rgb("#d9e29a"), 0.35) for c in spec["leaf_colors"])
    if wilt:
        husk = tired(husk, 0.75)
    threads = (mix(rgb("#dfe39a"), rgb("#c98a3a"), ripe), mix(rgb("#eef0b8"), rgb("#8a4420"), ripe))

    if growth > 0.5:  # a second ear, still wrapped
        at = stem[14]
        size = 0.030 * growth
        way = Vector((0.55, 0.10, 1.0)).normalized()
        turn = way.to_track_quat("Z", "Y").to_matrix()
        spot = at + Vector((0.030, 0, 0.02)) + way * size * 2.6
        Body(spot, size, 2.9, lambda up, th: (1 + 0.05 * math.cos(th * 7)) * (1 - 0.25 * max(0.0, up)), tilt=turn).add_to(leaves, lambda up, t: mix(*husk, 0.5 + 0.4 * up + 0.1 * math.cos(t * 7)), 18, 24)
        for k in range(5):
            a = k * 1.256
            out = turn @ Vector((math.cos(a), math.sin(a), 0))
            leaf(leaves, frame(spot - way * size * 2.5 + out * size * 0.5, way + out * 0.30, up=-out), size * 5.6, size * 1.9, *husk, outline="ovate", droop=-0.22, fold=0.35, nu=9, half=2)
        silk(hair, spot + way * size * 2.7, round(26 * growth), 0.075, threads, rng, lean=(0.5, -0.2))

    # The ear with the face: kernels in straight rows, husk peeled back like a collar.
    center = Vector((stem[22].x * 0.5, -head_r * 0.92 - thick, max(head_r * squash * 1.02, height * spec["ear"])))
    rows, tall = 16, 21 if growth > 0.5 else 15

    def flat(up, theta):
        """0 where the face goes, 1 elsewhere, so features sit on calmer kernels."""
        yaw = (theta + math.pi / 2 + math.pi) % (2 * math.pi) - math.pi
        pitch = math.asin(max(-1.0, min(1.0, up)))
        return min(1.0, max(0.0, math.hypot(yaw / 0.80, (pitch - 0.02) / 0.48) - 0.72) * 3)

    def kernels(up, theta):
        step = math.acos(max(-1.0, min(1.0, up))) / math.pi * tall
        across = abs(math.sin(theta * rows / 2 + (0.0 if int(step) % 2 else 0.0)))
        along = abs(math.sin(step * math.pi))
        return max(0.0, across) ** 0.45 * max(0.0, along) ** 0.45

    def shape(up, theta):
        return (1 - 0.20 * max(0.0, up) ** 2.2) * (1 - (0.085 * flat(up, theta) + 0.012) * (1 - kernels(up, theta)))

    ear = Body(center, head_r, squash, shape)
    young, gold = spec["fruit_colors"][0], spec["fruit_colors"][-1]
    ripe_gold = mix(young, gold, 0.25 + 0.75 * ripe)
    if wilt:
        ripe_gold = mix(ripe_gold, rgb("#9a7434"), 0.5)

    def paint(up, theta):
        lump = kernels(up, theta)
        own = 0.5 + 0.5 * math.sin(int(theta * rows / (2 * math.pi)) * 12.9 + int(math.acos(max(-1.0, min(1.0, up))) / math.pi * tall) * 78.2)
        color = mix(ripe_gold, rgb("#fff2b4"), 0.28 * own * flat(up, theta))
        return mix(mix(ripe_gold, rgb("#b8791a"), 0.75 * flat(up, theta) + 0.12), color, lump)

    fine = growth > 0.5
    ear.add_to(skin, paint if wilt else with_blush(paint, 0.40), rings=tall * (4 if fine else 3), segments=rows * (6 if fine else 4))
    foot = center + Vector((0, 0, -head_r * squash * 0.96))
    shank = stem[min(36, max(1, round((foot.z - 0.02) / stalk_top * 36)))]
    tube(stems, [Vector((shank.x, shank.y, max(0.004, foot.z - head_r * 0.5))), (shank + foot) / 2 + Vector((0, 0, -head_r * 0.35)), foot + Vector((0, 0, head_r * 0.2))], head_r * 0.22, head_r * 0.42, *green, sides=10)
    for k in range(13):
        a = -math.pi / 2 + 2 * math.pi * k / 13
        front = max(0.0, math.cos(a + math.pi / 2))
        out = Vector((math.cos(a), math.sin(a), 0))
        inner = k % 2
        size = head_r * squash * (1.95 - 0.12 * inner) * (1 - 0.62 * front ** 0.7) * rng.uniform(0.94, 1.06)
        start = foot + out * head_r * 0.42 + Vector((0, 0, head_r * 0.10))
        lift = 1.15 - 0.45 * front - 0.35 * wilt + 0.25 * inner
        leaf(leaves, frame(start, out + Vector((0, 0, lift)), up=-out + Vector((0, 0, 0.4)), roll=rng.uniform(-0.12, 0.12)), size, head_r * (0.95 - 0.2 * front), husk[0], mix(husk[1], rgb("#eef2b8"), 0.35), outline="ovate",
             droop=(-0.85 if front < 0.3 else 0.75) * (1 - 0.2 * inner) + 0.5 * wilt, fold=0.30, ruffle=0.03, waves=2, edge=DRY_EDGE if wilt else None, nu=16, half=3, phase=rng.uniform(0, 6))
    silk(hair, ear.at(1, 0) + Vector((0, 0, -head_r * 0.03)), round(44 + 60 * growth), head_r * 1.35, threads, rng, lean=(0.10, 0.10))
    face(root, ear, mix(ripe_gold, rgb("#8a5a14"), 0.35), spec["iris"], mats, worn=bool(wilt), pitch=0.10)

    leaves.to_object(f"{name}_leaves", mats["leaf"], root)
    stems.to_object(f"{name}_stems", mats["fibre"], root)
    skin.to_object(f"{name}_fruit", extra(mats, "bud", 0.34, 0.35), root)
    hair.to_object(f"{name}_silk", mats["matte"], root)
    return shade(root)


def ear(stems, seeds, points, long, colors, rng):
    """A grass flower: a feathery spike of overlapping seeds, each with a bristle."""
    last = len(points) - 1
    for i in range(round(last * 0.52), last + 1):
        t = (i / last - 0.52) / 0.48
        along = (points[i] - points[i - 1]).normalized()
        size = long * (0.95 - 0.45 * t)
        for m in range(5):
            b = m * 2 * math.pi / 5 + i * 0.9
            out = Vector((math.cos(b) * 0.55, math.sin(b) * 0.55, 0)) + along
            leaf(seeds, frame(points[i], out), size, size * 0.42, *colors, outline="lance", droop=0.25, fold=0.6, nu=4, half=1)
            if m % 2 == 0:
                tip = points[i] + out.normalized() * size * 0.9
                tube(stems, [tip, tip + (out + along * 0.4).normalized() * size * 0.9], 0.00035, 0.00015, colors[1], colors[1], sides=3)


def wrap(part, path, center, wide, low, high):
    """A grass blade lying along a path on a rounded surface, keeled down the middle."""
    last = len(path) - 1
    verts, faces, tints, uvs = [], [], [], []
    for i, p in enumerate(path):
        t = i / last
        along = (path[min(last, i + 1)] - path[max(0, i - 1)]).normalized()
        out = Vector((p.x - center.x, p.y - center.y, 0)).normalized()
        side = along.cross(out).normalized()
        half = wide * 0.5 * (1 - t ** 3) + 0.0002
        for v in (-1, 0, 1):
            verts.append(p + side * half * v + out * wide * (0.16 if v == 0 else 0.0))
            tints.append(mix(low, high, 0.25 + 0.75 * t) if v else mix(low, high, 0.6 * t))
    for i in range(last):
        for j in range(2):
            a = i * 3 + j
            faces.append((a, a + 1, a + 4, a + 3))
            u, step = i / last, 1 / last
            uvs.append([(0.05 + 0.45 * j, u), (0.50 + 0.45 * j, u), (0.50 + 0.45 * j, u + step), (0.05 + 0.45 * j, u + step)])
    part.add(verts, faces, tints, uvs)


def grass(name, spec, mats, growth, ripe, wilt):
    """A thick tuft of blades with seed heads over it. The face looks out through the blades of the tuft itself."""
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, seeds, front, soil = Part(), Part(), Part(), Part(), Part()
    size = 0.25 + 0.75 * growth
    r = spec["head"] * (0.42 + 0.58 * growth)
    spread = spec["spread"] * (0.22 + 0.78 * growth)
    spot = Vector((0, -spread * 0.40, r * 1.02))
    pale, deep = tired(spec["head_colors"], 0.5) if wilt else spec["head_colors"]

    # The heart of the tuft: blades packed side by side, so tight that they make one ribbed bundle.
    bundle = Body(spot, r, 1.12, lambda up, t: barrel(up, 2.4) * (0.94 + 0.09 * abs(math.sin(t * 11 + 0.8 * math.sin(up * 3)))) * (1 + 0.10 * up))
    bundle.add_to(front, lambda up, t: mix(mix(deep, pale, 0.50 + 0.38 * up), deep, 0.55 * (1 - abs(math.sin(t * 11 + 0.8 * math.sin(up * 3)))) ** 2), 26, 88)

    def shoot(foot, way, long, wide, droop, tone=0.35):
        colors = tuple(mix(c, rgb("#c5e07a"), tone * rng.random()) for c in spec["leaf_colors"])
        if wilt:
            colors = tired(colors, rng.uniform(0.45, 1.0))
        leaf(leaves, frame(foot, way, up=(0, -0.6, 1)), long, wide * rng.uniform(0.8, 1.25), *colors, outline="strap", droop=droop, fold=0.55, twist=rng.uniform(-0.8, 0.8), nu=8, half=1)

    count = round(spec["blades"] * (0.15 + 0.85 * growth))
    wide = spec["blade"] * (0.55 + 0.45 * growth)
    for i in range(count):
        reach = math.sqrt((i + 0.5) / count)
        a = i * GOLDEN
        foot = Vector((math.cos(a) * reach * spread * 0.72, math.sin(a) * reach * spread * 0.72, 0))
        if math.hypot(foot.x, foot.y - spot.y) < r * 0.80:
            continue
        ahead = foot.y < spot.y + r * 0.5 and abs(foot.x) < r * 1.25
        long = spec["height"] * size * rng.uniform(0.70, 1.25) * (1.10 - 0.35 * reach) * (0.26 if ahead else 1)
        way = Vector((math.cos(a) * reach * 0.62 + rng.uniform(-0.22, 0.22), math.sin(a) * reach * 0.45 + rng.uniform(-0.22, 0.22) - 0.15 * ahead, 1.25 - 0.85 * wilt))
        shoot(foot, way, long, wide, rng.uniform(0.35, 1.35) + 0.6 * wilt)
    for ring in range(3):  # blades laid upright over the bundle, tips free above the brow
        n = 26 - 5 * ring
        for k in range(n):
            a = -math.pi / 2 + (k + 0.5 * (ring % 2) - n / 2) * 2 * math.pi / n
            path = [bundle.at(-0.90 + 1.55 * t, a + 0.10 * math.sin(k * 2.4) * t, 1.015 + 0.028 * ring) for t in (j / 7 for j in range(8))]
            flare = Vector((math.cos(a), math.sin(a), 0))
            path += [path[-1] + (flare * (0.10 + 0.26 * j) * (1 + wilt) + Vector((0, 0, 1.0 - 0.10 * j * (1 + 2 * wilt)))) * r * 0.26 * j * (0.6 + 0.8 * ((k * 0.618 + ring * 0.3) % 1)) for j in (1, 2, 3)]
            tint = rng.random()
            low, high = (mix(c, rgb("#d3e98a"), 0.05 + 0.40 * tint) for c in spec["leaf_colors"])
            if wilt:
                low, high = tired((low, high), 0.35 + 0.4 * tint)
            wrap(front, path, bundle.center, wide * rng.uniform(0.95, 1.35), low, high)
    for i in range(round(46 * (0.4 + 0.6 * growth))):  # blades that rise out of the bundle over the brow
        a = i * GOLDEN
        reach = math.sqrt((i + 0.5) / 46)
        at = bundle.at(1 - 0.30 * reach * reach, a, 0.95)
        ahead = max(0.0, -math.sin(a)) * reach
        way = Vector((math.cos(a) * reach * 0.85, math.sin(a) * reach * 0.5 + 0.10, 1.2 - 0.7 * wilt * reach))
        shoot(at, way, spec["height"] * size * rng.uniform(0.45, 0.85) * (1 - 0.30 * ahead), wide * 1.05, rng.uniform(0.4, 1.2) + 0.7 * wilt)
    for s in (-1, 1):  # and blades that lap round the cheeks
        for k in range(7):
            at = bundle.at(-0.72 + 0.13 * k, -math.pi / 2 + s * (1.05 + 0.05 * (k % 3)), 1.0)
            shoot(at, Vector((s * 0.55, -0.12, 1.0 - 0.5 * wilt)), r * rng.uniform(1.0, 1.6), wide * 0.95, 0.8)
    if growth > 0.6:
        straw = tired((rgb("#b99a4e"), rgb("#e8d391")), 0.4 * wilt)
        for k in range(spec["seed_heads"]):
            a = 0.30 + k * 2 * math.pi / spec["seed_heads"]
            a = a if math.sin(a) > -0.60 else -a
            stalk = curve((math.cos(a) * spread * 0.40, math.sin(a) * spread * 0.35, 0), (math.cos(a) * 0.42, math.sin(a) * 0.25, 1.3 - 0.4 * wilt), spec["height"] * rng.uniform(1.55, 1.95) * growth, 0.30 + 0.5 * wilt, steps=22)
            tube(stems, stalk, 0.0015, 0.0010, *tired((rgb("#8fb35a"), rgb("#c9cf86")), 0.7 * wilt), sides=5)
            ear(stems, seeds, stalk, 0.0150 * size, straw, rng)
    Body((0, -spread * 0.05, 0), spread * 0.86, 0.13, lambda up, t: 1 + 0.06 * math.sin(t * 5) + 0.05 * math.sin(t * 9 + 1)).add_to(soil, lambda up, t: mix(rgb("#4a2f20"), rgb("#7a5338"), 0.4 + 0.3 * up + 0.12 * math.sin(t * 13)), 8, 26)

    seat = Seat([front], 0, spot.z + r * 0.02, r * 0.92)
    if not wilt:
        cheeks(front, seat, 0.36)
    face(root, seat, mix(deep, rgb("#20401a"), 0.3), spec["iris"], mats, worn=bool(wilt), pitch=0.04)
    for part, tag, mat in ((leaves, "leaves", mats["leaf"]), (front, "head", mats["leaf"]), (stems, "stems", mats["fibre"]), (seeds, "seeds", mats["matte"]), (soil, "soil", mats["matte"])):
        if part.verts:
            part.rest()
            part.to_object(f"{name}_{tag}", mat, root)
    return shade(root)


def leaflet(part, matrix, size, colors, mark, droop, phase=0.0, nu=13, half=3, dome=0.0, heart=0.10, wide=0.52):
    """A clover leaflet: heart-shaped, with the pale chevron across the middle."""
    verts, faces, tints, uvs = [], [], [], []
    y = z = 0.0
    for i in range(nu + 1):
        u = i / nu
        bend = -droop * u ** 1.4
        if i:
            y += math.cos(bend) * size / nu
            z += math.sin(bend) * size / nu
        reach = size * wide * max(0.03, math.sin(math.pi * min(1.0, 0.06 + u * 0.80)) ** 0.85)
        for j in range(-half, half + 1):
            v = j / half
            notch = -heart * size * (u > 0.75) * (u - 0.75) * 4 * (1 - abs(v)) ** 1.5  # the dent that makes it a heart
            lift = (dome * (1 - v * v) * math.sin(math.pi * min(1.0, u * 0.9 + 0.12)) if dome else 0.28 * abs(v) ** 1.3) * reach + 0.02 * size * math.sin(u * 9 + phase) * abs(v)
            verts.append(matrix @ Vector((v * reach, y + notch - lift * math.sin(bend), z + lift * math.cos(bend))))
            chevron = math.exp(-(((u - (0.70 - 0.32 * abs(v))) / 0.085) ** 2))
            tints.append(mix(mix(colors[0], colors[1], 0.35 + 0.5 * u), mark, chevron))
    row = 2 * half + 1
    for i in range(nu):
        for j in range(row - 1):
            k = i * row + j
            faces.append((k, k + 1, k + row + 1, k + row))
            a, b, c, d = j / (row - 1), (j + 1) / (row - 1), i / nu, (i + 1) / nu
            uvs.append([(a, c), (b, c), (b, d), (a, d)])
    part.add(verts, faces, tints, uvs)


def clover(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals = Part(), Part(), Part(), Part()
    size = 0.28 + 0.72 * growth
    spread = spec["spread"] * (0.20 + 0.80 * growth)
    height = spec["height"] * size
    green = tired(spec["stem_colors"], 0.6) if wilt else spec["stem_colors"]
    mark = mix(rgb("#e6f5cf"), rgb("#d9c48a"), 0.7 * wilt)
    white, blush = rgb("#fbf6ee"), rgb("#f2c3d4")
    if wilt:
        white, blush = rgb("#c9b08a"), rgb("#a9825f")

    def trefoil(foot, way, long, wide, colors, fold, count=3):
        stalk = curve(foot, way, long, 0.18 + 0.32 * wilt, steps=6)
        stalk = [Vector((p.x, p.y, max(p.z, 0.004))) for p in stalk]
        tube(stems, stalk, 0.0014 * size + 0.0004, 0.0010 * size + 0.0003, *green, sides=5)
        tip = stalk[-1]
        turn = rng.uniform(0, 2 * math.pi)
        for m in range(count):
            b = turn + m * 2 * math.pi / count
            aim = Vector((math.cos(b), math.sin(b), fold - 0.65 * wilt)) + Vector((way[0], way[1], 0)) * 0.15 + Vector((0, -0.10, 0))
            leaflet(leaves, frame(tip, aim), wide, colors, mark, 0.45 + 0.35 * wilt, rng.uniform(0, 6))

    count = max(5, round(spec["leaves"] * (0.14 + 0.86 * growth)))
    clear = spec["trefoil"] * (0.36 + 0.64 * growth)
    lucky = round(count * 0.62)
    for i in range(count):
        r = math.sqrt((i + 0.5) / count)
        a = i * GOLDEN + 0.8
        foot = Vector((math.cos(a) * r * spread * 0.72, math.sin(a) * r * spread * 0.72, 0))
        ahead = foot.y < -spread * 0.30 and abs(foot.x) < clear * 1.2
        way = Vector((math.cos(a) * r * 0.65 + rng.uniform(-0.2, 0.2), math.sin(a) * r * 0.65 + rng.uniform(-0.2, 0.2), 1.0))
        colors = tuple(mix(c, rgb("#9bd06a"), 0.30 * rng.random()) for c in spec["leaf_colors"])
        if wilt:
            colors = tired(colors, rng.uniform(0.45, 0.95))
        long = height * rng.uniform(0.62, 1.0) * (1.05 - 0.40 * r) * (0.50 if ahead else 1) * (0.75 if wilt else 1)
        # Exactly one of them has four.
        trefoil(foot, way, long, spec["leaf"] * size * rng.uniform(0.85, 1.12), colors, rng.uniform(0.05, 0.30), 4 if i == lucky and growth > 0.9 else 3)

    def floret(at, out, long, tint):
        leaf(petals, frame(at, out), long, long * 0.50, mix(tint, blush, 0.60), tint, outline="petal", droop=-0.65, fold=0.55, nu=5, half=1)

    if growth > 0.5:
        for k in range(spec["blooms"]):
            a = -0.25 + k * (math.pi + 0.5) / (spec["blooms"] - 1)  # behind and beside the face
            foot = Vector((math.cos(a) * spread * 0.55, math.sin(a) * spread * 0.40, 0))
            stalk = curve(foot, (math.cos(a) * 0.55, math.sin(a) * 0.35, 1), height * rng.uniform(1.25, 1.65), 0.10 + 0.5 * wilt, steps=8)
            tube(stems, stalk, 0.0016, 0.0013, *green, sides=5)
            r = 0.0185 * (0.6 + 0.4 * ripe)
            ball = stalk[-1] + Vector((0, 0, r * 0.6))
            Body(ball, r * 0.75).add_to(petals, lambda up, t: mix(rgb("#b9cf8a"), white, 0.5 + 0.5 * up), 6, 8)
            for m in range(74):
                up = 0.98 - 1.75 * (m + 0.5) / 74
                b = m * GOLDEN
                ring = math.sqrt(max(0.0, 1 - up * up))
                out = Vector((math.cos(b) * ring, math.sin(b) * ring, up))
                floret(ball + out * r * 0.50, out + Vector((0, 0, 0.30 if up > -0.2 else -0.5)), r * 0.72, white if up > -0.35 else mix(white, rgb("#c99a7a"), 0.45))

    # The face is a big three-part leaf, standing up to look at you.
    big = spec["trefoil"] * (0.36 + 0.64 * growth)
    hub = Vector((0, -spread * 0.52, height * 0.62 + big * 0.50))
    neck = [Vector((0.004 * math.sin(t * 4), hub.y * (0.55 + 0.45 * t), (hub.z - big * 0.05) * t)) for t in (i / 8 for i in range(9))]
    tube(stems, neck, 0.0030 * size + 0.0008, 0.0026 * size + 0.0008, *green, sides=7)
    colors = tired(spec["leaf_colors"], 0.5) if wilt else tuple(mix(c, rgb("#a9dc74"), 0.12) for c in spec["leaf_colors"])
    for k, (a, part_of) in enumerate(((math.pi / 2, 1.22), (math.pi * 1.10, 0.98), (math.pi * 1.90, 0.98))):
        aim = Vector((math.cos(a), 0.05, math.sin(a)))
        for dome, back in ((0.34, 0.0), (-0.12, 0.0006)):
            leaflet(skin, frame(hub + Vector((0, 0.0010 * k + back, 0)) + aim * big * 0.02, aim, up=(0, -1, 0)), big * part_of, colors, mark, 0.30 + 0.25 * wilt, nu=28, half=9, dome=dome, heart=0.13, wide=0.54)
    seat = Seat([skin], 0, hub.z + big * 0.62, big * 0.46)
    if not wilt:
        cheeks(skin, seat, 0.42)
    face(root, seat, mix(colors[0], rgb("#1f4a22"), 0.3), spec["iris"], mats, worn=bool(wilt), pitch=0.06)

    for part, tag, mat in ((leaves, "leaves", mats["leaf"]), (stems, "stems", mats["fibre"]), (skin, "head", mats["leaf"]), (petals, "flowers", mats["matte"])):
        if part.verts:
            part.rest()
            part.to_object(f"{name}_{tag}", mat, root)
    return shade(root)


KINDS = {"corn": corn, "grass": grass, "clover": clover}


def build(name, spec, mats, growth, ripe, wilt):
    return KINDS[spec["kind"]](name, spec, mats, growth, ripe, wilt)
