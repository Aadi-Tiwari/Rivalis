"""Plants grown for their flowers: sunflower, marigold, lavender."""
import math
import random

from mathutils import Matrix, Vector

from plantkit import Body, Part, curve, empty, extra, face, frame, fuzz, leaf, mix, rgb, shade, tube, with_blush

DRY = (rgb("#7f7434"), rgb("#b8954c"))
DRY_EDGE = rgb("#70451f")
DRY_PETAL = (rgb("#8a5a22"), rgb("#c69a45"))
GOLDEN = 2.399963


def tired(colors, amount, dry=DRY):
    return tuple(mix(c, d, amount) for c, d in zip(colors, dry))


def seed_disc(skin, head, spec, growth, wilt):
    """Seeds packed the way a sunflower really does it: each one turned 137.5 degrees from the last."""
    total = round(520 * (0.25 + 0.75 * growth))
    dark, ring, heart = rgb("#3a2110"), rgb("#6b3f18"), rgb("#d9a03c")
    for n in range(total):
        r = math.sqrt((n + 0.5) / total) * 0.985
        a = n * GOLDEN
        x, z = r * math.cos(a), r * math.sin(a)
        if r < 0.70 and abs(x) < 0.62 and -0.50 < z < 0.62:
            continue  # room for the face
        spot = head.center + head.tilt @ (Vector((x, -math.sqrt(max(0.0, 1 - r * r)), z)) * head.radius * 1.005)
        size = head.radius * (0.030 + 0.016 * r) / (0.5 + 0.5 * growth)
        color = mix(mix(heart, ring, (r - 0.55) * 3.2), dark, (r - 0.78) * 4)
        tilt = Matrix.Rotation(-(math.pi / 2 - a), 3, "Y")
        Body(spot, size, 1.45, tilt=tilt).add_to(skin, lambda up, t, c=color: mix(c, rgb("#f0d9a0"), 0.35 * max(0.0, up)), 4, 6)


def rays(petals, center, tilt, radius, count, long, wide, colors, turn, back, droop, rng, nu=9, half=2):
    """One ring of petals round a head that faces forward. `back` leans them away from the viewer."""
    for k in range(count):
        a = 2 * math.pi * (k + turn) / count + rng.uniform(-0.05, 0.05)
        out = Vector((math.cos(a), 0, math.sin(a)))
        size = long * rng.uniform(0.88, 1.10)
        leaf(petals, frame(center + tilt @ (out * radius + Vector((0, 0.10 * radius * back, 0))), tilt @ (out + Vector((0, 0.35 * back - 0.12, 0))),
                           up=tilt @ Vector((0, -1, 0)), roll=rng.uniform(-0.25, 0.25)),
             size, size * wide, *colors, outline="lance", droop=droop * rng.uniform(0.6, 1.4), fold=0.22, ruffle=0.03, waves=2,
             twist=rng.uniform(-0.25, 0.25), nu=nu, half=half, phase=rng.uniform(0, 6))


def sunflower(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals = Part(), Part(), Part(), Part()
    height = spec["height"] * growth * (0.88 if wilt else 1)
    head_r = spec["head"] * (0.30 + 0.70 * growth)
    long = spec["petal"] * (0.22 + 0.78 * growth) * (0.45 + 0.55 * ripe)
    top = max(head_r * 1.4, height - head_r - long * 0.92)
    green = tired(spec["stem_colors"], 0.55) if wilt else spec["stem_colors"]

    stem = []
    for i in range(29):
        t = i / 28
        hook = max(0.0, t - 0.86) / 0.14
        stem.append(Vector((0.010 * math.sin(t * 6) * growth, 0.050 * growth + 0.004 * math.cos(t * 5) - 0.03 * growth * hook ** 2, top * t + head_r * 0.06 * math.sin(hook * math.pi))))
    thick = 0.0045 + 0.0125 * growth
    tube(stems, stem, thick, thick * 0.78, *green, sides=12, bulge=lambda t: 1 + 0.35 * math.exp(-((t / 0.03) ** 2)))
    fuzz(stems, stem, thick * 0.85, round(520 * growth), 0.011, rgb("#e2ebc0"), rng)

    count = max(3, round(spec["leaves"] * growth ** 0.75))
    for i in range(count):
        t = 0.10 + 0.74 * i / max(1, count - 1)
        a = i * GOLDEN + 0.5
        front = max(0.0, -math.sin(a)) * (t > 0.6)
        size = spec["leaf"] * (0.28 + 0.72 * growth) * (1.12 - 0.62 * t) * rng.uniform(0.9, 1.1)
        out = Vector((math.cos(a), math.sin(a), 0.75 - 1.0 * wilt - 0.7 * front))
        stalk = curve(stem[round(t * 28)], out, size * 0.55, 0.42 + 0.5 * wilt, steps=7)
        tube(stems, stalk, size * 0.026, size * 0.018, *green, sides=7)
        colors, edge = spec["leaf_colors"], None
        if wilt:
            colors, edge = tired(colors, rng.uniform(0.5, 0.95)), DRY_EDGE
        aim = (stalk[-1] - stalk[-2]).normalized() + Vector((0, 0, 0.10 - 0.7 * wilt))
        leaf(leaves, frame(stalk[-1], aim, roll=rng.uniform(-0.2, 0.2)), size, size * 0.82, *colors, outline="heart",
             droop=0.95 + 0.5 * wilt, fold=0.26 + 0.5 * wilt, teeth=8, bite=0.13, ruffle=0.04, waves=3, twist=rng.uniform(-0.25, 0.25),
             edge=edge, nu=24, half=4, phase=rng.uniform(0, 6))
    if growth < 0.15:
        for s in (-1, 1):  # seed leaves
            leaf(leaves, frame(stem[9], (s, -0.25, 0.35)), 0.055, 0.026, *spec["leaf_colors"], outline="lance", droop=0.4, fold=0.1, nu=8, half=2)

    nod = Matrix.Rotation(math.radians(20 if wilt else 3), 3, "X")
    center = stem[-1] + Vector((0, -head_r * 0.46, 0))
    head = Body(center, head_r, 1.0, tilt=nod @ Matrix.Diagonal((1.0, 0.46, 1.0)))
    gold, brown, back = rgb("#e9b24a"), rgb("#5b3515"), green[1]
    if wilt:
        gold, brown = mix(gold, rgb("#8a6a34"), 0.6), mix(brown, rgb("#4a3420"), 0.6)

    def paint(up, theta):
        ahead = -math.sqrt(max(0.0, 1 - up * up)) * math.sin(theta)
        rim = math.sqrt(max(0.0, 1 - ahead * ahead))
        return back if ahead < 0.02 else mix(gold, brown, (rim - 0.62) * 4.5)

    head.add_to(skin, paint if wilt else with_blush(paint, 0.45, rgb("#f07a3c")), rings=30, segments=56)
    seed_disc(skin, head, spec, growth, wilt)

    unripe = 1 - ripe
    base, tip = (mix(c, rgb("#a9c24e"), 0.75 * unripe) for c in spec["petal_colors"])
    if wilt:
        base, tip = tired((base, tip), 0.7, DRY_PETAL)
    lean = 1.7 * unripe
    for ring, (n, size, behind) in enumerate(((19, 0.86, 0.2), (21, 1.0, 1.0), (21, 0.98, 1.9))):
        dim = 0.10 * ring
        rays(petals, center, nod, head_r * 0.93, n, long * size, 0.34, (mix(base, rgb("#c9760f"), dim), mix(tip, base, dim)), ring * 0.37, behind - lean,
             (0.55 + 0.95 * wilt) * (0.3 + 0.7 * ripe) - 0.7 * unripe, rng)
    for ring in range(2):  # green bracts behind the petals
        rays(leaves, center + nod @ Vector((0, head_r * 0.16, 0)), nod, head_r * 0.88, 15, head_r * (0.62 + 0.55 * unripe), 0.42, green, ring * 0.5, 1.2 + ring * 0.6 - 2.6 * unripe, 0.4, rng, nu=7, half=1)

    face(root, head, mix(gold, rgb("#5b3515"), 0.42), spec["iris"], mats, worn=bool(wilt), size=0.92, pitch=0.10, spread=0.36)
    leaves.to_object(f"{name}_leaves", mats["leaf"], root)
    stems.to_object(f"{name}_stems", mats["fibre"], root)
    skin.to_object(f"{name}_disc", extra(mats, "bud", 0.62), root)
    petals.to_object(f"{name}_petals", mats["petal"] if "petal" in mats else mats["matte"], root)
    return shade(root)


def pompon(petals, center, aim, radius, colors, rng, rings=5, skip_front=False, wilt=0):
    """Marigold bloom: rings of ruffled petals, tight in the middle and flaring at the rim."""
    aim = Vector(aim).normalized()
    side = aim.orthogonal().normalized()
    other = aim.cross(side)
    first = 45 if skip_front else 14  # the talking bloom keeps its middle open for the face
    for ring in range(rings):
        t = ring / (rings - 1)
        polar = math.radians(first + (150 - first) * t) * (0.86 if not skip_front else 1)
        count = round((13 if skip_front else 7) + (11 if skip_front else 14) * math.sin(min(polar, math.pi / 2)))
        for k in range(count):
            a = 2 * math.pi * (k + 0.5 * (ring % 2)) / count + rng.uniform(-0.08, 0.08)
            out = side * math.cos(a) + other * math.sin(a)
            way = aim * math.cos(polar) + out * math.sin(polar)
            size = radius * (0.50 + 0.42 * t if skip_front else 0.86) * rng.uniform(0.88, 1.12) * (1 - 0.18 * (1 - t))
            deep, light = colors
            leaf(petals, frame(center + way * radius * (0.80 if skip_front else 0.34), way + aim * 0.15, up=aim, roll=rng.uniform(-0.3, 0.3)), size, size * 1.02,
                 mix(deep, light, 0.25 * t), mix(light, deep, 0.35 * t), outline="petal", droop=0.80 + 0.6 * wilt, fold=0.22, ruffle=0.11, waves=1.6,
                 edge=mix(light, rgb("#fff0a8"), 0.35), nu=7, half=2, phase=rng.uniform(0, 6))


def marigold(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals = Part(), Part(), Part(), Part()
    head_r = spec["head"] * (0.36 + 0.64 * growth)
    height = max(head_r * 1.5, spec["height"] * growth * (0.86 if wilt else 1) - head_r * 1.5)
    green = tired(spec["stem_colors"], 0.55) if wilt else spec["stem_colors"]
    colors = tuple(mix(c, rgb("#9fb84a"), 0.75 * (1 - ripe)) for c in spec["petal_colors"])
    if wilt:
        colors = tired(colors, 0.65, DRY_PETAL)

    def fern_leaf(start, way, length):
        """Marigold leaf: a rib with pairs of narrow, sharply toothed leaflets."""
        rib = curve(start, way, length, 0.45 + 0.6 * wilt, steps=9)
        tube(stems, rib, length * 0.022, length * 0.009, *green, sides=5)
        tint, edge = spec["leaf_colors"], None
        if wilt:
            tint, edge = tired(tint, rng.uniform(0.5, 0.95)), DRY_EDGE
        for i in range(2, 10):
            along = (rib[i] - rib[i - 1]).normalized()
            sideways = along.cross(Vector((0, 0, 1)))
            sideways = sideways.normalized() if sideways.length > 1e-3 else Vector((1, 0, 0))
            size = length * 0.40 * math.sin(math.pi * min(1.0, i / 9 * 0.80 + 0.14))
            for s in (-1, 1):
                leaf(leaves, frame(rib[i], sideways * s + along * 0.65 + Vector((0, 0, 0.15 - 0.6 * wilt))), size, size * 0.30, *tint, outline="lance",
                     droop=0.45, fold=0.25, teeth=3, bite=0.45, edge=edge, nu=6, half=1)
        leaf(leaves, frame(rib[-1], rib[-1] - rib[-2]), length * 0.26, length * 0.08, *tint, outline="lance", droop=0.4, teeth=5, bite=0.45, edge=edge, nu=10, half=1)

    def dress(points, count, size, turn):
        for k in range(count):
            t = 0.16 + 0.70 * k / max(1, count - 1)
            a = turn + k * GOLDEN
            fern_leaf(points[round(t * (len(points) - 1))], (math.cos(a), math.sin(a), 0.55 - 1.1 * wilt), size * (1.1 - 0.4 * t) * rng.uniform(0.85, 1.15))

    trunk = [Vector((0.02 * height * math.sin(t * 5), 0.004 * math.cos(t * 4) - 0.05 * height * wilt * t, height * t)) for t in (i / 14 for i in range(15))]
    thick = 0.0022 + 0.0030 * growth
    tube(stems, trunk, thick, thick * 0.8, *green, sides=8)
    size = spec["leaf"] * (0.35 + 0.65 * growth)
    dress(trunk, max(3, round(11 * growth)), size, 0.4)

    arms = round(spec["blooms"] * max(0.0, growth - 0.25) / 0.75)
    for k in range(arms):
        a = math.pi * 0.10 + k * 2 * math.pi / spec["blooms"] * 1.02
        front = max(0.0, -math.sin(a))
        way = Vector((math.cos(a), math.sin(a) * 0.9, 1.25 - 0.55 * front - 1.0 * wilt))
        arm = curve(trunk[3 + k % 3], way, spec["spread"] * growth * (1.45 - 0.35 * front) * rng.uniform(0.9, 1.1), 0.10 + 0.6 * wilt, steps=11)
        arm = [Vector((p.x, p.y, max(p.z, 0.012))) for p in arm]
        tube(stems, arm, thick * 0.8, thick * 0.6, *green, sides=7)
        dress(arm, max(2, round(6 * growth)), size * 0.9, a)
        bloom = spec["bloom"] * rng.uniform(0.80, 1.05) * (0.35 + 0.65 * ripe)
        aim = (arm[-1] - arm[-2]).normalized() + Vector((0, -0.55, 0.45 - 0.9 * wilt))
        aim.normalize()
        cup = [arm[-1] - aim * bloom * 0.1, arm[-1] + aim * bloom * 0.25, arm[-1] + aim * bloom * 0.55]
        tube(stems, cup, bloom * 0.16, bloom * 0.34, *green, sides=10)
        tint = colors if k % 2 else tuple(mix(c, rgb("#f7c21e"), 0.55) for c in colors)
        pompon(petals, arm[-1] + aim * bloom * 0.62, aim, bloom, tint, rng, rings=5 if growth > 0.6 else 4, wilt=wilt)

    head = Body(trunk[-1] + Vector((0, -head_r * 0.15, head_r * 1.05)), head_r, 0.98)
    pale, deep = mix(colors[1], rgb("#ffd66b"), 0.35), colors[0]

    def paint(up, theta):
        return mix(deep, pale, 0.62 + 0.38 * up)

    head.add_to(skin, paint if wilt else with_blush(paint, 0.50, rgb("#f0522c")))
    tube(stems, [trunk[-1], trunk[-1] + Vector((0, 0, head_r * 0.2)), head.center + Vector((0, head_r * 0.35, -head_r * 0.45))], head_r * 0.22, head_r * 0.62, *green, sides=12)
    pompon(petals, head.center + Vector((0, head_r * 0.10, 0)), (0, -1, 0.10), head_r, colors, rng, rings=8 if growth > 0.6 else 6, skip_front=True, wilt=wilt)
    face(root, head, mix(deep, rgb("#7a3510"), 0.30), spec["iris"], mats, worn=bool(wilt), pitch=0.04)

    leaves.to_object(f"{name}_leaves", mats["leaf"], root)
    stems.to_object(f"{name}_stems", mats["fibre"], root)
    skin.to_object(f"{name}_head", extra(mats, "bud", 0.50, 0.12), root)
    petals.to_object(f"{name}_flowers", mats["matte"], root)
    return shade(root)


def lavender(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals = Part(), Part(), Part(), Part()
    height = spec["height"] * growth * (0.86 if wilt else 1)
    head_r = spec["head"] * (0.34 + 0.66 * growth)
    green = tired(spec["stem_colors"], 0.6) if wilt else spec["stem_colors"]
    violet = tuple(mix(c, rgb("#8fa07a"), 0.8 * (1 - ripe)) for c in spec["petal_colors"])
    if wilt:
        violet = tired(violet, 0.62, (rgb("#6a5a55"), rgb("#9a8a80")))

    def buds(center, out, size, color, near=False):
        """One flower: a cupped bud, with two small lips where they can be seen."""
        Body(center, size * 0.46, 1.35, tilt=Vector(out).to_track_quat("Z", "Y").to_matrix()).add_to(petals, lambda up, t: mix(color[0], color[1], 0.5 + 0.5 * up), *((4, 6) if near else (3, 5)))
        if not near:
            return leaf(petals, frame(center + Vector(out) * size * 0.4, out), size * 0.9, size * 0.8, color[1], mix(color[1], rgb("#ffffff"), 0.35), outline="heart", droop=0.7, nu=3, half=1)
        side = Vector(out).cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
        for s in (-1, 1):
            leaf(petals, frame(center + Vector(out) * size * 0.45, Vector(out) + side * s * 0.8 + Vector((0, 0, 0.3)), up=(0, 0, 1)), size * 0.85, size * 0.60, color[1],
                 mix(color[1], rgb("#ffffff"), 0.35), outline="heart", droop=0.6, nu=4, half=1)

    stalks = max(4, round(spec["stalks"] * growth ** 0.9))
    for k in range(stalks):
        a = k * GOLDEN
        r = math.sqrt((k + 0.5) / stalks)
        front = max(0.0, -math.sin(a)) * r
        out = Vector((math.cos(a) * r * 0.50, math.sin(a) * r * 0.50, 1.0 - 0.42 * front - 0.75 * wilt * r))
        foot = Vector((math.cos(a) * 0.045 * r * growth, math.sin(a) * 0.045 * r * growth, 0))
        long = height * rng.uniform(0.80, 1.0) * (1 - 0.30 * front)
        arm = curve(foot, out, long, 0.06 + 0.45 * wilt * r, steps=12)
        arm = [Vector((p.x, p.y, max(p.z, 0.006))) for p in arm]
        tube(stems, arm, 0.0012 + 0.0014 * growth, 0.0009 + 0.0008 * growth, *green, sides=5)
        for n in range(max(3, round(8 * growth))):  # narrow silver leaves, thick at the bottom
            t = 0.05 + 0.50 * (n / 8) ** 1.1
            i = min(11, round(t * 12))
            along = (arm[i + 1] - arm[i]).normalized()
            b = n * 1.57 + a
            for s in (-1, 1):
                way = along * 1.0 + Vector((math.cos(b), math.sin(b), 0)) * s * 0.9 + Vector((0, 0, -0.9 * wilt))
                size = spec["leaf"] * (0.35 + 0.65 * growth) * (1.1 - 0.7 * t) * rng.uniform(0.85, 1.15)
                tint = tired(spec["leaf_colors"], rng.uniform(0.5, 0.95)) if wilt else spec["leaf_colors"]
                leaf(leaves, frame(arm[i], way), size, size * 0.13, *tint, outline="strap", droop=0.35, fold=0.4, nu=3, half=1)
        if growth > 0.25:
            whorls = 4 + round(3 * growth)
            size = 0.0085 * (0.5 + 0.5 * growth)
            along = (arm[-1] - arm[-2]).normalized()
            for w in range(whorls):
                at = arm[-1] - along * (whorls - 1.4 - w) * size * 1.35
                if w == 0:
                    at -= along * size * 1.6  # the odd ring below the spike
                n = 5 if w < whorls - 1 else 3
                for m in range(n):
                    b = 2 * math.pi * (m + 0.5 * (w % 2)) / n
                    ring = along.orthogonal().normalized()
                    way = ring * math.cos(b) + along.cross(ring) * math.sin(b) + along * (0.45 + 0.9 * (w == whorls - 1))
                    way.normalize()
                    buds(at + way * size * 0.55, way, size * (1.05 - 0.35 * w / whorls), tuple(mix(c, rgb("#d9c2ff"), 0.15 * rng.random()) for c in violet))

    # The one that talks: a fat flower spike in front.
    squash = spec["head_squash"] * (0.92 if wilt else 1)
    top = max(head_r * squash * 1.35, height - head_r * squash * 1.12)
    neck = [Vector((0.004 * math.sin(t * 5), -0.055 * growth * t - 0.012 * growth, (top - head_r * squash * 0.8) * t)) for t in (i / 10 for i in range(11))]
    tube(stems, neck, 0.0030 + 0.0025 * growth, 0.0026 + 0.002 * growth, *green, sides=8)
    head = Body(Vector((neck[-1].x, neck[-1].y, top)), head_r, squash, lambda up, th: (1 + 0.05 * math.cos(up * 22)) * (1 - 0.30 * max(0.0, up) ** 1.5))

    def paint(up, theta):
        return mix(violet[0], violet[1], 0.58 + 0.30 * up + 0.12 * math.cos(up * 15))

    head.add_to(skin, paint if wilt else with_blush(paint, 0.45, rgb("#ff7fa8")), rings=32)
    for w in range(11):
        up = -0.93 + 1.88 * w / 10
        n = max(4, round(13 * math.sqrt(1 - up * up)))
        for m in range(n):
            theta = 2 * math.pi * (m + 0.5 * (w % 2)) / n
            yaw = (theta + math.pi / 2 + math.pi) % (2 * math.pi) - math.pi
            if math.hypot(yaw / 0.92, (up - 0.03) / 0.37) < 1:
                continue
            spot = head.at(up, theta, 1.02)
            way = (spot - head.center).normalized() + Vector((0, 0, 0.45))
            buds(spot, way.normalized(), head_r * (0.46 - 0.10 * w / 10), violet, near=True)
    for m in range(5):
        a = m * 2 * math.pi / 5
        buds(head.at(0.985, a) + Vector((0, 0, head_r * 0.10)), Vector((math.cos(a) * 0.35, math.sin(a) * 0.35, 1)).normalized(), head_r * 0.34, violet, near=True)
    for m in range(6):
        a = m * math.pi / 3 + 0.4
        tint = tired(spec["leaf_colors"], 0.7) if wilt else spec["leaf_colors"]
        leaf(leaves, frame(head.at(-0.97, a), (math.cos(a), math.sin(a), 0.10)), head_r * 1.15, head_r * 0.26, *tint, outline="lance", droop=0.7, nu=7, half=1)
    face(root, head, mix(violet[0], rgb("#2a1a4a"), 0.25), spec["iris"], mats, worn=bool(wilt), pitch=0.08)

    leaves.to_object(f"{name}_leaves", mats["leaf"], root)
    stems.to_object(f"{name}_stems", mats["fibre"], root)
    skin.to_object(f"{name}_head", extra(mats, "bud", 0.50, 0.12), root)
    petals.to_object(f"{name}_flowers", mats["matte"], root)
    return shade(root)


KINDS = {"sunflower": sunflower, "marigold": marigold, "lavender": lavender}


def build(name, spec, mats, growth, ripe, wilt):
    return KINDS[spec["kind"]](name, spec, mats, growth, ripe, wilt)
