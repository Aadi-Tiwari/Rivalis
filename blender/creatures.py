"""Build the bees and butterflies that visit the garden, export them for the web app and render previews.

blender/.venv/Scripts/python blender/creatures.py -- [--no-render] [--cpu] [--out=FILE.glb] [animal ...]

Every animal is modelled in millimetres from its real proportions, then scaled to the size it has in the scene. Wings are
separate named nodes with their origin on the hinge, so the app can beat them. They face -Y here, which the exporter
turns into +Z.
"""
import math
import pathlib
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import plantkit as kit  # noqa: E402

RNG = np.random.default_rng(7)


def lin(code):
    return np.array(kit.rgb(code)[:3])


def spline(points, closed=False, steps=14):
    """A smooth line through the points."""
    p = np.asarray(points, float)
    n = len(p)
    out = []
    for i in range(n if closed else n - 1):
        a, b, c, d = (p[(i + k) % n] if closed else p[min(max(i + k, 0), n - 1)] for k in (-1, 0, 1, 2))
        t = np.arange(steps)[:, None] / steps
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed:
        out.append(p[-1:])
    return np.concatenate(out)


# --- meshes -----------------------------------------------------------------

class Shape:
    """Points, faces, colours, flat texture places and optional soft normals, in millimetres."""

    def __init__(self):
        self.v, self.f, self.c, self.uv, self.n = [], [], [], [], []

    def add(self, v, f, c, uv=None, n=None):
        base = sum(len(a) for a in self.v)
        v = np.asarray(v, float)
        self.v.append(v)
        self.f += [tuple(int(base + i) for i in face) for face in f]
        c = np.asarray(c, float)
        self.c.append(np.broadcast_to(c, (len(v), 3)) if c.ndim == 1 else c)
        self.uv.append(np.zeros((len(v), 2)) if uv is None else np.asarray(uv, float))
        self.n.append(np.zeros((len(v), 3)) if n is None else np.asarray(n, float))

    def to_object(self, name, mat, parent, scale, hinge=(0, 0, 0)):
        v = (np.concatenate(self.v) - np.asarray(hinge)) * scale
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(v.tolist(), [], self.f)
        colors = np.ones((len(v), 4))
        colors[:, :3] = np.clip(np.concatenate(self.c), 0, 1)
        mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT").data.foreach_set("color", colors.ravel())
        uv = np.concatenate(self.uv)
        corners = np.empty(len(mesh.loops), int)
        mesh.loops.foreach_get("vertex_index", corners)
        mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", uv[corners].ravel())
        mesh.materials.append(mat)
        mesh.shade_smooth()
        given = np.concatenate(self.n)
        soft = np.linalg.norm(given, axis=1) > 0.5
        if soft.any():
            own = np.empty(len(v) * 3)
            mesh.vertex_normals.foreach_get("vector", own)
            mesh.normals_split_custom_set_from_vertices(np.where(soft[:, None], given, own.reshape(-1, 3)).tolist())
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = parent
        obj.location = Vector(hinge) * scale
        return obj


def ball(shape, centre, radii, paint, rows=18, sides=26, squash=None):
    """An egg shape. `paint(unit)` colours points on the unit ball, `squash(unit)` bends it."""
    th = np.linspace(0, np.pi, rows + 1)
    ph = np.arange(sides + 1) / sides * 2 * np.pi
    unit = np.stack([np.outer(np.sin(th), np.cos(ph)), np.outer(np.sin(th), np.sin(ph)), np.outer(np.cos(th), np.ones(sides + 1))], -1).reshape(-1, 3)
    at = unit * np.asarray(radii)
    if squash is not None:
        at = squash(unit, at)
    w = sides + 1
    f = [(i * w + k, (i + 1) * w + k, (i + 1) * w + k + 1, i * w + k + 1) for i in range(rows) for k in range(sides)]
    uv = np.stack([np.tile(np.arange(w) / sides, rows + 1), np.repeat(np.arange(rows + 1) / rows, w)], -1)
    shape.add(at + np.asarray(centre), f, paint(unit) if callable(paint) else np.asarray(paint), uv)
    return at + np.asarray(centre), unit


def pipe(shape, points, radii, colors, sides=8, flat=1.0):
    """A tube through the points, closed at both ends. `flat` below 1 makes it a strap."""
    p = np.asarray(points, float)
    r = np.broadcast_to(np.asarray(radii, float), len(p))
    tan = np.gradient(p, axis=0)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True) + 1e-12
    ref = np.array([0.31, 0.2, 0.93])
    if abs(tan[0] @ ref) > 0.9:
        ref = np.array([1.0, 0.1, 0.0])
    v = []
    for i in range(len(p)):
        a = np.cross(tan[i], ref)
        a /= np.linalg.norm(a)
        b = np.cross(tan[i], a)
        ref = np.cross(a, tan[i]) if i else ref
        ph = np.arange(sides) / sides * 2 * np.pi
        v.append(p[i] + (np.outer(np.cos(ph), a) + np.outer(np.sin(ph), b) * flat) * r[i])
    v = np.concatenate(v)
    f = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(len(p) - 1) for k in range(sides)]
    f += [tuple(range(sides))[::-1], tuple((len(p) - 1) * sides + k for k in range(sides))]
    c = np.asarray(colors, float)
    shape.add(v, f, c if c.ndim == 1 else np.repeat(c, sides, 0))
    return v


def hairs(shape, roots, normals, length, width, root, tip, sweep=(0, 0, 0), wild=0.45, spread=0.12):
    """One thin blade per hair. They take the light of the skin below, so the coat reads as soft, not as needles."""
    n = len(roots)
    away = normals + RNG.normal(0, wild, (n, 3)) + np.asarray(sweep)
    away /= np.linalg.norm(away, axis=1, keepdims=True)
    side = np.cross(away, RNG.normal(0, 1, (n, 3)))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    long = np.broadcast_to(length, n) * RNG.uniform(0.6, 1.25, n)
    v = np.stack([roots - side * width / 2, roots + side * width / 2, roots + away * long[:, None]], 1).reshape(-1, 3)
    tone = RNG.normal(1, spread, (n, 1))
    a, b = np.broadcast_to(root, (n, 3)) * tone, np.broadcast_to(tip, (n, 3)) * tone
    c = np.stack([a, a, b], 1).reshape(-1, 3)
    soft = normals * 0.75 + away * 0.45
    soft /= np.linalg.norm(soft, axis=1, keepdims=True)
    shape.add(v, np.arange(n * 3).reshape(-1, 3).tolist(), c, None, np.repeat(soft, 3, 0))


def on_ball(n, centre, radii, keep=None):
    """Random places on an egg shape, with their normals."""
    u = RNG.normal(0, 1, (n * 3, 3))
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    if keep is not None:
        u = u[keep(u)]
    u = u[:n]
    nor = u / np.asarray(radii)
    return u * np.asarray(radii) + np.asarray(centre), nor / np.linalg.norm(nor, axis=1, keepdims=True), u


# --- materials --------------------------------------------------------------

def image(name, rgba):
    tall, wide = rgba.shape[:2]
    pic = bpy.data.images.new(name, wide, tall, alpha=rgba.shape[2] == 4)
    full = np.ones((tall, wide, 4), np.float32)
    full[..., : rgba.shape[2]] = np.clip(rgba, 0, 1)
    c = full[..., :3]  # Colours are mixed as light, but a picture file holds them the way a screen does.
    full[..., :3] = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
    pic.pixels.foreach_set(full.ravel())
    pic.pack()
    return pic


def material(name, roughness, picture=None, coat=0.0, clear=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.08
    tint = nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Color"
    if picture is None:
        links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image(name, picture)
        blend = nodes.new("ShaderNodeMix")
        blend.data_type, blend.blend_type = "RGBA", "MULTIPLY"
        blend.inputs[0].default_value = 1.0
        links.new(tex.outputs["Color"], blend.inputs[6])
        links.new(tint.outputs["Color"], blend.inputs[7])
        links.new(blend.outputs[2], bsdf.inputs["Base Color"])
        if clear:
            links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
            mat.surface_render_method = "BLENDED"
    return mat


# --- painted wings ----------------------------------------------------------

class Wing:
    """A wing seen flat: `out` from the body to the tip and `fwd` toward the head. Painted once, used on both sides."""

    def __init__(self, outline, size=640, steps=12):
        self.edge = spline(outline, True, steps)
        low, high = self.edge.min(0), self.edge.max(0)
        self.low, self.span = low - 0.02, float((high - low).max() + 0.04)
        g = (np.arange(size) + 0.5) / size * self.span
        self.x, self.y = np.meshgrid(g + self.low[0], g + self.low[1])
        self.size = size
        self.rim = self.far(np.vstack([self.edge, self.edge[:1]]))
        self.inside = self.within(self.edge)
        self.rgb = np.ones((size, size, 3))

    def far(self, line):
        """Distance from every pixel to a line."""
        line = np.asarray(line, float)
        best = np.full(self.x.shape, 9.0)
        for a, b in zip(line[:-1], line[1:]):
            d = b - a
            t = np.clip(((self.x - a[0]) * d[0] + (self.y - a[1]) * d[1]) / (d @ d + 1e-12), 0, 1)
            best = np.minimum(best, np.hypot(self.x - a[0] - d[0] * t, self.y - a[1] - d[1] * t))
        return best

    def within(self, poly):
        odd = np.zeros(self.x.shape, bool)
        for (ax, ay), (bx, by) in zip(poly, np.roll(poly, -1, 0)):
            if ay == by:
                continue
            odd ^= ((ay > self.y) != (by > self.y)) & (self.x < (bx - ax) * (self.y - ay) / (by - ay) + ax)
        return odd

    def lay(self, color, mask):
        mask = np.clip(mask, 0, 1)[..., None]
        self.rgb = self.rgb * (1 - mask) + np.asarray(color) * mask

    def soft(self, distance, reach, blur=0.004):
        """1 where the distance is under `reach`, with a feathered edge like real scales."""
        return np.clip((np.asarray(reach) - distance) / blur + 0.5, 0, 1)

    def veins(self, lines, color, thick, taper=0.4, strength=1.0):
        for line in lines:
            p = spline(line, False, 10)
            along = np.linspace(1, taper, len(p) - 1)
            for a, b, w in zip(p[:-1], p[1:], along):
                self.lay(color, self.soft(self.far([a, b]), thick * w) * strength)

    def spots(self, places, radius, color, stretch=1.0, blur=0.006):
        for (x, y), r in zip(places, np.broadcast_to(radius, len(places))):
            self.lay(color, self.soft(np.hypot((self.x - x) * stretch, self.y - y), r, blur))

    def margin(self, start, stop, count, inset):
        """Places evenly spread along the edge between two points, a little way in."""
        i, j = (int(np.argmin(np.hypot(*(self.edge - np.asarray(p)).T))) for p in (start, stop))
        run = self.edge[i:j + 1] if i < j else np.vstack([self.edge[i:], self.edge[:j + 1]])
        along = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(run, axis=0).T))])
        at = np.stack([np.interp((np.arange(count) + 0.5) / count * along[-1], along, run[:, k]) for k in (0, 1)], -1)
        tan = np.stack([np.interp((np.arange(count) + 0.5) / count * along[-1], along, np.gradient(run[:, k])) for k in (0, 1)], -1)
        nor = np.stack([-tan[:, 1], tan[:, 0]], -1)
        nor /= np.linalg.norm(nor, axis=1, keepdims=True)
        mid = self.edge.mean(0)
        nor *= np.sign(((mid - at) * nor).sum(1))[:, None]
        return at + nor * inset

    def scales(self, amount=0.10):
        """Rows of tiny scales and the faint streaks between them."""
        speck = RNG.random((self.size, self.size))
        streak = np.sin(np.arctan2(self.y, self.x + 0.15) * 260) * 0.5 + 0.5
        self.rgb *= (1 - amount + amount * (speck * 1.2 + streak * 0.8))[..., None]

    def mesh(self, camber, grid=0.075):
        """The outline filled with a loose net of points, gently bowed."""
        ring = self.edge[::2]
        g = np.arange(-1, 1.2, grid)
        gx, gy = np.meshgrid(g, g)
        inner = np.stack([gx.ravel(), gy.ravel()], -1)
        keep = [p for p in inner if self._deep(p, ring) > grid * 0.45]
        points = [Vector(p) for p in np.vstack([ring, keep])] if keep else [Vector(p) for p in ring]
        n = len(ring)
        out = delaunay_2d_cdt(points, [(i, (i + 1) % n) for i in range(n)], [list(range(n))], 1, 1e-6)
        flat = np.array([list(p) for p in out[0]])
        uv = (flat - self.low) / self.span
        lift = camber(flat[:, 0], flat[:, 1])
        return np.column_stack([flat, lift]), out[2], uv

    @staticmethod
    def _deep(p, ring):
        x, y = p
        odd = False
        for (ax, ay), (bx, by) in zip(ring, np.roll(ring, -1, 0)):
            if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
                odd = not odd
        return float(np.hypot(*(ring - p).T).min()) if odd else -1.0


def hang(parent, name, wing, mat, long, hinge, scale, camber, tilt=0.0, sweep=0.0):
    """Hang the same wing on both sides, each turning on its own hinge."""
    flat, faces, uv = wing.mesh(camber)
    c, s = math.cos(sweep), math.sin(sweep)
    flat = np.column_stack([flat[:, 0] * c + flat[:, 1] * s, flat[:, 1] * c - flat[:, 0] * s, flat[:, 2]])
    for side, tag in ((1, "l"), (-1, "r")):
        s = Shape()
        v = np.column_stack([flat[:, 0] * side, -flat[:, 1] * math.cos(tilt), flat[:, 2] + flat[:, 1] * math.sin(tilt)]) * long
        s.add(v + np.array([hinge[0] * side, hinge[1], hinge[2]]), [f if side < 0 else f[::-1] for f in faces], (1, 1, 1), uv)
        s.to_object(f"{name}_{tag}", mat, parent, scale, (hinge[0] * side, hinge[1], hinge[2]))


# --- honeybee ---------------------------------------------------------------

def leg(shape, points, thick, color, foot, spines=0, spine_color=None):
    """Thigh, shin and a jointed foot."""
    p = np.asarray(points, float)
    for i in range(len(p) - 1):
        t = np.linspace(0, 1, 7)[:, None]
        w = thick[i] * (0.72 + 0.42 * np.sin(np.pi * t[:, 0]) ** 0.8)
        pipe(shape, p[i] + (p[i + 1] - p[i]) * t, w, color if i < len(p) - 2 else foot, 7)
    if spines:
        i = RNG.integers(1, len(p) - 1, spines)
        t = RNG.random((spines, 1))
        at = p[i] + (p[i + 1] - p[i]) * t
        out = RNG.normal(0, 1, (spines, 3))
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        hairs(shape, at, out, thick[0] * 2.4, thick[0] * 0.22, spine_color, spine_color, wild=0.2)


def bee_wing(outline, veins):
    w = Wing(outline, 512)
    membrane, vein = lin("#d9cdb4"), lin("#4a2d14")
    alpha = np.full(w.x.shape, 0.20) + 0.10 * np.clip(1 - w.rim / 0.03, 0, 1)
    w.lay(membrane, np.ones(w.x.shape))
    w.lay(lin("#c8a77a"), np.clip(1 - w.x / 0.35, 0, 1) * 0.6)
    for line, thick in veins:
        d = w.far(spline(line, False, 10))
        hit = w.soft(d, thick, 0.006)
        w.lay(vein, hit)
        alpha = np.maximum(alpha, hit * 0.9)
    front = w.soft(w.far(spline(outline[:6], False, 10)), 0.012, 0.006)
    w.lay(vein, front)
    alpha = np.maximum(alpha, front * 0.92)
    return w, np.dstack([w.rgb, alpha])


def fan(parent, name, mat, long, hinge, scale, side, tag):
    """What the eye sees of a wing that beats 230 times a second: the whole path at once."""
    s = Shape()
    a = np.linspace(-0.62, 0.95, 15)
    r = np.linspace(0.06, 1, 9)
    v, uv = [], []
    for i, t in enumerate(a):
        for q in r:
            chord = 0.16 * math.sin(math.pi * min(1, q * 1.02)) + 0.03
            v.append([q * math.cos(t) * side, chord * math.sin(3 * t) - 0.05, q * math.sin(t)])
            uv.append([i / 14, q])
    w = len(r)
    f = [(i * w + k, i * w + k + 1, (i + 1) * w + k + 1, (i + 1) * w + k) for i in range(14) for k in range(w - 1)]
    s.add(np.array(v) * long + np.array([hinge[0] * side, hinge[1], hinge[2]]), f, (1, 1, 1), uv)
    s.to_object(f"{name}_{tag}", mat, parent, scale, (hinge[0] * side, hinge[1], hinge[2]))


def honeybee(m):
    root = kit.empty("bee")
    k = 0.088 / 14
    dark, amber, tan, pale = lin("#24140a"), lin("#b8701f"), lin("#b8843a"), lin("#ecd39a")
    skin, coat, shine = Shape(), Shape(), Shape()

    ball(skin, (0, 0, 0), (2.05, 2.25, 1.95), lin("#5a3a1a"), 14, 20)

    def head_shape(u, at):
        # Wide at the eyes, drawn in toward the jaws.
        at[:, 0] *= 0.80 + 0.28 * np.clip(u[:, 2] + 0.35, -0.6, 0.7)
        at[:, 1] -= 0.25 * np.clip(-u[:, 2], 0, 1)
        return at
    head = np.array([0, -3.15, -0.45])
    ball(skin, head, (1.95, 1.0, 1.75), dark * 1.3, 16, 22, head_shape)
    for s in (1, -1):
        ball(shine, head + [1.42 * s, 0.05, 0.18], (0.62, 0.78, 1.22), lin("#120c0a"), 14, 16)
        ball(shine, head + [0.34 * s, -0.62, 1.42], (0.15, 0.12, 0.13), lin("#2a1810"), 6, 8)
        # The feeler goes up from the face, then bends forward at the elbow.
        a = head + np.array([0.42 * s, -0.95, 0.15])
        b = a + np.array([0.55 * s, -0.85, 1.05])
        pipe(skin, [a, (a + b) / 2, b], [0.13, 0.12, 0.13], dark, 7)
        tip = b + np.array([0.75 * s, -1.9, -0.95])
        t = np.linspace(0, 1, 23)[:, None]
        rings = 0.135 + 0.018 * np.cos(np.arange(23) * np.pi)
        pipe(skin, b + (tip - b) * t + np.array([0, 0, 0.32]) * np.sin(np.pi * t), rings, lin("#3a2212"), 8)
        pipe(skin, head + np.array([[0.62 * s, -0.55, -1.35], [0.5 * s, -0.95, -1.75], [0.12 * s, -1.05, -2.0]]), [0.22, 0.2, 0.08], lin("#5a2f12"), 7)
    ball(shine, head + [0, -0.66, 1.5], (0.15, 0.12, 0.13), lin("#2a1810"), 6, 8)
    pipe(skin, head + np.array([[0, -0.5, -1.4], [0, -0.8, -2.3], [0, -0.55, -3.1]]), [0.2, 0.13, 0.05], lin("#6b3714"), 7)

    # Six plates that slide over one another, each amber in front and dark behind, ending in a point.
    rows, sides = 78, 28
    t = np.linspace(0, 1, rows)
    plate = np.clip(t * 6.0, 0, 5.999)
    part = plate % 1
    girth = 2.42 * np.sin(np.pi * np.clip(t * 0.93 + 0.07, 0, 1)) ** 0.62 * (1 - 0.30 * t ** 3)
    girth = girth * (1 + 0.035 * part) + 0.02
    mid = np.stack([np.zeros(rows), 1.9 + 7.6 * t, 0.05 - 0.15 * t - 1.5 * t ** 2.2], -1)
    ph = np.arange(sides + 1) / sides * 2 * np.pi
    v = np.stack([mid[:, None, 0] + np.outer(girth, np.sin(ph)), np.repeat(mid[:, 1:2], sides + 1, 1), mid[:, None, 2] + np.outer(girth * 0.92, np.cos(ph))], -1).reshape(-1, 3)
    band = np.array([0.80, 0.66, 0.58, 0.40, 0.18, 0.0])[plate.astype(int)]
    under = np.clip(-np.cos(ph) * 1.6, 0, 1)
    mixd = np.clip((band - part) / 0.10 + 0.5, 0, 1)[:, None] * np.ones(sides + 1)
    c = dark * 0.75 + (amber - dark * 0.75) * mixd[..., None]
    c = c * (1 - 0.35 * under[None, :, None]) + amber * 0.6 * 0.35 * under[None, :, None]
    w = sides + 1
    shine.add(v, [(i * w + q, i * w + q + 1, (i + 1) * w + q + 1, (i + 1) * w + q) for i in range(rows - 1) for q in range(sides)], c.reshape(-1, 3))
    # A felt of pale hair along the front of every plate.
    for i in range(1, 6):
        n = 300
        a = RNG.uniform(0, 2 * np.pi, n)
        at = i / 6 + RNG.uniform(0.004, 0.05, n)
        g, y, z = (np.interp(at, t, q) for q in (girth, mid[:, 1], mid[:, 2]))
        nor = np.stack([np.sin(a), np.full(n, 0.1), np.cos(a)], -1)
        hairs(coat, np.stack([np.sin(a) * g, y, z + np.cos(a) * g * 0.92], -1), nor, 0.36, 0.05, tan, pale, (0, 2.6, 0), 0.16)
    n = 420
    a, at = RNG.uniform(0, 2 * np.pi, n), RNG.uniform(0.0, 0.97, n)
    g, y, z = (np.interp(at, t, q) for q in (girth, mid[:, 1], mid[:, 2]))
    hairs(coat, np.stack([np.sin(a) * g, y, z + np.cos(a) * g * 0.92], -1), np.stack([np.sin(a), 0 * a, np.cos(a)], -1), 0.38, 0.035, tan * 0.7, tan, (0, 2.2, 0), 0.2)

    # The coat: dense and long on the back, thin where the wings sit.
    p, nor, u = on_ball(4600, (0, 0, 0), (2.05, 2.25, 1.95))
    hairs(coat, p, nor, 0.80, 0.088, lin("#b98d50"), lin("#f0d6a2"), (0, 0.45, 0.1), 0.30, 0.10)
    p, nor, u = on_ball(1300, head + [0, 0.1, 0.1], (1.6, 0.95, 1.65), lambda u: (np.abs(u[:, 0]) < 0.72))
    hairs(coat, p, nor, 0.5, 0.055, lin("#a87c42"), lin("#e6c88e"), (0, -0.1, 0.3), 0.32, 0.10)
    ball(skin, (0, 1.95, 0.1), (0.95, 0.8, 0.95), dark, 8, 12)

    # The hind pair carries a load of pollen on the shin. All six hang a little, as they do in flight.
    brown = lin("#2c190c")
    for s in (1, -1):
        for i, y in enumerate((-1.25, -0.05, 1.15)):
            hip = np.array([1.0 * s, y, -1.35])
            knee = hip + np.array([1.25 * s, (-0.8, 0.2, 1.0)[i], -0.45])
            shin = knee + np.array([0.45 * s, (-0.6, 0.6, 1.7)[i], -1.75])
            toe = shin + np.array([0.25 * s, (-0.2, 0.5, 1.1)[i], -0.8])
            end = toe + np.array([0.1 * s, (0.1, 0.35, 0.5)[i], -0.4])
            leg(skin, [hip, knee, shin, toe, end], [0.30, 0.27 if i < 2 else 0.36, 0.2, 0.09], brown, lin("#4a2a12"), 46, lin("#8a5a26"))
            if i == 2:
                load = knee * 0.35 + shin * 0.65 + np.array([0.28 * s, 0.05, 0.05])
                ball(skin, load, (0.52, 0.66, 0.86), lambda u: lin("#e09a1c") * (0.72 + 0.5 * RNG.random((len(u), 1))), 9, 12,
                     lambda u, at: at * (1 + RNG.normal(0, 0.06, (len(u), 1)) * (np.abs(u[:, 2:3]) < 0.98)))
    skin.to_object("bee_skin", m["skin"], root, k)
    shine.to_object("bee_shine", m["shine"], root, k)
    coat.to_object("bee_coat", m["hair"], root, k)

    fore, fore_rgba = bee_wing(
        [(0, 0.02), (0.25, 0.085), (0.55, 0.14), (0.82, 0.155), (0.95, 0.12), (1.0, 0.03), (0.95, -0.07), (0.80, -0.15), (0.58, -0.17), (0.36, -0.13), (0.15, -0.06), (0, -0.02)],
        [([(0, 0), (0.3, 0.075), (0.62, 0.12)], 0.010), ([(0, 0), (0.25, 0.03), (0.42, 0.035)], 0.009), ([(0.42, 0.035), (0.44, 0.10)], 0.007), ([(0, -0.01), (0.3, -0.05), (0.56, -0.12)], 0.008),
         ([(0.42, 0.035), (0.6, 0.02), (0.78, -0.03), (0.86, -0.08)], 0.006), ([(0.6, 0.02), (0.63, 0.115)], 0.006), ([(0.62, 0.12), (0.8, 0.085), (0.93, 0.09)], 0.006),
         ([(0.72, 0.0), (0.77, 0.09)], 0.005), ([(0.42, 0.035), (0.46, -0.05), (0.42, -0.085)], 0.006), ([(0.46, -0.05), (0.66, -0.07), (0.78, -0.12)], 0.005), ([(0.64, 0.015), (0.67, -0.07)], 0.005)])
    hind, hind_rgba = bee_wing(
        [(0, 0.02), (0.3, 0.10), (0.62, 0.13), (0.88, 0.10), (0.99, 0.02), (0.94, -0.09), (0.75, -0.18), (0.5, -0.20), (0.25, -0.15), (0.06, -0.07)],
        [([(0, 0), (0.35, 0.05), (0.7, 0.06), (0.9, 0.03)], 0.010), ([(0, -0.01), (0.3, -0.05), (0.6, -0.12)], 0.009), ([(0.44, 0.055), (0.42, -0.075)], 0.007), ([(0.42, -0.03), (0.75, -0.06)], 0.006)])
    bow = lambda x, y: 0.05 * np.sin(np.pi * np.clip(x, 0, 1)) - 0.12 * y ** 2 + 0.012 * np.sin(x * 26 + y * 18)  # noqa: E731
    hang(root, "bee_fore", fore, material("bee_fore", 0.18, fore_rgba, clear=True), 9.6, (1.35, 0.1, 1.35), k, bow, 0.12)
    hang(root, "bee_hind", hind, material("bee_hind", 0.18, hind_rgba, clear=True), 6.6, (1.35, 1.15, 1.2), k, bow, 0.12)

    size = 128
    v, u = np.meshgrid(np.linspace(0, 1, size), np.linspace(0, 1, size), indexing="ij")
    ends = 0.42 + 0.58 * np.abs(u * 2 - 1) ** 2.2
    haze = ends * np.clip(v * 3, 0, 1) * np.clip((1 - v) * 9, 0, 1) * (0.86 + 0.14 * np.sin(v * 70)) * 0.30 * np.clip(np.minimum(u, 1 - u) * 9, 0, 1)
    blur = material("bee_blur", 0.4, np.dstack([np.broadcast_to(lin("#e6dcc8"), (size, size, 3)), haze]), clear=True)
    for s, tag in ((1, "l"), (-1, "r")):
        fan(root, "bee_blur", blur, 9.6, (1.35, 0.3, 1.3), k, s, tag)
    return root


# --- butterflies ------------------------------------------------------------

def butterfly(name, m, span, fore, hind, body, stripe, fuzz, legs):
    """`span` is the length of a front wing in the scene."""
    root = kit.empty(name)
    long = 48.0
    k = span / long
    skin, coat, shine = Shape(), Shape(), Shape()
    ball(skin, (0, 0, 0), (2.5, 4.6, 2.6), body, 14, 18)
    rows, sides = 60, 16
    t = np.linspace(0, 1, rows)
    girth = 2.0 * np.sin(np.pi * np.clip(t * 0.9 + 0.09, 0, 1)) ** 0.6 * (1 - 0.28 * t) * (1 + 0.035 * np.sin(t * 9 * 2 * np.pi)) + 0.03
    ph = np.arange(sides + 1) / sides * 2 * np.pi
    y, z = 3.4 + 17.5 * t, 0.2 - 1.9 * t ** 2
    v = np.stack([np.outer(girth, np.sin(ph)), np.repeat(y[:, None], sides + 1, 1), z[:, None] + np.outer(girth, np.cos(ph))], -1).reshape(-1, 3)
    c = np.broadcast_to(body, (rows, sides + 1, 3)).copy()
    side_line = np.exp(-((np.abs(np.sin(ph)) - 0.92) / 0.16) ** 2) * (np.cos(ph) > -0.6)
    c = c + (stripe - body) * side_line[None, :, None]
    c *= (0.82 + 0.18 * np.cos(t * 9 * 2 * np.pi))[:, None, None]
    w = sides + 1
    skin.add(v, [(i * w + q, i * w + q + 1, (i + 1) * w + q + 1, (i + 1) * w + q) for i in range(rows - 1) for q in range(sides)], c.reshape(-1, 3))
    head = np.array([0, -5.5, 0.1])
    ball(skin, head, (1.6, 1.4, 1.5), body, 10, 14)
    for s in (1, -1):
        ball(shine, head + [1.15 * s, -0.25, 0.1], (0.85, 1.0, 1.05), lin("#1a120e"), 10, 12)
        at = np.linspace(0, 1, 26)[:, None]
        reach = head + np.array([0.6 * s, -0.9, 1.1]) + np.array([7.5 * s, -15.5, 5.2]) * at + np.array([0, 0, 1.6]) * np.sin(np.pi * at)
        thick = 0.13 + 0.34 * np.exp(-((at[:, 0] - 0.95) / 0.055) ** 2)
        pipe(skin, reach, thick, np.where(at > 0.985, stripe, lin("#1a1310")), 7)
        hairs(coat, *on_ball(60, head + [0.35 * s, -1.2, -0.9], (0.4, 0.9, 0.7))[:2], 0.9, 0.12, body, fuzz, (0, -0.6, 0), 0.3)
    curl = np.linspace(0, 2.4 * 2 * np.pi, 60)
    coil = 1.35 * np.exp(-curl * 0.085)
    pipe(skin, np.stack([0 * curl, head[1] - 1.3 - coil * np.sin(curl), head[2] - 1.9 + coil * np.cos(curl) - 1.35 + 0.9], -1), 0.16, lin("#2a1a10"), 6)
    p, nor, _ = on_ball(1500, (0, 0, 0), (2.5, 4.6, 2.6))
    hairs(coat, p, nor, 1.9, 0.17, fuzz * 0.6, fuzz, (0, 0.7, 0.1), 0.35)
    p, nor, _ = on_ball(260, head, (1.6, 1.4, 1.5), lambda u: np.abs(u[:, 0]) < 0.7)
    hairs(coat, p, nor, 1.1, 0.14, fuzz * 0.6, fuzz, (0, 0.1, 0.2), 0.35)
    n = 420
    a, at = RNG.uniform(0, 2 * np.pi, n), RNG.uniform(0, 0.6, n) ** 1.4
    g = np.interp(at, t, girth)
    hairs(coat, np.stack([np.sin(a) * g, np.interp(at, t, y), np.interp(at, t, z) + np.cos(a) * g], -1), np.stack([np.sin(a), 0 * a, np.cos(a)], -1), 1.3, 0.14, fuzz * 0.6, fuzz, (0, 1.6, 0), 0.25)
    for s in (1, -1):
        for y0, out, ahead in ((-2.2, 4.2, -5.0), (0.2, 5.6, -0.6), (2.0, 5.2, 4.4)):
            hip = np.array([1.1 * s, y0, -2.0])
            knee = hip + np.array([out * 0.55 * s, ahead * 0.45, 0.2])
            shin = hip + np.array([out * 0.85 * s, ahead * 0.85, -3.6])
            toe = hip + np.array([out * s, ahead * 1.15, -5.6])
            leg(skin, [hip, knee, shin, toe], [0.34, 0.26, 0.17], legs, legs)
    skin.to_object(f"{name}_skin", m["skin"], root, k)
    shine.to_object(f"{name}_shine", m["shine"], root, k)
    coat.to_object(f"{name}_coat", m["hair"], root, k)
    bow = lambda x, y: 0.035 * np.sin(np.pi * np.clip(x, 0, 1.1)) - 0.05 * np.clip(-y, 0, 1) ** 2 + 0.006 * np.sin(np.arctan2(y, x + 0.1) * 38)  # noqa: E731
    hang(root, f"{name}_fore", fore, material(f"{name}_fore", 0.72, fore.rgb), long, (1.0, -1.7, 1.7), k, bow, sweep=0.16)
    hang(root, f"{name}_hind", hind, material(f"{name}_hind", 0.72, hind.rgb), long, (0.9, 1.6, 1.35), k, bow, sweep=0.05)
    return root


FORE_EDGE = [(0, 0.02), (0.2, 0.145), (0.45, 0.295), (0.7, 0.435), (0.89, 0.53), (0.975, 0.55), (1.0, 0.505), (0.965, 0.38), (0.90, 0.24), (0.845, 0.11), (0.79, -0.015), (0.72, -0.085), (0.58, -0.10), (0.4, -0.08), (0.2, -0.05), (0, -0.02)]
FORE_VEINS = [
    [(0, 0.012), (0.25, 0.14), (0.5, 0.265)], [(0, 0.0), (0.2, 0.045), (0.42, 0.105), (0.5, 0.165)], [(0.5, 0.265), (0.535, 0.215), (0.5, 0.165)],
    [(0.42, 0.225), (0.62, 0.36), (0.78, 0.465)], [(0.5, 0.265), (0.72, 0.41), (0.90, 0.525)], [(0.5, 0.265), (0.78, 0.415), (0.985, 0.49)], [(0.53, 0.225), (0.75, 0.32), (0.972, 0.40)],
    [(0.525, 0.195), (0.74, 0.245), (0.925, 0.29)], [(0.49, 0.155), (0.7, 0.17), (0.868, 0.165)], [(0.36, 0.085), (0.6, 0.075), (0.81, 0.035)], [(0, -0.008), (0.35, -0.025), (0.73, -0.075)],
]
HIND_EDGE = [(0, 0.02), (0.2, 0.055), (0.42, 0.035), (0.58, -0.05), (0.665, -0.19), (0.675, -0.35), (0.62, -0.51), (0.5, -0.625), (0.36, -0.675), (0.22, -0.655), (0.115, -0.55), (0.05, -0.35), (0.01, -0.13)]
HIND_VEINS = [
    [(0, 0), (0.18, -0.03), (0.34, -0.12)], [(0, -0.01), (0.09, -0.14), (0.2, -0.27)], [(0.34, -0.12), (0.34, -0.22), (0.2, -0.27)], [(0.1, 0.0), (0.35, -0.01), (0.55, -0.03)],
    [(0.3, -0.095), (0.5, -0.12), (0.65, -0.16)], [(0.345, -0.15), (0.52, -0.22), (0.678, -0.31)], [(0.34, -0.21), (0.5, -0.34), (0.645, -0.45)], [(0.28, -0.25), (0.42, -0.42), (0.55, -0.585)],
    [(0.2, -0.27), (0.31, -0.45), (0.40, -0.67)], [(0.13, -0.18), (0.19, -0.42), (0.25, -0.665)], [(0.05, -0.1), (0.1, -0.35), (0.13, -0.57)],
]


def swallowtail(m):
    black, yellow, blue, orange = lin("#14110f"), lin("#eec235"), lin("#3f74c9"), lin("#e2621b")
    edge = [(0, 0.02), (0.2, 0.17), (0.45, 0.35), (0.68, 0.50), (0.84, 0.585), (0.92, 0.585), (0.945, 0.53), (0.925, 0.40), (0.885, 0.26), (0.84, 0.12), (0.79, 0.0), (0.72, -0.05), (0.56, -0.06), (0.36, -0.05), (0.18, -0.035), (0, -0.02)]
    f = Wing(edge)
    f.lay(yellow, np.ones(f.x.shape))
    f.lay(lin("#f3d566"), np.clip(f.x - 0.4, 0, 1) * 0.8)
    veins = [[(0, 0.012), (0.27, 0.16), (0.54, 0.31)], [(0, 0), (0.25, 0.06), (0.48, 0.14), (0.55, 0.20)], [(0.54, 0.31), (0.575, 0.25), (0.55, 0.20)],
             [(0.54, 0.31), (0.75, 0.46), (0.9, 0.57)], [(0.56, 0.29), (0.76, 0.40), (0.94, 0.49)], [(0.575, 0.255), (0.76, 0.33), (0.925, 0.39)], [(0.56, 0.22), (0.74, 0.255), (0.89, 0.28)],
             [(0.52, 0.175), (0.7, 0.17), (0.85, 0.15)], [(0.42, 0.115), (0.62, 0.075), (0.80, 0.03)], [(0, -0.008), (0.35, -0.015), (0.72, -0.045)]]
    f.veins(veins, black, 0.0055, 0.8)
    # Tiger bars: wide at the front edge, tapering back across the wing.
    for a, b, wide in (((0.10, 0.10), (0.115, -0.05), 0.034), ((0.27, 0.225), (0.335, -0.06), 0.028), ((0.43, 0.34), (0.50, 0.155), 0.030), ((0.565, 0.435), (0.60, 0.25), 0.026), ((0.68, 0.50), (0.715, 0.375), 0.018)):
        a, b = np.array(a), np.array(b)
        d = b - a
        s = np.clip(((f.x - a[0]) * d[0] + (f.y - a[1]) * d[1]) / (d @ d), 0, 1)
        f.lay(black, f.soft(np.hypot(f.x - a[0] - d[0] * s, f.y - a[1] - d[1] * s), wide * (1 - 0.55 * s), 0.006))
    f.lay(black, f.soft(f.far(spline(edge[:6], False)), 0.018))
    f.lay(black, f.soft(f.far(spline(edge[5:12], False)), 0.086, 0.008))
    f.lay(black, f.soft(f.rim, 0.007))
    for p in f.margin((0.935, 0.50), (0.76, -0.03), 8, 0.036):
        f.lay(yellow, f.soft(np.hypot((f.x - p[0]) * 1.6, (f.y - p[1]) * 0.85), 0.021, 0.006))
    f.scales(0.12)
    back = [(0, 0.03), (0.2, 0.06), (0.4, 0.03), (0.52, -0.07), (0.57, -0.2), (0.565, -0.33), (0.525, -0.42), (0.50, -0.49), (0.505, -0.60), (0.53, -0.72), (0.52, -0.775), (0.475, -0.77), (0.44, -0.66), (0.415, -0.56),
            (0.36, -0.55), (0.30, -0.56), (0.24, -0.545), (0.17, -0.50), (0.10, -0.38), (0.04, -0.2), (0.0, -0.05)]
    h = Wing(back)
    h.lay(yellow, np.ones(h.x.shape))
    hv = [[(0, 0), (0.17, -0.03), (0.31, -0.11)], [(0, -0.01), (0.1, -0.13), (0.2, -0.25)], [(0.31, -0.11), (0.31, -0.2), (0.2, -0.25)], [(0.27, -0.08), (0.45, -0.09), (0.55, -0.13)], [(0.31, -0.14), (0.45, -0.2), (0.57, -0.27)],
          [(0.31, -0.19), (0.43, -0.3), (0.53, -0.41)], [(0.27, -0.225), (0.38, -0.42), (0.49, -0.7)], [(0.2, -0.25), (0.28, -0.42), (0.36, -0.55)], [(0.13, -0.17), (0.2, -0.38), (0.24, -0.54)]]
    h.veins(hv, black, 0.0055, 0.8)
    h.lay(black, h.soft(h.far(spline([(0.13, 0.05), (0.12, -0.12), (0.155, -0.30), (0.215, -0.44)], False)), 0.022))
    h.lay(black, h.soft(h.far(spline([(0.03, -0.12), (0.07, -0.28), (0.13, -0.43)], False)), 0.020))
    h.lay(black, h.soft(h.far(spline(back[3:19], False)), 0.105, 0.010))
    h.lay(black, h.within(spline(back[6:14], True)) * 1.0)
    for i, p in enumerate(h.margin((0.55, -0.12), (0.19, -0.51), 7, 0.076)):
        h.lay(blue, np.clip(1 - np.hypot((h.x - p[0]) * 1.0, (h.y - p[1]) * 1.3) / 0.036, 0, 1) ** 0.7 * 0.9 * (RNG.random(h.x.shape) * 0.5 + 0.65))
    for p in h.margin((0.555, -0.14), (0.40, -0.55), 4, 0.030):
        h.lay(yellow, h.soft(np.hypot(h.x - p[0], (h.y - p[1]) * 0.8), 0.020, 0.006))
    for p in h.margin((0.36, -0.55), (0.18, -0.505), 2, 0.030):
        h.lay(yellow, h.soft(np.hypot((h.x - p[0]) * 0.75, h.y - p[1]), 0.017, 0.006))
    h.lay(orange, h.soft(np.hypot((h.x - 0.19) * 0.8, h.y + 0.445), 0.026, 0.008))
    h.scales(0.12)
    return butterfly("swallowtail", m, 0.082, f, h, lin("#e3c65a"), lin("#15110e"), lin("#cdb45c"), lin("#17120e"))


def cabbage_white(m):
    cream, grey, char = lin("#f6f4e4"), lin("#8f8f84"), lin("#3a3733")
    edge = [(0, 0.02), (0.2, 0.155), (0.45, 0.32), (0.68, 0.455), (0.86, 0.54), (0.945, 0.535), (0.955, 0.46), (0.91, 0.32), (0.85, 0.18), (0.78, 0.05), (0.70, -0.045), (0.56, -0.08), (0.38, -0.07), (0.18, -0.045), (0, -0.02)]
    f = Wing(edge)
    f.lay(cream, np.ones(f.x.shape))
    f.veins([[(x * 0.96, y) for x, y in line] for line in FORE_VEINS], lin("#d6d3bd"), 0.006, 0.6, 0.8)
    f.lay(grey, np.clip(1 - np.hypot(f.x, f.y) / 0.26, 0, 1) * 0.75)
    f.lay(grey, f.soft(f.far(spline(edge[:5], False)), 0.012, 0.02) * 0.7)
    dust = kit._fbm(20, 9, 4)
    dust = np.kron(dust, np.ones((2, 2)))[: f.size, : f.size]
    f.lay(char, np.clip((0.175 + (dust - 0.5) * 0.08 - np.hypot((f.x - 0.95) * 0.9, (f.y - 0.55) * 0.72)) / 0.03, 0, 1) * 0.93)
    f.spots([(0.70, 0.215), (0.655, 0.045)], [0.036, 0.034], char, blur=0.014)
    f.scales(0.08)
    h = Wing([(x * 0.97, y * 0.93) for x, y in HIND_EDGE])
    h.lay(lin("#f5f2d8"), np.ones(h.x.shape))
    h.veins([[(x * 0.97, y * 0.93) for x, y in line] for line in HIND_VEINS], lin("#d9d5b4"), 0.006, 0.6, 0.9)
    h.lay(grey, np.clip(1 - np.hypot(h.x, h.y) / 0.24, 0, 1) * 0.6)
    h.lay(grey, np.clip(1 - np.abs(h.x - 0.02) / 0.06, 0, 1) * 0.4)
    h.spots([(0.42, -0.012)], [0.030], char, blur=0.014)
    h.scales(0.08)
    return butterfly("white", m, 0.072, f, h, lin("#4d4b47"), lin("#8a887f"), lin("#b9b8ac"), lin("#8f8c80"))


ANIMALS = [honeybee, cabbage_white, swallowtail]


def shoot(root, path, size, away=(0.75, -1.0, 0.62), zoom=1.0):
    import build as studio
    scene = bpy.context.scene
    low, high = studio.bounds(root)
    mid = Vector([(a + b) / 2 for a, b in zip(low, high)])
    reach = max(b - a for a, b in zip(low, high))
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.lens, camera.data.clip_start = 85, 0.001
    camera.location = mid + Vector(away).normalized() * reach * 2.9 / zoom
    scene.collection.objects.link(camera)
    studio.aim(camera, mid)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    names = [a for a in args if not a.startswith("--")]
    out = next((pathlib.Path(a[6:]) for a in args if a.startswith("--out=")), HERE / "build" / "creatures.glb")
    out.parent.mkdir(parents=True, exist_ok=True)
    kit.clear_scene()
    mats = {
        "skin": material("skin", 0.52), "shine": material("shine", 0.20, coat=0.6), "hair": material("hair", 0.85),
    }
    roots = [make(mats) for make in ANIMALS if not names or make.__name__ in names]
    bpy.context.view_layer.update()
    if not names:
        bpy.ops.object.select_all(action="DESELECT")
        for r in roots:
            for o in (r, *r.children_recursive):
                o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", use_selection=True, export_animations=False, export_image_format="WEBP", export_image_quality=86)
        print(f"BUILT {out} {out.stat().st_size / 1e6:.2f} MB")
    for r in roots:
        print("ANIMAL", r.name, "triangles", kit.triangle_count(r), flush=True)
    if "--no-render" in args:
        return
    import build as studio
    studio.light_scene("--cpu" in args)
    bpy.context.scene.cycles.transparent_max_bounces = 24
    previews = out.parent / "previews"
    previews.mkdir(exist_ok=True)
    for r in roots:
        for other in roots:
            for o in other.children_recursive:
                o.hide_render = other is not r or "blur" in o.name
        shoot(r, previews / f"{r.name}.png", (900, 640))
        shoot(r, previews / f"{r.name}_top.png", (900, 640), (0.05, -0.25, 1.0))
        print("DREW", r.name, flush=True)


if __name__ == "__main__":
    main()
