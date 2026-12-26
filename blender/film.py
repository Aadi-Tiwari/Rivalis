"""Shoots the site's films straight from the models. Every frame is a render, so the plants, the ice and the light are all ours.

.venv/Scripts/python film.py -- FILM OUT_DIR [--frames=0-359] [--size=2560x1408] [--samples=48] [--ages=DIR] [--engine=cycles] [--step=3] [--minutes=12] [--window=0.2,0.3,0.4,1]
Films: season, or a name from weather.py. Frames that exist already are skipped, so a stopped run can go on where it was.
A window renders only that part of the picture (left, top, right, bottom), to change one plant in a finished film.
Make the ages first: python actors.py -- DIR eggplant carrot lettuce tomato pepper watermelon
"""
import math
import pathlib
import random
import sys
import time

import bpy
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import filmset as fs  # noqa: E402
import plantkit as kit  # noqa: E402
from actors import REST, Actor, ease, lids  # noqa: E402
from filmtrees import Trees  # noqa: E402

TAU = 2 * math.pi
X0, X1, Y0, Y1 = fs.BED
SOIL = fs.SOIL
CAST = [
    ("eggplant", -1.42, 0.12, 1.1), ("carrot", -0.86, -0.36, 1.7), ("lettuce", -0.24, -0.28, 1.3),
    ("tomato", 0.42, 0.24, 0.8), ("pepper", 0.92, -0.02, 1.2), ("watermelon", 1.5, -0.16, 1.0),
]
CLEAR = {**fs.LOOKS["clear"], "sun": (40, -38, 6.0, "#ffe6bd"), "sky": ("#1c6fdc", "#6fb8fa", 1.15)}
PARCHED = {**fs.LOOKS["drought"], "sun": (58, -20, 5.6, "#fff3d6"), "sky": ("#b4c6cc", "#eadfc4", 1.1)}
STALKED = ("eggplant", "tomato", "pepper")


def srgb(code):
    return np.array(kit.rgb(code)[:3])


def lerp(a, b, t):
    return a + (b - a) * t


def track(keys, t, period=None):
    """Smooth moves between (time, value) marks. With a period the last mark flows into the first."""
    if period:
        keys = [(keys[-1][0] - period, keys[-1][1]), *keys, (keys[0][0] + period, keys[0][1])]
    if t <= keys[0][0]:
        return np.asarray(keys[0][1], float)
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            return lerp(np.asarray(a, float), np.asarray(b, float), float(ease((t - t0) / max(1e-6, t1 - t0))))
    return np.asarray(keys[-1][1], float)


def glance(marks, t, period=None, quick=0.16):
    """Eyes rest, then jump. `marks` are (time, where)."""
    keys = []
    for i, (at, where) in enumerate(marks):
        before = marks[i - 1][1] if i or period else where
        keys += [(at, before), (at + quick, where)]
    return track(keys, t, period)


def blink(times, t, period=None, long=0.26):
    """1 when shut."""
    shut = 0.0
    for at in times:
        for shift in ((-period, 0, period) if period else (0,)):
            x = (t - at - shift) / long
            if 0 < x < 1:
                shut = max(shut, float(ease(x / 0.35) if x < 0.35 else ease((1 - x) / 0.55) if x > 0.45 else 1))
    return shut


def set_node(mat, name, value):
    fs.principled(mat).inputs[name].default_value = value


def drawn(verts, faces, colors, name, mat, smooth=True):
    """A mesh from arrays, with vertex colours."""
    mesh = bpy.data.meshes.new(name)
    verts, faces = np.asarray(verts, np.float32), np.asarray(faces, np.int32)
    size = faces.shape[1]
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set("co", verts.ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(len(faces), dtype=np.int32) * size)
    mesh.update(calc_edges=True)
    if colors is not None:
        layer = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        colors = np.asarray(colors, np.float32)
        if colors.shape[1] == 3:
            colors = np.hstack([colors, np.ones((len(colors), 1), np.float32)])
        layer.data.foreach_set("color", colors.ravel())
    mesh.materials.append(mat)
    if smooth:
        mesh.shade_smooth()
    return fs.link(bpy.data.objects.new(name, mesh))


# --- the set ----------------------------------------------------------------

class Ground:
    """The soil in the bed. It can be moist, bone dry and cracked, or anything between, and water spreads from chosen spots."""
    NX, NY = 1100, 340

    def __init__(self):
        kit.TEXTURE_SIZE = 1024
        grid, fine, tiny = self.noise(7, 5, 6), self.noise(40, 9, 3), self.noise(120, 15, 2)
        cracks = kit._cell_edges(9, 3, 1024)
        kit.TEXTURE_SIZE = 512
        self.xs, self.ys = np.linspace(X0, X1, self.NX), np.linspace(Y0, Y1, self.NY)
        def pick(t, k):
            n = t.shape[0]
            return t[np.ix_(((self.ys - Y0) * k * n / 4).astype(int) % n, ((self.xs - X0) * k * n / 4).astype(int) % n)]
        self.x, self.y = np.meshgrid(self.xs, self.ys)
        clod = pick(fine, 2)
        rough = pick(grid, 1) * 0.05 + clod * 0.016 + pick(tiny, 2.6) * 0.007
        crack = pick(cracks, 1.7)
        self.moist = rough
        self.parched = rough * 0.35 + 0.020 - crack * 0.03  # it shrinks into flat plates
        for h in (self.moist, self.parched):
            h[:3] = h[-3:] = 0
        dark, pale = srgb("#4d3a20"), srgb("#b2976a")
        self.dark = dark * (0.60 + 0.9 * (0.75 * clod + 0.25 * pick(tiny, 2.6))[..., None])
        self.pale = pale * (0.72 + 0.30 * pick(grid, 1) + 0.12 * pick(tiny, 2.6))[..., None] * (1 - 0.75 * crack[..., None])
        self.edge = pick(grid, 2)
        index = np.arange(self.NX * self.NY).reshape(self.NY, self.NX)
        faces = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], -1).reshape(-1, 4)
        self.mat = kit.material("soil", None, 0.95)
        verts = np.stack([self.x, self.y, SOIL + self.moist], -1).reshape(-1, 3)
        self.obj = drawn(verts, faces, self.dark.reshape(-1, 3), "soil", self.mat)
        self.height = self.moist
        self.crumb = fs.plain("crumb", "#413018", 0.95)
        rng = np.random.default_rng(4)
        self.clods = []
        for k in range(3):  # three shapes of clod, none of them round
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1)
            seed = bpy.context.object
            p = np.empty(len(seed.data.vertices) * 3, np.float32)
            seed.data.vertices.foreach_get("co", p)
            p = p.reshape(-1, 3)
            for scale, amount in ((1.3, 0.30), (2.9, 0.16), (6.1, 0.07)):
                way = rng.normal(size=(3, 3)) * scale
                p = p * (1 + amount * np.sin(p @ way + rng.random(3) * 6).mean(1, keepdims=True) * 1.7)
            seed.data.vertices.foreach_set("co", (p * (1, 0.85, 0.7)).astype(np.float32).ravel())
            seed.data.shade_smooth()
            seed.data.materials.append(self.crumb)
            spots = []
            for _ in range(1300):
                x, y = rng.uniform(X0 + 0.02, X1 - 0.02), rng.uniform(Y0 + 0.02, Y1 - 0.02)
                size = 0.0025 + 0.0165 * rng.random() ** 5
                spots.append(((x, y, SOIL + size * 0.1), rng.normal(size=3), rng.random() * 6, size))
            fs.scatter(seed, spots)
            carrier = seed.parent.data
            at = np.empty(len(carrier.vertices) * 3, np.float32)
            carrier.vertices.foreach_get("co", at)
            self.clods.append((carrier, at.reshape(-1, 3), np.array([s[0][:2] for s in spots])))
        self.state = None

    @staticmethod
    def noise(cells, seed, octaves):
        n = 1024
        return sum(kit._noise(cells * 2 ** o, seed + o, n) / 2 ** o for o in range(octaves)) / sum(1 / 2 ** o for o in range(octaves))

    def at(self, x, y):
        i = np.clip(((np.asarray(x) - X0) / (X1 - X0) * (self.NX - 1)).round().astype(int), 0, self.NX - 1)
        j = np.clip(((np.asarray(y) - Y0) / (Y1 - Y0) * (self.NY - 1)).round().astype(int), 0, self.NY - 1)
        return self.height[j, i]

    def weather(self, dry, wet=0.0, pours=(), frost=0.0):
        """`pours` are (x, y, reach): dark patches that grow round a plant that has just been watered."""
        state = (round(float(dry), 4), wet, tuple(pours), frost)
        if state == self.state:
            return
        self.state = state
        damp = np.zeros_like(self.x)
        for px, py, reach in pours:
            r = np.hypot(self.x - px, (self.y - py) * 1.15) + 0.16 * (self.edge - 0.5)
            damp = np.maximum(damp, ease((reach - r) / 0.10))
        d = (dry * (1 - damp))[..., None]
        self.height = lerp(self.moist, self.parched, d[..., 0])
        color = lerp(self.dark, self.pale, d) * (1 - 0.45 * np.maximum(wet, damp * min(1, 2 * dry + 0.2))[..., None] if pours or wet else 1)
        if frost:
            color = lerp(color, np.array([0.80, 0.88, 0.95]), (frost * np.clip(0.25 + 0.9 * self.edge, 0, 1))[..., None])
        mesh = self.obj.data
        mesh.vertices.foreach_set("co", np.stack([self.x, self.y, SOIL + self.height], -1).astype(np.float32).ravel())
        mesh.color_attributes["Color"].data.foreach_set("color", np.concatenate([color, np.ones_like(d)], -1).astype(np.float32).ravel())
        mesh.update()
        for carrier, rest, spots in self.clods:
            q = rest.copy()
            q[:, 2] += np.repeat(self.at(spots[:, 0], spots[:, 1]), 3)
            carrier.vertices.foreach_set("co", q.ravel())
            carrier.update()
        tone = lerp(srgb("#413018") * (1 - 0.3 * wet), srgb("#a38a5e"), float(d.mean()))
        set_node(self.crumb, "Base Color", (*lerp(tone, np.array([0.8, 0.88, 0.95]), 0.7 * frost), 1))


class Lawn:
    """Grass in twelve bands from left to right, so a gust can run through it."""
    BANDS = 12

    def __init__(self, rng, tall=1.0):
        self.mat = kit.material("grass", None, 0.6)
        fs.principled(self.mat).inputs["Subsurface Weight"].default_value = 0.15
        fs.principled(self.mat).inputs["Subsurface Radius"].default_value = (0.006, 0.012, 0.003)
        self.base = fs.plain("lawn", "#4d7a2b", 0.95)
        bpy.ops.mesh.primitive_plane_add(size=60)
        bpy.context.object.data.materials.append(self.base)
        self.tufts, spots = [], [[] for _ in range(self.BANDS)]
        for band in range(self.BANDS):
            verts, faces, tone, lift = [], [], [], []
            for _ in range(46):
                a, r, lean = rng.random() * TAU, rng.random() * 0.09, rng.uniform(0.01, 0.055)
                h, w = rng.uniform(0.05, 0.125) * tall, rng.uniform(0.0022, 0.0042)
                px, py, dx, dy = r * math.cos(a), r * math.sin(a), math.cos(a * 3), math.sin(a * 3)
                c, k = rng.randrange(3), len(verts)
                for t in (0, 0.45, 0.8, 1.0):
                    wide = w * (1 - 0.35 * t) if t < 1 else 0.0004
                    bend = lean * t * t
                    verts += [(px + dx * bend - wide * dy, py + dy * bend + wide * dx, h * t * (1 - 0.15 * t)), (px + dx * bend + wide * dy, py + dy * bend - wide * dx, h * t * (1 - 0.15 * t))]
                    tone += [(c, t)] * 2
                    lift += [t] * 2
                faces += [(k + 2 * i, k + 2 * i + 1, k + 2 * i + 3, k + 2 * i + 2) for i in range(3)]
            verts = np.array(verts, np.float32)
            obj = drawn(verts, faces, np.ones((len(verts), 4)), f"tuft{band}", self.mat)
            self.tufts.append((obj, verts, np.array(tone), np.array(lift)[:, None]))
        n = 0
        while n < 21000:
            x, y = rng.uniform(-5.6, 5.6), rng.uniform(-3.0, 3.55)
            if not (X0 - 0.05 < x < X1 + 0.05 and Y0 - 0.05 < y < Y1 + 0.05):
                band = int((x + 5.6) / 1.4 + rng.uniform(-0.6, 0.6)) % self.BANDS
                spots[band].append(((x, y, 0), (rng.gauss(0, 0.08), rng.gauss(0, 0.08), 1), rng.uniform(-0.9, 0.9), rng.uniform(0.65, 1.3)))
                n += 1
        for (obj, *_), where in zip(self.tufts, spots):
            fs.scatter(obj, where)
        self.dry = None

    def weather(self, dry, frost=0.0):
        if (dry, frost) == self.dry:
            return
        self.dry = (dry, frost)
        k = min(1.0, dry * 1.15)
        fresh = np.stack([lerp(srgb(a), srgb(b), k) for a, b in (("#4a8a22", "#c9ad55"), ("#6bab30", "#e2cb7c"), ("#88bf3e", "#b79a4a"))])
        foot, tip = lerp(srgb("#24401a"), srgb("#8a733c"), k), lerp(srgb("#d6e68a"), srgb("#f0e0a8"), k)
        for obj, _, tone, _ in self.tufts:
            t = tone[:, 1:2]
            c = lerp(foot, fresh[tone[:, 0].astype(int)], ease(t * 1.5))
            c = lerp(c, tip, 0.22 * t ** 3)
            if frost:
                c = lerp(c, np.array([0.85, 0.92, 0.98]), frost * (0.15 + 0.75 * t ** 1.5))
            obj.data.color_attributes["Color"].data.foreach_set("color", np.hstack([c, np.ones_like(t)]).astype(np.float32).ravel())
            obj.data.update()
        set_node(self.base, "Base Color", (*lerp(srgb("#3d6322"), srgb("#a78d50"), k), 1))

    def sway(self, bend):
        """`bend(band)` is how far the tips lean, in metres, sideways and away."""
        for band, (obj, verts, _, lift) in enumerate(self.tufts):
            x, y = bend(band)
            p = verts + np.array([[x, y, 0]], np.float32) * lift ** 1.8
            p[:, 2:3] -= 3.0 * (x * x + y * y) * lift ** 2
            obj.data.vertices.foreach_set("co", p.astype(np.float32).ravel())
            obj.data.update()


def wavy(down, across, seed, shape):
    """Smooth noise that repeats at its edges, with its own number of cells each way."""
    grid = np.random.default_rng(seed).random((down, across))
    def part(cells, n):
        t = np.arange(n) * cells / n
        i = t.astype(int)
        f = t - i
        return i, (i + 1) % cells, f * f * (3 - 2 * f)
    i, i2, fi = part(down, shape[0])
    j, j2, fj = part(across, shape[1])
    fi = fi[:, None]
    return (grid[i][:, j] * (1 - fj) + grid[i][:, j2] * fj) * (1 - fi) + (grid[i2][:, j] * (1 - fj) + grid[i2][:, j2] * fj) * fi


def timber(seed, knots=5):
    """Sawn pine at about half a millimetre per pixel: year rings that bend round knots, pores and saw marks. Runs top to bottom."""
    shape = (4096, 640)
    rng = np.random.default_rng(seed)
    v, u = np.mgrid[0:shape[0], 0:shape[1]] / np.array(shape).reshape(2, 1, 1)
    rings = u * 5.5 + 0.9 * wavy(3, 2, seed, shape) + 0.35 * wavy(9, 3, seed + 1, shape) + 0.05 * wavy(40, 9, seed + 2, shape)
    dark = np.zeros(shape)
    for _ in range(knots):
        kv, ku, size = rng.random(), rng.uniform(0.15, 0.85), rng.uniform(0.028, 0.055)
        dv = ((v - kv + 0.5) % 1 - 0.5) * 7.3  # the picture is 1.9 m long and 0.26 m wide
        r = np.hypot(dv, u - ku)
        rings = rings + 0.9 * np.exp(-((dv / 0.42) ** 2)) * np.exp(-np.abs(u - ku) / 0.10) * np.sign(u - ku)
        core = np.exp(-((r / size) ** 4))
        dark = np.maximum(dark, core * (0.72 + 0.28 * np.sin(r / size * 22)))
    phase = rings % 1
    late = phase ** 3.2 * (1 - np.clip((phase - 0.93) / 0.07, 0, 1))  # each ring darkens slowly and stops sharply
    fibre = 0.6 * wavy(26, 320, seed + 4, shape) + 0.4 * wavy(90, 640, seed + 5, shape)
    pore = np.clip((wavy(150, 420, seed + 6, shape) - 0.80) * 6, 0, 1)
    tone = 0.93 - 0.22 * late + 0.13 * (fibre - 0.5) + 0.10 * (wavy(5, 3, seed + 7, shape) - 0.5) - 0.12 * pore
    color = np.stack([tone, tone * (0.985 - 0.07 * late), tone * (0.95 - 0.13 * late)], -1)
    color = color * (1 - dark[..., None] * np.array([0.50, 0.62, 0.70]))
    height = 0.5 * fibre - 0.8 * late - 1.2 * pore + 0.8 * dark
    dv, du = np.gradient(height * 1.1)
    normal = np.stack([-du, -dv, np.ones_like(du)], -1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    return color, normal * 0.5 + 0.5


def planks(name, seed, rough):
    mat = kit.material(name, "wood", rough)
    color, normal = timber(seed)
    for node in [n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE"]:
        is_data = node.image.colorspace_settings.name != "sRGB"
        node.image = kit._image(f"{name}_{'normal' if is_data else 'color'}", normal if is_data else color, is_data)
    return mat


def boards(rng):
    """The bed and the fence. Every board gets its own grain, a small difference in height and a pair of screws."""
    wood = planks("planks", 21, 0.62)
    steel = fs.plain("steel", "#8d8f90", 0.35, Metallic=1.0)
    for row in range(2):
        z = 0.085 + row * 0.165
        fs.box(f"front{row}", (0, Y0 - 0.02, z), (X1 - X0 + 0.08, 0.04, 0.16), wood, tint="#b98a58" if row else "#a97c4d")
        fs.box(f"back{row}", (0, Y1 + 0.02, z), (X1 - X0 + 0.08, 0.04, 0.16), wood, tint="#a97c4d")
        for x in (X0, X1):
            fs.box(f"side{row}{x}", (x, 0, z), (0.04, Y1 - Y0, 0.16), wood, tint="#a97c4d")
    for x in (X0 - 0.01, X1 + 0.01):
        fs.box(f"post{x}", (x, Y0 - 0.02, 0.19), (0.09, 0.09, 0.38), wood, tint="#9b7044", along="z")
    fence = planks("fence", 57, 0.80)
    for i in range(50):
        x = -7.1 + i * 0.285
        tall = 1.36 + 0.03 * math.sin(i * 9)
        fs.box(f"picket{i}", (x, 3.6 + 0.004 * math.sin(i * 5), 0.68), (0.277, 0.03, tall), fence, tint=("#b9a184", "#a99174", "#c2ab8e", "#b39b7c")[(i * 7 + i // 3) % 4], along="z")
        for z in (0.35, 1.08):
            for side in (-0.05, 0.05):
                bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.0065, depth=0.008, location=(x + side, 3.583, z), rotation=(math.pi / 2, 0, 0))
                bpy.context.object.data.materials.append(steel)
    # Rime on the top hand's breadth of the fence, for the cold film.
    nodes, links = fence.node_tree.nodes, fence.node_tree.links
    where, split, rise, noise, much, rime = (nodes.new(f"ShaderNode{n}") for n in ("NewGeometry", "SeparateXYZ", "MapRange", "TexNoise", "Math", "Mix"))
    rime.data_type, rime.name, much.name, much.operation = "RGBA", "rime", "rime amount", "MULTIPLY"
    links.new(where.outputs["Position"], split.inputs[0])
    links.new(split.outputs["Z"], rise.inputs["Value"])
    noise.inputs["Scale"].default_value = 26
    rough = nodes.new("ShaderNodeMath")
    rough.operation, rough.inputs[1].default_value = "MULTIPLY_ADD", 0.16
    links.new(noise.outputs[0], rough.inputs[0])
    links.new(split.outputs["Z"], rough.inputs[2])
    links.new(rough.outputs[0], rise.inputs["Value"])
    rise.inputs["From Min"].default_value, rise.inputs["From Max"].default_value = 1.22, 1.42
    links.new(rise.outputs["Result"], much.inputs[0])
    much.inputs[1].default_value = 0.0
    base = fs.principled(fence).inputs["Base Color"]
    links.new(base.links[0].from_socket, rime.inputs[6])
    rime.inputs[7].default_value = kit.rgb("#f2f7fc")
    links.new(much.outputs[0], rime.inputs[0])
    links.new(rime.outputs[2], base)
    return [wood, fence]


class Sky:
    """Sky colour, clouds that drift, and the sun. Colours can change from frame to frame."""

    def __init__(self, look):
        fs.sky({**look, "stars": False, "haze": None})
        nodes = bpy.context.scene.world.node_tree.nodes
        mixes = [n for n in nodes if n.type == "MIX"]
        self.blue = mixes[0]
        self.cloud = mixes[1] if len(mixes) > 1 else None
        self.cover = [n for n in nodes if n.type == "MAP_RANGE"][1] if self.cloud else None
        self.drift = next((n for n in nodes if n.type == "MAPPING"), None)
        self.back = next(n for n in nodes if n.type == "BACKGROUND")
        self.sun, self.fill = bpy.data.objects["sun"], bpy.data.objects["fill"]

    def weather(self, look, along=(0.0, 0.0, 0.0)):
        up, heading, strength, color = look["sun"]
        self.sun.rotation_euler = (math.radians(90 - up), 0, math.radians(heading))
        self.sun.data.energy, self.sun.data.color = strength, srgb(color)
        zenith, horizon, power = look["sky"]
        self.blue.inputs[6].default_value, self.blue.inputs[7].default_value = (*srgb(horizon), 1), (*srgb(zenith), 1)
        self.back.inputs["Strength"].default_value = power
        if self.cloud:
            c = look.get("clouds", 0)
            self.cover.inputs["From Min"].default_value, self.cover.inputs["From Max"].default_value = 0.66 - c * 0.3, 0.80 - c * 0.1
            self.cloud.inputs[7].default_value = (*lerp(srgb(horizon), np.ones(3), 0.75 if power > 0.8 else 0.12), 1)
            self.drift.inputs["Location"].default_value = along


def renderer(size, samples, exposure, engine, shutter, grade="AgX - Punchy"):
    scene = bpy.context.scene
    scene.view_settings.view_transform, scene.view_settings.look = "AgX", grade
    scene.view_settings.exposure = exposure
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format, scene.render.image_settings.compression = "PNG", 15
    scene.render.fps = 24
    scene.render.use_persistent_data = True
    if engine == "eevee":
        scene.render.engine = "BLENDER_EEVEE"
        scene.eevee.taa_render_samples = samples
        scene.eevee.use_raytracing = True
        return
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    if engine == "cpu":
        scene.cycles.device = "CPU"
        scene.render.threads_mode, scene.render.threads = "FIXED", 10
    else:
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "OPTIX"
        scene.cycles.device = "GPU"
    c = scene.cycles
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = samples, True, True, 0.02
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_use_gpu = engine != "cpu"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 6, 3, 3, 6, 8
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 6
    # The camera never moves. One noise pattern for the whole film keeps the still parts of the picture still.
    c.seed, c.use_animated_seed = 3, False
    scene.render.use_motion_blur = shutter > 0
    scene.render.motion_blur_shutter = shutter


def look_through(lens=44, lift=0.0, fstop=2.2):
    fs.camera((0.04, -5.0, 1.06 + lift), (0.04, 0, 0.80 + lift), lens, 4.95, fstop)
    return bpy.context.scene.camera


# --- acting -----------------------------------------------------------------

HAPPY, WORRIED = 0.0, 1.0
OPEN = -52.0


def habits(crop):
    """Small differences that stay the same through a film."""
    r = random.Random("habit" + crop)
    return dict(at=r.random() * TAU, slow=r.random(), rng=r)


def drying(t):
    return {**{k: fs.between(CLEAR[k], PARCHED[k], t) for k in ("sun", "sky", "clouds")}}


class Season:
    """Six seedlings grow up, dry out and recover. Scrolling is the play head, so it runs once and does not loop."""
    frames, fps, samples, shutter = 363, 24, 48, 0.0
    exposure, fstop = 1.1, 1.6
    THIRST = dict(eggplant=0.88, carrot=0.40, lettuce=0.88, tomato=1.0, pepper=0.95, watermelon=0.60)

    LANDING = 2.5  # seconds in which everything comes to rest in the first frame of the clear loop, which fades in on top

    def __init__(self):
        self.look = CLEAR

    def build(self, stage):
        import weather
        self.next = weather.Clear()

    def land(self, pose, goal, a_end, w):
        """Ease a pose into `goal`. The bob is an angle, so it goes to the nearest turn. Lids are open at both ends."""
        out = dict(pose)
        for key, v in goal.items():
            here = pose.get(key, REST[key])
            if key == "lid":
                continue
            if key == "bob_at":
                v += TAU * round((a_end - v) / TAU)
            out[key] = tuple(lerp(a, b, w) for a, b in zip(here, v)) if isinstance(v, tuple) else lerp(here, v, w)
        return out

    def shoot(self, f, stage):
        s = f / (self.frames - 1)
        seconds = f / self.fps
        dry = float(ease((s - 0.37) / 0.27) * (1 - ease((s - 0.70) / 0.17)))
        soil = float(ease((s - 0.35) / 0.24))
        look = drying(dry)
        up, heading, power, color = look["sun"]
        stage.sky.weather({**look, "sun": (up, heading + 8 * math.sin(s * TAU) , power, color)}, along=(seconds * 0.012, 0, seconds * 0.004))
        stage.lawn.weather(round(dry, 3))
        stage.trees.weather(dry)
        pours = [(x, y, 1.35 * float(ease((s - 0.672 - 0.012 * k) / 0.20) ** 0.8)) for k, (_, x, y, _) in enumerate(CAST)] if s > 0.672 else []
        if s > 0.90:
            soil, pours = 0.0, []
        wet = 0.45 * float(ease((s - 0.80) / 0.08) * (1 - ease((s - 0.93) / 0.07)))
        stage.ground.weather(soil, 0.0 if pours else wet, pours)
        breeze, last = seconds * TAU / 3.4, (self.frames - 1) / self.fps * TAU / 3.4
        w = 1.0 if f == self.frames - 1 else float(ease((seconds - (self.frames - 1) / self.fps) / self.LANDING + 1))
        whole = lambda n: breeze * n + w * (TAU * math.floor(last * n / TAU) - last * n)
        gust, cross = whole(1.0), whole(0.7)
        stage.lawn.sway(lambda b: (0.010 * math.sin(gust - b * 0.7), 0.004 * math.sin(cross + b)))
        stage.trees.sway(0.010, gust, 0.03, across=whole(1.3))
        for k, actor in enumerate(stage.cast):
            h = stage.habits[actor.crop]
            late = 0.012 * k
            age = 0.075 + 0.925 * self.climb((s - 0.02 - late * 0.5) / 0.33)
            thirst = float(ease((s - 0.385 - late * 0.6) / 0.24)) * (1 - float(ease((s - 0.70 - late * 0.5) / 0.19)))
            thirst *= self.THIRST[actor.crop]
            lively = 1 - 0.75 * thirst
            a = breeze * (0.8 + 0.4 * h["slow"]) + h["at"]
            shut = blink([1.1 + k * 0.37, 3.3 + k * 0.29, 5.5 + k * 0.33, 7.9 + k * 0.41, 10.6 + k * 0.23, 12.6 + k * 0.24], seconds)
            tired = float(ease((thirst / self.THIRST[actor.crop] - 0.25) / 0.6))
            lid = lerp(OPEN, 0.0, tired)
            others = [(0.0, (0.0, 0.05)), (1.7 + 0.2 * k, (0.30 - 0.12 * k, 0.05)), (3.0 + 0.15 * k, (0.0, 0.0)), (4.6 + 0.1 * k, (-0.25 + 0.1 * k, 0.08)), (5.7, (0.05, -0.02)),
                      (6.6 + 0.1 * k, (0.1, -0.22)), (8.2, (0.0, -0.10)), (10.4 + 0.08 * k, (0.12 - 0.05 * k, -0.25)), (11.6 + 0.1 * k, (0.25 - 0.1 * k, 0.05)), (13.4 + 0.05 * k, (0.0, 0.03))]
            pitch = 0.05 * math.sin(a) * lively + 0.22 * thirst * (1 if actor.stalked else 0.45)
            pose = dict(age=age + thirst, pitch=pitch * (1 if actor.stalked else 0.6), roll=(0.05 * math.sin(a * 0.7 + 1)) * lively * (1 if actor.stalked else 0.5) + 0.06 * thirst * (-1) ** k,
                       yaw=(0.10 * math.sin(a * 0.45 + 2)) * lively * (1 if actor.stalked else 0.4), breath=0.010 * math.sin(a * 1.1),
                       sway=(0.012 * math.sin(a * 0.9), 0.006 * math.sin(a * 0.6)), bob=0.05 * lively, bob_at=a,
                       **lids(lid, shut), gaze=glance(others, seconds, quick=0.2), mood=float(ease(thirst * 2.2)), worry=float(ease(thirst * 2.0)))
            actor.play(**(self.land(pose, self.next.act(k, actor, h, 0.0), last * (0.8 + 0.4 * h["slow"]) + h["at"], w) if w else pose))

    @staticmethod
    def climb(x):
        """Slow from the seed, quick in early summer, then settling: the way plants gain size."""
        x = float(np.clip(x, 0, 1))
        return x ** 1.35 * (1 - x) + float(ease(x)) * x


class Stage:
    pass


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    options = dict(a[2:].split("=", 1) for a in args if a.startswith("--") and "=" in a)
    name, out = [a for a in args if not a.startswith("--")][:2]
    out = pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=True)
    began = time.time()
    if name == "season":
        film = Season()
    else:
        import weather
        film = weather.FILMS[name]()
    size = tuple(int(v) for v in options.get("size", "2560x1408").split("x"))
    spec = options.get("frames", f"0-{film.frames - 1}")
    frames = [int(v) for v in spec.split(",")] if "-" not in spec else list(range(int(spec.split("-")[0]), int(spec.split("-")[1]) + 1, int(options.get("step", 1))))
    frames = [f for f in frames if not (out / f"{f:04d}.png").exists()]
    if not frames:
        return
    bpy.data.batch_remove(list(bpy.data.objects))
    kit.clear_scene()
    stage = Stage()
    rng = random.Random(2)
    stage.ground, stage.lawn, stage.trees, stage.boards = Ground(), Lawn(rng), Trees(drawn), boards(rng)
    stage.cast = [Actor(crop, options["ages"], (x, y, SOIL + 0.012 + float(stage.ground.at(x, y)) * 0.3), size_, random.Random(crop).uniform(-0.12, 0.12)) for crop, x, y, size_ in CAST]
    stage.habits = {crop: habits(crop) for crop, *_ in CAST}
    stage.sky = Sky(film.look)
    stage.camera = look_through(getattr(film, "lens", 44), getattr(film, "lift", 0.0), float(options.get("fstop", getattr(film, "fstop", 2.2))))
    renderer(size, int(options.get("samples", film.samples)), film.exposure, options.get("engine", "cycles"), film.shutter, getattr(film, "grade", "AgX - Punchy"))
    if "window" in options:
        left, top, right, foot = (float(v) for v in options["window"].split(","))
        r = bpy.context.scene.render
        r.use_border, r.use_crop_to_border = True, True
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = left, right, 1 - foot, 1 - top
    for actor in stage.cast:  # a softer varnish: the fence must not show in the fruit as a hard line
        for mat in actor.mats:
            node = fs.principled(mat)
            if mat.name.split(".")[0] != "eye" and node.inputs["Coat Weight"].default_value:
                node.inputs["Coat Roughness"].default_value, node.inputs["Coat Weight"].default_value = 0.30, 0.35
                node.inputs["Roughness"].default_value = max(0.34, node.inputs["Roughness"].default_value)
    film.build(stage)
    print(f"SET {time.time() - began:.1f}s", flush=True)
    stop = began + 60 * float(options.get("minutes", 1e6))
    for f in frames:
        t = time.time()
        if t > stop:  # let somebody else use the card; the next run goes on from here
            break
        film.shoot(f, stage)
        bpy.context.view_layer.update()
        ready = time.time()
        part = out / f"{f:04d}.part.png"
        bpy.context.scene.render.filepath = str(part)
        bpy.ops.render.render(write_still=True)
        part.replace(out / f"{f:04d}.png")
        print(f"FRAME {f} move {ready - t:.2f}s render {time.time() - ready:.2f}s", flush=True)


if __name__ == "__main__":
    sys.modules["film"] = sys.modules["__main__"]
    main()
