"""Low plants whose fruit rests on the ground: pumpkin squash, zucchini, watermelon, cantaloupe, strawberry."""
import math
import random

from mathutils import Matrix, Vector

import plantkit as kit

from plantkit import (Body, Part, Seat, barrel, cheeks, curve, empty, extra, face, frame, fuzz, leaf, mix, palm_leaf, ramp,
                      rgb, shade, tube, with_blush)
from surface import SEEDS

DRY = (rgb("#857838"), rgb("#bd9b55"))
DRY_EDGE = rgb("#74461f")


def trumpet(petals, green, center, aim, size, tint):
    """Squash blossom: five fused petals flaring from a cone."""
    aim = Vector(aim).normalized()
    side = aim.cross(Vector((0.2, 0.9, 0.3))).normalized()
    other = aim.cross(side)
    tube(green, [center - aim * size * 0.35, center - aim * size * 0.1, center], size * 0.09, size * 0.16,
         rgb("#6f9440"), rgb("#9dbb57"), sides=8)
    for k in range(5):
        a = 2 * math.pi * k / 5
        out = side * math.cos(a) + other * math.sin(a)
        leaf(petals, frame(center - aim * size * 0.05, aim * 1.15 + out * 0.75, up=aim), size, size * 0.72,
             mix(tint, rgb("#e27a10"), 0.5), tint, outline="heart", droop=0.75, fold=-0.2, ruffle=0.05, waves=3,
             nu=10, half=3)
    tube(petals, [center, center + aim * size * 0.25, center + aim * size * 0.45], size * 0.07, size * 0.10,
         rgb("#f2a516"), rgb("#ffcf3f"), sides=8)


def marrow(center, radius, squash, heading, rise):
    """A zucchini lying down: long, straight, five-sided and a little thicker at the flower end. The stem points along `heading`."""
    def profile(up, theta):
        flat = 1 + 0.028 * math.cos(5 * theta + 0.4)
        return barrel(up, 4.5) * flat * (1 - 0.13 * max(-0.4, up)) * (1 - 0.16 * max(0.0, up - 0.80) / 0.20)

    # The skin's seam goes underneath, so turn the axis over sideways first and then round to its heading.
    tilt = Matrix.Rotation(heading, 3, "Z") @ Matrix.Rotation(math.pi / 2 - rise, 3, "Y")
    return Body(center, radius, squash, profile, tilt=tilt)


def shape_of(spec, wilt):
    ribs, bulk = spec.get("ribs", 0), spec.get("rib_depth", 0.0)
    taper, neck = spec.get("taper", 0.0), spec.get("neck", 0.0)

    def profile(up, theta):
        ring = math.sqrt(max(0.0, 1 - up * up))
        groove = abs(math.sin(ribs * theta / 2)) ** 0.6 if ribs else 1.0
        return ((1 - bulk * (1 - groove) * (0.35 + 0.65 * ring)) * (1 - taper * max(0.0, 0.25 - up) ** 1.25)
                * (1 - neck * max(0.0, up) ** 1.5))

    return dict(squash=spec["head_squash"] * (1 - 0.14 * wilt), profile=profile, dimple=spec.get("dimple", 0.0))


def painter(spec, ripe, wilt, seed):
    skin = ramp(spec["fruit_colors"], ripe)
    skin = mix(skin, rgb("#8a6238"), 0.45 * wilt)
    groove = mix(skin, spec["groove"], 0.55)
    ribs = spec.get("ribs", 0)

    def paint(up, theta):
        color = skin
        if ribs:
            color = mix(groove, skin, abs(math.sin(ribs * theta / 2)) ** 0.7)
        if spec["cap"] == "collar":  # a strawberry stays pale under its collar
            return mix(color, rgb("#fbe3c0"), 0.75 * max(0.0, (up - 0.72) / 0.28) ** 1.2)
        return mix(color, spec["groove"], max(0.0, up - 0.86) * 2.5)

    return paint


def seeds(part, body, count, radius):
    """Strawberry seeds, one in each dimple of the painted skin."""
    for i in range(count):
        up = 0.93 - 1.88 * (i + 0.5) / count
        theta = i * 2.39996
        out = (body.at(up, theta) - body.center).normalized()
        Body(body.at(up, theta, 0.985), radius, 1.55, tilt=out.to_track_quat("Y", "Z").to_matrix()).add_to(part, lambda u, t: rgb("#f6d368"), 4, 5)


def build(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, skin, petals, pips = Part(), Part(), Part(), Part(), Part()
    head_r = spec["head"] * (0.24 + 0.76 * growth)
    lying = spec.get("lying", False)
    green = spec["stem_colors"]
    green = tuple(mix(g, d, 0.5 * wilt) for g, d in zip(green, DRY))
    crown = Vector((0, 0.03 + 0.05 * growth, 0.015))
    hairs = rgb("#dfe8c0")

    for i, (t, open_) in enumerate(kit.crowd(spec["leaves"], spec["leaves"] * growth ** 0.8, 3)):
        a = i * 2.399 + 1.2
        front = max(0.0, -math.sin(a)) ** 1.5
        rise = (1.35 + 1.1 * t) * (1 - 0.80 * front) - 1.1 * wilt
        reach = spec["reach"] * growth ** 0.75 * rng.uniform(0.80, 1.10) * (1 - 0.35 * t) * (1 + 0.15 * front) * open_
        stalk = curve(crown, (math.cos(a), math.sin(a), max(0.12, rise)), reach, 0.30 + 0.35 * wilt, steps=12)
        stalk = [Vector((p.x, p.y, max(p.z, 0.012))) for p in stalk]
        thick = spec["stalk"] * (0.45 + 0.55 * growth) * open_
        tube(stems, stalk, thick, thick * 0.7, *green, sides=8)
        fuzz(stems, stalk, thick * 0.9, 70 if kit.FILM else round(70 * growth), thick * 1.6, hairs, rng)
        colors, edge = spec["leaf_colors"], None
        if wilt or kit.FILM:
            fade = rng.uniform(0.5, 0.95) * wilt
            colors = tuple(mix(c, d, fade) for c, d in zip(colors, DRY))
            edge = mix(colors[1], DRY_EDGE, wilt)
        size = spec["leaf"] * (0.30 + 0.70 * growth) * rng.uniform(0.85, 1.12) * open_
        flat = Vector((math.cos(a), math.sin(a), -0.22 - 0.6 * wilt))
        if spec["leaf_type"] == "palm":
            palm_leaf(leaves, frame(stalk[-1], flat, up=(0, -0.35, 1)), size, *colors, lobes=spec["lobes"], depth=spec["depth"],
                      droop=0.32 + 0.45 * wilt, cup=0.28, edge=edge, segments=60, rings=6)
        else:
            sideways = flat.cross(Vector((0, 0, 1))).normalized()
            for aim, scale in ((flat, 1.0), (sideways + flat * 0.35, 0.95), (-sideways + flat * 0.35, 0.95)):
                leaf(leaves, frame(stalk[-1], aim), size * scale, size * scale * 0.86, *colors, outline="heart",
                     droop=0.6 + 0.4 * wilt, fold=0.35, teeth=8, bite=0.22, edge=edge, nu=16, half=3)

    if spec["leaf_type"] == "palm" and (growth > 0.3 or kit.FILM):
        run = kit.unfold(growth, 0.12, 0.4) if kit.FILM else 1.0
        for s in (-1, 1):  # runners with curling tendrils
            path = [crown + Vector((s * spec["reach"] * 1.15 * growth * t, -0.12 * growth * math.sin(t * 3) + 0.03,
                                    0.004 + 0.018 * abs(math.sin(t * 9)))) * run for t in (i / 24 for i in range(25))]
            tube(stems, path, (0.0085 * growth + 0.002) * run, 0.004 * run, *green, sides=8)
            for i in (10, 17, 23):
                coil = [path[i] + Vector((math.cos(k * 0.75) * 0.012 * (1 - k / 40), -0.004 * k * 0.6,
                                          0.010 + 0.0035 * k + math.sin(k * 0.75) * 0.012 * (1 - k / 40))) * run
                        for k in range(28)]
                tube(stems, coil, 0.0019 * run, 0.0009 * run, *green, sides=5)

    side_fruit = spec["side_fruit"] if kit.FILM else round(spec["side_fruit"] * max(0.0, growth - 0.4) / 0.6)
    young = kit.unfold(growth, 0.42, 0.55) if kit.FILM else 1.0
    for k in range(side_fruit):
        s = -1 if k % 2 else 1
        size = spec["fruit_r"] * rng.uniform(0.75, 1.05) * young
        if lying:  # young ones point away behind the big one, still wearing their flowers
            small = marrow(Vector((s * (0.16 + 0.05 * k) * growth, -0.03 * growth, size * 1.2)), size, 4.6, math.radians(118 if s > 0 else 62), 0.16)
            small.add_to(skin, lambda up, t: rgb("#ffffff") if not wilt else rgb("#b59a6a"), 22, 20)
            square_stem(stems, small, green)
            continue
        shape = shape_of(spec, wilt)
        spot = Vector((s * (head_r * 1.15 + size * (1.1 + 1.0 * (k // 2))), -0.10 * growth - 0.05 * (k // 2) - rng.uniform(0, 0.03),
                       size * shape["squash"] * 0.92))
        small = Body(spot, size, **shape)
        small.add_to(skin, painter(spec, ripe * rng.uniform(0.5, 1.0), wilt, k), rings=16, segments=36)
        cap(spec, leaves, stems, small, green, wilt, rng, small=True)
        if spec.get("seeds"):
            seeds(pips, small, 46, size * 0.040)
        vine = [crown, (crown + small.at(1, 0)) / 2 + Vector((0, 0, 0.05 * growth)), small.at(1, 0)]
        tube(stems, vine, 0.0035 * young, 0.0030 * young, *green, sides=6)

    fade = 0.5 * wilt
    if lying:
        squash = spec["head_squash"]
        head = marrow(Vector((-0.010, -spec["forward"] * growth - 0.01, head_r * 1.02 + head_r * squash * 0.10)), head_r, squash, math.radians(-4), math.radians(7))
        head.add_to(skin, lambda up, t: mix(rgb("#ffffff"), rgb("#a98a5a"), fade), 60, 40)
        end = square_stem(stems, head, green)
        tip = head.at(-1, 0)
        if growth > 0.3:  # the flower it grew from, just closing
            aim = (tip - head.center).normalized()
            flower = spec["flower"] if not wilt else rgb("#a8803c")
            trumpet(petals, stems, tip + aim * head_r * 0.35, aim + Vector((0, -0.15, 0.25)), head_r * 1.30, flower)
        tube(stems, [crown, crown.lerp(end, 0.55) + Vector((0, 0.03, 0.05 * growth)), end], 0.006 * growth + 0.003, 0.008 * growth + 0.003, *green, sides=8)
        seat = Seat([skin], head.center.x, head.center.z, head_r * 0.98)
    else:
        shape = shape_of(spec, wilt)
        head = Body((0, -spec["forward"] * growth - 0.01, head_r * shape["squash"] * 0.93), head_r, **shape)
        head.add_to(skin, painter(spec, ripe, wilt, 9), rings=36, segments=80)
        cap(spec, leaves, stems, head, green, wilt, rng)
        if spec.get("seeds"):
            seeds(pips, head, SEEDS, head_r * 0.036)
        top = head.at(1, 0) + Vector((0, 0, head_r * 0.25))
        tube(stems, [crown, crown.lerp(top, 0.5) + Vector((0, 0.02, 0.06 * growth)), top], 0.004 + 0.004 * growth, 0.004 + 0.003 * growth, *green, sides=7)
        seat = Seat([skin], 0, head.center.z + head_r * spec.get("eyes", 0.0), head_r * spec.get("face", 0.90))

    if kit.FILM or growth > 0.5 and not wilt:
        bloom = kit.unfold(growth, 0.45, 0.45) * (1 - 0.7 * wilt) if kit.FILM else 1.0
        if spec["leaf_type"] == "palm":
            for x, y, z, aim in ((-0.24, -0.10, 0.15, (-0.35, -0.8, 0.7)), (0.27, -0.05, 0.19, (0.4, -0.7, 0.8)),
                                 (0.10, 0.10, 0.36, (0.1, -0.6, 0.9))):
                spot = Vector((x * growth, y * growth, z * growth))
                tube(stems, [crown, crown.lerp(spot, 0.55) + Vector((0, 0, 0.03)), spot], 0.005 * bloom, 0.004 * bloom, *green, sides=6)
                trumpet(petals, stems, spot, aim, 0.085 * growth * bloom, spec["flower"])
        else:
            for k in range(4):
                a = -math.pi / 2 + (k - 1.5) * 0.9
                stalk = curve(crown, (math.cos(a), math.sin(a), 1.4), 0.15 * growth, 0.3, steps=6)
                tube(stems, stalk, 0.0022, 0.0018, *green, sides=5)
                for n in range(5):
                    b = n * 2 * math.pi / 5
                    leaf(petals, frame(stalk[-1], (math.cos(b), math.sin(b) - 0.4, 0.35)), 0.016, 0.017,
                         rgb("#fffdf4"), rgb("#ffffff"), outline="heart", droop=0.3, nu=6, half=2)
                Body(stalk[-1] + Vector((0, -0.002, 0.003)), 0.005).add_to(petals, lambda u, t: rgb("#f3c431"), 6, 8)

    if kit.FILM or not wilt:
        cheeks(skin, seat, 0.40 * (1 - wilt))
    lid = mix(spec.get("lid") or mix(ramp(spec["fruit_colors"], ripe), spec["groove"], 0.45), DRY[0], fade)
    face(root, seat, lid, spec["iris"], mats, worn=wilt, size=spec.get("eye", 1.0), pitch=0.12)
    for part, tag, mat in ((leaves, "leaves", mats["leaf"]), (stems, "stems", mats["fibre"]), (skin, "fruit", extra(mats, spec["skin"], spec["rough"], spec["gloss"])), (pips, "seeds", mats["matte"]),
                           (petals, "flowers", mats["matte"])):
        if part.verts:
            part.rest()
            part.to_object(f"{name}_{tag}", mat, root)
    return shade(root)


def square_stem(stems, body, green):
    """A zucchini's stem: thick, pale and five-sided, flaring where it grips the fruit."""
    r = body.radius
    top = body.at(1, 0)
    way = (top - body.center).normalized()
    line = [top + way * r * d + Vector((0, 0, 0.35 * r * max(0.0, d) ** 2)) for d in (-0.16, 0.0, 0.16, 0.45, 0.85, 1.25)]
    tube(stems, line, r * 0.60, r * 0.36, rgb("#a9c871"), rgb("#7fae55"), sides=5, bulge=lambda t: 1 + 0.55 * math.exp(-((t / 0.22) ** 2)) + 0.12 * (t > 0.95))
    return line[-1]


def cap(spec, leaves, stems, body, green, wilt, rng, small=False):
    """What sits on top of the fruit: a woody stub, or a strawberry's green collar."""
    top = body.at(1.0, 0)
    r = body.radius
    if spec["cap"] == "collar":
        for k in range(8 if not small else 6):
            a = 2 * math.pi * k / (8 if not small else 6)
            for turn, long, lift in ((0.0, 0.92, 0.50), (0.39, 0.66, 0.95)):
                leaf(leaves, frame(top + Vector((0, 0, r * 0.03)), (math.cos(a + turn), math.sin(a + turn), lift)), r * long * rng.uniform(0.9, 1.1), r * 0.34, *green,
                     outline="lance", droop=1.6 if turn == 0 else 0.6, fold=0.4, twist=rng.uniform(-0.5, 0.5), nu=8, half=1)
        return
    lean = rng.uniform(-0.25, 0.25)
    long, thick, sides = spec.get("stub", (0.42, 0.17, 10))
    stub = [top + Vector((lean * r * t * t * (1 + long), 0.10 * r * t, r * long * t - r * 0.05)) for t in (i / 10 for i in range(11))]
    wood = (rgb("#7f9448"), rgb("#b3a866"))
    tube(stems, stub, r * thick, r * thick * 0.60, *wood, sides=sides, bulge=lambda t: 1 + 1.1 * (1 - t) ** 4 + 0.25 * (t > 0.88))
