"""Bushy plants with several stems: potato, sweet potato, blueberry."""
import math
import random

from mathutils import Matrix, Vector

from fruiting import SKINS, compound_leaf, fruit
from plantkit import Body, Part, Seat, cheeks, curve, empty, extra, face, frame, leaf, mix, ramp, rgb, shade, tube

DRY = (rgb("#857838"), rgb("#bd9b55"))
DRY_EDGE = rgb("#74461f")
SOIL = (rgb("#4a2f20"), rgb("#7a5338"))
GOLDEN = 2.399963


def tired(colors, amount):
    return tuple(mix(c, d, amount) for c, d in zip(colors, DRY))


def mound(part, radius, tall, rng):
    """Earthed-up soil, with crumbs."""
    lump = lambda up, t: 1 + 0.05 * math.sin(t * 5 + 1) + 0.03 * math.sin(t * 11)  # noqa: E731
    heap = Body((0, 0, 0), radius, tall / radius, lump)
    heap.add_to(part, lambda up, t: mix(*SOIL, 0.45 + 0.4 * up + 0.12 * math.sin(t * 13 + up * 21)), 12, 32)
    for _ in range(46):
        a, r = rng.uniform(0, 2 * math.pi), math.sqrt(rng.uniform(0.05, 1.05))
        size = radius * rng.uniform(0.025, 0.065)
        spot = Vector((math.cos(a) * r * radius, math.sin(a) * r * radius, tall * math.sqrt(max(0.0, 1 - r * r))))
        Body(spot, size, 0.75).add_to(part, lambda up, t, k=rng.random(): mix(*SOIL, 0.3 + 0.7 * k), 4, 6)


def tuber(part, center, radius, squash, tint, rng, tilt=None, clear=False, eyes=10, fine=True):
    """A potato: lopsided, with shallow eyes that each keep a little brow of skin. `clear` leaves room for a face."""
    turn = rng.uniform(0, 6)
    lean = [rng.uniform(-1, 1) for _ in range(4)]
    pits = []
    for k in range(eyes):
        up, theta = rng.uniform(-0.80, 0.85), k * GOLDEN + turn
        yaw = (theta + math.pi / 2 + math.pi) % (2 * math.pi) - math.pi
        if not (clear and abs(yaw) < 0.95 and abs(up) < 0.62):
            pits.append((up, theta))

    def near(up, theta, drop=0.0):
        return max([0.0] + [math.exp(-(((up - u - drop) / 0.075) ** 2 + (math.sin((theta - t) / 2) * 2 / 0.20) ** 2)) for u, t in pits])

    def shape(up, theta):
        lumps = 0.055 * math.sin(theta * 2 + turn + up * 2) * lean[0] + 0.045 * math.sin(theta * 3 + up * 4 + turn) * lean[1] + 0.05 * math.sin(up * 3.5 + lean[2] * 3)
        ring = math.sqrt(max(0.0, 1 - up * up))
        return ((1 - abs(up) ** 2.7) ** (1 / 2.7) / max(ring, 1e-3)) * (1 + lumps - 0.095 * near(up, theta) + 0.050 * near(up, theta, 0.085))

    body = Body(center, radius, squash, shape, **({"tilt": tilt} if tilt else {}))
    dark = mix(tint, rgb("#6a4526"), 0.75)
    body.add_to(part, lambda up, t: mix(tint, dark, 0.80 * near(up, t)), rings=38 if fine else 16, segments=52 if fine else 24)
    return body


def star(petals, green, center, aim, size, tint, throat):
    """Potato blossom: five joined petals and a yellow beak."""
    aim = Vector(aim).normalized()
    side = aim.orthogonal().normalized()
    other = aim.cross(side)
    for k in range(5):
        a = 2 * math.pi * k / 5
        out = side * math.cos(a) + other * math.sin(a)
        leaf(petals, frame(center, out + aim * 0.25, up=aim), size, size * 0.92, mix(tint, throat, 0.45), tint, outline="ovate", droop=0.45, fold=0.12, ruffle=0.05, waves=2, nu=7, half=2)
        leaf(green, frame(center - aim * size * 0.08, out + aim * 0.1, up=aim), size * 0.55, size * 0.24, rgb("#4c7d34"), rgb("#86b64c"), outline="lance", droop=0.3, nu=4, half=1)
    tube(petals, [center, center + aim * size * 0.30, center + aim * size * 0.55], size * 0.15, size * 0.07, rgb("#f6b91c"), rgb("#ffd84a"), sides=8)


def potato(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals, soil = Part(), Part(), Part(), Part(), Part()
    head_r = spec["head"] * (0.36 + 0.64 * growth)
    size = 0.25 + 0.75 * growth
    green = tired((rgb("#5f8a42"), rgb("#8fb75c")), 0.6 * wilt)
    base = spec["mound"] * size
    mound(soil, base, base * 0.34, rng)
    crown = Vector((0, base * 0.18, base * 0.28))
    height = spec["height"] * growth * (0.80 if wilt else 1) - crown.z

    count = max(2, round(spec["stems"] * growth ** 0.7))
    for k in range(count):
        a = math.pi / 2 + k * GOLDEN
        r = math.sqrt((k + 0.3) / count)
        front = max(0.0, -math.sin(a)) * r
        way = Vector((math.cos(a) * r * 0.62, math.sin(a) * r * 0.55 + 0.12, 1.25 - 0.35 * front - 0.55 * wilt * r))
        long = max(0.03, height * rng.uniform(0.86, 1.0) * (1 - 0.18 * r))
        arm = curve(crown + Vector((math.cos(a), math.sin(a), 0)) * base * 0.12, way, long, 0.12 + 0.24 * wilt, steps=12)
        thick = 0.0022 + 0.0044 * growth
        tube(stems, arm, thick, thick * 0.6, *green, sides=8, bulge=lambda t: 1 + 0.12 * abs(math.sin(t * 15)) ** 5)
        for n in range(max(2, round(spec["leaves"] * growth ** 0.6))):
            t = 0.30 + 0.68 * n / max(1, spec["leaves"] - 1)
            b = a + n * GOLDEN
            if math.sin(b) < -0.55 and t < 0.75:
                b = -b  # keep the front clear for the face
            tint = tuple(mix(c, rgb("#a9c85a"), 0.22 * rng.random()) for c in spec["leaf_colors"])
            if wilt:
                tint = tired(tint, rng.uniform(0.5, 0.95))
            compound_leaf(leaves, stems, arm[min(12, round(t * 12))], b, spec["leaf"] * (0.30 + 0.70 * growth) * (1.1 - 0.35 * t) * rng.uniform(0.88, 1.1), wilt, tint, rng)
        if growth > 0.6 and k < spec["blooms"]:
            top = curve(arm[-1], way.normalized() + Vector((0, -0.25, 0.6)), 0.075 * growth, 0.15 + 0.8 * wilt, steps=5)
            tube(stems, top, thick * 0.6, thick * 0.4, *green, sides=6)
            for m in range(4):
                b = m * math.pi / 2 + k
                foot = curve(top[-1], (math.cos(b) * 0.8, math.sin(b) * 0.8 - 0.35, 0.65 - 0.9 * wilt), 0.026, 0.2, steps=3)
                tube(stems, foot, 0.0016, 0.0013, *green, sides=5)
                tint = spec["flower"] if not wilt else rgb("#b59a86")
                star(petals, leaves, foot[-1], (foot[-1] - foot[-2]).normalized() + Vector((0, -0.7, 0.1)), 0.021 * (0.6 + 0.4 * ripe), tint, rgb("#b78be0") if not wilt else DRY[0])

    tint = mix(rgb("#ffffff"), rgb("#a98a62"), 0.55 * wilt)
    squash = spec["head_squash"]
    lying = Matrix.Rotation(math.radians(66), 3, "Y")
    head_z = head_r * 1.02
    tuber(skin, (0, -base * 0.74, head_z), head_r, squash, tint, rng, tilt=lying, clear=True)
    seat = Seat([skin], 0, head_z + head_r * 0.04, head_r * 0.86)
    if growth > 0.5:  # three more, half dug up
        for s, r, back, turn in ((1, 0.62, 0.30, -0.5), (-1, 0.58, 0.44, 1.0), (1, 0.42, 0.78, 0.9)):
            small = head_r * r
            tilt = Matrix.Rotation(turn, 3, "Z") @ Matrix.Rotation(s * 1.25, 3, "Y")
            tuber(skin, (s * (head_r * squash * 0.92 + small * (1.0 if r > 0.5 else 0.2)), -base * back - (0.06 * size if r < 0.5 else 0), small * 0.70), small, 1.32, tint, rng, tilt=tilt, eyes=7, fine=False)
    for _ in range(round(22 * size)):  # soil still stuck to the front
        a = rng.uniform(math.pi * 1.03, math.pi * 1.97)
        spot = Vector((math.cos(a) * head_r * 1.45, -base * 0.74 + math.sin(a) * head_r * 1.05, 0.002))
        Body(spot, head_r * rng.uniform(0.06, 0.15), 0.75).add_to(soil, lambda up, t, k=rng.random(): mix(*SOIL, 0.3 + 0.7 * k), 5, 7)
    if not wilt:
        cheeks(skin, seat, 0.40)
    face(root, seat, mix(rgb("#a8743f"), DRY[0], 0.5 * wilt), spec["iris"], mats, worn=bool(wilt), pitch=0.10)

    leaves.to_object(f"{name}_leaves", mats["pinnate"], root)
    stems.to_object(f"{name}_stems", mats["fibre"], root)
    skin.to_object(f"{name}_head", extra(mats, "potato", 0.72), root)
    soil.to_object(f"{name}_soil", mats["matte"], root)
    if petals.verts:
        petals.to_object(f"{name}_flowers", mats["matte"], root)
    return shade(root)


def morning_glory(petals, green, center, aim, size, tint, throat):
    """Sweet potato blossom: one round funnel, dark inside."""
    aim = Vector(aim).normalized()
    side = aim.orthogonal().normalized()
    other = aim.cross(side)
    rows, around = 8, 25
    verts, faces, colors, uvs = [], [], [], []
    for i in range(rows):
        t = i / (rows - 1)
        for j in range(around):
            a = 2 * math.pi * j / (around - 1)
            r = size * (0.10 + 0.16 * t + 0.62 * t ** 3.2) * (1 + 0.05 * math.cos(5 * a) * t)
            verts.append(center + aim * size * (1.0 * t - 0.12 * t ** 6) + (side * math.cos(a) + other * math.sin(a)) * r)
            colors.append(mix(throat, tint, (t - 0.55) * 2.6))
    for i in range(rows - 1):
        for j in range(around - 1):
            k = i * around + j
            faces.append((k, k + 1, k + around + 1, k + around))
            uvs.append([(j / around, i / rows), ((j + 1) / around, i / rows), ((j + 1) / around, (i + 1) / rows), (j / around, (i + 1) / rows)])
    petals.add(verts, faces, colors, uvs)
    for k in range(5):
        a = 2 * math.pi * k / 5
        leaf(green, frame(center, aim + (side * math.cos(a) + other * math.sin(a)) * 0.45), size * 0.40, size * 0.20, rgb("#4c7d34"), rgb("#86b64c"), outline="lance", droop=-0.2, nu=4, half=1)


def sweetpotato(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals, soil = Part(), Part(), Part(), Part(), Part()
    head_r = spec["head"] * (0.36 + 0.64 * growth)
    size = 0.25 + 0.75 * growth
    green = tired(spec["stem_colors"], 0.6 * wilt)
    base = spec["mound"] * size
    mound(soil, base, base * 0.26, rng)
    squash = spec["head_squash"]
    tint = mix(rgb("#ffffff"), rgb("#a58a72"), 0.55 * wilt)

    def spindle(seed):
        """Fat in the middle and drawn out to a point at both ends."""
        def shape(up, theta):
            ring = math.sqrt(max(0.0, 1 - up * up))
            body = (1 - abs(up) ** 1.75) ** 0.95 + 0.055 * (abs(up) > 0.9)
            ridge = 0.035 * math.sin(theta * 3 + seed + up * 1.5) + 0.018 * math.sin(theta * 6 + up * 4 + seed)
            return body / max(ring, 1e-3) * (1 + ridge + 0.03 * math.sin(up * 6 + seed))
        return shape

    lean = Matrix.Rotation(math.radians(-58), 3, "Y")
    head_z = head_r * squash * math.cos(math.radians(58)) * 0.78
    bend = lambda p: Vector((p.x + 0.10 * squash * (p.z / squash) ** 2, p.y, p.z))  # noqa: E731
    head = Body((0, -base * 0.66, head_z), head_r, squash, spindle(1), tilt=lean, warp=bend)
    head.add_to(skin, lambda up, t: tint, rings=54, segments=48)
    seat = Seat([skin], -0.02 * size, head_z + head_r * 0.08, head_r * 0.92)
    for k in range(11):  # fine side roots
        a, up = k * GOLDEN + 2.0, -0.92 + 1.7 * k / 11
        if abs(up) < 0.5 and math.sin(a) < 0.1:
            continue
        start = head.at(up, a, 0.98)
        out = (start - head.center).normalized()
        hair = curve(start, out + Vector((0, 0, -0.1)), head_r * rng.uniform(0.35, 0.75), 0.7, steps=5)
        tube(skin, hair, head_r * 0.028, head_r * 0.006, tint, tint, sides=5)
    end = head.at(-1, 0)
    tube(skin, curve(end, (end - head.center).normalized(), head_r * 0.9, 0.5, steps=6), head_r * 0.10, head_r * 0.012, tint, tint, sides=7)
    if growth > 0.5:
        for s, r, turn in ((1, 0.62, 0.35), (-1, 0.52, -0.5)):
            small = head_r * r
            Body((s * (head_r * 2.15 + small * 0.3), -base * (0.30 if s > 0 else 0.50), small * 0.72), small, squash * 0.95, spindle(s + 3), warp=bend, tilt=Matrix.Rotation(turn, 3, "Z") @ Matrix.Rotation(s * 1.35, 3, "Y")).add_to(skin, lambda up, t: tint, 26, 26)

    top = head.at(1, 0)
    crown = top + Vector((0, 0.010, -0.004))

    def heart(at, aim, scale):
        colors, edge = tuple(mix(c, rgb("#a4cf62"), 0.25 * rng.random()) for c in spec["leaf_colors"]), None
        if wilt:
            colors, edge = tired(colors, rng.uniform(0.5, 0.95)), DRY_EDGE
        long = spec["leaf"] * (0.32 + 0.68 * growth) * scale
        leaf(leaves, frame(at, aim, roll=rng.uniform(-0.25, 0.25)), long, long * 0.98, *colors, outline="heart", droop=0.65 + 0.5 * wilt, fold=0.22 + 0.3 * wilt, ruffle=0.03, waves=2,
             twist=rng.uniform(-0.25, 0.25), edge=edge, nu=16, half=4, phase=rng.uniform(0, 6))

    count = max(4, round(spec["leaves"] * growth ** 0.7))
    for i in range(count):  # a tuft of leaves on the crown
        a = i * GOLDEN + 0.9
        if math.sin(a) < -0.35:
            a = -a
        t = i / count
        stalk = curve(crown, (math.cos(a), math.sin(a) + 0.1, 0.55 + 1.7 * t - 1.0 * wilt), spec["reach"] * size * rng.uniform(0.75, 1.0) * (1 - 0.15 * t), 0.25 + 0.5 * wilt, steps=9)
        stalk = [Vector((p.x, p.y, max(p.z, 0.012))) for p in stalk]
        tube(stems, stalk, 0.0014 + 0.0018 * growth, 0.0010 + 0.0012 * growth, *green, sides=6)
        heart(stalk[-1], Vector((math.cos(a), math.sin(a) * 0.6 - 0.55, -0.55 - 0.4 * wilt)), rng.uniform(0.85, 1.12))

    if growth > 0.3:
        for s, bend in ((1, -0.20), (-1, -0.26), (1, 0.55), (-1, 0.62)):  # trailing vines
            run = spec["run"] * growth
            path = [Vector((s * (head_r * 0.3 + run * t), base * 0.25 + bend * run * t ** 1.4 + 0.012 * math.sin(t * 9), base * 0.24 * (1 - t) ** 2 + 0.010 + 0.012 * abs(math.sin(t * 8)))) for t in (i / 20 for i in range(21))]
            tube(stems, path, 0.0045 * growth, 0.0024, *green, sides=7)
            for i in range(5, 21, 3):
                side = 1 if i % 2 else -1
                way = Vector((s * 0.4, side * 0.9 - 0.2, 0.9 - 0.8 * wilt))
                stalk = curve(path[i], way, spec["reach"] * 0.45 * size, 0.3 + 0.4 * wilt, steps=5)
                tube(stems, stalk, 0.0022, 0.0016, *green, sides=5)
                heart(stalk[-1], Vector((s * 0.5, side * 0.5 - 0.55, -0.30 - 0.2 * wilt)), rng.uniform(0.72, 0.95))
    if growth > 0.6 and not wilt:
        for x, y, z, aim in ((-0.105, -0.02, 0.205, (-0.35, -0.9, 0.45)), (0.12, 0.0, 0.235, (0.3, -0.9, 0.5)), (0.235, -0.07, 0.085, (0.35, -0.8, 0.6))):
            spot = Vector((x, y, z)) * growth
            tube(stems, [crown.lerp(spot, 0.1), crown.lerp(spot, 0.6) + Vector((0, 0.01, 0.02)), spot], 0.0024, 0.0020, *green, sides=5)
            morning_glory(petals, leaves, spot, aim, 0.046 * growth * (0.6 + 0.4 * ripe), spec["flower"], rgb("#8a2f7d"))
    if not wilt:
        cheeks(skin, seat, 0.40, rgb("#ff8a6a"))
    face(root, seat, mix(rgb("#8a3a34"), DRY[0], 0.5 * wilt), spec["iris"], mats, worn=bool(wilt), pitch=0.10)

    leaves.to_object(f"{name}_leaves", mats["leaf"], root)
    stems.to_object(f"{name}_stems", mats["fibre"], root)
    skin.to_object(f"{name}_head", extra(mats, "sweetpotato", 0.58), root)
    soil.to_object(f"{name}_soil", mats["matte"], root)
    if petals.verts:
        petals.to_object(f"{name}_flowers", mats["matte"], root)
    return shade(root)


def blueberry(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals = Part(), Part(), Part(), Part()
    head_r = spec["head"] * (0.30 + 0.70 * growth)
    bark = tired((rgb("#7a5a42"), rgb("#8f9a5c")), 0.4 * wilt)
    height = spec["height"] * growth * (0.86 if wilt else 1)
    head_at = Vector((0, -spec["spread"] * growth * 0.52, max(head_r * 1.35, height * 0.70)))

    def twig(points, count, turn):
        for n in range(count):
            t = 0.22 + 0.76 * n / max(1, count - 1)
            i = min(len(points) - 1, round(t * (len(points) - 1)))
            a = turn + n * GOLDEN
            at = points[i]
            if at.y < head_at.y + head_r and abs(at.x) < head_r * 1.3 and abs(at.z - head_at.z) < head_r * 1.5:
                a = abs(a % math.pi)  # do not cover the face
            size = spec["leaf"] * (0.35 + 0.65 * growth) * rng.uniform(0.80, 1.12)
            tint, edge = tuple(mix(c, rgb("#c9615a"), 0.30 * (rng.random() < 0.12)) for c in spec["leaf_colors"]), None
            if wilt:
                tint, edge = tired(tint, rng.uniform(0.5, 0.95)), DRY_EDGE
            leaf(leaves, frame(at, (math.cos(a), math.sin(a), 0.65 - 1.3 * wilt), roll=rng.uniform(-0.3, 0.3)), size, size * 0.50, *tint, outline="ovate", droop=0.5 + 0.5 * wilt,
                 fold=0.28 + 0.4 * wilt, twist=rng.uniform(-0.3, 0.3), edge=edge, nu=9, half=2)

    def cluster(at, count, turn):
        """Berries at every stage of ripeness hanging together, as they do in July."""
        for n in range(count):
            a = turn + n * GOLDEN
            size = spec["fruit_r"] * rng.uniform(0.78, 1.10) * (0.7 + 0.3 * growth)
            low = at + Vector((math.cos(a) * size * 1.15, math.sin(a) * size * 1.0 - size * 0.4, -size * (0.7 + 0.62 * n)))
            local = max(0.0, min(1.0, ripe * 1.25 - 0.16 * n + rng.uniform(-0.15, 0.15)))
            body, _ = fruit(skin, leaves, spec, low, size, local, wilt, rng, detail=0.55, tilt=Matrix.Rotation(rng.uniform(0.6, 1.5), 3, "X") @ Matrix.Rotation(rng.uniform(-0.6, 0.6), 3, "Y"))
            tube(stems, [at, at.lerp(low, 0.5), low + Vector((0, 0, size * 0.7))], 0.0018, 0.0016, *bark, sides=5)

    count = max(3, round(spec["stems"] * growth ** 0.6))
    for k in range(count):
        a = math.pi / 2 + k * GOLDEN
        r = math.sqrt((k + 0.35) / count)
        front = max(0.0, -math.sin(a)) * r
        way = Vector((math.cos(a) * r * 0.62, math.sin(a) * r * 0.58, 1.35 - 0.45 * front - 0.35 * wilt * r))
        long = height * rng.uniform(0.92, 1.08) * (1 - 0.22 * r) * (1 - 0.25 * front)
        arm = curve((math.cos(a) * 0.020 * growth, math.sin(a) * 0.020 * growth, 0), way, long, 0.10 + 0.35 * wilt, steps=14)
        thick = 0.0024 + 0.0052 * growth
        tube(stems, arm, thick, thick * 0.45, *bark, sides=8, bulge=lambda t: 1 + 0.10 * abs(math.sin(t * 19)) ** 6)
        twig(arm, max(4, round(15 * growth)), a)
        if growth > 0.3:
            for m, start in enumerate((6, 9, 11)):
                b = a + (-1) ** m * 1.1
                side = curve(arm[start], (math.cos(b), math.sin(b), 0.75 - 0.6 * wilt), spec["spread"] * 0.55 * growth * rng.uniform(0.8, 1.1), 0.25 + 0.5 * wilt, steps=6)
                tube(stems, side, thick * 0.45, thick * 0.28, *bark, sides=6)
                twig(side, max(3, round(6 * growth)), b)
                if growth > 0.5 and (k + m) % 2 == 0:
                    cluster(side[-1], 5 if growth > 0.8 else 4, b)
                elif growth > 0.5 and not wilt and m == 1:  # white bell flowers
                    for n in range(4):
                        c = n * GOLDEN + b
                        bell = side[-1] + Vector((math.cos(c) * 0.012, math.sin(c) * 0.012 - 0.004, -0.006 * n))
                        Body(bell, 0.0068, 1.25, lambda up, t: 1 + 0.25 * max(0.0, -up - 0.6)).add_to(petals, lambda up, t: mix(rgb("#ffe3e6"), spec["flower"], 0.5 + 0.5 * up), 6, 8)

    neck = [Vector((0, head_at.y * 0.10, height * 0.12)), Vector((0, head_at.y * 0.45, head_at.z * 0.55)), Vector((0, head_at.y * 0.80, head_at.z * 0.82)), head_at + Vector((0, head_r * 0.25, -head_r * 0.55))]
    tube(stems, neck, 0.0030 + 0.006 * growth, 0.0026 + 0.005 * growth, *bark, sides=9)
    head, _ = fruit(skin, leaves, spec, head_at, head_r, ripe, wilt, rng, tilt=Matrix.Rotation(math.radians(34), 3, "X"))
    seat = Seat([skin], head_at.x, head_at.z - head_r * 0.12, head_r * 0.90)
    if not wilt:
        cheeks(skin, seat, 0.35)
    for s in (-1, 1):
        for n in range(3):
            a = -math.pi / 2 + s * (0.9 + 0.55 * n)
            tint = tired(spec["leaf_colors"], 0.7) if wilt else spec["leaf_colors"]
            leaf(leaves, frame(head_at + Vector((math.cos(a) * head_r * 0.42, math.sin(a) * head_r * 0.42, -head_r * 0.80)), (math.cos(a), math.sin(a), 0.12 - 0.5 * wilt)), head_r * 1.35, head_r * 0.66, *tint, outline="ovate", droop=0.6, fold=0.25, nu=9, half=2)
    face(root, seat, mix(ramp(spec["fruit_colors"], ripe), rgb("#1c1f3f"), 0.30), spec["iris"], mats, worn=bool(wilt), pitch=0.06)

    leaves.to_object(f"{name}_leaves", mats["leaf"], root)
    stems.to_object(f"{name}_stems", mats["wood"], root)
    skin.to_object(f"{name}_fruit", extra(mats, *SKINS["berry"]), root)
    if petals.verts:
        petals.to_object(f"{name}_flowers", mats["matte"], root)
    return shade(root)


KINDS = {"potato": potato, "sweetpotato": sweetpotato, "blueberry": blueberry}


def build(name, spec, mats, growth, ripe, wilt):
    return KINDS[spec["kind"]](name, spec, mats, growth, ripe, wilt)
