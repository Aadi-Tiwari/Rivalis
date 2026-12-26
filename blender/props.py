"""Things to put in the garden: sprinklers, shelters, a rain barrel and decorations.

.venv/Scripts/python props.py -- [--no-render] [--thumbs] [--cpu] [name ...]
All of them go into public/models/props.glb, one top-level node each, standing on the ground at the origin.
"""
import math
import pathlib
import random
import sys

import bpy
from mathutils import Matrix, Vector

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import build as studio  # noqa: E402
import plantkit as kit  # noqa: E402
from plantkit import Body, Part, curve, empty, frame, leaf, mix, rgb, tube  # noqa: E402

BRASS, STEEL, IRON = rgb("#c9973c"), rgb("#a9b0b3"), rgb("#2b2f31")
OAK = (rgb("#a8743f"), rgb("#c99a5e"))


# --- materials ---------------------------------------------------------------

def principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def see_through(mat, alpha):
    principled(mat).inputs["Alpha"].default_value = alpha
    mat.surface_render_method = "BLENDED"
    return mat


def materials():
    mats = {
        "wood": kit.material("timber", "oak", 0.78), "metal": kit.material("metal", None, 0.32),
        "iron": kit.material("iron", None, 0.55), "plastic": kit.material("plastic", None, 0.42),
        "clay": kit.material("clay", "skin", 0.85), "stone": kit.material("stone", "stone", 0.88),
        "straw": kit.material("straw", "fibre", 0.75), "matte": kit.material("paint", None, 0.6),
        "glaze": kit.material("glaze", None, 0.25, coat=0.6),
        "cloth": see_through(kit.material("cloth", "weave", 0.9), 0.72),
        "fleece": see_through(kit.material("fleece", "weave", 0.95), 0.35),
        "glass": see_through(kit.material("glass", None, 0.05), 0.22),
        "water": see_through(kit.material("water", None, 0.04), 0.85),
        "glow": kit.material("glow", None, 0.4),
    }
    # The app has no sky to mirror, and fully metallic things would turn black there.
    principled(mats["metal"]).inputs["Metallic"].default_value = 0.25
    glow = principled(mats["glow"])
    glow.inputs["Emission Color"].default_value = rgb("#ffb648")
    glow.inputs["Emission Strength"].default_value = 3.0
    return mats


# --- shapes ------------------------------------------------------------------

def lathe(part, profile, color, segments=28, center=(0, 0, 0), turn=None, wobble=None, tile=2.0):
    """Spins (radius, height) pairs around Z. A repeated pair makes a crisp edge."""
    center, turn = Vector(center), turn or Matrix.Identity(3)
    paint = color if callable(color) else (lambda t, a: color)
    verts, faces, colors, uvs = [], [], [], []
    last, run = len(profile) - 1, [0.0]
    for i in range(1, last + 1):
        run.append(run[-1] + math.dist(profile[i], profile[i - 1]))
    for i, (r, z) in enumerate(profile):
        for k in range(segments):
            a = 2 * math.pi * k / segments
            reach = r * (wobble(a, z) if wobble else 1)
            verts.append(center + turn @ Vector((math.cos(a) * reach, math.sin(a) * reach, z)))
            colors.append(paint(i / last, a))
    around = 2 * math.pi * max(p[0] for p in profile) * tile
    for i in range(last):
        if math.dist(profile[i], profile[i + 1]) < 1e-7:
            continue
        for k in range(segments):
            n = (k + 1) % segments
            faces.append((i * segments + k, i * segments + n, (i + 1) * segments + n, (i + 1) * segments + k))
            a, b = k / segments * around, (k + 1) / segments * around
            uvs.append([(a, run[i] * tile), (b, run[i] * tile), (b, run[i + 1] * tile), (a, run[i + 1] * tile)])
    part.add(verts, faces, colors, uvs)


def crisp(*points):
    """Every corner sharp."""
    return [p for q in points for p in (q, q)][1:-1]


def slab(part, matrix, size, color, bevel=0.004, tile=3.0):
    """A box with its edges taken off."""
    sx, sy, sz = (s / 2 for s in size)
    b = min(bevel, sx * 0.9, sy * 0.9, sz * 0.9)
    sides = [
        (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)), sx, sy, sz), (Vector((-1, 0, 0)), Vector((0, -1, 0)), Vector((0, 0, 1)), sx, sy, sz),
        (Vector((0, 1, 0)), Vector((-1, 0, 0)), Vector((0, 0, 1)), sy, sx, sz), (Vector((0, -1, 0)), Vector((1, 0, 0)), Vector((0, 0, 1)), sy, sx, sz),
        (Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0)), sz, sx, sy), (Vector((0, 0, -1)), Vector((-1, 0, 0)), Vector((0, 1, 0)), sz, sx, sy),
    ]
    for out, u, v, d, w, h in sides:
        flat = [out * d + u * (s * (w - b)) + v * (t * (h - b)) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        rim = [out * (d - b) + u * (s * w) + v * (t * (h - b)) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        lid = [out * (d - b) + u * (s * (w - b)) + v * (t * h) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        long = [w * tile, h * tile]
        part.add([matrix @ p for p in flat], [(0, 1, 2, 3)], [color] * 4,
                 [[(0, 0), (long[0], 0), (long[0], long[1]), (0, long[1])]])
        for i, j, edge in ((0, 3, rim), (1, 2, rim), (0, 1, lid), (2, 3, lid)):
            part.add([matrix @ p for p in (flat[i], flat[j], edge[j], edge[i])], [(0, 1, 2, 3)], [mix(color, rgb("#ffffff"), 0.12)] * 4,
                     [[(0, 0), (0.1, 0), (0.1, 0.1), (0, 0.1)]])


def at(x=0.0, y=0.0, z=0.0, turn=0.0, axis="Z"):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, axis)


def ring(part, center, radius, thick, color, sides=6, steps=24, turn=None):
    turn = turn or Matrix.Identity(3)
    loop = [Vector(center) + turn @ Vector((math.cos(a) * radius, math.sin(a) * radius, 0)) for a in (2 * math.pi * k / steps for k in range(steps + 1))]
    tube(part, loop, thick, thick, color, color, sides=sides)


class Kit:
    """One object per material, all under one named node."""

    def __init__(self, name, mats, parent=None, location=None):
        self.name, self.mats, self.parts = name, mats, {}
        self.root = empty(name)
        self.root.parent = parent
        if location:
            self.root.location = location

    def __getitem__(self, mat):
        return self.parts.setdefault(mat, Part())

    def done(self):
        for mat, part in self.parts.items():
            part.to_object(f"{self.name}_{mat}", self.mats[mat], self.root)
        return self.root


# --- sprinklers --------------------------------------------------------------

def rotor(mats):
    """Brass impact sprinkler on a step-in spike."""
    k = Kit("rotor", mats)
    dark, green = rgb("#26302b"), rgb("#2f7d4a")
    lathe(k["plastic"], crisp((0.0, 0.0), (0.030, 0.004), (0.034, 0.012), (0.018, 0.020), (0.011, 0.034)), dark, 20)
    slab(k["plastic"], at(0.034, 0, 0.018), (0.062, 0.030, 0.010), green, 0.003)  # step for a boot
    for x in (-0.010, 0.0, 0.010):
        slab(k["plastic"], at(0.045 + x, 0, 0.024), (0.004, 0.026, 0.003), dark, 0.001)
    tube(k["metal"], [Vector((0, 0, 0.03)), Vector((0, 0, 0.10)), Vector((0, 0, 0.165))], 0.0085, 0.0085, STEEL, STEEL, sides=14)
    lathe(k["metal"], crisp((0.0085, 0.150), (0.016, 0.152), (0.016, 0.168), (0.011, 0.170)), BRASS, 6)
    tube(k["plastic"], [Vector((-0.010, 0, 0.055)), Vector((-0.035, 0, 0.052)), Vector((-0.060, 0.004, 0.036)), Vector((-0.078, 0.008, 0.010))],
         0.0105, 0.0105, green, green, sides=12, bulge=lambda t: 1.35 if t < 0.12 else 1)

    s = Kit("rotor_spin", mats, k.root, (0, 0, 0.170))
    brass, dim = BRASS, rgb("#8f6722")
    lathe(s["metal"], crisp((0.010, 0.0), (0.013, 0.004), (0.013, 0.020), (0.010, 0.024), (0.010, 0.036), (0.0, 0.038)), brass, 20)
    up = math.radians(27)
    aim = Vector((0, -math.cos(up), math.sin(up)))
    start = Vector((0, 0, 0.022))
    tube(s["metal"], [start, start + aim * 0.022, start + aim * 0.052, start + aim * 0.060], 0.0085, 0.0052, brass, brass, sides=14,
         bulge=lambda t: 1.25 if 0.62 < t < 0.75 else 1)
    tube(s["iron"], [start + aim * 0.0595, start + aim * 0.0612], 0.0032, 0.0032, IRON, IRON, sides=10)
    # Frame, spring and the arm that flicks through the jet.
    for x in (-0.017, 0.017):
        tube(s["metal"], [Vector((x * 0.5, 0, 0.020)), Vector((x, 0, 0.034)), Vector((x, 0, 0.066)), Vector((x * 0.4, 0, 0.080))], 0.0032, 0.0032, brass, brass, sides=8)
    lathe(s["metal"], crisp((0.0, 0.074), (0.009, 0.075), (0.009, 0.083), (0.0, 0.085)), brass, 16)
    coil = [Vector((math.cos(a) * 0.0068, math.sin(a) * 0.0068, 0.047 + 0.027 * a / 44)) for a in (i * 0.5 for i in range(89))]
    tube(s["metal"], coil, 0.0011, 0.0011, STEEL, STEEL, sides=5)
    arm = [Vector((0.004, 0.050, 0.044)), Vector((0.002, 0.022, 0.043)), Vector((0, 0, 0.043)), Vector((-0.004, -0.030, 0.045)), Vector((-0.004, -0.058, 0.055))]
    tube(s["metal"], arm, 0.0048, 0.0034, dim, brass, sides=8, bulge=lambda t: 1.7 if t < 0.05 else 1)
    slab(s["metal"], at(-0.002, -0.066, 0.055, 0.35), (0.004, 0.024, 0.017), brass, 0.001)
    slab(s["metal"], at(0.005, -0.076, 0.054, -0.55), (0.004, 0.016, 0.015), brass, 0.001)
    s.done()
    return k.done()


def spray(mats):
    """Pop-up spray head, raised."""
    k = Kit("spray", mats)
    dark, lime = rgb("#23292a"), rgb("#3f9a55")
    ribs = lambda a, z: 1 + 0.035 * (math.sin(a * 24) > 0)  # noqa: E731
    lathe(k["plastic"], crisp((0.0, 0.0), (0.025, 0.0), (0.025, 0.030)), dark, 24)
    lathe(k["plastic"], crisp((0.025, 0.028), (0.031, 0.030), (0.031, 0.048), (0.027, 0.053), (0.013, 0.055)), dark, 48, wobble=ribs)
    lathe(k["plastic"], crisp((0.0145, 0.0552), (0.0145, 0.0572), (0.0098, 0.0575)), lime, 24)
    lathe(k["plastic"], crisp((0.0092, 0.054), (0.0092, 0.098)), rgb("#e9ece6"), 20)
    lathe(k["plastic"], crisp((0.0092, 0.097), (0.0122, 0.099), (0.0122, 0.113), (0.0095, 0.118), (0.0, 0.119)), lime, 32,
          wobble=lambda a, z: 1 + 0.05 * (math.sin(a * 14) > 0))
    lathe(k["metal"], crisp((0.0042, 0.1185), (0.0042, 0.1215), (0.0, 0.1220)), BRASS, 14)
    slab(k["iron"], at(0, 0, 0.1222), (0.007, 0.0013, 0.0010), IRON, 0.0002)
    for a in range(8):  # slots the fan of water leaves through
        turn = a * math.pi / 4
        slab(k["iron"], at(math.cos(turn) * 0.0112, math.sin(turn) * 0.0112, 0.1105, turn), (0.0032, 0.0050, 0.0016), IRON, 0.0003)
    return k.done()


def olla(mats):
    """Neck and lid of a buried clay pot."""
    k = Kit("olla", mats)
    clay, pale = rgb("#c4683c"), rgb("#dc8d5c")
    damp = lambda t, a: mix(rgb("#8a4526"), pale, min(1, t * 1.7 + 0.12 * math.sin(a * 3)))  # noqa: E731
    lathe(k["clay"], [(0.062, -0.012), (0.060, 0.0), (0.054, 0.010), (0.045, 0.019), (0.037, 0.030), (0.037, 0.042), (0.042, 0.050),
                      (0.047, 0.054), (0.047, 0.054), (0.048, 0.058), (0.045, 0.061), (0.045, 0.061), (0.036, 0.0605)], damp, 40)
    for z, r in ((0.034, 0.0366),):
        ring(k["clay"], (0, 0, z), r, 0.0012, clay, 5, 40)
    lathe(k["clay"], [(0.0, 0.060), (0.040, 0.0605), (0.043, 0.063), (0.043, 0.063), (0.041, 0.068), (0.028, 0.073), (0.012, 0.076), (0.0075, 0.079),
                      (0.0075, 0.082), (0.012, 0.086), (0.012, 0.090), (0.007, 0.0935), (0.0, 0.094)], lambda t, a: mix(clay, pale, 0.4 + 0.5 * t), 40)
    return k.done()


# --- shelters ----------------------------------------------------------------

def mulch(mats):
    k = Kit("mulch", mats)
    rng = random.Random("mulch")
    gold = [rgb(c) for c in ("#d9b45c", "#c79a45", "#ecd48c", "#b98a3c", "#e3c270")]
    edge = lambda a, z: 1 + 0.07 * math.sin(a * 3 + 1) + 0.05 * math.sin(a * 7) + 0.03 * math.sin(a * 13 + 2)  # noqa: E731
    lathe(k["straw"], [(0.40, 0.001), (0.37, 0.009), (0.28, 0.015), (0.15, 0.018), (0.0, 0.019)], lambda t, a: mix(rgb("#8f6c30"), rgb("#b8923f"), 0.5 + 0.5 * math.sin(a * 9 + t * 7)),
          48, wobble=edge, tile=5)
    for i in range(820):
        r = 0.43 * math.sqrt((i + 0.5) / 820)
        a = i * 2.39996
        turn = rng.uniform(0, 2 * math.pi) if r < 0.36 else a + math.pi / 2 + rng.uniform(-0.9, 0.9)
        z = 0.016 * (1 - (r / 0.45) ** 3) + rng.uniform(0.003, 0.012)
        long = rng.uniform(0.045, 0.13)
        way = Vector((math.cos(turn), math.sin(turn), rng.uniform(-0.10, 0.16)))
        mid = Vector((math.cos(a) * r * edge(a, 0), math.sin(a) * r * edge(a, 0), z))
        ends = [mid - way * long / 2, mid + way * long / 2]
        if i % 3 == 0:
            ends.insert(1, mid + Vector((0, 0, rng.uniform(0.002, 0.006))))
        ends = [Vector((p.x, p.y, max(p.z, 0.0025))) for p in ends]
        color = rng.choice(gold)
        tube(k["straw"], ends, rng.uniform(0.0016, 0.0028), 0.0015, color, mix(color, rgb("#fff0c0"), 0.35), sides=3)
    return k.done()


def drain(mats):
    """A trench of gravel with the end of its pipe showing, so water has somewhere to go."""
    k = Kit("drain", mats)
    rng = random.Random("drain")
    tones = [rgb(c) for c in ("#a8a79f", "#8d9092", "#bdb5a4", "#797d7f", "#cfc9bb", "#9a8f80")]
    half, wide = 0.46, 0.105
    side = lambda x: wide * (1 + 0.10 * math.sin(x * 11) + 0.06 * math.sin(x * 27 + 1)) * min(1, (half + 0.03 - abs(x)) / 0.07) ** 0.5  # noqa: E731
    steps = 40
    line = [-half + 2 * half * i / steps for i in range(steps + 1)]
    bed = [Vector((x, s * side(x), z)) for x in line for s, z in ((-1.08, 0.001), (-0.7, 0.007), (0.7, 0.007), (1.08, 0.001))]
    faces = [(i * 4 + j, i * 4 + j + 4, i * 4 + j + 5, i * 4 + j + 1) for i in range(steps) for j in range(3)]
    k["stone"].add(bed, faces, [rgb("#5c5146")] * len(bed), [[(0, 0), (0.1, 0), (0.1, 0.1), (0, 0.1)]] * len(faces))
    for _ in range(270):
        x = rng.uniform(-half, half)
        y = rng.uniform(-1, 1)
        r = rng.uniform(0.010, 0.019)
        spot = Vector((x, y * side(x), 0.006 + r * 0.45 + 0.010 * (1 - y * y) * rng.random()))
        color = mix(rng.choice(tones), rgb("#ffffff"), rng.uniform(0, 0.18))
        turn = Matrix.Rotation(rng.uniform(0, 6.28), 3, "Z") @ Matrix.Rotation(rng.uniform(-0.5, 0.5), 3, "X")
        flat, dent = rng.uniform(0.55, 0.8), rng.uniform(0, 6)
        lathe(k["stone"], [(0.0, -r * flat), (r * 0.72, -r * flat * 0.6), (r, 0.0), (r * 0.74, r * flat * 0.62), (0.0, r * flat)], color, 6, center=spot, turn=turn,
              wobble=lambda a, z, d=dent: 1 + 0.16 * math.sin(2 * a + d) + 0.08 * math.sin(3 * a + d * 2), tile=6)
    pipe, inside = rgb("#2d3a40"), rgb("#0f1416")
    lie = Matrix.Rotation(math.pi / 2 - 0.10, 3, "Y")
    ribs = [(0.030 + 0.0022 * (n % 2), 0.010 * n) for n in range(15)]
    lathe(k["plastic"], ribs + [(0.030, 0.146), (0.026, 0.146), (0.026, 0.146), (0.025, 0.10)], pipe, 24, center=(half - 0.045, 0, 0.026), turn=lie)
    lathe(k["plastic"], [(0.0255, 0.0), (0.0, 0.0)], inside, 20, center=(half + 0.052, 0, 0.0165), turn=lie)
    return k.done()


def cloth_grid(part, spot, n, m, color, tile):
    verts = [spot(i / n, j / m) for i in range(n + 1) for j in range(m + 1)]
    faces, uvs = [], []
    for i in range(n):
        for j in range(m):
            a = i * (m + 1) + j
            faces.append((a, a + 1, a + m + 2, a + m + 1))
            uvs.append([(j / m * tile, i / n * tile), ((j + 1) / m * tile, i / n * tile), ((j + 1) / m * tile, (i + 1) / n * tile), (j / m * tile, (i + 1) / n * tile)])
    colors = [color(i / n, j / m) for i in range(n + 1) for j in range(m + 1)]
    part.add(verts, faces, colors, uvs)


def shade(mats):
    """Four posts and a square of knitted shade cloth, laced on at the corners."""
    k = Kit("shade", mats)
    half, top = 0.53, 1.24
    pale = rgb("#d8b98a")
    for sx in (-1, 1):
        for sy in (-1, 1):
            lean = Vector((sx * 0.012, sy * 0.012, 0))
            foot, head = Vector((sx * half, sy * half, 0)), Vector((sx * half, sy * half, top + 0.03)) + lean
            tube(k["wood"], [foot.lerp(head, i / 8) for i in range(9)], 0.0135, 0.0115, *OAK, sides=10)
            Body(head + Vector((0, 0, 0.008)), 0.016, 0.9).add_to(k["wood"], lambda u, t: OAK[1], 8, 12)
            corner = Vector((sx * (half - 0.045), sy * (half - 0.045), top - 0.012))
            for z in (-0.004, 0.004):
                ring(k["straw"], foot.lerp(head, 0.965) + Vector((0, 0, z)), 0.0155, 0.0028, pale, 5, 16)
            tube(k["straw"], [foot.lerp(head, 0.965), corner], 0.0026, 0.0026, pale, pale, sides=5)
            ring(k["metal"], corner - Vector((sx, sy, 0)) * 0.012, 0.008, 0.0018, BRASS, 5, 14)

    def cloth(u, v):
        x, y = u * 2 - 1, v * 2 - 1
        # Edges curve in between the corners and the middle hangs.
        pull = lambda s: 1 - 0.085 * (1 - s * s)  # noqa: E731
        sag = 0.085 * (1 - x * x) * (1 - y * y) + 0.030 * (2 - x * x - y * y) / 2
        fold = 0.007 * math.sin((x + y) * 9) * (1 - x * x) * (1 - y * y) + 0.006 * math.sin((x - y) * 13) * (abs(x * y) ** 2)
        return Vector((x * (half - 0.04) * pull(y), y * (half - 0.04) * pull(x), top - 0.012 - sag + fold))

    stripe = (rgb("#f3ead2"), rgb("#4f9a78"))
    cloth_grid(k["cloth"], cloth, 28, 28, lambda u, v: stripe[int(v * 7) % 2], 5)
    hem = [cloth(t, 0) for t in (i / 20 for i in range(21))], [cloth(1, t) for t in (i / 20 for i in range(21))], \
          [cloth(t, 1) for t in (i / 20 for i in range(21))], [cloth(0, t) for t in (i / 20 for i in range(21))]
    for line in hem:
        tube(k["straw"], line, 0.0042, 0.0042, stripe[0], stripe[0], sides=5)
    return k.done()


def cover(mats):
    """Hoops with frost fleece pulled over them."""
    k = Kit("cover", mats)
    long, wide, high = 0.53, 0.43, 0.72
    arch = lambda a, x, grow=1.0: Vector((x, -math.cos(a) * wide * grow, math.sin(a) ** 0.85 * high * grow))  # noqa: E731
    hoops = [-long, -long / 2, 0, long / 2, long]
    for x in hoops:
        tube(k["metal"], [arch(math.pi * i / 28, x) for i in range(29)], 0.0062, 0.0062, STEEL, STEEL, sides=8)
        for a in (0.42, 1.2, math.pi - 1.2, math.pi - 0.42):
            p, q = arch(a - 0.025, x, 1.012), arch(a + 0.025, x, 1.012)
            tube(k["plastic"], [p, q], 0.0105, 0.0105, rgb("#3f9a55"), rgb("#3f9a55"), sides=8)
    tube(k["wood"], [Vector((-long, 0, high - 0.012)), Vector((long, 0, high - 0.012))], 0.007, 0.007, *OAK, sides=7)

    def fleece(u, v):
        x = (u * 2 - 1) * (long + 0.012)
        near = min(abs(x - h) for h in hoops) / (long / 4)
        a = math.pi * v
        slack = 1.010 - 0.030 * math.sin(min(1, near) * math.pi / 2) * math.sin(a) + 0.004 * math.sin(a * 17 + x * 30)
        p = arch(a, x, slack)
        return p + Vector((0, 0, 0.002))

    snow = rgb("#f4f8f8")
    cloth_grid(k["fleece"], fleece, 24, 30, lambda u, v: snow, 8)
    for side in (-1, 1):
        edge = [Vector(((t * 2 - 1) * (long + 0.02), side * (wide + 0.008), 0.012 + 0.003 * math.sin(t * 25))) for t in (i / 12 for i in range(13))]
        tube(k["wood"], edge, 0.0115, 0.0115, *OAK, sides=8)
        for x in (-0.36, 0.0, 0.36):
            tube(k["iron"], [Vector((x, side * (wide + 0.018), 0.001)), Vector((x, side * (wide + 0.022), 0.026)), Vector((x, side * (wide + 0.004), 0.030))],
                 0.0030, 0.0030, IRON, IRON, sides=6)
    return k.done()


def windbreak(mats):
    """Woven willow hurdle."""
    k = Kit("windbreak", mats)
    rng = random.Random("willow")
    posts = [-0.56 + 1.12 * i / 8 for i in range(9)]
    barks = [rgb(c) for c in ("#8a5f38", "#a4764a", "#6f4a2c", "#b58a58", "#7d6a42")]
    for x in posts:
        tall = 0.90 if x in (posts[0], posts[-1]) else rng.uniform(0.845, 0.885)
        tube(k["wood"], [Vector((x + rng.uniform(-0.004, 0.004), 0, tall * i / 6)) for i in range(7)], 0.0125, 0.0100, rgb("#6b4a2e"), rgb("#a77b4c"), sides=9)
    z, row = 0.030, 0
    while z < 0.82:
        thick = rng.uniform(0.0085, 0.0118)
        color = rng.choice(barks)
        line = []
        for i in range(25):
            t = i / 24
            x = -0.60 + 1.20 * t
            swing = math.sin((t * 1.2 / 0.14 + (row % 2) - 0.2857) * math.pi)
            line.append(Vector((x, swing * 0.0165, z + 0.004 * math.sin(t * 9 + row) + rng.uniform(-0.0012, 0.0012))))
        if rng.random() < 0.28:  # A cut end pokes out.
            line[-1] += Vector((rng.uniform(0.01, 0.03), rng.uniform(-0.02, 0.0), rng.uniform(0, 0.015)))
        line = line if row % 4 < 2 else line[::-1]
        tube(k["wood"], line, thick, thick * 0.75, color, mix(color, rgb("#d2a873"), 0.45), sides=5)
        z += thick * 1.86
        row += 1
    for s in (-1, 1):  # twisted binding round the end posts
        for n in range(5):
            ring(k["wood"], (s * 0.56, 0, 0.12 + n * 0.17), 0.020, 0.0058, rgb("#b58a58"), 6, 14, Matrix.Rotation(0.35 * s, 3, "Y"))
    return k.done()


def barrel(mats):
    """Oak barrel on two sleepers, fed by a downpipe."""
    k = Kit("barrel", mats)
    base, tall, staves = 0.075, 0.645, 22
    for y in (-0.13, 0.13):
        slab(k["wood"], at(0, y, base / 2), (0.46, 0.085, base), rgb("#8d6a45"), 0.007)
    belly = lambda t: 0.232 + 0.052 * math.sin(math.pi * t)  # noqa: E731
    tones = [mix(OAK[0], OAK[1], random.Random(i * 7).random()) for i in range(staves)]

    def stave_gap(a, z):
        near = abs((a * staves / (2 * math.pi)) % 1 - 0.5) * 2
        return 1 - 0.022 * max(0.0, near - 0.80) / 0.20

    lathe(k["wood"], [(belly(i / 14), base + tall * i / 14) for i in range(15)],
          lambda t, a: mix(tones[int(a * staves / (2 * math.pi)) % staves], rgb("#6d4a28"), 0.30 * abs(t - 0.5) + (0.35 if stave_gap(a, 0) < 0.985 else 0)),
          staves * 6, wobble=stave_gap)
    rim = base + tall
    lathe(k["wood"], crisp((0.232, rim), (0.214, rim), (0.214, rim - 0.022), (0.0, rim - 0.022)), rgb("#9a7044"), 44)
    lathe(k["wood"], crisp((0.0, base + 0.002), (0.230, base)), OAK[0], 32)
    for x in (-0.108, 0, 0.108):  # boards of the lid
        slab(k["wood"], at(x, 0, rim - 0.014), (0.105, 2 * math.sqrt(0.205 ** 2 - (abs(x) + 0.04) ** 2), 0.014), rgb("#b88650"), 0.003)
    for t in (0.055, 0.27, 0.73, 0.945):
        z, r = base + tall * t, belly(t)
        slope = (belly(t + 0.02) - belly(t - 0.02)) / (0.04 * tall)
        h = 0.017
        lathe(k["metal"], crisp((r - h * slope - 0.002, z - h), (r - h * slope + 0.0045, z - h), (r + h * slope + 0.0045, z + h), (r + h * slope - 0.002, z + h)), rgb("#6e7679"), 48)
        Body((0.02, -r - 0.004, z), 0.006, 0.7).add_to(k["metal"], lambda u, a: STEEL, 6, 8)
    # Brass tap
    z = base + 0.115
    y = -belly(0.18)
    tube(k["metal"], [Vector((0, y + 0.01, z)), Vector((0, y - 0.022, z)), Vector((0, y - 0.052, z)), Vector((0, y - 0.066, z - 0.010)), Vector((0, y - 0.070, z - 0.034))],
         0.0115, 0.0095, BRASS, BRASS, sides=14, bulge=lambda t: 1.45 if t < 0.05 or t > 0.98 else 1.0)
    tube(k["metal"], [Vector((0, y - 0.036, z)), Vector((0, y - 0.036, z + 0.030))], 0.0055, 0.0055, BRASS, BRASS, sides=10)
    tube(k["glaze"], [Vector((-0.028, y - 0.036, z + 0.032)), Vector((0, y - 0.036, z + 0.034)), Vector((0.028, y - 0.036, z + 0.032))], 0.0058, 0.0058, rgb("#c7352a"), rgb("#c7352a"), sides=8,
         bulge=lambda t: 0.8 + 0.5 * abs(2 * t - 1))
    # Downpipe and its grille
    zinc = rgb("#b9c1c3")
    pipe = [Vector((0, 0.06, z)) for z in (0.90, 0.88, 0.83, 0.775, 0.74, rim - 0.012)]
    tube(k["metal"], pipe, 0.030, 0.030, zinc, zinc, sides=18)
    for p in (pipe[0], pipe[2], pipe[-2]):
        ring(k["metal"], p, 0.031, 0.0032, STEEL, 6, 22)
    lathe(k["iron"], crisp((0.0, 0.899), (0.029, 0.899)), rgb("#1b1f20"), 18, center=(0, 0.06, -0.004))
    lathe(k["iron"], crisp((0.036, rim - 0.008), (0.052, rim - 0.006), (0.052, rim - 0.001), (0.032, rim)), IRON, 26, center=(0, 0.06, 0))
    return k.done()


# --- decorations -------------------------------------------------------------

def gnome(mats):
    """Arms folded. Not impressed."""
    k = Kit("gnome", mats)
    rng = random.Random("gnome")
    skin, red, blue = rgb("#eeb48f"), rgb("#cf3327"), rgb("#2f5f9e")
    white, grey, boot = rgb("#f6f3ea"), rgb("#d9d6cc"), rgb("#4a3120")
    for s in (-1, 1):
        Body((s * 0.030, -0.016, 0.014), 0.026, 0.62, lambda up, t: 1 + 0.28 * max(0.0, -math.sin(t))).add_to(k["glaze"], lambda u, t: boot, 12, 18)
        tube(k["matte"], [Vector((s * 0.028, 0, 0.018)), Vector((s * 0.028, 0, 0.050))], 0.021, 0.024, rgb("#6b5a3a"), rgb("#7d6a45"), sides=14)
        ring(k["glaze"], (s * 0.028, 0, 0.027), 0.0205, 0.0045, rgb("#6d4a30"), 6, 18)
    coat = [(0.0, 0.040), (0.050, 0.040), (0.060, 0.044), (0.061, 0.060), (0.058, 0.085), (0.057, 0.105), (0.053, 0.130), (0.045, 0.152), (0.030, 0.168), (0.0, 0.172)]
    lathe(k["matte"], coat, lambda t, a: mix(rgb("#244b80"), blue, 0.3 + t), 32)
    ring(k["matte"], (0, 0, 0.044), 0.0595, 0.0042, rgb("#e8dcc0"), 6, 32)
    lathe(k["glaze"], crisp((0.0590, 0.079), (0.0615, 0.079), (0.0605, 0.093), (0.0575, 0.093)), boot, 32)
    for x, z, w, h in ((0, 0.0925, 0.022, 0.0035), (0, 0.0795, 0.022, 0.0035), (-0.0095, 0.086, 0.0035, 0.015), (0.0095, 0.086, 0.0035, 0.015)):
        slab(k["metal"], at(x, -0.0625, z), (w, 0.004, h), BRASS, 0.0008)
    head = Body((0, -0.004, 0.190), 0.040, 0.94)
    head.add_to(k["matte"], kit.with_blush(lambda u, t: skin, 0.55, rgb("#e8604a")), 18, 28)
    for s in (-1, 1):
        Body((s * 0.040, 0.002, 0.190), 0.0125, 1.25).add_to(k["matte"], lambda u, t: mix(skin, rgb("#d97f62"), 0.35), 10, 12)
    Body((0, -0.049, 0.184), 0.0135, 0.88).add_to(k["matte"], lambda u, t: mix(rgb("#e58468"), skin, 0.4 + 0.4 * u), 12, 16)
    # Eyes narrowed under heavy lids, brows pulled down in the middle.
    for s in (-1, 1):
        spot = head.front(s * 0.40, 0.17, 0.93)
        Body(spot, 0.0088).add_to(k["glaze"], lambda u, t: white, 10, 14)
        Body(spot + Vector((-s * 0.0010, -0.0062, -0.0014)), 0.0036).add_to(k["glaze"], lambda u, t: rgb("#1c1410"), 8, 10)
        lid = Part()
        Body(spot, 0.0098, 1.0).add_to(lid, lambda u, t: mix(skin, rgb("#c87a5c"), 0.35), 14, 18)
        keep = [i for i, f in enumerate(lid.faces) if min(lid.verts[v][2] - spot.z - s * 0.32 * (lid.verts[v][0] - spot.x) for v in f) > 0.0004]
        used = sorted({v for i in keep for v in lid.faces[i]})
        index = {v: n for n, v in enumerate(used)}
        k["matte"].add([lid.verts[v] for v in used], [tuple(index[v] for v in lid.faces[i]) for i in keep], [lid.colors[v] for v in used], [lid.uvs[i] for i in keep])
        for n in range(9):
            t = n / 8
            start = head.front(s * (0.12 + 0.56 * t), 0.33 + 0.13 * t, 1.03)
            leaf(k["matte"], frame(start, Vector((s * 0.95, -0.38, 0.10 + 0.12 * t)), up=(0, -1, 0.3)), 0.017, 0.0075, grey, white, outline="lance", droop=0.6, fold=-0.4, nu=5, half=1)
    # Beard: rows of locks, longest in the middle. A small frown sits in it.
    for row in range(5):
        for n in range(15 - row):
            yaw = (n / (14 - row) * 2 - 1) * (1.35 - 0.10 * row)
            pitch = -0.36 - 0.11 * row + 0.28 * abs(yaw) / 1.35
            start = head.front(yaw, pitch, 1.0 + 0.02 * (4 - row))
            size = (0.058 - 0.020 * abs(yaw) - 0.004 * row) * rng.uniform(0.9, 1.1)
            way = Vector((yaw * 0.18, -0.30 - 0.05 * (4 - row), -1))
            leaf(k["matte"], frame(start, way, up=(yaw * 0.7, -1, 0)), size, 0.0125, mix(grey, white, rng.random()), white,
                 outline="lance", droop=-0.35, fold=-0.45, twist=rng.uniform(-0.3, 0.3), nu=7, half=1)
    for s in (-1, 1):  # moustache turned down
        for n in range(4):
            start = Vector((s * 0.003, -0.0470 + 0.0010 * n, 0.1755 - 0.0018 * n))
            leaf(k["matte"], frame(start, (s, -0.10, -0.42 - 0.16 * n), up=(0, -1, 0.2)), 0.034 - 0.003 * n, 0.0105, grey, white, outline="lance", droop=0.8, fold=-0.4, nu=8, half=1)
    # Hat with a tired tip
    tip = [Vector((0.030 * max(0, t - 0.45) ** 1.5 * 3.0, 0.006 * t, 0.205 + 0.150 * t - 0.055 * max(0, t - 0.62) ** 1.4 * 2.2)) for t in (i / 16 for i in range(17))]
    tube(k["matte"], tip, 0.047, 0.0035, red, mix(red, rgb("#7d150f"), 0.25), sides=26, bulge=lambda t: 1 - 0.10 * math.sin(math.pi * t) + 0.025 * math.sin(t * 34))
    ring(k["matte"], (0, 0, 0.208), 0.0455, 0.0062, mix(red, rgb("#7d150f"), 0.45), 8, 30)
    # Folded arms
    sleeve, glove = mix(blue, rgb("#ffffff"), 0.10), rgb("#c98f3c")
    for s, z, y in ((-1, 0.119, -0.071), (1, 0.128, -0.063)):
        arm = [Vector((s * 0.046, -0.004, 0.146)), Vector((s * 0.068, -0.020, 0.128)), Vector((s * 0.058, -0.052, z - 0.002)), Vector((s * 0.012, y, z)), Vector((-s * 0.026, y + 0.004, z + 0.004))]
        smooth = [arm[0].lerp(arm[1], t) if i == 0 else arm[i].lerp(arm[i + 1], t) for i in range(4) for t in (0, 0.5)] + [arm[-1]]
        tube(k["matte"], smooth, 0.0165, 0.0135, sleeve, sleeve, sides=14)
        ring(k["matte"], smooth[-1], 0.0125, 0.0038, rgb("#e8dcc0"), 6, 16, Matrix.Rotation(math.pi / 2, 3, "Y"))
        Body(smooth[-1] + Vector((-s * 0.010, 0.003, 0.002)), 0.0140, 0.95).add_to(k["matte"], lambda u, t: glove, 10, 14)
    return k.done()


def lamp(mats):
    """Iron post lantern."""
    k = Kit("lamp", mats)
    black = rgb("#23282a")
    lathe(k["iron"], crisp((0.0, 0.0), (0.060, 0.0), (0.060, 0.012), (0.046, 0.018), (0.030, 0.034), (0.016, 0.044), (0.011, 0.060)), black, 28)
    tube(k["iron"], [Vector((0, 0, z)) for z in (0.05, 0.13, 0.20, 0.28)], 0.0092, 0.0082, black, black, sides=12)
    for z, r in ((0.075, 0.015), (0.170, 0.014), (0.262, 0.015)):
        Body((0, 0, z), r, 0.75).add_to(k["iron"], lambda u, t: black, 10, 16)
    lathe(k["iron"], crisp((0.0, 0.274), (0.034, 0.280), (0.055, 0.290), (0.055, 0.300), (0.0, 0.300)), black, 4, turn=Matrix.Rotation(math.pi / 4, 3, "Z"))
    low, high, a, b = 0.300, 0.425, 0.0355, 0.0455
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        tube(k["iron"], [Vector((sx * a, sy * a, low)), Vector((sx * b, sy * b, high))], 0.0042, 0.0042, black, black, sides=6)
    for turn in range(4):
        spin = Matrix.Rotation(turn * math.pi / 2, 3, "Z")
        pane = [spin @ Vector(p) for p in ((-a, -a, low), (a, -a, low), (b, -b, high), (-b, -b, high))]
        k["glass"].add(pane, [(0, 1, 2, 3)], [rgb("#fff3d8")] * 4, [[(0, 0), (1, 0), (1, 1), (0, 1)]])
        mid = [(pane[0] + pane[1]) / 2, (pane[2] + pane[3]) / 2]
        tube(k["iron"], mid, 0.0020, 0.0020, black, black, sides=5)
        side = [pane[0].lerp(pane[3], 0.68), pane[1].lerp(pane[2], 0.68)]
        tube(k["iron"], side, 0.0020, 0.0020, black, black, sides=5)
    square = Matrix.Rotation(math.pi / 4, 3, "Z")
    copper = rgb("#7f9f8c")
    lathe(k["iron"], crisp((0.0, high), (0.080, high), (0.082, high + 0.008), (0.050, high + 0.040), (0.024, high + 0.066), (0.022, high + 0.078), (0.028, high + 0.082), (0.0, high + 0.094)),
          lambda t, _a: mix(copper, black, 0.35 + 0.3 * t), 4, turn=square)
    Body((0, 0, high + 0.098), 0.0085).add_to(k["iron"], lambda u, t: black, 8, 12)
    ring(k["iron"], (0, 0, high + 0.112), 0.0125, 0.0024, black, 6, 20, Matrix.Rotation(math.pi / 2, 3, "X"))
    lathe(k["matte"], crisp((0.017, 0.300), (0.017, 0.338), (0.012, 0.342), (0.0, 0.340)), rgb("#f7ecd2"), 18)

    g = Kit("lamp_glow", mats, k.root, (0, 0, 0.342))
    flame = Body((0, 0, 0.026), 0.0125, 2.0, lambda up, t: 1 - 0.55 * max(0.0, up) ** 1.2)
    flame.add_to(g["glow"], lambda u, t: mix(rgb("#ff9d2e"), rgb("#fff1b8"), 0.55 - 0.45 * u), 16, 18)
    g.done()
    return k.done()


def stones(mats):
    k = Kit("stones", mats)
    for n, (x, y, r, tone) in enumerate(((-0.335, 0.030, 0.125, "#a9a595"), (-0.075, -0.045, 0.138, "#b7ada0"), (0.195, 0.035, 0.120, "#9a9d97"), (0.385, -0.040, 0.078, "#b3a892"))):
        rng = random.Random(n + 3)
        waves = [(rng.uniform(0.03, 0.08) / (i * 0.6 + 0.6), i + 2, rng.uniform(0, 6)) for i in range(4)]
        edge = lambda a, z, w=waves: 1 + sum(s * math.sin(f * a + p) for s, f, p in w)  # noqa: E731
        color = rgb(tone)
        moss = rng.uniform(0, 6)
        lathe(k["stone"], [(r * 0.97, 0.0), (r, 0.010), (r * 0.985, 0.021), (r * 0.94, 0.028), (r * 0.80, 0.0305), (r * 0.45, 0.031 + 0.001 * n), (0.0, 0.031)],
              lambda t, a, c=color, m=moss: mix(mix(rgb("#5d6b45"), c, min(1, t * 2.2)), rgb("#76904f"), 0.45 * max(0.0, math.sin(a * 2 + m)) * max(0.0, 1 - abs(t - 0.45) * 4)),
              44, center=(x, y, 0), wobble=edge, tile=3.5)
        for i in range(26):  # grass and moss creeping round the edge
            a = rng.uniform(0, 2 * math.pi)
            spot = Vector((x + math.cos(a) * r * edge(a, 0), y + math.sin(a) * r * edge(a, 0), 0.0))
            leaf(k["matte"], frame(spot, (math.cos(a) * 0.7 + rng.uniform(-0.5, 0.5), math.sin(a) * 0.7 + rng.uniform(-0.5, 0.5), 1.3)), rng.uniform(0.022, 0.048), 0.0052,
                 rgb("#4d7f36"), rgb("#8fbe55"), outline="lance", droop=0.9, nu=4, half=1)
    return k.done()


def bath(mats):
    """Bird bath with one customer."""
    k = Kit("bath", mats)
    pale, dark = rgb("#c9c2b2"), rgb("#8f8b7e")
    aged = lambda t, a: mix(dark, pale, 0.35 + 0.65 * t + 0.12 * math.sin(a * 5 + t * 20))  # noqa: E731
    lathe(k["stone"], [(0.0, 0.0), (0.128, 0.0), (0.128, 0.0), (0.128, 0.028), (0.128, 0.028), (0.112, 0.036), (0.112, 0.036), (0.108, 0.052), (0.088, 0.062), (0.058, 0.082),
                       (0.046, 0.115), (0.043, 0.180), (0.046, 0.260), (0.054, 0.330), (0.052, 0.375), (0.052, 0.375), (0.066, 0.385), (0.066, 0.400), (0.052, 0.410), (0.052, 0.410), (0.056, 0.430), (0.100, 0.462)],
          aged, 40, wobble=lambda a, z: 1 - (0.045 * (0.5 + 0.5 * math.cos(a * 12)) if 0.10 < z < 0.36 else 0))
    lathe(k["stone"], [(0.075, 0.448), (0.140, 0.470), (0.196, 0.505), (0.222, 0.545), (0.222, 0.545), (0.232, 0.552), (0.234, 0.566), (0.226, 0.576), (0.214, 0.576), (0.214, 0.576),
                       (0.200, 0.560), (0.165, 0.535), (0.100, 0.518), (0.0, 0.512)], aged, 48, wobble=lambda a, z: 1 + 0.012 * math.cos(a * 16))
    ripples = lambda t, a: mix(rgb("#5fb0cb"), rgb("#8fcfe0"), 0.5 + 0.4 * math.sin(t * 26))  # noqa: E731
    lathe(k["water"], [(0.205, 0.560)] + [(0.205 * (1 - i / 14), 0.560 + 0.0011 * math.sin(i * 1.9)) for i in range(1, 15)], ripples, 40)
    # A robin on the rim, looking at the water it is about to splash everywhere.
    brown, orange, cream = rgb("#7a5a3c"), rgb("#e8692c"), rgb("#f3ead8")
    facing = math.radians(38)
    turn = Matrix.Rotation(facing, 3, "Z")
    spot = Vector((0.120, -0.182, 0.576))
    here = lambda x, y, z: spot + turn @ Vector((x, y, z))  # noqa: E731

    def feathers(up, theta):
        ahead = max(0.0, math.cos(theta + math.pi - facing))
        return mix(mix(brown, orange, 1.6 * ahead - 0.25), cream, max(0.0, -up - 0.35) * 1.8)

    Body(here(0.004, 0, 0.040), 0.026, 1.0, lambda up, t: 1 + 0.18 * math.cos(t - facing) * (1 - up * up), tilt=Matrix.Rotation(0.35, 3, turn @ Vector((0, 1, 0)))).add_to(k["matte"], feathers, 16, 22)
    Body(here(-0.017, 0, 0.069), 0.0185, 0.98).add_to(k["matte"], feathers, 14, 20)
    tube(k["glaze"], [here(-0.033, 0, 0.070), here(-0.040, 0, 0.0685), here(-0.047, 0, 0.0665)], 0.0040, 0.0006, rgb("#3a2c20"), rgb("#6b5138"), sides=8)
    for s in (-1, 1):
        Body(here(-0.0265, s * 0.0118, 0.0745), 0.0034).add_to(k["glaze"], lambda u, t: rgb("#120d0a"), 8, 10)
        Body(here(-0.0285, s * 0.0136, 0.0762), 0.0010).add_to(k["glaze"], lambda u, t: rgb("#ffffff"), 5, 6)
        for n in range(4):
            leaf(k["matte"], frame(here(-0.004 + 0.004 * n, s * (0.0235 - 0.001 * n), 0.052 - 0.006 * n), turn @ Vector((1, s * 0.05, -0.32)), up=turn @ Vector((0, s, 0.3))), 0.044 - 0.004 * n, 0.015,
                 mix(brown, rgb("#4b3422"), 0.25 * n), rgb("#94724f"), outline="lance", droop=0.35, fold=-0.3, nu=6, half=1)
        leg = here(0.002, s * 0.009, 0.0)
        tube(k["glaze"], [here(0.004, s * 0.008, 0.020), leg], 0.0014, 0.0012, rgb("#6b4630"), rgb("#6b4630"), sides=5)
        for toe in (-0.6, 0.0, 0.6):
            tube(k["glaze"], [leg + Vector((0, 0, 0.0012)), leg + turn @ Vector((-0.010 * math.cos(toe), 0.010 * math.sin(toe), 0.001))], 0.0012, 0.0007, rgb("#6b4630"), rgb("#6b4630"), sides=4)
    for n in range(3):
        leaf(k["matte"], frame(here(0.024, (n - 1) * 0.004, 0.036), turn @ Vector((1, (n - 1) * 0.16, 0.20))), 0.040, 0.011, brown, rgb("#4b3422"), outline="strap", droop=0.1, fold=0.1, nu=5, half=1)
    return k.done()


def hose(mats):
    """Only drawn for the menu. The app draws the real one along its path."""
    k = Kit("hose", mats)
    rubber = rgb("#2f3432")
    loop = []
    for i in range(241):
        t = i / 240
        a = t * 5.2 * 2 * math.pi
        r = 0.150 - 0.012 * math.sin(t * 8)
        loop.append(Vector((math.cos(a) * r, math.sin(a) * r * 0.96, 0.012 + 0.020 * t * 5.2 * 0.9 + 0.003 * math.sin(a * 2))))
    end = loop[-1]
    way = (loop[-1] - loop[-2]).normalized()
    loop += [end + way * 0.03 * i + Vector((0, 0, -0.0105 * i * i * 0.35)) for i in range(1, 6)]
    tube(k["straw"], loop, 0.0115, 0.0115, rubber, rubber, sides=12)
    rng = random.Random(4)
    for _ in range(170):
        p = loop[rng.randrange(20, len(loop) - 6)]
        out = Vector((p.x, p.y, rng.uniform(-0.02, 0.10))).normalized()
        Body(p + out * 0.0118, rng.uniform(0.0022, 0.0042), 1.1).add_to(k["glaze"], lambda u, t: rgb("#7cc4f2"), 6, 8)
    tip, along = loop[-1], (loop[-1] - loop[-2]).normalized()
    lathe(k["glaze"], crisp((0.0135, -0.012), (0.0155, -0.010), (0.0155, 0.008), (0.0130, 0.010), (0.0130, 0.024), (0.0095, 0.024), (0.0085, 0.016), (0.0, 0.016)),
          BRASS, 24, center=tip, turn=along.to_track_quat("Z", "Y").to_matrix())
    return k.done()


PROPS = [rotor, spray, olla, mulch, drain, shade, cover, windbreak, barrel, gnome, lamp, stones, bath]


def shoot_one(root, path, size, cpu):
    """Fits one prop in a square, seen a little from above like the plants."""
    low, high = studio.bounds(root)
    mid = [(a + b) / 2 for a, b in zip(low, high)]
    wide, deep, tall = (b - a for a, b in zip(low, high))
    reach = max(wide * 1.02, tall * 0.96 + deep * 0.36) * 0.5
    away = reach * 5.7
    flat = (high[2] - low[2]) < 0.3 * (high[0] - low[0])
    rise = away * (0.80 if flat else 0.36)
    scene = bpy.context.scene
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.lens = 92
    camera.location = (mid[0] + away * 0.28, mid[1] - away, mid[2] + rise)
    scene.collection.objects.link(camera)
    studio.aim(camera, mid)
    scene.camera = camera
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.image_settings.file_format = "WEBP" if path.suffix == ".webp" else "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    names = [a for a in args if not a.startswith("--")]
    cpu, thumbs = "--cpu" in args, "--thumbs" in args
    kit.clear_scene()
    mats = materials()
    roots = [p(mats) for p in PROPS]
    bpy.context.view_layer.update()
    if not names:
        kit.export_glb(roots, studio.MODELS / "props.glb")
        print(f"BUILT props {(studio.MODELS / 'props.glb').stat().st_size / 1e6:.2f} MB")
    for r in roots:
        low, high = studio.bounds(r)
        print("PROP", r.name, "triangles", kit.triangle_count(r), "size", [round(b - a, 3) for a, b in zip(low, high)], "foot", round(low[2], 3))
    if "--no-render" in args:
        return
    roots.append(hose(mats))
    bpy.context.view_layer.update()
    studio.light_scene(cpu)
    scene = bpy.context.scene
    scene.render.film_transparent = True
    if thumbs:
        scene.cycles.samples = 64
    for r in roots:
        if names and r.name not in names:
            continue
        for other in roots:
            for o in [other, *other.children_recursive]:
                o.hide_render = other is not r
        path = studio.THUMBS / f"{r.name}.webp" if thumbs else studio.PREVIEWS / f"prop_{r.name}.png"
        shoot_one(r, path, 176 if thumbs else 420, cpu)
        print("DREW", path.name, flush=True)


if __name__ == "__main__":
    main()
