"""Shared mesh, texture and face helpers for the garden characters.

Everything is built in metres, Z up, facing -Y. The glTF exporter turns that
into Y up, facing +Z, which is what the web scene expects.

Surface detail lives in a few shared greyscale-ish textures (veins, fibres,
skin speckle). Vertex colours tint them, so one leaf texture serves young,
old and dying leaves of many crops.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import surface

TEXTURE_SIZE = 512

# A film blends between ages of one plant, so every age needs the same leaves, fruit and points in the same order. With
# FILM on, whatever a young plant does not have yet is there from the start, folded to almost nothing.
FILM = False


def unfold(age, start, span):
    """0.004 before `start`, then opening smoothly to 1."""
    t = max(0.0, min(1.0, (age - start) / span))
    return max(0.004, t * t * (3 - 2 * t))


def crowd(total, now, first):
    """For every leaf: its place, from the oldest at 0 to the youngest at 1, and how far it has opened."""
    if not FILM:
        count = max(first, round(now))
        return [(i / max(1, count - 1), 1.0) for i in range(count)]
    grown = max(first, now)
    return [(min(1.0, i / max(1.0, grown - 1)), 1.0 if i < first else unfold(grown + 2 * now / total - i, 0, 3)) for i in range(total)]


def along(points, t):
    """A point part way along a stem. Films slide along it, models snap to its rings."""
    last = len(points) - 1
    if not FILM:
        return points[round(t * last)]
    i = min(int(t * last), last - 1)
    return points[i].lerp(points[i + 1], t * last - i)


# --- colour -----------------------------------------------------------------

def rgb(hex_code):
    """'#rrggbb' to the linear RGBA that vertex colours are stored in."""
    channels = [int(hex_code[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return (*linear, 1.0)


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def ramp(colors, t):
    """Pick along a list of colours, t in 0..1."""
    t = max(0.0, min(1.0, t)) * (len(colors) - 1)
    i = min(int(t), len(colors) - 2)
    return mix(colors[i], colors[i + 1], t - i)


# --- textures ---------------------------------------------------------------

def _noise(cells, seed, n=TEXTURE_SIZE):
    grid = np.random.default_rng(seed).random((cells, cells))
    t = np.arange(n) * cells / n
    i = t.astype(int)
    f = t - i
    f = f * f * (3 - 2 * f)
    j = (i + 1) % cells
    top = grid[i][:, i] * (1 - f) + grid[i][:, j] * f
    low = grid[j][:, i] * (1 - f) + grid[j][:, j] * f
    return top * (1 - f[:, None]) + low * f[:, None]


def _fbm(cells, seed, octaves=4):
    total = sum(_noise(cells * 2 ** o, seed + o) / 2 ** o for o in range(octaves))
    return total / sum(1 / 2 ** o for o in range(octaves))


def _cell_edges(cells, seed, n=TEXTURE_SIZE):
    """1 on the borders between random cells: the fine net of veins in a leaf."""
    points = np.random.default_rng(seed).random((cells, cells, 2))
    y, x = np.mgrid[0:n, 0:n] * cells / n
    iy, ix = y.astype(int), x.astype(int)
    first = np.full((n, n), 9.0)
    second = np.full((n, n), 9.0)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            p = points[(iy + oy) % cells, (ix + ox) % cells]
            d = np.hypot(iy + oy + p[..., 0] - y, ix + ox + p[..., 1] - x)
            second = np.minimum(second, np.maximum(first, d))
            first = np.minimum(first, d)
    return np.exp(-(((second - first) / 0.10) ** 2))


def _leaf_maps(kind):
    n = TEXTURE_SIZE
    v, u = np.mgrid[0:n, 0:n] / n
    x = np.abs(u * 2 - 1)
    warp = (_fbm(4, 7) - 0.5) * 0.10
    midrib = np.exp(-((x / (0.055 * (1.15 - v))) ** 2))

    def ribs(count, slope, width):
        phase = ((v + warp * x - slope * x ** 0.85) * count) % 1
        gap = np.minimum(phase, 1 - phase) / count
        return np.exp(-((gap / (width * (1.1 - 0.7 * x))) ** 2)) * (1 - 0.45 * x)

    if kind == "pinnate":
        veins = np.maximum(midrib, ribs(8, 0.30, 0.010))
        net, quilt = _cell_edges(22, 3), 0.9
    elif kind == "savoy":
        rib = np.exp(-((x / (0.20 * (1.02 - v) ** 1.3 + 0.012)) ** 2))
        veins = np.maximum(rib, ribs(7, 0.55, 0.014))
        net, quilt = _cell_edges(14, 5), 1.3
    elif kind == "palmate":
        angle = np.arctan2(u - 0.5, v - 0.12)
        radius = np.hypot(u - 0.5, v - 0.12)
        veins = np.zeros((n, n))
        for spoke in (-2.1, -1.25, -0.6, 0, 0.6, 1.25, 2.1):
            off = np.abs(angle - spoke) * radius
            veins = np.maximum(veins, np.exp(-((off / (0.012 * (1.2 - radius))) ** 2)))
        net, quilt = _cell_edges(18, 9), 1.0
    elif kind == "parallel":
        lines = (u * 26) % 1
        veins = np.maximum(midrib, 0.55 * np.exp(-((np.minimum(lines, 1 - lines) / 0.16) ** 2)))
        net, quilt = np.zeros((n, n)), 0.3
    else:
        raise ValueError(kind)

    blotch, grain = _fbm(5, 11), _fbm(40, 21, 3)
    blade = 0.66 + 0.24 * blotch + 0.10 * (grain - 0.5)
    color = np.stack([blade * 0.92, blade * 1.04, blade * 0.80], -1)
    light = np.clip(veins * 0.85 + net * 0.20, 0, 1)[..., None]
    color = color * (1 - light) + np.array([1.0, 1.0, 0.86]) * light
    if kind == "palmate":
        silver = np.clip((_fbm(9, 31) - 0.56) * 6, 0, 1)[..., None] * 0.35
        color = color * (1 - silver) + np.array([0.92, 0.98, 0.95]) * silver
    height = quilt * (1 - np.clip(veins + 0.35 * net, 0, 1)) + 0.35 * grain
    return color, height, 3.0


def _surface_maps(kind):
    n = TEXTURE_SIZE
    v, u = np.mgrid[0:n, 0:n] / n
    if kind == "fibre":
        streak = np.repeat(_noise(64, 41)[:1], n, axis=0) * 0.6 + _fbm(24, 43, 3) * 0.4
        tone = 0.72 + 0.28 * streak
        return np.stack([tone] * 3, -1), streak, 4.0
    if kind == "wood":
        rings = np.sin((u * 9 + _fbm(3, 51) * 3.0) * 2 * math.pi) * 0.5 + 0.5
        tone = 0.62 + 0.26 * rings + 0.12 * _fbm(50, 53, 2)
        return np.stack([tone, tone * 0.97, tone * 0.92], -1), rings, 3.0
    if kind == "skin":
        freckles = np.clip((_noise(110, 61) - 0.80) * 6, 0, 1)
        tone = 0.90 + 0.07 * _fbm(6, 63) + 0.06 * freckles
        return np.stack([tone, tone, tone * 0.98], -1), _fbm(60, 65, 2) * 0.25, 1.2
    if kind == "crumb":  # the tight buds of broccoli and cauliflower
        gap = _cell_edges(30, 91)
        tone = 0.95 - 0.20 * gap + 0.10 * (_fbm(12, 93) - 0.5)
        return np.stack([tone * 0.99, tone, tone * 0.93], -1), 1 - gap, 6.0
    if kind == "net":  # corky netting on a melon
        cork = np.clip(np.maximum(_cell_edges(15, 95), 0.75 * _cell_edges(27, 97)), 0, 1)[..., None]
        color = np.stack([0.80 + 0.12 * _fbm(6, 99)] * 3, -1) * (1 - cork) + np.array([1.0, 0.97, 0.86]) * cork
        return color, cork[..., 0], 5.0
    if kind == "stone":
        pits = np.clip((_fbm(48, 71, 3) - 0.60) * 5, 0, 1)
        cloud, grain = _fbm(5, 73), _fbm(90, 75, 2)
        tone = 0.74 + 0.22 * cloud + 0.10 * (grain - 0.5) - 0.18 * pits
        return np.stack([tone, tone, tone * 0.97], -1), grain * 0.5 - pits + cloud * 0.8, 3.0
    if kind == "weave":
        across, down = u * 32 * math.pi, v * 32 * math.pi
        top = ((np.floor(across / math.pi) + np.floor(down / math.pi)) % 2).astype(bool)
        thread = np.where(top, np.sin(across) ** 2, np.sin(down) ** 2)
        return np.stack([0.74 + 0.26 * thread] * 3, -1), thread, 2.5
    if kind == "oak":
        lines = np.sin((u * 14 + _fbm(3, 81) * 0.9) * 2 * math.pi) * 0.5 + 0.5
        fine = np.repeat(_noise(128, 83)[:1], n, axis=0)
        tone = 0.80 + 0.10 * lines + 0.10 * fine + 0.06 * (_fbm(6, 85) - 0.5)
        return np.stack([tone, tone * 0.985, tone * 0.96], -1), lines * 0.4 + fine * 0.6, 2.0
    raise ValueError(kind)


def _image(name, pixels, is_data):
    tall, wide = pixels.shape[:2]
    image = bpy.data.images.new(name, wide, tall, alpha=False, is_data=is_data)
    rgba = np.ones((tall, wide, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(pixels, 0, 1)
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def material(name, texture=None, roughness=0.6, coat=0.0):
    """Vertex colour multiplied by a detail texture, with a matching normal map."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = 0.12
    tint = nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Color"
    if texture is None:
        links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])
        return mat

    if texture in surface.KINDS:
        color, normal = surface.make(texture)
    else:
        is_leaf = texture in ("pinnate", "savoy", "palmate", "parallel")
        color, height, strength = _leaf_maps(texture) if is_leaf else _surface_maps(texture)
        dv, du = np.gradient(height * strength)
        normal = np.stack([-du, -dv, np.ones_like(du)], -1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        normal = normal * 0.5 + 0.5

    detail = nodes.new("ShaderNodeTexImage")
    detail.image = _image(f"{texture}_color", color, False)
    blend = nodes.new("ShaderNodeMix")
    blend.data_type, blend.blend_type = "RGBA", "MULTIPLY"
    blend.inputs[0].default_value = 1.0
    links.new(detail.outputs["Color"], blend.inputs[6])
    links.new(tint.outputs["Color"], blend.inputs[7])
    links.new(blend.outputs[2], bsdf.inputs["Base Color"])

    relief = nodes.new("ShaderNodeTexImage")
    relief.image = _image(f"{texture}_normal", normal, True)
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(relief.outputs["Color"], bump.inputs["Color"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def extra(mats, texture, roughness, coat=0.0):
    """A material only a few plants need, made the first time one asks for it."""
    if texture not in mats:
        mats[texture] = material(texture, texture, roughness, coat)
    return mats[texture]


# --- meshes -----------------------------------------------------------------

class Part:
    """Collects vertices, faces, colours and UVs, then becomes one mesh object."""

    def __init__(self):
        self.verts, self.faces, self.colors, self.uvs = [], [], [], []

    def add(self, verts, faces, colors, uvs):
        """`uvs` holds one list per face, one pair per corner, so seams stay clean."""
        base = len(self.verts)
        self.verts += [tuple(v) for v in verts]
        self.colors += colors
        self.faces += [tuple(base + i for i in f) for f in faces]
        self.uvs += uvs

    def rest(self, floor=0.004):
        """Nothing hangs below the soil: a tip that would is laid flat, and anything hanging straight down is cut off there."""
        # The deeper a point was, the lower it lies, so leaves that land on one another never share a plane.
        old, self.verts = self.verts, [(x, y, z if z > floor else floor * (0.25 + 0.75 * math.exp((z - floor) / 0.04))) for x, y, z in self.verts]

        def size(points, face):
            a, b, c = (Vector(points[face[i]]) for i in (0, 1, 2))
            return (b - a).cross(c - a).length

        kept = [k for k, f in enumerate(self.faces) if max(old[i][2] for i in f) > floor or size(self.verts, f) > 0.45 * size(old, f)]
        if not FILM:
            self.faces, self.uvs = [self.faces[k] for k in kept], [self.uvs[k] for k in kept]

    def to_object(self, name, mat, parent=None, location=None):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        layer = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        layer.data.foreach_set("color", [c for color in self.colors for c in color])
        uv = mesh.uv_layers.new(name="UVMap")
        uv.data.foreach_set("uv", [c for face in self.uvs for corner in face for c in corner])
        mesh.materials.append(mat)
        mesh.shade_smooth()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = parent
        if location is not None:
            obj.location = location
        return obj


def curve(start, direction, length, sag, steps=10):
    """Points along a stalk that leaves in `direction` and bends down under its weight."""
    direction = Vector(direction).normalized()
    return [
        Vector(start) + direction * length * t + Vector((0, 0, -sag * length * t * t))
        for t in (i / steps for i in range(steps + 1))
    ]


def tube(part, points, r0, r1, c0, c1, sides=8, bulge=None):
    """Round stalk through `points`. `bulge(t)` scales the radius for knuckles and nodes."""
    verts, faces, colors, uvs = [], [], [], []
    normal, travelled, last = None, 0.0, len(points) - 1
    lengths = []
    for i, p in enumerate(points):
        tangent = (points[min(i + 1, last)] - points[max(i - 1, 0)]).normalized()
        if normal is None:
            normal = tangent.cross(Vector((0.3, 1, 0.2))).normalized()
        normal = (normal - tangent * normal.dot(tangent)).normalized()
        side = tangent.cross(normal)
        travelled += (p - points[i - 1]).length if i else 0
        lengths.append(travelled * 6)
        t = i / last
        radius = (r0 + (r1 - r0) * t) * (bulge(t) if bulge else 1)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(p + (normal * math.cos(a) + side * math.sin(a)) * radius)
            colors.append(mix(c0, c1, t))
    for i in range(last):
        for k in range(sides):
            n = (k + 1) % sides
            faces.append((i * sides + k, i * sides + n, (i + 1) * sides + n, (i + 1) * sides + k))
            a, b = k / sides, (k + 1) / sides
            uvs.append([(a, lengths[i]), (b, lengths[i]), (b, lengths[i + 1]), (a, lengths[i + 1])])
    faces.append(tuple(last * sides + k for k in range(sides)))
    uvs.append([(0.5, 0.5)] * sides)
    part.add(verts, faces, colors, uvs)


def rib_stalk(part, points, out, wide, deep, c0, c1, ribs=7, sides=26, taper=0.7):
    """A leaf stalk with a broad ribbed back that faces `out`, hollowed on the inside: celery, chard, rhubarb."""
    verts, faces, colors, uvs = [], [], [], []
    last, run = len(points) - 1, 0.0
    out = Vector(out).normalized()
    lengths = []
    for i, p in enumerate(points):
        tangent = (points[min(i + 1, last)] - points[max(i - 1, 0)]).normalized()
        side = tangent.cross(out).normalized()
        face_out = side.cross(tangent).normalized()
        run += (p - points[i - 1]).length if i else 0
        lengths.append(run * 7)
        t = i / last
        size = (1 + (taper - 1) * t) * (1 - 0.45 * max(0.0, t - 0.86) / 0.14)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            c, s = math.cos(a), math.sin(a)
            groove = (0.10 * abs(math.sin(ribs * a)) if s > 0 else 0) * deep
            depth = s * deep if s > 0 else s * deep * 0.25 * (1 - 1.9 * (1 - c * c))
            verts.append(p + (side * c * wide + face_out * (depth + groove)) * size)
            colors.append(mix(c0, c1, t))
    for i in range(last):
        for k in range(sides):
            n = (k + 1) % sides
            faces.append((i * sides + k, i * sides + n, (i + 1) * sides + n, (i + 1) * sides + k))
            a, b = k / sides, (k + 1) / sides
            uvs.append([(a, lengths[i]), (b, lengths[i]), (b, lengths[i + 1]), (a, lengths[i + 1])])
    faces.append(tuple(last * sides + k for k in range(sides)))
    uvs.append([(0.5, 0.5)] * sides)
    part.add(verts, faces, colors, uvs)


def fuzz(part, points, radius, count, length, color, rng):
    """Fine hairs along a stem. One triangle each."""
    for _ in range(count):
        i = rng.randrange(len(points) - 1)
        at = points[i].lerp(points[i + 1], rng.random())
        along = (points[i + 1] - points[i]).normalized()
        out = along.cross(Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))))
        if out.length < 1e-3:
            continue
        out.normalize()
        wide = along.cross(out) * length * 0.06
        root = at + out * radius * 0.9
        tip = root + (out + along * 0.3) * length * rng.uniform(0.6, 1.2)
        part.add([root - wide, root + wide, tip], [(0, 1, 2)], [color] * 3, [[(0, 0), (1, 0), (0.5, 1)]])


def frame(origin, direction, up=(0, 0, 1), roll=0.0):
    """Matrix whose Y axis points along `direction` with Z as close to `up` as it can be."""
    y = Vector(direction).normalized()
    x = y.cross(Vector(up))
    x = x.normalized() if x.length > 1e-4 else Vector((1, 0, 0))
    z = x.cross(y)
    m = Matrix((x, y, z)).transposed().to_4x4() @ Matrix.Rotation(roll, 4, "Y")
    m.translation = Vector(origin)
    return m


OUTLINES = {
    # half-width along the leaf, 0 at the stalk to 1 at the tip
    "ovate": lambda u: math.sin(math.pi * u ** 0.68) ** 0.80,
    "heart": lambda u: math.sin(math.pi * u ** 0.50) ** 0.75,
    "lance": lambda u: math.sin(math.pi * u ** 0.80),
    "paddle": lambda u: (0.20 + 0.80 * u ** 0.9) * (1 - max(0.0, (u - 0.80) / 0.20) ** 2.4) ** 0.5,
    "petal": lambda u: (0.25 + 0.75 * u ** 0.8) * (1 - min(1.0, u) ** 4.5) ** 0.6,
    "strap": lambda u: min(1.0, u * 9) * (1 - u ** 2.6) ** 0.8,
    "spoon": lambda u: math.sin(math.pi * u ** 0.62) ** 0.58,
    "oblong": lambda u: min(1.0, 0.30 + u * 3.2) * (1 - u ** 5) ** 0.55,
    "fan": lambda u: (0.16 + 0.84 * u ** 0.75) * (1 - u ** 7) ** 0.5,
}


def leaf(part, matrix, length, width, base, tip, outline="ovate", droop=0.6, fold=0.35,
         teeth=0, bite=0.2, ruffle=0.0, waves=4, twist=0.0, edge=None, nu=12, half=3, phase=0.0):
    """One leaf blade: bends along its length, cups at the midrib, toothed or ruffled at the edge."""
    shape = OUTLINES[outline]
    verts, faces, colors, uvs = [], [], [], []
    y = z = 0.0
    for i in range(nu + 1):
        u = i / nu
        bend = -droop * u ** 1.3
        if i:
            y += math.cos(bend) * length / nu
            z += math.sin(bend) * length / nu
        reach = max(0.012, shape(min(max(u, 0.0), 1.0))) * width * 0.5
        if teeth:
            reach *= 1 - bite * abs(((u * teeth + 0.25) % 1) * 2 - 1)
        roll = twist * u
        for j in range(-half, half + 1):
            v = j / half
            wave = ruffle * width * abs(v) ** 3 * math.sin(u * waves * 2 * math.pi + phase + (1.7 if v < 0 else 0))
            x, lift = v * reach, fold * abs(v) ** 1.4 * reach + wave
            across = x * math.cos(roll) - lift * math.sin(roll)
            above = x * math.sin(roll) + lift * math.cos(roll)
            verts.append(matrix @ Vector((across, y - above * math.sin(bend), z + above * math.cos(bend))))
            shade = mix(base, tip, u * 0.65 + abs(v) * 0.35)
            colors.append(mix(shade, edge, max(0.0, abs(v) * 1.6 - 0.75)) if edge else shade)
    row = 2 * half + 1
    for i in range(nu):
        for j in range(row - 1):
            a = i * row + j
            faces.append((a, a + 1, a + row + 1, a + row))
            u0, u1, v0, v1 = j / (row - 1), (j + 1) / (row - 1), i / nu, (i + 1) / nu
            uvs.append([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    part.add(verts, faces, colors, uvs)


def blade(part, matrix, length, width, paint, outline="ovate", nu=16, half=4, droop=0.5, cup=0.0, dome=0.0,
          saw=0, bite=0.12, frill=0.0, waves=6, margin=0.40, twist=0.0, phase=0.0, uv=(0, 0, 1, 1)):
    """A leaf blade with more to it than `leaf`: sawn or frilled margins, and a domed or cupped surface.

    `paint` is (base, tip) or a function of (u along, v across). Frilled leaves spend their rows where the margin is
    longest, so the ruffles run right round the tip.
    """
    fine = np.linspace(0, 1, 241)
    reach = np.array([max(0.012, OUTLINES[outline](u)) for u in fine]) * width / 2
    angle = -droop * fine ** 1.3
    step = length / 240
    along = np.concatenate([[0], np.cumsum(np.cos(angle[1:]) * step)])
    above = np.concatenate([[0], np.cumsum(np.sin(angle[1:]) * step)])
    if saw:
        nu = 2 * saw
    rows = np.linspace(0, 1, nu + 1)
    trip = rows
    if frill:
        edge = np.concatenate([[0], np.cumsum(np.hypot(np.diff(reach), step))])
        trip = rows
        rows = np.interp(rows * edge[-1], edge, fine)
    across = np.linspace(-1, 1, 2 * half + 1)
    if frill:
        across = np.sign(across) * np.abs(across) ** 0.75

    verts, colors = [], []
    for i, u in enumerate(rows):
        r = float(np.interp(u, fine, reach))
        y, z, bend = (float(np.interp(u, fine, a)) for a in (along, above, angle))
        push = 0.0
        if saw and 0 < i < nu:
            r *= 1.0 if i % 2 else 1 - bite
            push = length / nu * (0.55 if i % 2 else 0)
        for v in across:
            x, lift = v * r, cup * abs(v) ** 1.4 * r + dome * (1 - v * v) * r
            slide = push * abs(v) ** 3
            if frill:
                fringe = max(0.0, (abs(v) - margin) / (1 - margin)) ** 1.5 * frill * width * min(1.0, trip[i] * 6)
                wave = trip[i] * waves * 2 * math.pi + phase + (1.7 if v < 0 else 0)
                lift += fringe * (math.sin(wave) + 0.28 * math.sin(wave * 2 + phase))
                slide += fringe * 0.70 * math.cos(wave)
                x += math.copysign(fringe * 0.20 * math.sin(wave + 1), v)
            roll = twist * u
            sx, sl = x * math.cos(roll) - lift * math.sin(roll), x * math.sin(roll) + lift * math.cos(roll)
            verts.append(matrix @ Vector((sx, y + slide * math.cos(bend) - sl * math.sin(bend),
                                          z + slide * math.sin(bend) + sl * math.cos(bend))))
            colors.append(paint(u, v) if callable(paint) else mix(paint[0], paint[1], u * 0.65 + abs(v) * 0.35))
    row = 2 * half + 1
    faces, uvs = [], []
    us = uv[0] + (uv[2] - uv[0]) * (across + 1) / 2
    vs = uv[1] + (uv[3] - uv[1]) * rows
    for i in range(nu):
        for j in range(row - 1):
            a = i * row + j
            faces.append((a, a + 1, a + row + 1, a + row))
            uvs.append([(us[j], vs[i]), (us[j + 1], vs[i]), (us[j + 1], vs[i + 1]), (us[j], vs[i + 1])])
    part.add(verts, faces, colors, uvs)


def pillow(part, matrix, length, width, paint, puff=0.55, back=0.22, **shape):
    """A plump leaf with a front and a back, thick enough to hold a face."""
    blade(part, matrix, length, width, paint, dome=puff, **shape)
    blade(part, matrix, length, width, paint, dome=-back, **shape)


def palm_leaf(part, matrix, radius, base, tip, lobes=5, depth=0.28, teeth=26, cup=0.25, droop=0.35,
              rings=7, segments=60, edge=None):
    """Broad lobed leaf (squash, cucumber, grape): the stalk meets it near the notch."""
    verts, faces, colors, uvs = [], [], [], []
    for i in range(rings + 1):
        r = i / rings
        for k in range(segments + 1):
            a = -math.pi + 2 * math.pi * k / segments
            notch = 1 - 0.80 * math.exp(-(((math.pi - abs(a)) / 0.32) ** 2))
            lobe = 1 - depth * (0.5 - 0.5 * math.cos(a * lobes))
            tooth = 1 - 0.07 * abs(((k * teeth / segments) % 1) * 2 - 1) * r
            reach = radius * r * notch * lobe * tooth
            x, y = math.sin(a) * reach, math.cos(a) * reach
            z = cup * reach * r * abs(math.sin(a * lobes / 2)) - droop * radius * r ** 2.4
            verts.append(matrix @ Vector((x, y, z)))
            shade = mix(base, tip, r)
            colors.append(mix(shade, edge, r * 2.4 - 1.5) if edge else shade)
    row = segments + 1
    texture = lambda r, k: (  # noqa: E731
        0.5 + 0.5 * r * math.sin(-math.pi + 2 * math.pi * k / segments),
        0.12 + (0.86 if math.cos(-math.pi + 2 * math.pi * k / segments) > 0 else 0.5)
        * r * math.cos(-math.pi + 2 * math.pi * k / segments))
    for i in range(rings):
        for k in range(segments):
            a = i * row + k
            faces.append((a, a + 1, a + row + 1, a + row))
            r0, r1 = i / rings, (i + 1) / rings
            uvs.append([texture(r0, k), texture(r0, k + 1), texture(r1, k + 1), texture(r1, k)])
    part.add(verts, faces, colors, uvs)


class Body:
    """A round-ish solid: fruit, bud or bulb. Knows its own surface so a face can sit on it."""

    def __init__(self, center, radius, squash=1.0, profile=None, dimple=0.0, tilt=None, warp=None):
        self.center, self.radius, self.squash = Vector(center), radius, squash
        self.profile = profile or (lambda up, theta: 1.0)
        self.dimple = dimple
        self.tilt = tilt or Matrix.Identity(3)
        self.warp = warp  # bends the finished shape; works in units of the radius

    def at(self, up, theta, lift=1.0):
        ring = math.sqrt(max(0.0, 1 - up * up))
        r = self.radius * self.profile(up, theta) * lift
        z = self.radius * lift * up * self.squash
        if up > 0:
            z -= self.dimple * self.radius * math.exp(-((ring / 0.34) ** 2))
        point = Vector((r * ring * math.cos(theta), r * ring * math.sin(theta), z))
        if self.warp:
            point = self.warp(point / self.radius) * self.radius
        return self.center + self.tilt @ point

    def front(self, yaw, pitch, lift=1.0):
        """Point on the front, with yaw to the plant's left and pitch upward."""
        return self.at(math.sin(pitch), -math.pi / 2 + yaw, lift)

    def add_to(self, part, color_at, rings=22, segments=36):
        verts, faces, colors, uvs = [], [], [], []
        for i in range(rings + 1):
            up = math.cos(math.pi * i / rings)
            for k in range(segments):
                theta = 2 * math.pi * k / segments
                verts.append(self.at(up, theta))
                colors.append(color_at(up, theta))
        for i in range(rings):
            for k in range(segments):
                n = (k + 1) % segments
                faces.append((i * segments + k, (i + 1) * segments + k,
                              (i + 1) * segments + n, i * segments + n))
                a, b, c, d = k / segments, (k + 1) / segments, 1 - i / rings, 1 - (i + 1) / rings
                uvs.append([(a, c), (a, d), (b, d), (b, c)])
        part.add(verts, faces, colors, uvs)


def barrel(up, power):
    """Profile that turns a ball into a long, blunt cylinder. Higher powers are blunter."""
    return (1 - min(1.0, abs(up)) ** power) ** (1 / power) / max(math.sqrt(max(0.0, 1 - up * up)), 1e-3)


class Seat:
    """A place for a face on any finished surface, found by looking at it from the front."""
    squash = 1.0

    def __init__(self, parts, x, z, radius, smooth=0.10):
        verts, faces = [], []
        for part in parts:
            faces += [tuple(len(verts) + i for i in f) for f in part.faces]
            verts += part.verts
        self.tree = BVHTree.FromPolygons(verts, faces)
        self.x, self.z, self.radius, self.smooth = x, z, radius, smooth
        self.y = self.depth(x, z, None)

    def depth(self, x, z, otherwise):
        hit = self.tree.ray_cast(Vector((x, -9, z)), Vector((0, 1, 0)))[0]
        return hit.y if hit else otherwise

    def front(self, yaw, pitch, lift=1.0):
        x = self.x + self.radius * math.sin(yaw) * math.cos(pitch)
        z = self.z + self.radius * math.sin(pitch)
        step = self.radius * self.smooth
        near = [self.depth(x + a * step, z + b * step, self.y) for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))]
        return Vector((x, (min(near) + sum(near) / 5) / 2 - (lift - 1) * self.radius, z))


def cheeks(part, seat, amount=0.35, color=rgb("#ff8f7a")):
    """Rosy cheeks on whatever a Seat was found on."""
    r = seat.radius
    for i, (x, y, z) in enumerate(part.verts):
        if y > seat.y + r * 0.9:
            continue
        near = min(math.hypot(x - seat.x - side * r * 0.62, (z - seat.z + r * 0.20) * 1.25) for side in (-1, 1)) / r
        if near < 0.6:
            part.colors[i] = mix(part.colors[i], color, amount * math.exp(-((near / 0.22) ** 2)))


FACE_PARTS = ("_eye_", "_lid_", "_brow_", "_mouth_")


def shade(root, dark=0.34, reach=0.30, rays=26, keep=()):
    """Paint soft shadow into the vertex colours: deep between the leaves, none on the face.

    The browser has one sun and no bounced light, so without this a bush is one flat green.
    """
    meshes = [o for o in root.children if o.type == "MESH" and not any(tag in o.name for tag in FACE_PARTS)]
    verts, faces = [], []
    for obj in meshes:
        base = len(verts)
        verts += [v.co[:] for v in obj.data.vertices]
        faces += [tuple(base + i for i in p.vertices) for p in obj.data.polygons]
    spans = np.ptp(np.array(verts), axis=0)
    far = float(max(spans)) * reach
    base = len(verts)
    verts += [(-9, -9, -0.002), (9, -9, -0.002), (9, 9, -0.002), (-9, 9, -0.002)]
    faces.append((base, base + 1, base + 2, base + 3))
    cast = BVHTree.FromPolygons(verts, faces).ray_cast
    k = np.arange(rays) + 0.5
    z = 1 - 2 * k / rays
    turn = k * 2.399963
    ways = np.stack([np.sqrt(1 - z * z) * np.cos(turn), np.sqrt(1 - z * z) * np.sin(turn), z], -1)
    # Light from the sky counts for more than light off the soil.
    weight = 0.55 + 0.45 * np.clip(z + 0.4, 0, 1)
    aims = [Vector(w) for w in ways]
    for obj in meshes:
        if keep and obj.name.endswith(keep):
            continue  # thin pale things that should not go grey
        n = len(obj.data.vertices)
        normals = np.empty(n * 3, dtype=np.float32)
        obj.data.vertex_normals.foreach_get("vector", normals)
        facing = normals.reshape(n, 3) @ ways.T
        free = np.empty((n, rays), dtype=bool)
        for i, v in enumerate(obj.data.vertices):
            spot = v.co
            for m, aim in enumerate(aims):
                free[i, m] = cast(spot + aim * far * 0.012, aim, far)[0] is None
        light = np.zeros(n)
        for side in (1, -1):  # a leaf is lit from whichever side is open
            w = np.clip(facing * side, 0, 1) * weight
            light = np.maximum(light, (free * w).sum(1) / np.maximum(w.sum(1), 1e-6))
        light = np.clip(light * 1.12, 0, 1)[:, None]
        layer = obj.data.color_attributes["Color"].data
        color = np.empty(n * 4, dtype=np.float32)
        layer.foreach_get("color", color)
        color = color.reshape(n, 4)
        color[:, :3] *= dark * np.array([0.92, 1.0, 0.96]) * (1 - light) + light
        layer.foreach_set("color", color.ravel())
    return root


def with_blush(color_at, amount=0.35, color=rgb("#ff8f7a")):
    """Rosy cheeks, painted into the skin."""
    def painted(up, theta):
        yaw = (theta + math.pi / 2 + math.pi) % (2 * math.pi) - math.pi
        pitch = math.asin(max(-1.0, min(1.0, up)))
        near = min(math.hypot(yaw - side * 0.72, (pitch + 0.20) * 1.3) for side in (-1, 1))
        return mix(color_at(up, theta), color, amount * math.exp(-((near / 0.20) ** 2)))
    return painted


INK = rgb("#1d1512")


def face(root, body, lid_color, iris, mats, worn=False, size=1.0, pitch=0.10, spread=0.40):
    """Eyes, lids, brows and two mouths as separate objects.

    The web app turns the eyes toward whoever the plant is dealing with, closes
    the lids to blink, and shows the happy or worried mouth.
    """
    eye_r = body.radius * 0.235 * size
    # Tall heads stretch angles upward, so squeeze the face back to normal proportions.
    tall = 1 / max(1.0, body.squash)
    white, pupil, glint = rgb("#fbf7ee"), rgb("#120d0b"), rgb("#ffffff")
    dark_iris = mix(iris, pupil, 0.55)

    for tag, side in (("L", -1), ("R", 1)):
        spot = body.front(side * spread, pitch, 0.965)

        ball = Part()

        def eye_color(up, _theta):
            angle = math.acos(max(-1.0, min(1.0, up)))
            if angle < 0.42:
                return pupil
            if angle < 0.80:
                return mix(dark_iris, iris, (0.80 - angle) / 0.30)
            return mix(pupil, white, (angle - 0.80) / 0.06)

        forward = Matrix.Rotation(math.pi / 2, 3, "X")
        Body((0, 0, 0), eye_r, 1.0, tilt=forward).add_to(ball, eye_color, rings=28, segments=24)
        for gx, gz, g in ((-0.26, 0.36, 0.20), (0.24, -0.20, 0.09)):
            y = -math.sqrt(1 - gx * gx - gz * gz) * 0.97
            Body((gx * eye_r, y * eye_r, gz * eye_r), eye_r * g).add_to(ball, lambda u, t: glint, 8, 10)
        eye = ball.to_object(f"{root.name}_eye_{tag}", mats["eye"], root, spot)
        eye.scale.z = 1.12

        lid = Part()
        verts, faces, colors, uvs = [], [], [], []
        # In films a lid reaches round the back of the eye, so a shut eye shows no white above it.
        rows, cols, reach = (10, 18, math.radians(150)) if FILM else (7, 18, math.pi / 2)
        for i in range(rows + 1):
            lat = reach * i / rows
            for k in range(cols + 1):
                lon = math.pi * k / cols
                verts.append(Vector((math.cos(lon) * math.cos(lat), -math.sin(lon) * math.cos(lat), math.sin(lat)))
                             * eye_r * 1.15)
                colors.append(mix(mix(lid_color, INK, 0.80 if FILM else 0.45), lid_color, min(1, i / 1.5)))
        for i in range(rows):
            for k in range(cols):
                a = i * (cols + 1) + k
                quad = (a, a + 1, a + cols + 2, a + cols + 1)
                faces.append(quad if reach * (i + 0.5) / rows < math.pi / 2 else quad[::-1])  # behind the top the rows run the other way round
                uvs.append([(0.4, 0.4), (0.6, 0.4), (0.6, 0.6), (0.4, 0.6)])
        lid.add(verts, faces, colors, uvs)
        cover = lid.to_object(f"{root.name}_lid_{tag}", mats["matte"], root, spot)
        cover.scale.z = 1.12
        # Open lids tip back over the eye; tired ones hang halfway.
        cover.rotation_euler.x = math.radians(4 if worn else -52)

        brow = Part()
        slope = -0.03 - 0.07 * worn
        arc = [
            body.front(side * (spread - 0.17 + 0.34 * t),
                       pitch + (0.44 + 0.05 * math.sin(math.pi * t) + slope * (t - 0.5) * 2) * tall, 1.03)
            for t in (i / 6 for i in range(7))
        ]
        tube(brow, arc, body.radius * 0.022, body.radius * 0.016, INK, mix(INK, lid_color, 0.4), sides=6,
             bulge=lambda t: 0.45 + 0.9 * math.sin(math.pi * min(1, t + 0.12)))
        brow.to_object(f"{root.name}_brow_{tag}", mats["matte"], root)

    for mood, middle, lift in (("happy", -0.40, 0.17), ("worried", -0.29, -0.13)):
        mouth = Part()
        arc = [
            body.front(0.27 * t, pitch + (middle + lift * t * t) * tall, 1.005)
            for t in (i / 7 - 1 for i in range(15))
        ]
        tube(mouth, arc, body.radius * 0.026, body.radius * 0.026, INK, INK, sides=8,
             bulge=lambda t: 0.35 + 0.8 * math.sin(math.pi * t) ** 0.6)
        lips = mouth.to_object(f"{root.name}_mouth_{mood}", mats["matte"], root)
        lips.hide_render = (mood == "happy") == bool(worn)


# --- scene ------------------------------------------------------------------

def empty(name):
    obj = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for blocks in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.lights, bpy.data.cameras):
        for block in list(blocks):
            blocks.remove(block)


def triangle_count(root):
    return sum(
        len(p.vertices) - 2
        for obj in root.children_recursive if obj.type == "MESH"
        for p in obj.data.polygons
    )


def export_glb(roots, path):
    bpy.ops.object.select_all(action="DESELECT")
    for root in roots:
        root.select_set(True)
        for child in root.children_recursive:
            child.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", use_selection=True,
                              export_animations=False, export_image_format="WEBP",
                              export_image_quality=82, export_meshopt_compression_enable=True)
