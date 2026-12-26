"""Vines on a cane teepee: pole beans, peas, cucumber. The one that talks hangs from the top, in front of the canes."""
import math
import random

from mathutils import Matrix, Vector

from plantkit import (Body, Part, Seat, barrel, cheeks, curve, empty, extra, face, frame, leaf, mix, palm_leaf, rgb, shade,
                      tube)

DRY = (rgb("#7f7634"), rgb("#bb9a50"))
DRY_EDGE = rgb("#75481f")
CANE = (rgb("#b89a5e"), rgb("#d9bf82"))
WHITE = rgb("#ffffff")


def bean(part, stems, top, length, radius, colors, green, sway=0.0, bow=0.06, seeds=7, fine=False):
    """A green bean: long, slim, lumpy over the seeds, with a cap at one end and a curved tail at the other."""
    squash = length / 2 / radius

    def profile(up, theta):
        seed = 1 + 0.085 * math.cos((up * seeds) * math.pi) * (1 - abs(up) ** 6)
        return barrel(up, 2.6) * seed * (1 - 0.45 * max(0.0, -up - 0.62) / 0.38) * (1 - 0.30 * max(0.0, up - 0.75) / 0.25)

    lean = Matrix.Rotation(sway, 3, "Y")
    center = Vector(top) + lean @ Vector((0, 0, -length / 2))
    body = Body(center, radius, squash, profile, tilt=lean, warp=lambda p: Vector((p.x + bow * squash * (1 - (p.z / squash) ** 2) * (1 if sway <= 0 else -1), p.y, p.z)))
    body.add_to(part, lambda up, t: mix(colors[0], colors[1], 0.55 + 0.35 * math.sin(up * 2) + 0.10 * math.cos(t)), 46 if fine else 22, 22 if fine else 10)
    tail = [body.at(-0.985, 0, 0.98), body.at(-1, 0) + lean @ Vector((radius * 0.10, 0, -radius * 0.45)), body.at(-1, 0) + lean @ Vector((radius * 0.50, 0, -radius * 1.0))]
    tube(part, tail, radius * 0.24, radius * 0.05, colors[0], mix(colors[0], rgb("#e6e2a0"), 0.6), sides=7)
    crown = body.at(1, 0)
    tube(stems, [crown + Vector((0, 0, -radius * 0.55)), crown + Vector((0, 0, radius * 0.05)), crown + Vector((0, 0, radius * 0.9))], radius * 0.78, radius * 0.24, *green, sides=10, bulge=lambda t: 1 - 0.35 * t)
    return body, crown + Vector((0, 0, radius * 0.85))


def cuke(part, petals, stems, top, length, radius, tint, green, wilt, sway=0.0, fine=False):
    """A hanging cucumber, with what is left of its flower at the tip."""
    squash = length / 2 / radius
    lean = Matrix.Rotation(sway, 3, "Y")
    center = Vector(top) + lean @ Vector((0, 0, -length / 2))

    def profile(up, theta):
        bump = 0.0
        if fine:
            bump = 0.035 * max(0.0, math.sin(theta * 9 + 2 * math.sin(up * 9)) * math.sin(up * 34 + theta * 2)) ** 3
        return barrel(up, 3.0) * (1 - 0.10 * max(0.0, up)) * (1 + 0.020 * math.cos(10 * theta) + bump)

    body = Body(center, radius, squash, profile, tilt=lean, warp=lambda p: Vector((p.x + 0.045 * squash * (1 - (p.z / squash) ** 2), p.y, p.z)))
    body.add_to(part, lambda up, t: tint, 60 if fine else 18, 60 if fine else 16)
    end, crown = body.at(-1, 0), body.at(1, 0)
    for k in range(5):
        a = k * 1.2566
        leaf(petals, frame(end + Vector((0, 0, radius * 0.05)), (math.cos(a) * 0.55, math.sin(a) * 0.55, -1)), radius * 0.85, radius * 0.55, rgb("#d99a2a"), rgb("#f7d04a") if not wilt else DRY[1],
             outline="heart", droop=-0.5, fold=0.4, ruffle=0.12, waves=2, nu=6, half=2)
    tube(stems, [crown + Vector((0, 0, -radius * 0.18)), crown + Vector((0, 0, radius * 0.22)), crown + Vector((0, 0, radius * 0.75))], radius * 0.34, radius * 0.17, *green, sides=8)
    return body, crown + Vector((0, 0, radius * 0.7))


def open_pod(part, center, long, radius, colors, inside, tilt):
    """A pea pod split along its seam: two boat-shaped halves, thick-lipped and pale inside."""
    nu, turns = 40, 12
    turn = Matrix.Rotation(tilt, 3, "Y")

    def spot(u, a, lift):
        w = radius * max(0.02, (1 - abs(u) ** 2.6)) ** 0.62 * (1 + lift)
        x = u * long / 2
        return center + turn @ Vector((x, -math.cos(a) * w * 1.05, math.sin(a) * w * 1.12 + 0.17 * long * u * u))

    for lift, tint in ((0.0, inside), (0.07, colors)):
        for sign in (1, -1):  # upper and lower shell
            verts, faces, tints, uvs = [], [], [], []
            for i in range(nu + 1):
                u = -1 + 2 * i / nu
                gape = math.radians(68) * (1 - abs(u) ** 3)
                for j in range(turns + 1):
                    t = j / turns
                    a = sign * (math.pi - (math.pi - gape) * t)
                    flare = lift + 0.16 * t ** 4
                    if t == 1:
                        flare = 0.20
                    verts.append(spot(u, a, flare))
                    tints.append(mix(mix(tint[0], tint[1], 0.5 + 0.4 * math.sin(u * 3 + a)), inside[1], 0.75 * t ** 6))
            row = turns + 1
            for i in range(nu):
                for j in range(turns):
                    k = i * row + j
                    faces.append((k, k + 1, k + row + 1, k + row))
                    uvs.append([(i / nu, j / turns), (i / nu, (j + 1) / turns), ((i + 1) / nu, (j + 1) / turns), ((i + 1) / nu, j / turns)])
            part.add(verts, faces, tints, uvs)
    return lambda u: spot(u, 0, 0) * 0.5 + spot(u, math.pi, 0) * 0.5


def build(name, spec, mats, growth, ripe, wilt):
    rng = random.Random(name)
    root = empty(name)
    leaves, stems, pods, petals, canes, front = Part(), Part(), Part(), Part(), Part(), Part()
    height = spec["height"] * growth
    foot = 0.05 + 0.15 * growth
    size = 0.30 + 0.70 * growth
    green = spec["stem_colors"]
    if wilt:
        green = tuple(mix(g, d, 0.6) for g, d in zip(green, DRY))
    drop = spec["drop"] * size  # how far down from the top the talking one reaches
    ahead = -(0.045 + 0.055 * size)

    top = Vector((0, 0, height))
    legs = 3 if growth > 0.2 else 1
    for leg in range(legs):
        a = math.pi / 2 + leg * 2 * math.pi / 3
        base = Vector((math.cos(a) * foot, math.sin(a) * foot, 0)) if legs == 3 else Vector((0, 0, 0))
        crossing = top + Vector((-math.cos(a), -math.sin(a), 0)) * 0.012
        if legs == 3:
            pole = [base.lerp(crossing, t / 12 * 1.05) for t in range(13)]
            tube(canes, pole, 0.0085, 0.0065, *CANE, sides=8, bulge=lambda t: 1 + 0.30 * math.exp(-((((t * 7) % 1 - 0.5) / 0.06) ** 2)))
        turns = 5.5 * growth + 0.5
        vine = []
        for i in range(61):
            t = i / 60
            spin = t * turns * 2 * math.pi + leg
            vine.append(base.lerp(crossing, t) + Vector((math.cos(spin), math.sin(spin), 0)) * (0.013 + 0.004 * math.sin(i)) + Vector((0, 0, -0.05 * wilt * math.sin(t * 9))))
        tube(stems, vine, 0.0055, 0.0032, *green, sides=7)

        count = max(2, round(spec["leaves"] * growth / legs))
        for i in range(count):
            t = 0.10 + 0.88 * (i + 0.5 * rng.random()) / count
            at = vine[round(t * 60)]
            turn = i * 2.1 + leg * 2.1 + rng.uniform(-0.4, 0.4)
            if at.z > height - drop * 1.15 and math.sin(turn) < 0.15:
                turn = -turn  # nothing in front of the face
                if math.sin(turn) < 0.15:
                    turn = math.pi / 2 + rng.uniform(-1.2, 1.2)
            out = Vector((math.cos(turn), math.sin(turn), 0.45 - 0.9 * wilt))
            long = spec["leaf"] * (0.35 + 0.65 * growth) * (1.1 - 0.35 * t) * rng.uniform(0.85, 1.15)
            stalk = curve(at, out, long * 0.95, 0.35 + 0.5 * wilt, steps=6)
            tube(stems, stalk, 0.0030, 0.0022, *green, sides=5)
            colors, edge = spec["leaf_colors"], None
            if wilt:
                fade = rng.uniform(0.5, 0.95)
                colors, edge = tuple(mix(c, d, fade) for c, d in zip(colors, DRY)), DRY_EDGE
            along = (stalk[-1] - stalk[-2]).normalized()
            if spec["leaf_type"] == "palm":
                palm_leaf(leaves, frame(stalk[-1], along + Vector((0, 0, -0.45 - wilt)), up=(0, -0.6, 1)), long * 0.72, *colors, lobes=5, depth=0.22, droop=0.45 + 0.5 * wilt, segments=40, rings=5, edge=edge)
                continue
            sideways = along.cross(Vector((0, 0, 1))).normalized()
            for aim, scale in ((along, 1.0), (sideways + along * 0.25, 0.86), (-sideways + along * 0.25, 0.86)):
                leaf(leaves, frame(stalk[-1], aim + Vector((0, 0, -0.25 - 0.9 * wilt)), up=(0, -0.4, 1)), long * scale, long * scale * spec["broad"], *colors, outline="heart", droop=0.65 + 0.5 * wilt,
                     fold=0.22 + 0.5 * wilt, ruffle=0.03, twist=rng.uniform(-0.3, 0.3), edge=edge, nu=11, half=3)

        if growth > 0.5:
            for k in range(round(spec["pods"] * growth / legs)):
                t = 0.24 + 0.50 * (k + rng.random() * 0.6) / max(1, spec["pods"] / legs)
                at = vine[min(60, round(t * 60))]
                lead = Vector((at.x, at.y - 0.08, 0)).normalized()
                hook = curve(at, lead + Vector((0, 0, 0.3)), 0.055, 1.0, steps=5)
                tube(stems, hook, 0.0026, 0.0022, *green, sides=5)
                tint = spec["pod_colors"] if not wilt else tuple(mix(c, DRY[1], 0.6) for c in spec["pod_colors"])
                long, thick = spec["pod"][0] * rng.uniform(0.8, 1.1) * (0.6 + 0.4 * ripe), spec["pod"][1]
                if spec["head_kind"] == "cuke":
                    cuke(pods, petals, stems, hook[-1], long, thick, mix(WHITE, DRY[1], 0.6 * wilt), green, wilt, rng.uniform(-0.12, 0.12))
                else:
                    for m in range(rng.choice((1, 2, 2))):
                        bean(pods, stems, hook[-1], long, thick, tint, green, rng.uniform(0.05, 0.22) * (-1) ** m, seeds=spec["pod"][2])
        if growth > 0.5 and not wilt:
            for k in range(4):
                at = vine[round((0.50 + 0.1 * k) * 60)]
                out = Vector((at.x, at.y - 0.04, 0.02)).normalized()
                for turn in (-0.6, 0.0, 0.6):
                    leaf(petals, frame(at + out * 0.03, out + Vector((turn, 0, 0.8 - abs(turn)))), 0.028, 0.026, spec["flower"], mix(spec["flower"], WHITE, 0.5), outline="heart", droop=0.8, nu=6, half=2)

    if spec.get("tendrils") and growth > 0.3:
        for k in range(7):
            a, z = k * 1.9, height * (0.3 + 0.09 * k)
            pull = foot * (1 - z / max(height, 0.01)) + 0.02
            coil = [Vector((math.cos(a) * (pull + 0.015 * i / 4), math.sin(a) * (pull + 0.015 * i / 4), z)) + Vector((math.cos(i * 0.8), 0, math.sin(i * 0.8))) * 0.010 for i in range(26)]
            tube(stems, coil, 0.0016, 0.0009, *green, sides=5)

    # The vine arches over the top and holds out the fruit that talks.
    worn = bool(wilt)
    fade = 0.45 * wilt
    tint = tuple(mix(c, DRY[1], fade) for c in spec["head_colors"])
    skins = {"bean": "beanskin", "cuke": "cucumber", "pod": "pea"}
    skin = extra(mats, skins[spec["head_kind"]], 0.36, 0.30)
    hook = Vector((0, ahead, height + 0.085 * size))
    arch = [top + Vector((0, 0.004, -0.03)), top + Vector((0, 0.002, 0.07 * size)), Vector((0, ahead * 0.55, height + 0.115 * size)), hook]
    if spec["head_kind"] == "pod":
        seat, head_part = pea_head(spec, name, front, pods, stems, top, size, tint, green, wilt, rng)
    else:
        tube(stems, arch, 0.0060 * size + 0.001, 0.0050 * size + 0.001, *green, sides=8)
        r = spec["head"] * size
        if spec["head_kind"] == "bean":
            long = spec["long"] * size
            body, _ = bean(front, stems, hook + Vector((0, 0, -r * 0.8)), long, r, tint, green, 0.0, bow=0.05, fine=True)
            for x, scale, sway, y in ((-1, 0.86, 0.17, 0.012), (1, 0.92, -0.14, 0.016), (-1, 0.70, 0.36, 0.030), (1, 0.62, -0.38, 0.030)):
                bean(front, stems, hook + Vector((x * r * 0.35, y * size, -r * 0.4)), long * scale, r * 0.70, tuple(mix(c, spec["pod_colors"][0], 0.35) for c in tint), green, sway, bow=0.08, fine=growth > 0.5)
            seat = Seat([front], body.at(0.20, FRONT).x, body.at(0.24, 0).z, r * 1.18)
        else:
            body, _ = cuke(front, petals, stems, hook + Vector((0, 0, -r * 0.7)), spec["long"] * size, r, mix(WHITE, DRY[1], fade), green, wilt, 0.03, fine=True)
            seat = Seat([front], body.at(0.20, FRONT).x, body.at(0.22, 0).z, r * 1.02)
        for x, a in ((-1, 2.7), (1, 0.45), (0, 1.57)):  # leaves over the top, behind the fruit
            shine, edge = (spec["leaf_colors"], None) if not wilt else (tuple(mix(c, d, 0.7) for c, d in zip(spec["leaf_colors"], DRY)), DRY_EDGE)
            way = Vector((math.cos(a), math.sin(a) * 0.6 + 0.1, 0.55 - 0.9 * wilt))
            twig = curve(arch[1], way, spec["leaf"] * size * 0.8, 0.4, steps=5)
            tube(stems, twig, 0.0032 * size, 0.0024 * size, *green, sides=5)
            if spec["leaf_type"] == "palm":
                palm_leaf(leaves, frame(twig[-1], way + Vector((0, 0, -0.5)), up=(0, -1, 0.6)), spec["leaf"] * size * 0.62, *shine, lobes=5, depth=0.22, droop=0.4 + 0.5 * wilt, segments=40, rings=5, edge=edge)
            else:
                sideways = way.cross(Vector((0, 0, 1))).normalized()
                for aim, scale in ((way, 1.0), (sideways + way * 0.25, 0.86), (-sideways + way * 0.25, 0.86)):
                    leaf(leaves, frame(twig[-1], aim + Vector((0, 0, -0.35)), up=(0, -1, 0.7)), spec["leaf"] * size * scale * 0.9, spec["leaf"] * size * scale * spec["broad"] * 0.9, *shine, outline="heart", droop=0.6, fold=0.2, edge=edge, nu=11, half=3)
    if not wilt:
        cheeks(front, seat, 0.40)
    face(root, seat, mix(mix(tint[0], rgb("#2f5a24"), 0.35 if spec["head_kind"] != "cuke" else 0.9), DRY[0], fade), spec["iris"], mats, worn=worn, size=spec.get("eye", 1.0), pitch=0.10, spread=spec.get("spread", 0.40))

    shells = extra(mats, "beanskin", 0.42, 0.20) if spec["head_kind"] == "pod" else skin
    for part, tag, mat in ((leaves, "leaves", mats["leaf"]), (stems, "stems", mats["fibre"]), (pods, "fruit", shells), (front, "head", skin), (petals, "flowers", mats["matte"]), (canes, "canes", mats["wood"])):
        if part.verts:
            part.rest()
            part.to_object(f"{name}_{tag}", mat, root)
    return shade(root)


FRONT = -math.pi / 2


def pea_head(spec, name, front, pods, stems, top, size, tint, green, wilt, rng):
    """An open pod with its row of peas. The middle one does the talking."""
    long, radius = spec["long"] * size, spec["head"] * size
    tilt = 0.16
    center = top + Vector((0, -0.055 * size, radius * 1.35))
    shell = tuple(mix(c, DRY[1], 0.45 * wilt) for c in spec["shell"])
    middle = open_pod(pods, center, long, radius * 1.02, shell, (mix(shell[0], rgb("#dff0a4"), 0.65), rgb("#e9f7bd") if not wilt else rgb("#d9c68a")), tilt)
    tube(stems, [top + Vector((0, 0, -0.03)), top + Vector((0, 0.006, 0.02 * size)), center + Vector((0, radius * 0.70, -radius * 0.5))], 0.007 * size, 0.009 * size, *green, sides=8)
    seat = None
    for u, share in ((-0.735, 0.50), (-0.465, 0.68), (0.465, 0.68), (0.735, 0.50), (0.0, 1.0)):
        r = radius * share * (1.0 if share == 1 else 0.98) * 0.96
        at = middle(u) + Vector((0, -radius * (0.42 if share == 1 else 0.34), 0))
        pea = Body(at, r, 0.98)
        part = Part()
        pea.add_to(part, lambda up, t: mix(tint[0], tint[1], 0.55 + 0.4 * up), 26 if share == 1 else 14, 40 if share == 1 else 22)
        front.add(part.verts, part.faces, part.colors, part.uvs)
        if share == 1:
            seat = Seat([part], at.x, at.z, r)
    turn = Matrix.Rotation(tilt, 3, "Y")
    left = center + turn @ Vector((-long / 2, 0, 0.17 * long))
    right = center + turn @ Vector((long / 2, 0, 0.17 * long))
    away = (left - center).normalized()
    stalk = curve(left - away * radius * 0.2, away + Vector((0, 0, 0.4)), 0.075 * size, -0.9, steps=8)
    tube(stems, stalk, 0.0085 * size, 0.0050 * size, *green, sides=8)
    for k in range(5):  # the green star the pod hangs from
        a = k * 1.2566
        side = away.orthogonal().normalized()
        out = side * math.cos(a) + away.cross(side) * math.sin(a)
        leaf(stems, frame(left + away * radius * 0.10, out * 0.9 - away * 0.7), radius * 0.85, radius * 0.42, *green, outline="lance", droop=0.4, fold=0.3, nu=6, half=1)
    tip = (right - center).normalized()
    tube(pods, curve(right - tip * radius * 0.15, tip + Vector((0, 0, 0.2)), 0.035 * size, -1.2, steps=5), 0.0055 * size, 0.0012 * size, shell[0], shell[1], sides=6)
    for s, z in ((-1, 0.0), (1, 0.01)):  # tendrils
        start = top + Vector((s * 0.02, 0, z)) * size
        coil = [start + Vector((s * 0.0075 * i + math.cos(i * 0.75) * 0.013 * (i > 5), -0.02 - 0.001 * i, 0.0030 * i - 0.05 + math.sin(i * 0.75) * 0.013 * (i > 5))) * size for i in range(30)]
        tube(stems, coil, 0.0022 * size, 0.0010 * size, *green, sides=5)
    return seat, front
