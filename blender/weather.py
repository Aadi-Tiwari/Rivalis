"""The weather films: nine loops of the same garden. film.py shoots them.

Everything in a loop repeats after `seconds`: sways are whole waves, and rain, hail and flying leaves live on a clock that wraps
round, so the last frame flows into the first without a fade.
"""
import math
import random

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import filmset as fs
import plantkit as kit
from actors import ease, lids
from film import CAST, CLEAR, OPEN, PARCHED, SOIL, TAU, X0, X1, Y0, Y1, blink, drawn, glance, lerp, srgb, track

G = 9.81


class Loop:
    """What every weather has in common. A film sets the look and says how each plant takes it."""
    look = CLEAR
    seconds, fps, samples, shutter, exposure = 6, 24, 32, 0.0, 1.1
    lens, lift, fstop = 44, 0.0, 1.6  # the camera of the season film: these loops fade in over its last frame and over each other
    SKY = (0.181, 0.0, 0.0603)  # where the clouds stand when the season ends
    dry = frost = wet = 0.0
    breeze, grass, trees = 2, 0.010, 0.010  # waves per loop, how far grass and crowns move
    crowns, flutter = {}, 0.03

    @property
    def frames(self):
        return self.seconds * self.fps

    def build(self, stage):
        stage.sky.weather(self.look, self.SKY)
        stage.lawn.weather(self.dry, self.frost)
        stage.trees.weather(self.dry, self.frost, **self.crowns)
        stage.ground.weather(self.dry, self.wet, (), self.frost)
        if self.wet or self.frost:
            fs.weather_materials({m.name_full: m for a in stage.cast for m in {s.material for o in a.parts.values() for s in o.material_slots}}.values(), {"wet": 0.5 * self.wet, "frost": self.frost})
        if self.frost:
            stage.boards[1].node_tree.nodes["rime amount"].inputs[1].default_value = self.frost
            fs.weather_materials([stage.boards[0]], {"frost": 0.7 * self.frost})
        if self.wet:
            for mat in stage.boards:
                fs.principled(mat).inputs["Roughness"].default_value = 0.35
                fs.principled(mat).inputs["Coat Weight"].default_value = 0.4 * self.wet
            fs.principled(stage.ground.mat).inputs["Roughness"].default_value = 0.55
        self.extras(stage)

    def extras(self, stage):
        pass

    def wave(self, t, n, at=0.0):
        """n whole waves in a loop, so it always closes."""
        return math.sin(TAU * n * t / self.seconds + at)

    def shoot(self, f, stage):
        t = f / self.fps
        n = self.breeze
        stage.lawn.sway(lambda b: (self.grass * self.wave(t, n, -0.7 * b), 0.4 * self.grass * self.wave(t, n + 1, b)))
        stage.trees.sway(self.trees, TAU * n * t / self.seconds, self.flutter)
        for k, actor in enumerate(stage.cast):
            actor.play(**self.act(k, actor, stage.habits[actor.crop], t))
        self.step(f, t, stage)

    def step(self, f, t, stage):
        pass

    def calm(self, k, actor, h, t, blinks=(1.3, 4.4)):
        """Awake and at ease: the pose the others start from."""
        a, s = h["at"], 1.0 if actor.stalked else 0.5
        shut = blink([0.4 + (b + 0.83 * k) % (self.seconds - 0.9) for b in blinks], t, self.seconds)  # nobody blinks on the first frame
        return dict(age=1.0, pitch=0.045 * s * self.wave(t, 2, a), roll=0.05 * s * self.wave(t, 1, a), yaw=0.09 * s * self.wave(t, 1, a + 2), breath=0.012 * self.wave(t, 3, a),
                    sway=(0.012 * self.wave(t, 2, a), 0.006 * self.wave(t, 1, a)), bob=0.05, bob_at=TAU * 2 * t / self.seconds + a, **lids(OPEN, shut))

    def act(self, k, actor, h, t):
        return self.calm(k, actor, h, t)


# --- things that fly --------------------------------------------------------

def lump(seed, detail=3, rough=1.0, flat=0.85):
    """A lump of ice: a ball that grew in layers, with knobs, hollows and one flatter side."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1)
    ball = bpy.context.object
    n = len(ball.data.vertices)
    p = np.empty(n * 3, np.float32)
    ball.data.vertices.foreach_get("co", p)
    p = p.reshape(n, 3)
    faces = np.array([f.vertices[:] for f in ball.data.polygons], np.int32)
    bpy.data.objects.remove(ball, do_unlink=True)
    rng = np.random.default_rng(seed)
    r = np.ones((n, 1))
    for _ in range(9):  # knobs
        way = rng.normal(size=3)
        way /= np.linalg.norm(way)
        r += rough * rng.uniform(-0.26, 0.42) * np.exp((p @ way - 1) * rng.uniform(4, 12))[:, None]
    r += rough * 0.035 * np.sin(p @ rng.normal(size=(3, 5)) * 6 + rng.random(5) * 6).sum(1, keepdims=True) / 2
    q = p * r * np.array([1.0, rng.uniform(0.70, 1.0), rng.uniform(flat - 0.20, flat + 0.1)])
    return (q / np.abs(q).max()).astype(np.float32), faces


class Swarm:
    """Many copies of a few shapes in one mesh. Copies that are not on stage shrink to nothing."""

    def __init__(self, name, shapes, count, mat, smooth=True, blur=False):
        self.shapes = [shapes[i % len(shapes)][0] for i in range(count)]
        self.count, self.per = count, len(shapes[0][0])
        assert all(len(s[0]) == self.per for s in shapes)
        self.points = np.stack(self.shapes)
        faces = np.concatenate([shapes[i % len(shapes)][1] + i * self.per for i in range(count)])
        self.obj = drawn(np.zeros((count * self.per, 3)), faces, None, name, mat, smooth)
        self.blur = self.obj.data.attributes.new("velocity", "FLOAT_VECTOR", "POINT") if blur else None

    def place(self, at, turn, size, speed=None):
        """`at` n x 3, `turn` n x 3 x 3, `size` n or n x 3."""
        size = np.asarray(size, np.float32)
        size = size[:, None, None] if size.ndim == 1 else size[:, None, :]
        p = np.einsum("nij,nkj->nki", turn, self.points * size) + np.asarray(at)[:, None, :]
        mesh = self.obj.data
        mesh.vertices.foreach_set("co", p.astype(np.float32).ravel())
        if self.blur is not None and speed is not None:
            mesh.attributes["velocity"].data.foreach_set("vector", np.repeat(np.asarray(speed, np.float32), self.per, 0).ravel())
        mesh.update()


def spins(axis, angle):
    """Turning matrices from axes and angles, all at once."""
    axis = axis / np.maximum(np.linalg.norm(axis, axis=1, keepdims=True), 1e-9)
    x, y, z = axis.T
    c, s = np.cos(angle), np.sin(angle)
    d = 1 - c
    return np.stack([c + x * x * d, x * y * d - z * s, x * z * d + y * s, y * x * d + z * s, c + y * y * d, y * z * d - x * s,
                     z * x * d - y * s, z * y * d + x * s, c + z * z * d], -1).reshape(-1, 3, 3)


class Landing:
    """Everything a stone or a drop can hit, and what it is."""

    def __init__(self, stage, water=None):
        verts, faces, self.what = [], [], []
        def add(p, f, name):
            base = len(verts)
            verts.extend(map(tuple, p.tolist() if hasattr(p, "tolist") else p))
            faces.extend(tuple(base + i for i in face) for face in f)
            self.what.extend([name] * len(f))
        for k, actor in enumerate(stage.cast):
            for tag, p, f in actor.world():
                add(p, f, ("plant", k, tag))
        g = stage.ground
        jump = 6
        xs, ys = g.x[::jump, ::jump], g.y[::jump, ::jump]
        z = SOIL + g.height[::jump, ::jump] if water is None else np.full_like(xs, water)
        ny, nx = xs.shape
        index = np.arange(nx * ny).reshape(ny, nx)
        add(np.stack([xs, ys, z], -1).reshape(-1, 3), np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], -1).reshape(-1, 4).tolist(), ("soil",) if water is None else ("water",))
        for y in (Y0 - 0.02, Y1 + 0.02):
            top = 0.335
            add([(X0 - 0.04, y - 0.02, top), (X1 + 0.04, y - 0.02, top), (X1 + 0.04, y + 0.02, top), (X0 - 0.04, y + 0.02, top),
                 (X0 - 0.04, y - 0.02, 0), (X1 + 0.04, y - 0.02, 0)], [(0, 1, 2, 3), (4, 5, 1, 0)], ("wood",))
        add([(-9, -5, 0.070), (9, -5, 0.070), (9, 3.55, 0.070), (-9, 3.55, 0.070)], [(0, 1, 2, 3)], ("grass",))
        self.tree = BVHTree.FromPolygons(verts, faces)

    def cast(self, at, way, far):
        hit, normal, face, dist = self.tree.ray_cast(at, way, far)
        return (hit, normal, self.what[face], dist) if hit is not None else None


SPRING = {"soil": 0.30, "wood": 0.46, "grass": 0.10, "leaves": 0.14, "flowers": 0.05, "stems": 0.30, "fruit": 0.52, "head": 0.42, "stake": 0.4, "seeds": 0.4}


class Hail:
    """Ice that falls at the speed real hail does, bounces off whatever it hits, rolls and stays. Each stone is worked out by itself."""
    COUNT, STEP = 4200, 1 / 240

    def __init__(self, stage, seconds):
        self.seconds = seconds
        land, rng = Landing(stage), random.Random(12)
        self.paths, self.hits = [], [[] for _ in stage.cast]
        self.radius, self.start, self.axis, self.spin = [], [], [], []
        for i in range(self.COUNT):
            radius = 0.0055 + 0.0130 * rng.random() ** 2.0 + (0.007 if rng.random() < 0.06 else 0)
            fall = 6.5 + 330 * radius  # bigger stones fall faster
            in_bed = rng.random() < 0.55
            x, y = (rng.uniform(X0, X1), rng.uniform(Y0, Y1)) if in_bed else (rng.uniform(-3.4, 3.4), rng.uniform(-2.7, 3.4))
            wind = rng.gauss(0.9, 0.15)
            high = 3.3
            at, v = Vector((x - wind * high / fall, y, high)), Vector((wind, rng.gauss(0, 0.1), -fall))
            began, path, still, clock = rng.random() * seconds, [], 0, 0.0
            while clock < 3.2:
                path.append(at.copy())
                v.z -= G * self.STEP if v.z > -fall else 0
                move = v * self.STEP
                far = move.length
                hit = land.cast(at, move.normalized(), far + radius * 0.6) if far > 1e-7 else None
                if hit:
                    where, normal, what, _ = hit
                    if normal.dot(v) > 0:
                        normal = -normal
                    kind = what[-1]
                    into = -v.dot(normal)
                    if what[0] == "plant" and into > 1.5:
                        self.hits[what[1]].append((began + clock, np.array(where), kind, into * (radius / 0.012) ** 1.5))
                    along = v + normal * into
                    rough = Vector([rng.gauss(0, 0.16 * into) for _ in range(3)])
                    v = along * (0.35 if kind in ("grass", "leaves", "flowers") else 0.62) + normal * into * SPRING.get(kind, 0.3) * rng.uniform(0.7, 1.25) + rough * (0.5 if kind in ("grass", "leaves") else 1)
                    if v.dot(normal) < 0.05:
                        v += normal * (0.05 - v.dot(normal))
                    at = where + normal * radius * 0.62
                    if v.length < 0.35 and normal.z > 0.6 and what[0] != "plant":
                        still += 1
                        if still > 2:
                            break
                    clock += self.STEP
                    continue
                at = at + move
                clock += self.STEP
                if at.z < 0.02:
                    break
            path.append(at.copy())
            self.paths.append(np.array(path, np.float32))
            self.radius.append(radius)
            self.start.append(began)
            self.axis.append([rng.gauss(0, 1) for _ in range(3)])
            self.spin.append(rng.uniform(8, 30) * rng.choice((-1, 1)))
        self.radius, self.start, self.axis, self.spin = map(np.array, (self.radius, self.start, self.axis, self.spin))
        self.took = np.array([(len(p) - 1) * self.STEP for p in self.paths])
        longest = max(len(p) for p in self.paths)
        self.table = np.stack([np.concatenate([p, np.repeat(p[-1:], longest - len(p), 0)]) for p in self.paths])
        # Stones stay for a few loops and then melt, so there is always ice on the ground and the film can repeat.
        self.stay = 2.1 * seconds + np.random.default_rng(3).random(self.COUNT) * 0.7 * seconds
        self.melt = 0.5 * seconds
        self.lives = int(np.ceil((self.took.max() + self.stay.max() + self.melt) / seconds)) + 1
        ice = fs.plain("ice", "#eef5fb", 0.22, IOR=1.31, Transmission_Weight=0.35, Subsurface_Weight=0.5, Coat_Weight=0.35)
        fs.principled(ice).inputs["Subsurface Radius"].default_value = (0.010, 0.012, 0.014)
        # Small stones need fewer points. The order is by size, so each swarm takes its own share.
        order = np.argsort(self.radius)
        for name in ("radius", "start", "axis", "spin", "took", "table", "stay"):
            setattr(self, name, getattr(self, name)[order])
        small = int((self.radius < 0.0095).sum())
        self.swarms = []
        for name, first, last, detail in (("hail", 0, small, 1), ("big hail", small, self.COUNT, 2)):
            shapes = [lump(40 + k, detail, rough=1.15) for k in range(14)]
            self.swarms.append((np.tile(np.arange(first, last), self.lives), np.repeat(np.arange(self.lives), last - first), Swarm(name, shapes, (last - first) * self.lives, ice, blur=True)))
        # A few pieces pass right in front of the lens.
        gen = np.random.default_rng(8)
        n = 110
        self.close = dict(at=np.stack([gen.uniform(-1.5, 1.1, n), gen.uniform(-3.7, -2.5, n), np.full(n, 2.7)], -1), start=gen.random(n) * seconds, radius=gen.uniform(0.010, 0.019, n), fall=gen.uniform(10, 13, n),
                          wind=gen.uniform(0.9, 1.7, n), axis=gen.normal(size=(n, 3)), spin=gen.uniform(8, 25, n), swarm=Swarm("close hail", [lump(70 + k, 3, rough=1.2) for k in range(12)], n, ice, blur=True))
        self.scraps = Scraps([h for k in self.hits for h in k], seconds)

    def step(self, t):
        for pick, life, swarm in self.swarms:
            ages = (t - self.start[pick]) % self.seconds + life * self.seconds
            x = np.clip(ages / self.STEP, 0, self.table.shape[1] - 1.001)
            i = x.astype(int)
            w = (x - i)[:, None]
            at = self.table[pick, i] * (1 - w) + self.table[pick, i + 1] * w
            speed = (self.table[pick, i + 1] - self.table[pick, i]) / self.STEP
            left = self.took[pick] + self.stay[pick] + self.melt - ages
            size = self.radius[pick] * np.clip(left / self.melt, 0, 1) ** 0.4
            swarm.place(at, spins(self.axis[pick], self.spin[pick] * np.minimum(ages, self.took[pick])), size, speed)
        c = self.close
        age = (t - c["start"]) % self.seconds
        speed = np.stack([c["wind"], np.zeros_like(age), -c["fall"]], -1)
        at = c["at"] + speed * age[:, None]
        c["swarm"].place(at, spins(c["axis"], c["spin"] * age), c["radius"] * (at[:, 2] > -0.05), speed)
        self.scraps.step(t)

    def struck(self, k, actor, t):
        """What the stones that hit plant k are doing to it now: dips where they landed, and a shake of the head."""
        dips, pitch, roll, sting = [], 0.0, 0.0, 0.0
        back = np.linalg.inv(np.asarray(actor.root.matrix_world))
        for at, where, kind, force in self.hits[k]:
            age = (t - at) % self.seconds
            if age > 0.9:
                continue
            ring = math.exp(-5.5 * age) * math.sin(17 * age + 0.4)
            local = back[:3, :3] @ where + back[:3, 3]
            if kind == "leaves":
                dips.append((local, (0.0, 0.0, -0.0042 * force * ring / actor.size), 0.07 / actor.size))
            high = local[2] / actor.tall
            if high > 0.6 or not actor.stalked:
                side = 1 if local[0] < actor.hub[0] else -1
                roll += 0.006 * force * ring * side
                pitch += 0.005 * force * ring
                if kind in ("fruit", "head"):
                    sting = max(sting, float(ease(1 - abs(age - 0.10) / 0.34)))
        return dips, float(np.clip(pitch, -0.16, 0.16)), float(np.clip(roll, -0.16, 0.16)), sting


class Scraps:
    """Bits of leaf that the ice knocks off. They flutter down, lie there, and are gone before the loop comes round."""

    def __init__(self, hits, seconds, count=54):
        rng = np.random.default_rng(15)
        hits = [h for h in hits if h[2] == "leaves" and h[3] > 6]
        pick = rng.choice(len(hits), min(count, len(hits)), replace=False)
        n, self.seconds = len(pick), seconds
        self.from_ = np.array([hits[i][1] for i in pick])
        self.start = np.array([hits[i][0] % seconds for i in pick])
        self.size, self.phase, self.axis = rng.uniform(0.016, 0.036, n), rng.random(n) * TAU, rng.normal(size=(n, 3))
        self.push = np.stack([rng.uniform(0.02, 0.22, n), rng.uniform(-0.16, 0.05, n)], -1)
        self.floor = SOIL + 0.03 + rng.uniform(0, 0.02, n)
        self.swarm = Swarm("scraps", ragged(rng), n, fs.plain("scrap", "#6c9a3a", 0.6))

    def step(self, t):
        age = (t - self.start) % self.seconds
        fall = np.maximum(0.05, (self.from_[:, 2] - self.floor) / 0.75)
        u = np.minimum(age, fall)
        lie = age >= fall
        at = np.stack([self.from_[:, 0] + self.push[:, 0] * u / fall + 0.04 * np.sin(9 * u + self.phase), self.from_[:, 1] + self.push[:, 1] * u / fall, self.from_[:, 2] + (self.floor - self.from_[:, 2]) * u / fall], -1)
        shrink = np.clip((self.seconds - age) / 0.5, 0, 1) * np.clip(age / 0.06, 0, 1)
        self.swarm.place(at, spins(self.axis * (1, 1, 1), np.where(lie, 0.25 * np.sin(self.phase), 0) + np.where(lie, 0, 1.0) * (7 * u + self.phase)), self.size * shrink)


def ragged(rng, clean=False):
    """Six leaf shapes, torn unless `clean`."""
    shapes = []
    for k in range(6):
        part = kit.Part()
        kit.leaf(part, kit.frame((0, -0.5, 0), (0, 1, 0)), 1.0, rng.uniform(0.38, 0.6), (1, 1, 1, 1), (1, 1, 1, 1), outline=("ovate", "lance")[k % 2], droop=rng.uniform(-0.4, 0.4), fold=rng.uniform(0.05, 0.25), nu=10, half=3, twist=rng.uniform(-0.3, 0.3))
        p = np.array(part.verts, np.float32)
        if not clean:
            p[:, 0] *= 0.55 + 0.45 * np.sin(p[:, 1] * rng.uniform(9, 16) + k)
            p[:, 1] = np.minimum(p[:, 1], 0.12 + 0.25 * np.abs(np.sin(p[:, 0] * 22 + k)))
        shapes.append((p, np.array(part.faces, np.int32)))
    return shapes


class Floats:
    """Leaves that the flood carries: each goes round a small ring and rocks with the ripples."""

    def __init__(self, seconds, pools):
        rng = np.random.default_rng(29)
        self.seconds, self.sets = seconds, []
        for k, (x0, x1, y0, y1, z, n) in enumerate(pools):
            for tone in range(2):
                m = n // 2
                mat = fs.plain(f"float{k}{tone}", ("#7fa03a", "#b3a04a")[tone], 0.4)
                self.sets.append(dict(swarm=Swarm(f"float{k}{tone}", ragged(rng, True), m, mat), at=np.stack([rng.uniform(x0 + 0.1, x1 - 0.1, m), rng.uniform(y0 + 0.06, y1 - 0.06, m), np.full(m, z + 0.005)], -1),
                                      size=rng.uniform(0.045, 0.085, m), phase=rng.random(m) * TAU, turn=rng.random(m) * TAU))

    def step(self, t):
        a = TAU * t / self.seconds
        for s in self.sets:
            p = s["phase"]
            at = s["at"] + np.stack([0.030 * np.sin(a + p), 0.012 * np.cos(a + p), 0.0018 * np.sin(4 * a + p)], -1)
            flat = spins(np.tile([[0.0, 0, 1]], (len(p), 1)), s["turn"] + 0.18 * np.sin(a + p))
            rock = spins(np.stack([np.cos(p), np.sin(p), 0 * p], -1), 0.07 * np.sin(3 * a + p))
            s["swarm"].place(at, rock @ flat, s["size"])


class Pool:
    """Flood water: a skin that every drop sets ringing."""

    def __init__(self, x0, x1, y0, y1, z, step, seconds, drops, mat, seed):
        nx, ny = int((x1 - x0) / step), int((y1 - y0) / step)
        self.x, self.y = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(y0, y1, ny))
        index = np.arange(nx * ny).reshape(ny, nx)
        faces = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], -1).reshape(-1, 4)
        self.z, self.seconds, self.span = z, seconds, (x0, y0, (x1 - x0) / (nx - 1), (y1 - y0) / (ny - 1))
        self.obj = drawn(np.stack([self.x, self.y, np.full_like(self.x, z)], -1).reshape(-1, 3), faces, None, "pool", mat)
        rng = np.random.default_rng(seed)
        self.drops = np.stack([rng.uniform(x0, x1, drops), rng.uniform(y0, y1, drops), rng.random(drops) * seconds, rng.uniform(0.6, 1.2, drops)], -1)

    def step(self, t):
        z = np.full(self.x.shape, self.z, np.float32)
        for n, (kx, ky, a) in enumerate(((9, 5, 0.0009), (-6, 11, 0.0008), (17, -7, 0.0005), (-13, -19, 0.0004))):
            z += a * np.sin(kx * self.x + ky * self.y + TAU * (n % 3 + 2) * t / self.seconds + n)
        x0, y0, dx, dy = self.span
        for px, py, at, force in self.drops:
            age = (t - at) % self.seconds
            if age > 1.1:
                continue
            reach = 0.02 + 0.26 * age
            i0, i1 = max(0, int((px - reach - 0.05 - x0) / dx)), int((px + reach + 0.05 - x0) / dx) + 2
            j0, j1 = max(0, int((py - reach - 0.05 - y0) / dy)), int((py + reach + 0.05 - y0) / dy) + 2
            r = np.hypot(self.x[j0:j1, i0:i1] - px, self.y[j0:j1, i0:i1] - py)
            ring = np.exp(-(((r - reach + 0.02) / 0.022) ** 2)) * np.cos((r - reach + 0.02) * TAU / 0.030)
            z[j0:j1, i0:i1] += force * 0.0065 * math.exp(-3.2 * age) * min(1, age * 25) * ring
        self.obj.data.vertices.foreach_set("co", np.stack([self.x, self.y, z], -1).astype(np.float32).ravel())
        self.obj.data.update()


class Rain:
    """Streaks as long as a drop falls while a shutter is open. They end on what they hit and throw up a few droplets."""

    def __init__(self, stage, seconds, count, water, lean=0.5):
        self.seconds, self.speed, self.lean = seconds, 8.0, lean
        self.trips = seconds * 2  # each drop falls twice a second, somewhere else every time
        self.high = self.speed / 2
        rng = np.random.default_rng(6)
        self.at = np.stack([rng.uniform(-3.6, 3.4, (count, self.trips)), rng.uniform(-3.2, 3.3, (count, self.trips))], -1)
        self.phase = rng.random(count)
        self.long = rng.uniform(0.09, 0.16, count)
        land = Landing(stage, water)
        way = Vector((lean, 0, -self.speed)).normalized()
        self.floor = np.zeros((count, self.trips), np.float32)
        self.marks = []
        for i in range(count):
            for j in range(self.trips):
                x, y = self.at[i, j]
                hit = land.cast(Vector((x, y, self.high)), way, 9)
                self.floor[i, j] = hit[0].z if hit else 0
                if hit and hit[2][0] in ("plant", "water", "wood"):
                    down = (self.high - hit[0].z) / self.speed
                    self.marks.append((((j - self.phase[i]) / 2 + down) % seconds, *hit[0], hit[2][0]))
        ball = lump(5, 1, rough=0)
        glass = fs.plain("rain", "#eef5fb", 0.05, Alpha=0.42)
        self.streaks = Swarm("rain", [ball], count, glass)
        self.count = count
        wet = [m for m in self.marks if rng.random() < 0.55]
        self.spray = np.array([(m[0], m[1], m[2], m[3], *(rng.normal(0, 0.35, 2)), rng.uniform(0.5, 1.15), rng.uniform(0.0014, 0.0034)) for m in wet for _ in range(3)])
        self.beads = Swarm("beads", [ball], len(self.spray), fs.plain("bead", "#f4f9fd", 0.05, Transmission_Weight=0.6, IOR=1.33))

    def step(self, t):
        x = t * 2 + self.phase
        trip, part = np.floor(x).astype(int) % self.trips, x % 1
        n = np.arange(self.count)
        z = self.high - self.speed * part / 2
        floor = self.floor[n, trip]
        at = np.stack([self.at[n, trip, 0] + self.lean * part / 2, self.at[n, trip, 1], z], -1)
        long = np.minimum(self.long, np.maximum(0, (z - floor)))
        size = np.stack([np.full(self.count, 0.0011), np.full(self.count, 0.0011), long / 2], -1) * (z > floor)[:, None]
        tilt = np.broadcast_to(spins(np.array([[0.0, 1, 0]]), np.array([-math.atan2(self.lean, self.speed)])), (self.count, 3, 3))
        self.streaks.place(at, tilt, size)
        age = (t - self.spray[:, 0]) % self.seconds
        rise = self.spray[:, 6]
        on = age < 2 * rise / G
        p = self.spray[:, 1:4] + np.stack([self.spray[:, 4] * age, self.spray[:, 5] * age, rise * age - 0.5 * G * age * age], -1)
        self.beads.place(p, np.broadcast_to(np.eye(3), (len(p), 3, 3)), self.spray[:, 7] * on)


class Flying:
    """Torn leaves carried across by the gale, tumbling. They cross at their own time and leave the picture before they come back."""

    def __init__(self, seconds, count, gust):
        rng = np.random.default_rng(23)
        shapes = ragged(rng, True)
        mats = [fs.plain(f"loose{k}", c, 0.55) for k, c in enumerate(("#6f9a35", "#a8a844", "#4f7d2c"))]
        self.seconds, self.gust, self.sets = seconds, gust, []
        for k, mat in enumerate(mats):
            m = count // 3
            side = rng.random(m)
            self.sets.append(dict(swarm=Swarm(f"loose{k}", shapes, m, mat, blur=True), size=rng.uniform(0.040, 0.085, m), start=rng.random(m) * seconds, cross=rng.uniform(1.1, 2.2, m),
                                  y=np.where(side < 0.16, rng.uniform(-2.3, -1.3, m), rng.uniform(-0.6, 3.2, m)), z=rng.uniform(0.35, 2.6, m), wave=rng.uniform(0.06, 0.24, m), at=rng.random(m) * TAU,
                                  beat=rng.uniform(4, 8, m), axis=rng.normal(size=(m, 3)), spin=rng.uniform(6, 15, m) * rng.choice((-1, 1), m), drop=rng.uniform(-0.5, 0.15, m)))

    def step(self, t):
        def where(s, t):
            u = ((t - s["start"]) % self.seconds) / s["cross"]
            x = -4.4 + 8.8 * (u + 0.10 * np.sin(TAU * u))
            return np.stack([x, s["y"] + 0.12 * np.sin(s["beat"] * u + s["at"]), s["z"] + s["drop"] * u + s["wave"] * np.sin(1.3 * s["beat"] * u + s["at"])], -1), u
        for s in self.sets:
            p, u = where(s, t)
            q, _ = where(s, t + 0.002)
            s["swarm"].place(p, spins(s["axis"], s["spin"] * u * s["cross"] + s["at"]), s["size"] * (u < 1), np.where((u < 0.99)[:, None], (q - p) / 0.002, 0))


def drifting(name, color, thick, scale, speed, seed, y, size, rise=0.0, low=0.42, high=0.78, fade=(0.0, 0.2, 0.7, 1.0)):
    """A sheet of smoke or mist facing the camera. Two copies of the same noise take turns, so the drift never has to jump back."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    nodes.remove(fs.principled(mat))
    coord = nodes.new("ShaderNodeNewGeometry")
    layers = []
    for k in range(2):
        move, noise = nodes.new("ShaderNodeMapping"), nodes.new("ShaderNodeTexNoise")
        move.inputs["Scale"].default_value = (scale, scale, scale * 1.7)
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value, noise.inputs["Roughness"].default_value, noise.inputs["Distortion"].default_value = 1.0, 6, 0.55, 0.6
        links.new(coord.outputs["Position"], move.inputs[0])
        links.new(move.outputs[0], noise.inputs["Vector"])
        layers.append((move, noise))
    mix = nodes.new("ShaderNodeMix")
    links.new(layers[0][1].outputs[0], mix.inputs["A"])
    links.new(layers[1][1].outputs[0], mix.inputs["B"])
    cover = nodes.new("ShaderNodeMapRange")
    cover.interpolation_type = "SMOOTHSTEP"
    links.new(mix.outputs["Result"], cover.inputs["Value"])
    cover.inputs["From Min"].default_value, cover.inputs["From Max"].default_value, cover.inputs["To Max"].default_value = low, high, thick
    split, tall, dim = nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeValToRGB"), nodes.new("ShaderNodeMath")
    links.new(coord.outputs["Position"], split.inputs[0])
    span = nodes.new("ShaderNodeMapRange")
    span.inputs["From Min"].default_value, span.inputs["From Max"].default_value = size[2], size[3]
    links.new(split.outputs["Z"], span.inputs["Value"])
    links.new(span.outputs["Result"], tall.inputs[0])
    ramp = tall.color_ramp.elements
    ramp[0].position, ramp[1].position = fade[0], fade[3]
    ramp[0].color = ramp[1].color = (0, 0, 0, 1)
    for at in fade[1:3]:
        tall.color_ramp.elements.new(at).color = (1, 1, 1, 1)
    dim.operation = "MULTIPLY"
    links.new(cover.outputs["Result"], dim.inputs[0])
    links.new(tall.outputs[0], dim.inputs[1])
    clear, veil, both = nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeMixShader")
    veil.inputs[0].default_value = kit.rgb(color)
    links.new(dim.outputs[0], both.inputs[0])
    links.new(clear.outputs[0], both.inputs[1])
    links.new(veil.outputs[0], both.inputs[2])
    links.new(both.outputs[0], out.inputs["Surface"])
    x0, x1, z0, z1 = size
    sheet = drawn([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], [(0, 1, 2, 3)], None, name, mat, smooth=False)
    sheet.visible_shadow = sheet.visible_diffuse = sheet.visible_glossy = False

    def step(part):
        for k, (move, _) in enumerate(layers):
            u = part - k
            move.inputs["Location"].default_value = (seed * 3.7 - speed * scale * u, seed * 1.3 + 0.35 * u, seed - rise * scale * u)
        mix.inputs["Factor"].default_value = float(ease(part))
    return step


def red_sun():
    """The sun through smoke: a dull red disc between the trees."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.95, location=(8.2, 45, 7.4))
    disc = bpy.context.object
    mat = fs.plain("red sun", "#000000", 1.0, Emission_Strength=2.2)
    fs.principled(mat).inputs["Emission Color"].default_value = kit.rgb("#ff3a06")
    disc.data.materials.append(mat)
    disc.visible_diffuse = disc.visible_shadow = disc.visible_glossy = False


# --- the films --------------------------------------------------------------

class Clear(Loop):
    def act(self, k, actor, h, t):
        pose = self.calm(k, actor, h, t)
        # Neighbours look at each other, then back at us.
        side = (0.42, -0.40, 0.45, 0.42, -0.42, -0.45)[k]
        pose["gaze"] = glance([(0.0, (0, 0)), (1.2 + 0.25 * k, (side, 0.05)), (3.0 + 0.2 * k, (0, 0.02)), (4.6 + 0.1 * k, (-0.3 * side, 0.12))], t, self.seconds)
        pose["roll"] += 0.05 * (1 if side > 0 else -1) * float(track([(0.8, 0), (1.8, 1), (3.0, 1), (3.9, 0)], t))
        lively = self.gust(t, 0.12 * k)
        pose["breath"] += 0.022 * lively * self.wave(t, 3, h["at"])
        pose["sway"] = (pose["sway"][0] + 0.020 * lively * self.wave(t, 3, h["at"]), pose["sway"][1])
        pose["bob"] += 0.05 * lively
        pose["rise"] = 0.10 * lively * (0.5 + 0.5 * self.wave(t, 3, h["at"])) * (1 if actor.stalked else 0.3)
        return pose

    def gust(self, t, late=0.0):
        """A puff of wind that comes with the cloud. There is none at the seam: the season film ends there, standing still."""
        return float(ease((t - 0.2 - late) / 1.3) * (1 - ease((t - 3.7 - late) / 1.5)))

    def extras(self, stage):
        self.shade = CloudShade(self.look["sun"], self.seconds)

    def shoot(self, f, stage):
        super().shoot(f, stage)
        t = f / self.fps
        self.shade.step(t)
        stage.lawn.sway(lambda b: ((self.grass + 0.016 * self.gust(t, 0.05 * b)) * self.wave(t, 2, -0.7 * b) + 0.010 * self.gust(t, 0.05 * b), 0.4 * self.grass * self.wave(t, 3, b)))
        stage.trees.sway(self.trees + 0.010 * self.gust(t), TAU * self.breeze * t / self.seconds, self.flutter + 0.07 * self.gust(t))


class CloudShade:
    """The shadow of one cloud, from left to right over the garden. It is outside the picture at both ends of the loop."""

    def __init__(self, sun, seconds, power=0.62):
        up, heading = math.radians(90 - sun[0]), math.radians(sun[1])
        way = np.array([math.sin(up) * -math.sin(heading), math.sin(up) * math.cos(heading), -math.cos(up)])  # where the light goes
        self.back, self.seconds = -way * 16, seconds
        mat, self.thick = veil("cloud shade", "#000000", 6.5, 1.1, shadow=True)
        self.power = power
        self.obj = drawn([(-6.5, -6.5, 0), (6.5, -6.5, 0), (6.5, 6.5, 0), (-6.5, 6.5, 0)], [(0, 1, 2, 3)], None, "cloud shade", mat, smooth=False)
        self.obj.scale = (0.62, 1.5, 1)
        self.obj.visible_camera = self.obj.visible_diffuse = self.obj.visible_glossy = self.obj.visible_transmission = False

    def step(self, t):
        u = t / self.seconds
        here = float(ease(u / 0.16) * (1 - ease((u - 0.80) / 0.18)))
        self.obj.hide_render = here == 0
        self.thick.inputs[1].default_value = self.power * here
        self.obj.location = (self.back + (-7.2 + 14.4 * u, 1.5, 0.5)).tolist()


def veil(name, color, reach, rough, shadow=False):
    """A soft patch with uneven edges: smoke, breath or the shadow of a cloud. Returns the node whose second input is its strength."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.remove(fs.principled(mat))
    coord, far, noise, sums, fall, power = (nodes.new(n) for n in ("ShaderNodeTexCoord", "ShaderNodeVectorMath", "ShaderNodeTexNoise", "ShaderNodeMath", "ShaderNodeMapRange", "ShaderNodeMath"))
    far.operation, power.operation, sums.operation, fall.interpolation_type = "LENGTH", "MULTIPLY", "MULTIPLY_ADD", "SMOOTHSTEP"
    links.new(coord.outputs["Object"], far.inputs[0])
    links.new(coord.outputs["Object"], noise.inputs["Vector"])
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 2.2 / reach, 4
    links.new(noise.outputs[0], sums.inputs[0])
    sums.inputs[1].default_value = rough * reach
    links.new(far.outputs["Value"], sums.inputs[2])
    links.new(sums.outputs[0], fall.inputs["Value"])
    fall.inputs["From Min"].default_value, fall.inputs["From Max"].default_value, fall.inputs["To Min"].default_value, fall.inputs["To Max"].default_value = 0.55 * rough * reach, reach * (0.72 + 0.40 * rough), 1.0, 0.0
    links.new(fall.outputs["Result"], power.inputs[0])
    clear, body, both = nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeBsdfDiffuse" if shadow else "ShaderNodeEmission"), nodes.new("ShaderNodeMixShader")
    body.inputs[0].default_value = kit.rgb(color)
    links.new(power.outputs[0], both.inputs[0])
    links.new(clear.outputs[0], both.inputs[1])
    links.new(body.outputs[0], both.inputs[2])
    links.new(both.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    return mat, power


class Breath:
    """Breath that shows in the cold: a small cloud from every mouth, that spreads, rises and thins out."""

    def __init__(self, film, stage, times, color="#eef4fb"):
        self.film, self.all = film, []
        for k, actor in enumerate(stage.cast):
            for i in range(times):
                mat, thick = veil(f"breath{k}{i}", color, 0.10, 0.9)
                fs_noise = next(n for n in mat.node_tree.nodes if n.type == "TEX_NOISE")
                fs_noise.noise_dimensions = "4D"
                fs_noise.inputs["W"].default_value = 3.1 * k + 1.7 * i
                r = 0.115
                puff = unlit(drawn([(-r, 0, -r), (r, 0, -r), (r, 0, r), (-r, 0, r)], [(0, 1, 2, 3)], None, f"breath{k}{i}", mat, smooth=False))
                self.all.append((k, puff, thick, ((i + 0.37 * k) % times) * film.seconds / times, 1 if CAST[k][1] < 0.3 else -1))
        self.life = min(film.seconds * 0.95, 2.1)

    def step(self, t, stage):
        for k, puff, thick, born, way in self.all:
            u = ((t - born) % self.film.seconds) / self.life
            puff.hide_render = u >= 1
            if u >= 1:
                continue
            actor = stage.cast[k]
            p = actor.now["mouth_happy"].mean(0)
            mouth = np.array(actor.root.location) + actor.size * p
            out = 1 - (1 - u) ** 2.2
            puff.location = (mouth + (way * (0.07 + 0.30 * out), -0.10 - 0.06 * out, -0.02 + 0.20 * u ** 1.3)).tolist()
            puff.scale = [0.30 + 1.75 * out] * 3
            puff.rotation_euler = (0, 0.5 * u * way, 0)
            thick.inputs[1].default_value = 0.80 * float(ease(u / 0.22)) * (1 - float(ease(u))) ** 0.9


class Drought(Loop):
    look = PARCHED
    dry, exposure, breeze, grass, trees = 1.0, 1.05, 1, 0.006, 0.006
    THIRST = (0.88, 0.72, 0.88, 1.0, 0.95, 0.60)

    def extras(self, stage):
        haze(stage, "#eadcb6", 0.006)
        stage.steps = [drifting("dust", "#dcc9a0", 0.42, 0.55, 2.0, 4, 2.2, (-7, 7, 0.0, 2.2), fade=(0.0, 0.03, 0.2, 1.0)), drifting("low dust", "#e4d3ac", 0.22, 0.8, 1.6, 9, -0.9, (-4, 4, 0.0, 0.7), fade=(0.0, 0.05, 0.3, 1.0))]

    def act(self, k, actor, h, t):
        pose = self.calm(k, actor, h, t, blinks=(1.0,))
        s = 1.0 if actor.stalked else 0.45
        sag = 0.5 + 0.5 * self.wave(t, 1, h["at"])
        shut = blink([0.5 + (1.0 + 0.83 * k) % 4.8, 0.5 + (3.9 + 0.6 * k) % 4.8], t, 6, long=0.7)
        pose.update(age=1 + self.THIRST[k], pitch=s * (0.18 + 0.12 * sag), roll=s * 0.05 * self.wave(t, 1, h["at"] + 1), yaw=0.0, breath=0.022 * self.wave(t, 3, h["at"]), bob=0.015,
                    **lids(lerp(-6, 14, sag), shut), gaze=(0.10 * self.wave(t, 1, h["at"]), -0.22), mood=1.0, worry=1.0)
        return pose


class Heat(Loop):
    look = {**fs.LOOKS["heat"], "sun": (70, -28, 10.0, "#fff6e4"), "sky": ("#2f86e6", "#a4d0f4", 0.80)}
    dry, exposure, breeze, grass, trees = 0.20, 1.0, 1, 0.007, 0.006
    crowns = dict(bare=0.10, droop=0.45, curl=0.25)

    def extras(self, stage):
        shimmer(self, stage, 1.0)
        glare, strength = glow_disc("glare", "#fff4d8", 17, 1.6)  # the sky round a sun that stands just above the picture
        glare.location, strength.inputs["Strength"].default_value = (3.0, 40, 17.0), 1.7
        glare.visible_transmission = True  # it is seen through the hot air

    def act(self, k, actor, h, t):
        pose = self.calm(k, actor, h, t)
        s = 1.0 if actor.stalked else 0.45
        pant = self.wave(t, 5, h["at"])
        shut = blink([(1.0 + 0.83 * k) % 6, (4.1 + 0.5 * k) % 6], t, 6, long=0.45)
        pose.update(age=1.30, pitch=s * (0.13 + 0.05 * self.wave(t, 1, h["at"]) + 0.02 * pant), breath=0.026 * pant, **lids(-20, shut), bob=0.02,
                    gaze=glance([(0.5, (0.1, -0.1)), (2.4 + 0.2 * k, (-0.25, 0.22)), (4.3, (0.0, -0.15))], t, 6), mood=0.85, worry=0.9, roll=s * 0.04 * self.wave(t, 1, h["at"] + 1))
        return pose


def shimmer(film, stage, strength):
    """Hot air over the lawn: a sheet behind the bed that bends what is seen through it, as warm air does."""
    mat = bpy.data.materials.new("hot air")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    nodes.remove(fs.principled(mat))
    glass, bump, mix, coord = nodes.new("ShaderNodeBsdfRefraction"), nodes.new("ShaderNodeBump"), nodes.new("ShaderNodeMix"), nodes.new("ShaderNodeNewGeometry")
    glass.inputs["IOR"].default_value, glass.inputs["Roughness"].default_value = 1.05, 0.0
    moves = []
    for k in range(2):
        move, noise = nodes.new("ShaderNodeMapping"), nodes.new("ShaderNodeTexNoise")
        move.inputs["Scale"].default_value = (3.2, 1, 6.0)
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.0, 2
        links.new(coord.outputs["Position"], move.inputs[0])
        links.new(move.outputs[0], noise.inputs["Vector"])
        links.new(noise.outputs[0], mix.inputs["AB"[k]])
        moves.append(move)
    links.new(mix.outputs["Result"], bump.inputs["Height"])
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 1.0, 0.035 * strength
    links.new(bump.outputs[0], glass.inputs["Normal"])
    links.new(glass.outputs[0], out.inputs["Surface"])
    sheet = drawn([(-7, 1.7, 0.02), (7, 1.7, 0.02), (7, 1.7, 5), (-7, 1.7, 5)], [(0, 1, 2, 3)], None, "hot air", mat, smooth=False)
    sheet.visible_shadow = sheet.visible_diffuse = sheet.visible_glossy = False

    def step(part):
        for k, move in enumerate(moves):
            move.inputs["Location"].default_value = (0.2 * (part - k), 0, -5.5 * (part - k))
        mix.inputs["Factor"].default_value = float(ease(part))
    stage.steps = getattr(stage, "steps", []) + [step]


def haze(stage, color, thick):
    """Even haze: things fade with distance."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 6, 3))
    cube = bpy.context.object
    cube.scale = (34, 24, 9)
    fog = bpy.data.materials.new("fog")
    fog.use_nodes = True
    n = fog.node_tree.nodes
    n.remove(fs.principled(fog))
    vol = n.new("ShaderNodeVolumeScatter")
    vol.inputs["Color"].default_value, vol.inputs["Density"].default_value = kit.rgb(color), thick
    fog.node_tree.links.new(vol.outputs[0], next(x for x in n if x.type == "OUTPUT_MATERIAL").inputs["Volume"])
    cube.data.materials.append(fog)


class Stepped(Loop):
    def step(self, f, t, stage):
        for step in getattr(stage, "steps", []):
            step(t / self.seconds)


Drought.step = Heat.step = Stepped.step


class Flood(Loop):
    look = {**fs.LOOKS["flood"], "sun": (50, 20, 0.9, "#cfdcea"), "sky": ("#66757f", "#9eabb4", 0.85)}
    wet, exposure, breeze, grass, trees = 1.0, 1.60, 3, 0.014, 0.012
    crowns, flutter = dict(droop=0.75), 0.05
    WATER, SUNK = SOIL + 0.026, 0.045  # the soil has settled under the water; the plants stay where every other film has them

    def extras(self, stage):
        for low in [stage.ground.obj] + [seed.parent for seed in bpy.data.objects if seed.parent and seed.parent.data in [c[0] for c in stage.ground.clods]]:
            low.location.z -= 0.034 + self.SUNK  # washed down, so only the highest clods break the water
        pool = fs.plain("pool", "#7a6244", 0.03, IOR=1.33, Coat_Weight=1.0)
        self.pools = [Pool(X0, X1, Y0, Y1, self.WATER, 0.0042, 6, 520, pool, 1), Pool(-3.4, 3.4, -3.1, Y0 - 0.04, 0.125, 0.0060, 6, 760, pool, 2)]
        for x0, x1, y0, y1 in ((-7, 7, Y1 + 0.04, 3.6), (-7, X0 - 0.02, Y0 - 0.04, Y1 + 0.04), (X1 + 0.02, 7, Y0 - 0.04, Y1 + 0.04)):
            drawn([(x0, y0, 0.125), (x1, y0, 0.125), (x1, y1, 0.125), (x0, y1, 0.125)], [(0, 1, 2, 3)], None, "pool", pool)
        for a in stage.cast:
            a.play(**self.act(0, a, stage.habits[a.crop], 0.0))
            if "soil" in a.parts:
                a.parts["soil"].hide_render = True  # the little mound round a root is under water
        self.floats = Floats(6, [(X0, X1, Y0, Y1, self.WATER, 30), (-3.2, 3.2, -3.0, Y0 - 0.1, 0.125, 22)])
        self.rain = Rain(stage, 6, 1500, self.WATER)

    def act(self, k, actor, h, t):
        pose = self.calm(k, actor, h, t, blinks=(0.7, 2.6, 4.7))
        s = 1.0 if actor.stalked else 0.45
        pose.update(age=1.05, pitch=s * (0.10 + 0.035 * self.wave(t, 3, h["at"])), roll=s * 0.05 * self.wave(t, 2, h["at"]), lid=max(pose["lid"], -34), mood=0.9, worry=1.0, bob=0.07, flutter=0.03, flutter_at=TAU * 9 * t / 6,
                    gaze=glance([(0.3, (0.0, -0.25)), (2.0 + 0.2 * k, (0.25 * (-1) ** k, 0.28)), (4.0 + 0.1 * k, (0.0, 0.0))], t, 6))
        return pose

    def step(self, f, t, stage):
        for pool in self.pools:
            pool.step(t)
        self.floats.step(t)
        self.rain.step(t)


class Hailstorm(Loop):
    look = {**fs.LOOKS["hail"], "sun": (52, -24, 1.9, "#dbe6f2"), "sky": ("#4d5968", "#8a97a6", 0.62)}
    wet, exposure, breeze, grass, trees = 0.35, 1.95, 3, 0.014, 0.016
    crowns, flutter = dict(bare=0.50, droop=0.35, curl=0.25), 0.10
    shutter = 0.09

    def extras(self, stage):
        for a in stage.cast:
            a.play(age=1.10)
        self.hail = Hail(stage, 6)

    def act(self, k, actor, h, t):
        pose = self.calm(k, actor, h, t, blinks=(0.7, 3.6))
        dips, pitch, roll, sting = self.hail.struck(k, actor, t) if actor.last_age else ([], 0, 0, 0)
        s = 1.0 if actor.stalked else 0.4
        pose.update(age=1.10, pitch=s * (0.10 + 0.03 * self.wave(t, 2, h["at"])) + s * pitch, roll=pose["roll"] + s * roll, hits=dips, lid=max(pose["lid"], lids(-38, sting)["lid"]), asleep=max(pose["asleep"], float(sting)), squint=sting, mood=1.0, worry=1.0, bob=0.03,
                    gaze=glance([(0.4, (0.1, 0.32)), (2.2 + 0.2 * k, (-0.28, 0.30)), (4.2 + 0.1 * k, (0.0, 0.05))], t, 6))
        return pose

    def step(self, f, t, stage):
        self.hail.step(t)


class Cold(Loop):
    look = {**fs.LOOKS["cold"], "sun": (17, -58, 2.4, "#ffe0c6"), "haze": None}
    frost, exposure, breeze, grass, trees = 0.95, 1.35, 1, 0.004, 0.003
    crowns, flutter = dict(bare=0.50, curl=0.4), 0.0

    def extras(self, stage):
        haze(stage, "#e6effa", 0.008)
        stage.steps = [drifting("mist", "#dfe9f5", 0.42, 0.55, 0.5, 2, 1.5, (-6, 6, 0.0, 1.25), fade=(0.0, 0.05, 0.25, 1.0)),
                       drifting("low mist", "#e8f0f8", 0.26, 0.7, 0.4, 5, -0.95, (-4, 4, 0.0, 0.62), fade=(0.0, 0.05, 0.3, 1.0))]
        self.breath = Breath(self, stage, 3)

    def act(self, k, actor, h, t):
        pose = self.calm(k, actor, h, t, blinks=(1.4, 3.9))
        s = 1.0 if actor.stalked else 0.5
        cold = 0.35 + 0.65 * float(ease(0.5 + 0.9 * self.wave(t, 2, h["at"])))  # shivers come and go
        shiver = cold * self.wave(t, 57 + k, h["at"])
        pose.update(age=1.10, pitch=s * (0.11 + 0.012 * self.wave(t, 1, h["at"])), roll=s * 0.022 * shiver + 0.02 * s * self.wave(t, 1, h["at"]), yaw=0.02 * s * cold * self.wave(t, 49 + k, h["at"]), breath=0.012 * self.wave(t, 3, h["at"]),
                    sway=(0.0022 * shiver, 0), bob=0.012 * cold, bob_at=TAU * 50 * t / 6, lid=max(pose["lid"], -26), mood=1.0, worry=1.0,
                    gaze=glance([(0.4, (0.0, -0.1)), (2.6 + 0.2 * k, (0.22 * (-1) ** k, 0.05)), (4.6, (0, 0))], t, 6))
        return pose

    def step(self, f, t, stage):
        Stepped.step(self, f, t, stage)
        self.breath.step(t, stage)


class Smoke(Loop):
    look = {**fs.LOOKS["smoke"], "sun": (31, 163, 2.2, "#ff8f62"), "sky": ("#756a60", "#a89a8b", 0.95), "haze": None}
    exposure, dry, breeze, grass, trees = 1.65, 0.10, 2, 0.008, 0.005

    def extras(self, stage):
        haze(stage, "#cfc3b6", 0.050)
        red_sun()
        stage.steps = [drifting("smoke far", "#8d8073", 0.88, 0.30, 1.6, 1, 3.2, (-7, 7, 0.4, 6), 0.25, low=0.30, high=0.72, fade=(0.0, 0.25, 0.8, 1.0)),
                       drifting("smoke mid", "#94877a", 0.60, 0.45, 1.4, 3, 1.2, (-6, 6, 0.1, 4), 0.2, fade=(0.0, 0.2, 0.7, 1.0)),
                       drifting("smoke near", "#9c8f82", 0.40, 0.60, 1.8, 7, -1.1, (-5, 5, 0.0, 3), 0.15, low=0.5, high=0.85, fade=(0.0, 0.2, 0.6, 1.0))]

    def act(self, k, actor, h, t):
        pose = self.calm(k, actor, h, t, blinks=(0.5, 1.9, 4.0))
        s = 1.0 if actor.stalked else 0.45
        cough = sum(math.exp(-((t - at) / 0.10) ** 2) for at in ((1.0 + 0.9 * k) % 6, (1.35 + 0.9 * k) % 6))
        pose.update(age=1.08, pitch=s * (0.10 + 0.16 * cough + 0.03 * self.wave(t, 2, h["at"])), breath=0.014 * self.wave(t, 4, h["at"]) - 0.03 * cough, lid=max(pose["lid"], lids(-16, min(1, cough))["lid"]), asleep=max(pose["asleep"], min(1, cough)), squint=0.4, mood=1.0, worry=0.9, bob=0.03,
                    gaze=glance([(0.3, (0.15, -0.1)), (2.8 + 0.15 * k, (-0.2, 0.1)), (4.8, (0.05, -0.15))], t, 6))
        return pose

    step = Stepped.step


class Wind(Loop):
    look = {**fs.LOOKS["wind"], "sun": (36, -40, 3.0, "#f6f2e2"), "sky": ("#6f8dab", "#bfd0dc", 0.95)}
    exposure, breeze = 1.25, 3
    shutter = 0.22

    def gust(self, t, late=0.0):
        """0 in a lull, 1 in the worst of it."""
        a = TAU * (t - late) / 6
        return 0.62 + 0.24 * math.sin(2 * a) + 0.14 * math.sin(5 * a + 1)

    def extras(self, stage):
        self.flying = Flying(6, 480, self.gust)

    def shoot(self, f, stage):
        t = f / self.fps
        stage.lawn.sway(lambda b: (0.040 + 0.055 * self.gust(t, 0.10 * b) + 0.010 * self.wave(t, 14, -1.1 * b), 0.006 * self.wave(t, 9, b)))
        stage.trees.sway(0.022 + 0.016 * self.gust(t, 0.3), TAU * 6 * t / 6, 0.22, steady=0.08 + 0.24 * self.gust(t, 0.3), stream=0.5 + 0.5 * self.gust(t, 0.3))
        for k, actor in enumerate(stage.cast):
            h = stage.habits[actor.crop]
            pose = self.calm(k, actor, h, t, blinks=(0.6, 2.7, 4.8))
            g = self.gust(t, 0.12 * (CAST[k][1] + 2))
            s = 1.0 if actor.stalked else 0.40
            shake = self.wave(t, 13 + k % 3, h["at"])
            pose.update(stiff=1.0, stream=0.35 + 0.65 * g, sway=(0.08 + (0.46 if actor.stalked else 0.20) * g + 0.008 * shake, 0.012 * self.wave(t, 5, h["at"])), roll=s * (0.05 + (0.52 if actor.stalked else 0.24) * g + 0.035 * shake), pitch=s * 0.05, yaw=-0.10 * s, bob=0.05, flutter=0.13 * g, flutter_at=TAU * 17 * t / 6 + h["at"],
                        lid=max(pose["lid"], lerp(-40, -8, float(ease((g - 0.6) / 0.4)))), squint=0.4 * g, mood=0.95, worry=0.9, gaze=glance([(0.2, (-0.42, 0.02)), (2.9 + 0.12 * k, (0.35, 0.05)), (4.4, (-0.1, 0.0))], t, 6))
            actor.play(**pose)
        self.flying.step(t)


class Night(Loop):
    """Sixteen seconds of a sleeping garden. Something small happens all the time, one thing after the other:
    a moth passes (1 to 7), the pepper wakes for a moment (5 to 9), the carrot snuggles down (9 to 12), the eggplant smiles
    in a dream (10 to 14), a firefly sits on the tomato's forehead (12 to 14) and a star falls (14.6). Clouds pass the moon."""
    look = {**fs.LOOKS["night"], "sun": (43, 146, 3.4, "#a9c0ff"), "sky": ("#050a1c", "#1d2d50", 0.40), "clouds": 0.0}
    seconds, exposure, samples, grade = 16, 2.05, 40, "AgX - Medium High Contrast"
    lens, lift, fstop = 41, 0.0, 7.0
    BREATHS = (5, 6, 5, 4, 5, 4)  # in a loop: eggplant, carrot, lettuce, tomato, pepper, watermelon

    def extras(self, stage):
        stars(stage)
        for actor in stage.cast:
            actor.soft_lids()
        stage.trees.grey.inputs["Saturation"].default_value, stage.trees.grey.inputs["Value"].default_value = 0.40, 0.45
        for mat in list(bpy.data.materials):  # the eye sees little colour by moonlight
            node = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat.node_tree else None
            if not node or mat.name.startswith(("star", "glow", "tree")):
                continue
            base, grey = node.inputs["Base Color"], mat.node_tree.nodes.new("ShaderNodeHueSaturation")
            grey.inputs["Saturation"].default_value = 0.66
            if base.links:
                mat.node_tree.links.new(base.links[0].from_socket, grey.inputs["Color"])
            else:
                grey.inputs["Color"].default_value = base.default_value
            mat.node_tree.links.new(grey.outputs[0], base)
        self.lamp = stage.sky.fill.data
        self.fill = self.lamp.energy * 0.66
        self.lamp.color = srgb("#8fa8e8")
        self.moon = Moon()
        self.clouds = drifting("night cloud", "#141d36", 0.80, 0.075, 7.0, 6, 48, (-32, 32, 2, 24), low=0.44, high=0.72, fade=(0.0, 0.05, 0.85, 1.0))
        self.flies = Fireflies(self)
        self.moth = Moth()
        self.falling = Falling()
        self.snores = [Snore(self, 5, 2, 0.105, (-0.30, -0.24, 0.42), 0.62, -1), Snore(self, 0, 1, 0.082, (0.17, -0.10, 1.06), 0.42, 1), Snore(self, 2, 1, 0.078, (0.16, -0.16, 0.24), 0.52, 1)]

    def spell(self, t, a, b, c, d):
        """0, up between a and b, 1, and down again between c and d. Runs across the seam."""
        u = (t - a) % self.seconds
        return float(ease(u / (b - a)) * (1 - ease((u - (c - a)) / (d - c))))

    def breath(self, k, t):
        """In, out, and a rest: 0 is empty, 1 is full."""
        u = (t * self.BREATHS[k] / self.seconds + 0.37 * k) % 1.0
        return float(ease(u / 0.42) * (1 - ease((u - 0.46) / 0.42)))

    def act(self, k, actor, h, t):
        s, a, full = 1.0 if actor.stalked else 0.55, h["at"], self.breath(k, t)
        pose = dict(age=1.06, pitch=s * (0.40 - 0.24 * full), roll=s * ((0.13 if k % 2 else -0.11) + 0.03 * self.wave(t, 2, a)), yaw=0.0, breath=(0.085 if actor.stalked else 0.060) * (full - 0.35), rise=(0.34 if actor.stalked else 0.05) * full,
                    heave=(0.07, 0.10, 0.16, 0.07, 0.07, 0.30)[k] * full, sway=(0.007 * self.wave(t, 3, a), -0.008 * full), bob=0.03, bob_at=TAU * 4 * t / self.seconds + a, lid=12.0 if actor.stalked else 17.0, asleep=1.0, mood=0.12, worry=0.0, squint=0.15)
        if actor.crop == "watermelon":
            pose.update(breath=0.085 * (full - 0.35), mood=0.45 * full, lid=9.0, asleep=1.16)
        elif actor.crop == "pepper":
            slip, up, look = self.spell(t, 4.9, 5.35, 5.4, 5.9), self.spell(t, 5.45, 6.0, 8.3, 9.5), self.spell(t, 5.7, 6.15, 8.3, 9.2)
            eyes = track([(5.9, (0, 0)), (6.3, (0.40, 0.04)), (7.0, (0.40, 0.04)), (7.3, (-0.42, 0.06)), (8.1, (-0.42, 0.06)), (8.7, (0, -0.2))], t)
            pose.update(pitch=pose["pitch"] * (1 - up) + 0.02 * up + 0.30 * slip, roll=pose["roll"] * (1 - 0.8 * up) + 0.16 * slip, yaw=0.50 * eyes[0] * up, awake=(look, 0.0), gaze=eyes * look, squint=0.15 - 0.6 * look, mood=0.12 + 0.35 * look)
        elif actor.crop == "carrot":
            snug = self.spell(t, 9.3, 9.9, 11.2, 12.4)
            pose["roll"] += snug * (0.13 + 0.07 * math.sin(TAU * 1.4 * (t - 9.3)))
            pose["yaw"], pose["rise"], pose["mood"] = 0.12 * snug * math.sin(TAU * 1.4 * (t - 9.3) + 1), pose["rise"] - 0.09 * snug, 0.12 - 0.36 * snug
        elif actor.crop == "eggplant":
            dream = self.spell(t, 10.2, 11.0, 12.8, 14.2)
            pose.update(mood=0.12 - 0.42 * dream, squint=0.15 - 0.5 * dream, roll=pose["roll"] - 0.10 * dream)
        elif actor.crop == "tomato":
            itch = self.spell(t, 12.45, 12.75, 13.6, 14.2)
            pose.update(squint=0.15 + 1.0 * itch, mood=0.12 + 0.75 * itch, yaw=0.13 * itch * math.sin(TAU * 1.9 * (t - 12.45)), roll=pose["roll"] + 0.05 * itch * math.sin(TAU * 1.9 * (t - 12.45) + 1))
        return pose

    def shoot(self, f, stage):
        t = f / self.fps
        light = 1 - 0.62 * self.spell(t, 7.6, 9.8, 11.0, 13.4) - 0.40 * self.spell(t, 0.4, 2.0, 2.8, 4.8)
        stage.sky.sun.data.energy, self.lamp.energy = self.look["sun"][2] * light, self.fill * (0.68 + 0.32 * light)
        self.moon.shine(light)
        self.clouds(t / self.seconds)
        gust = lambda b: 0.55 + 0.45 * self.wave(t, 2, -0.35 * b)
        stage.lawn.sway(lambda b: (0.024 * gust(b) * self.wave(t, 7, -0.7 * b) + 0.012 * gust(b), 0.007 * self.wave(t, 5, b)))
        stage.trees.sway(0.013 + 0.007 * self.wave(t, 2), TAU * 5 * t / self.seconds, 0.11)
        for k, actor in enumerate(stage.cast):
            actor.play(**self.act(k, actor, stage.habits[actor.crop], t))
        self.flies.step(t, stage.cast[3])
        self.moth.step(t)
        self.falling.step(t)
        for snore in self.snores:
            snore.step(t)


def shining(name, color, reach, power=3.0, along=None):
    """A material that only adds light and falls off from the middle of its object, or along x."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.remove(fs.principled(mat))
    coord, fall, curve = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeMapRange"), nodes.new("ShaderNodeMath")
    shine, clear, both, times = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeBsdfTransparent"), nodes.new("ShaderNodeAddShader"), nodes.new("ShaderNodeVectorMath")
    if along:
        far = nodes.new("ShaderNodeSeparateXYZ")
        links.new(coord.outputs["Object"], far.inputs[0])
        links.new(far.outputs["X"], fall.inputs["Value"])
    else:
        far = nodes.new("ShaderNodeVectorMath")
        far.operation = "LENGTH"
        links.new(coord.outputs["Object"], far.inputs[0])
        links.new(far.outputs["Value"], fall.inputs["Value"])
    fall.inputs["From Min"].default_value, fall.inputs["From Max"].default_value, fall.inputs["To Min"].default_value, fall.inputs["To Max"].default_value = 0.0, reach, 1.0, 0.0
    curve.operation, curve.inputs[1].default_value, times.operation = "POWER", power, "SCALE"
    links.new(fall.outputs["Result"], curve.inputs[0])
    times.inputs[0].default_value = kit.rgb(color)[:3]
    links.new(curve.outputs[0], times.inputs["Scale"])
    links.new(times.outputs[0], shine.inputs["Color"])
    links.new(clear.outputs[0], both.inputs[0])
    links.new(shine.outputs[0], both.inputs[1])
    links.new(both.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    return mat, shine


def unlit(obj):
    """Seen by the camera only."""
    obj.visible_shadow = obj.visible_diffuse = obj.visible_glossy = obj.visible_transmission = False
    return obj


def glow_disc(name, color, r, power=3.0):
    mat, shine = shining(name, color, r, power)
    return unlit(drawn([(-r, 0, -r), (r, 0, -r), (r, 0, r), (-r, 0, r)], [(0, 1, 2, 3)], None, name, mat, smooth=False)), shine


class Moon:
    """A low moon in the gap between two crowns, with its seas and a faint ring of light. It dims when a cloud passes."""

    def __init__(self):
        at = (12.1, 52.0, 8.1)
        ring = [(0.95 * math.cos(TAU * i / 96), 0, 0.95 * math.sin(TAU * i / 96)) for i in range(96)]
        mat = bpy.data.materials.new("moon")
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.remove(fs.principled(mat))
        coord, noise, ramp, self.face = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeValToRGB"), nodes.new("ShaderNodeEmission")
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.5, 5
        ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.40, kit.rgb("#a9acb4")
        ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.58, kit.rgb("#f2efe2")
        links.new(coord.outputs["Object"], noise.inputs["Vector"])
        links.new(noise.outputs[0], ramp.inputs[0])
        links.new(ramp.outputs[0], self.face.inputs["Color"])
        links.new(self.face.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
        disc = unlit(drawn(ring, [tuple(range(96))], None, "moon", mat, smooth=False))
        glow, self.ring = glow_disc("moonglow", "#7f9ae0", 6.5, 3.0)
        disc.location, glow.location = at, (at[0], at[1] - 0.3, at[2])

    def shine(self, light):
        self.face.inputs["Strength"].default_value, self.ring.inputs["Strength"].default_value = 0.25 + 0.75 * light, 0.06 + 0.14 * light


class Fireflies:
    """Fourteen fireflies on closed paths, three of them near the camera. They breathe light and are dark in between."""
    LAND = (11.3, 12.4, 13.9, 15.0)

    def __init__(self, film):
        self.film, gen, self.all = film, random.Random(31), []
        # x, y, z of the middle of the path, how far it wanders, size of its ring of light
        spots = [(0.75, -0.25, 1.05, 0.55, 0.075), (-1.75, -0.20, 0.80, 0.60, 0.075), (-0.35, -0.50, 0.72, 0.70, 0.075), (1.25, -0.45, 0.62, 0.65, 0.075), (-1.05, 0.45, 0.95, 0.90, 0.075), (0.20, 0.60, 1.15, 1.10, 0.075), (1.75, 0.40, 0.95, 0.60, 0.075),
                 (-2.3, 1.7, 0.80, 0.9, 0.08), (0.0, 1.9, 0.62, 1.3, 0.08), (2.2, 1.6, 1.05, 0.9, 0.08), (0.9, 2.2, 1.35, 1.2, 0.08),
                 (-0.55, -2.70, 0.98, 0.34, 0.042), (0.62, -2.95, 1.08, 0.26, 0.036), (0.15, -2.30, 0.86, 0.45, 0.046)]
        shape, faces = lump(5, 2, rough=0)
        for k, (x, y, z, far, r) in enumerate(spots):
            mat = fs.plain(f"glow{k}", "#3a2c10", 0.6)
            fs.principled(mat).inputs["Emission Color"].default_value = kit.rgb("#ffb820")
            near = r / 0.075
            body = drawn((shape * (0.0044 * near, 0.0044 * near, 0.0066 * near)), faces, None, f"fly{k}", mat)
            lamp = fs.link(bpy.data.objects.new(f"flylight{k}", bpy.data.lights.new(f"flylight{k}", "POINT")))
            lamp.data.color, lamp.data.shadow_soft_size = srgb("#ffc04a"), 0.02
            disc, shine = glow_disc(f"halo{k}", "#ffbe1e", r)
            self.all.append(dict(body=body, mat=mat, lamp=lamp, disc=disc, shine=shine, at=(x, y, z), far=far, a=gen.random() * TAU, way=gen.choice((-1, 1)), n=(3, 2, 3, 2, 3, 2, 3, 4, 2, 3, 2, 3, 2, 3)[k], late=TAU * k * 0.381, near=near))

    def step(self, t, host):
        wave = self.film.wave
        for k, fly in enumerate(self.all):
            (x, y, z), a, far = fly["at"], fly["a"], fly["far"]
            at = np.array([x + far * wave(t, fly["way"], a) + 0.14 * far * wave(t, 3, 2 * a), y + min(0.25, 0.4 * far) * wave(t, 1, a + 1.8), z + 0.22 * far * wave(t, 2, a + 0.6) + 0.05 * far * wave(t, 5, a)])
            on, sits = float(ease(0.5 + 0.80 * wave(t, fly["n"], fly["late"]))), 0.0
            if k == 0:
                sits = self.film.spell(t, *self.LAND)
                places = [host.parts[tag].data for tag in host.parts if tag.startswith("brow")]
                p = np.concatenate([np.array([v.co[:] for v in m.vertices]) for m in places])
                seat = np.array(host.root.matrix_world.translation) + host.size * (p.mean(0) + (0.006, -0.010, 0.022))
                at, on = at + (seat - at) * sits, on + (0.80 + 0.20 * wave(t, 16) - on) * sits
            fly["body"].location = fly["disc"].location = at.tolist()
            fly["lamp"].location = (at + (0, -0.02 - 0.09 * sits, 0.03 * sits)).tolist()
            fs.principled(fly["mat"]).inputs["Emission Strength"].default_value = 5 * on
            fly["shine"].inputs["Strength"].default_value = 0.55 * on
            fly["lamp"].data.energy = (0.9 - 0.45 * sits) * on * fly["near"] ** 2


class Snore:
    """Letters that rise from a sleeper with every breath out, turn a little and fade."""

    def __init__(self, film, k, each, size, start, climb, way):
        self.film, self.k, self.size, self.start, self.climb, self.way = film, k, size, np.array(start) * (1, 1, 1), climb, way
        n = film.BREATHS[k]
        self.life, self.all = 0.95 * 16 / n if each == 1 else 1.15 * 16 / n, []
        out = (0.46 - 0.37 * k) % 1.0  # where in the loop the first breath out begins
        x, z = np.array([(-.5, .5), (.5, .5), (.5, .27), (-.10, -.27), (.5, -.27), (.5, -.5), (-.5, -.5), (-.5, -.27), (.10, .27), (-.5, .27)]).T
        verts = [(a * 0.86, y, b) for y in (-0.13, 0.13) for a, b in zip(x, z)]
        faces = [tuple(range(9, -1, -1)), tuple(range(10, 20))] + [(i, (i + 1) % 10, 10 + (i + 1) % 10, 10 + i) for i in range(10)]
        for i in range(n):
            for j in range(each):
                mat = fs.plain(f"letter{k}{i}{j}", "#cfd8f2", 0.45, Emission_Strength=0.16)
                fs.principled(mat).inputs["Emission Color"].default_value = kit.rgb("#c4d2ff")
                mesh = bpy.data.meshes.new("letter")
                mesh.from_pydata(verts, [], faces)
                mesh.materials.append(mat)
                mesh.shade_smooth()
                obj = fs.link(bpy.data.objects.new(f"letter{k}{i}{j}", mesh))
                soft = obj.modifiers.new("soft", "BEVEL")
                soft.width, soft.segments, soft.limit_method, soft.angle_limit = 0.055, 4, "ANGLE", 0.6
                obj.visible_shadow = False
                self.all.append((obj, mat, ((i + out) * 16 / n + 0.62 * j) % 16, 0.72 + 0.28 * j if each > 1 else 1.0, 1.7 * i + 2.6 * j))

    def step(self, t):
        root = np.array((*CAST[self.k][1:3], SOIL))
        for obj, mat, born, big, a in self.all:
            u = ((t - born) % 16) / self.life
            obj.hide_render = u >= 1
            if u >= 1:
                continue
            up = 0.75 * u + 0.25 * float(ease(u))
            obj.location = (root + self.start + (self.way * (0.16 * u + 0.055 * math.sin(4.2 * u + a)), -0.05 * u, self.climb * up)).tolist()
            obj.rotation_euler = (0.10 * math.sin(3 * u + a), 0.22 * math.sin(4.0 * u + a) * self.way, 0.55 * math.sin(3.4 * u + a * 1.3))
            obj.scale = [self.size * big * (0.45 + 0.55 * float(ease(u * 1.7)))] * 3
            fs.principled(mat).inputs["Alpha"].default_value = float(ease(u / 0.14) * (1 - ease((u - 0.58) / 0.42)))


class Moth:
    """A pale green moth crosses from right to left and circles a firefly on its way."""
    FORE = [(0, 0), (.22, .26), (.52, .47), (.84, .58), (1.0, .50), (.93, .30), (.74, .06), (.46, -.10), (.16, -.12)]
    HIND = [(0, -.02), (.18, -.06), (.46, -.08), (.62, -.24), (.61, -.48), (.47, -.70), (.41, -.98), (.47, -1.28), (.42, -1.40), (.32, -1.28), (.28, -.95), (.18, -.64), (.05, -.34)]

    def __init__(self):
        self.root = fs.link(bpy.data.objects.new("moth", None))
        self.mat = kit.material("moth wing", None, 0.62)
        node = fs.principled(self.mat)
        paint = node.inputs["Base Color"].links[0].from_socket
        self.mat.node_tree.links.new(paint, node.inputs["Emission Color"])  # thin wings let some moonlight through
        node.inputs["Emission Strength"].default_value, node.inputs["Sheen Weight"].default_value = 0.055, 0.4
        fur = fs.plain("moth fur", "#e9e2cf", 0.95, Emission_Strength=0.03, Sheen_Weight=0.8)
        fs.principled(fur).inputs["Emission Color"].default_value = kit.rgb("#e9e2cf")
        horn = fs.plain("moth feeler", "#a88a55", 0.8)
        self.wings = []
        for side in (1, -1):
            hinge = fs.link(bpy.data.objects.new(f"hinge{side}", None))
            hinge.parent = self.root
            for line, high, spot in ((self.HIND, 0.0, (0.37, -0.36)), (self.FORE, 0.018, (0.55, 0.26))):
                self.wing(line, high, spot, side).parent = hinge
            self.wings.append((hinge, side))
        ball, faces = lump(3, 4, rough=0.10)
        rings = 1 + 0.05 * np.sin(38 * ball[:, 1:2])
        body = drawn(ball * (0.085, 0.36, 0.080) * np.hstack([rings, np.ones_like(rings), rings]) * (1 - 0.35 * np.clip(-ball[:, 1:2], 0, 1)) + (0, -0.08, 0.01), faces, None, "moth body", fur)
        chest = drawn(ball * (0.105, 0.15, 0.10) + (0, 0.10, 0.02), faces, None, "moth chest", fur)
        hair = []
        for side in (1, -1):  # feathered feelers
            for i in range(9):
                u = i / 8
                x, y = side * (0.03 + 0.17 * u), 0.22 + 0.20 * u - 0.05 * u * u
                for way in (1, -1):
                    hair.append([(x, y, 0.05), (x + side * 0.012, y + 0.010, 0.05), (x + side * (0.02 + 0.02 * way), y + way * 0.05 * math.sin(math.pi * (0.15 + 0.8 * u)), 0.055)])
        feelers = drawn([q for tri in hair for q in tri], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(hair))], None, "feelers", horn, smooth=False)
        for part in (body, chest, feelers):
            part.parent = self.root
        self.parts = [body, chest, feelers, *[c for h, _ in self.wings for c in h.children]]
        self.root.scale = [0.078] * 3

    def wing(self, line, high, spot, side):
        """A wing from its outline: smooth edge, arched, with veins from the shoulder, a dark front edge and an eyespot."""
        p, edge, n = np.array(line, float), [], 9
        for i in range(len(p)):  # a round curve through the corner points
            a, b, c, d = (p[(i + k) % len(p)] for k in (-1, 0, 1, 2))
            for t in np.arange(n) / n:
                edge.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
        edge, rows = np.array(edge), 26
        m, root = len(edge), np.array([0.02, 0.0 if high else -0.06])
        far = (np.arange(rows + 1) / rows) ** 0.8
        flat = root + far[:, None, None] * (edge - root)[None]
        way = np.arctan2(edge[:, 1] - root[1], edge[:, 0] - root[0])
        length = np.linalg.norm(flat - root, axis=2)
        vein = np.exp(-(np.sin(way * 7.5) / 0.16) ** 2)[None] * np.clip(length / 0.12, 0, 1)
        z = high + 0.13 * flat[..., 0] * (1 - 0.8 * flat[..., 0]) + 0.010 * vein + 0.012 * np.sin(9 * length)
        c = np.empty((*z.shape, 3))
        c[:] = srgb("#a9c987")
        mix = lambda color, k: c + (srgb(color) - c) * np.clip(k, 0, 1)[..., None]
        c = mix("#dfe9bd", 0.75 * far[:, None] ** 3 * np.ones_like(z))
        c = mix("#7f9f66", 0.55 * vein)
        c = mix("#f1ead6", 1.1 - length / 0.16)
        if high:
            front = np.zeros(m)
            front[: 4 * n] = 1
            c = mix("#6b3348", (far[:, None] ** 6 * 2.2 - 0.6) * front[None])
        d = np.linalg.norm((flat - np.array(spot)) * (1, 1.25), axis=2)
        for color, r in (("#6b3348", 0.088), ("#e6c45a", 0.066), ("#2a1a22", 0.036)):
            c = mix(color, (r - d) / 0.016)
        k = np.arange(rows * m).reshape(rows, m)
        faces = np.stack([k, np.roll(k, -1, 1), np.roll(k, -1, 1) + m, k + m], -1).reshape(-1, 4)
        points = np.stack([side * flat[..., 0], flat[..., 1], z], -1).reshape(-1, 3)
        return drawn(points, faces, c.reshape(-1, 3), "moth wing", self.mat)

    def where(self, t):
        x = float(track([(0.5, 2.75), (2.7, 0.10), (4.7, -0.30), (7.3, -2.85)], t))
        ring = float(ease((t - 1.9) / 0.9) * (1 - ease((t - 4.5) / 0.9)))
        a = TAU * 0.80 * (t - 2.2)
        return np.array([x + 0.20 * ring * math.cos(a), -0.62 + 0.20 * ring * math.sin(a) + 0.05 * math.sin(7 * t), 0.98 + 0.10 * math.sin(2.1 * t) + 0.045 * math.sin(10.3 * t) + 0.03 * math.sin(17.0 * t + 1)])

    def step(self, t):
        gone = not 0.5 < t < 7.3
        for part in self.parts:
            part.hide_render = gone
        if gone:
            return
        at, way = self.where(t), self.where(t + 0.06) - self.where(t - 0.06)
        self.root.location = at.tolist()
        self.root.rotation_euler = (0.85, 0.30 * math.sin(3.1 * t), math.atan2(way[1], way[0]) - math.pi / 2)
        beat = 0.35 + 0.95 * math.sin(TAU * 5.3 * t)
        for hinge, side in self.wings:
            hinge.rotation_euler = (0, -side * beat, 0)


class Falling:
    """One falling star, behind the crowns."""

    def __init__(self):
        mat, self.shine = shining("falling", "#dfe8ff", 6.5, 2.2, along="x")
        n = 24
        line = [(6.5 * i / n, 0, w * 0.026 * (1 - i / n) ** 0.7) for w in (1, -1) for i in range(n + 1)]
        self.obj = unlit(drawn(line, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], None, "falling", mat, smooth=False))
        self.a, self.b = np.array((1.5, 57.0, 13.2)), np.array((-21.5, 57.0, 6.6))
        way = self.a - self.b
        self.obj.rotation_euler = (0, -math.atan2(way[2], way[0]), 0)

    def step(self, t):
        u = (t - 14.6) / 1.0
        self.obj.hide_render = not 0 < u < 1
        if 0 < u < 1:
            self.obj.location = (self.a + (self.b - self.a) * u).tolist()
            self.shine.inputs["Strength"].default_value = 1.1 * float(ease(u / 0.2) * (1 - ease((u - 0.6) / 0.4)))


def stars(stage):
    """Stars as points very far away: many faint ones, few bright ones, a little colour. They stand still."""
    rng = np.random.default_rng(77)
    n, far = 800, 60.0
    x, z = rng.uniform(-34, 34, n), rng.uniform(4, 34, n)
    size = 0.009 + 0.020 * rng.random(n) ** 6
    ball, faces = lump(5, 1, rough=0)
    for k, (tint, power) in enumerate((("#ffffff", 2.2), ("#cfdcff", 1.8), ("#ffe9cf", 1.5))):
        own = np.arange(n) % 3 == k
        mat = fs.plain(f"star{k}", "#000000", 1.0, Emission_Strength=power)
        fs.principled(mat).inputs["Emission Color"].default_value = kit.rgb(tint)
        m = int(own.sum())
        pts = (ball[None] * size[own][:, None, None] + np.stack([x[own], np.full(m, far), z[own]], -1)[:, None]).reshape(-1, 3)
        obj = drawn(pts, np.concatenate([faces + i * len(ball) for i in range(m)]), None, f"stars{k}", mat)
        obj.visible_diffuse = obj.visible_shadow = obj.visible_glossy = False


FILMS = {"clear": Clear, "drought": Drought, "flood": Flood, "heat": Heat, "cold": Cold, "smoke": Smoke, "wind": Wind, "hail": Hailstorm, "night": Night}
