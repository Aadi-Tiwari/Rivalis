"""The trees behind the fence in the films: the four kinds that stand round the garden, grown branch by branch.

A crown is an empty shape full of points that want a twig. The wood grows toward them, a short step at a time, and every
point it reaches is taken away (space colonisation, Runions and others 2007). Leaves are single, so weather can
drop them, brown them, wet them and tear them off, and wind can bend the wood under them.
"""
import math

import bpy
import numpy as np

import filmset as fs
import plantkit as kit

GOLDEN = 2.399963


def ring(n, out, up, size, turn=0.0):
    return [(turn + i * 2 * math.pi / n, out, up, size) for i in range(n)]


# name: seed, height, bare trunk, half width, clumps of leaves as (turn, out, up, size), trunk radius, stems, tone
KINDS = {
    "oak": (3, 3.0, 0.30, 1.12, ring(5, 0.58, 0.36, 0.46, 0.4) + ring(4, 0.40, 0.68, 0.44, 0.9) + [(0, 0.0, 0.86, 0.42), (0, 0, 0.45, 0.45)], 0.075, 1, 0.42),
    "linden": (8, 3.6, 0.27, 0.90, ring(4, 0.50, 0.22, 0.46) + ring(4, 0.48, 0.50, 0.50, 0.8) + ring(3, 0.30, 0.76, 0.42, 0.3) + [(0, 0.02, 0.93, 0.32), (0, 0, 0.42, 0.5)], 0.070, 1, 0.32),
    "maple": (14, 2.7, 0.34, 1.20, ring(6, 0.66, 0.34, 0.40, 0.2) + ring(4, 0.36, 0.70, 0.44, 0.5) + [(1.1, 0.10, 0.88, 0.36), (0, 0, 0.44, 0.44)], 0.072, 1, 0.60),
    "birch": (21, 3.3, 0.32, 0.98, ring(3, 0.62, 0.24, 0.40, 0.7) + ring(4, 0.56, 0.52, 0.42, 0.1) + ring(3, 0.34, 0.80, 0.38, 1.4) + [(0, 0, 0.94, 0.28), (0, 0, 0.45, 0.42)], 0.052, 2, 0.55),
}
# kind, x, y, size. They all face the same way, so the wind blows through them one way. The crowns leave sky in the top left, where the page has its words.
PLACES = [("oak", -5.35, 8.8, 1.32), ("maple", -1.75, 10.2, 1.36), ("birch", 1.25, 9.2, 1.10), ("linden", 4.15, 9.6, 1.18), ("oak", 7.1, 10.0, 1.40),
          ("maple", -4.6, 19.0, 1.35), ("oak", 3.2, 20.0, 1.40), ("linden", -9.6, 17.0, 1.35)]


def skeleton(kind):
    """Points along the wood, the point each grew from, and how thick the wood is there."""
    seed, tall, bare, wide, clumps, thick, stems, _ = KINDS[kind]
    rng = np.random.default_rng(seed)
    low = tall * bare
    # Rounder than the garden's trees, and with gaps between the clumps, because here every leaf is its own.
    balls = [(np.array([math.cos(a) * o * (0.85 + 0.55 * u) * wide, math.sin(a) * o * (0.85 + 0.55 * u) * wide, low + (tall - low) * (0.06 + 0.90 * u)]) + rng.normal(0, 0.05, 3), r * wide * rng.uniform(0.74, 1.0)) for a, o, u, r in clumps]
    wants = []
    for c, r in balls:
        d = rng.normal(size=(1000, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        wants.append(c + d * r * (0.55 + 0.52 * rng.random((1000, 1)) ** 0.6))
    wants = np.concatenate(wants)
    wants = wants[wants[:, 2] > low * 0.92]
    step, near = 0.050, 0.088
    at, parent, way = [], [], []
    for s in range(stems):
        off = s - (stems - 1) / 2
        n = int(low * 1.25 / step)
        for i in range(n):
            t = i / n
            at.append([off * thick * 2.4 + off * 0.42 * t * wide * 0.5 + 0.035 * math.sin(4 * t + seed), 0.03 * math.cos(3 * t + seed), i * step - 0.05])
            parent.append(len(at) - 2 if i else -1)
            way.append([off * 0.2, 0, 1])
    at, way, parent = [np.array(p, float) for p in at], [np.array(w, float) for w in way], list(parent)
    base = np.array(at)
    gap = np.linalg.norm(wants[:, None] - base[None], axis=2)
    who, far = gap.argmin(1), gap.min(1)
    for _ in range(260):
        if not len(wants):
            break
        new = []
        for k in np.unique(who):
            mine = wants[who == k] - at[k]
            pull = (mine / np.linalg.norm(mine, axis=1, keepdims=True)).sum(0)
            pull = pull / max(1e-6, np.linalg.norm(pull)) + 0.35 * way[k] / np.linalg.norm(way[k]) + rng.normal(0, 0.16, 3) + (0, 0, 0.10)
            pull /= np.linalg.norm(pull)
            new.append((k, at[k] + pull * step, pull))
        start = len(at)
        for k, p, d in new:
            at.append(p), way.append(d), parent.append(int(k))
        fresh = np.array(at[start:])
        gap = np.linalg.norm(wants[:, None] - fresh[None], axis=2)
        closer = gap.min(1) < far
        who = np.where(closer, gap.argmin(1) + start, who)
        far = np.minimum(far, gap.min(1))
        keep = far > near
        wants, who, far = wants[keep], who[keep], far[keep]
    at, parent = np.array(at), np.array(parent)
    # Every branch is as strong as all the twigs it carries.
    load = np.zeros(len(at))
    children = np.bincount(parent[parent >= 0], minlength=len(at))
    for i in range(len(at) - 1, -1, -1):
        load[i] += 1.0 if not children[i] else 0
        if parent[i] >= 0:
            load[parent[i]] += load[i]
    radius = 0.0052 * tall / 3 * load ** 0.44
    radius *= thick / radius[0]
    flare = np.clip(1 - at[:, 2] / (0.10 * tall), 0, 1) ** 2
    return at, parent, np.maximum(radius, 0.0035) * (1 + 0.8 * flare * (load > load.max() * 0.4)), children, np.array(way), wide, tall


def wood_mesh(at, parent, radius):
    """Tubes along the skeleton. Each stretch from fork to tip is one tube, so the bark runs through."""
    heavy = {}
    for i, p in enumerate(parent):
        if p >= 0 and (p not in heavy or radius[i] > radius[heavy[p]]):
            heavy[p] = i
    verts, faces, count = [], [], 0
    for i, p in enumerate(parent):
        if p >= 0 and heavy[p] == i:
            continue
        line = [p] if p >= 0 else []
        k = i
        while True:
            line.append(k)
            if k not in heavy:
                break
            k = heavy[k]
        if len(line) < 2:
            continue
        pts = at[line]
        r = radius[line].copy()
        if p >= 0:
            r[0] = min(r[0], r[1] * 1.35)
        sides = 14 if r.max() > 0.03 else 7 if r.max() > 0.012 else 4
        ahead = np.gradient(pts, axis=0)
        ahead /= np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9)
        ref = np.array([1.0, 0.13, 0.05]) if abs(ahead[0][2]) > 0.8 else np.array([0.05, 0.13, 1.0])
        side = np.cross(ahead, ref)
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        up = np.cross(side, ahead)
        a = np.arange(sides) * 2 * math.pi / sides
        ring_ = pts[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * side[:, None] + np.sin(a)[None, :, None] * up[:, None])
        n = len(line)
        verts.append(ring_.reshape(-1, 3))
        j, s = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing="ij")
        s2 = (s + 1) % sides
        faces.append((np.stack([j * sides + s, j * sides + s2, (j + 1) * sides + s2, (j + 1) * sides + s], -1) + count).reshape(-1, 4))
        count += n * sides
    return np.concatenate(verts).astype(np.float32), np.concatenate(faces)


class Leaves:
    """Every leaf of one tree, as numbers. `points` works out where they are in this weather."""

    def __init__(self, at, radius, children, way, tone, rng):
        thin = np.flatnonzero((radius < np.quantile(radius, 0.90)) & (at[:, 2] > at[:, 2].max() * 0.25))
        each = np.where(children[thin] == 0, 9, 4)
        node = np.repeat(thin, each)
        order = np.concatenate([np.arange(n) for n in each])
        n = len(node)
        along = way[node] / np.linalg.norm(way[node], axis=1, keepdims=True)
        side = np.cross(along, rng.normal(size=(n, 3)))
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        # Leaves leave the twig at an angle, one after the other round it, and turn up to the light.
        ahead = along * rng.uniform(0.25, 1.0, (n, 1)) + side * rng.uniform(0.5, 1.1, (n, 1)) + (0, 0, 0.10)
        self.ahead = (ahead / np.linalg.norm(ahead, axis=1, keepdims=True)).astype(np.float32)
        self.at = (at[node] - along * 0.05 * (order / 11)[:, None] + self.ahead * rng.uniform(0.0, 0.05, (n, 1))).astype(np.float32)
        self.sky = (rng.normal(0, 0.45, (n, 3)) + (0, -0.1, 1.0)).astype(np.float32)
        self.long = (rng.uniform(0.056, 0.098, n) * np.where(children[node] == 0, 1.0, 0.9)).astype(np.float32)
        self.rank, self.phase = rng.random(n).astype(np.float32), rng.random(n).astype(np.float32) * 6.283
        # Whole twigs lose their leaves together, not one leaf in every ten.
        self.rank = 0.55 * self.rank + 0.45 * rng.random(len(at)).astype(np.float32)[node]
        self.rank = self.rank.argsort().argsort().astype(np.float32) / n
        clump = rng.random(len(at) // 40 + 1)[node // 40]
        self.tone = np.clip(tone + 0.30 * (clump - 0.5) + rng.normal(0, 0.10, n), 0, 1).astype(np.float32)
        self.count = n

    def faces(self):
        i = np.arange(self.count)[:, None] * 6
        return np.concatenate([i + (0, 1, 2, 3), i + (0, 3, 4, 5)])

    def points(self, at, bare, droop, flutter, t, curl, stream=0.0, across=None):
        ahead = self.ahead * (1 - 0.75 * droop)
        ahead[:, 2] -= 1.05 * droop
        ahead[:, 0] += 1.5 * stream  # leaves point downwind
        if flutter:
            ahead = ahead + flutter * np.stack([np.sin(t + self.phase), np.cos((t if across is None else across) + 2 * self.phase), 0.8 * np.sin(2 * t + 3 * self.phase)], -1)
        ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
        side = np.cross(ahead, self.sky)
        side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6)
        up = np.cross(side, ahead)
        long = (self.long * np.clip((self.rank - bare) / 0.05, 0, 1))[:, None]
        wide, fold = long * (0.33 - 0.16 * curl), long * (0.10 + 0.20 * curl)
        a, b = at + ahead * long * 0.30, at + ahead * long * 0.68 - up * long * 0.03
        tip = at + ahead * long - up * long * (0.12 + 0.30 * curl)
        lift = up * fold
        return np.stack([at, a + side * wide + lift, b + side * wide * 0.80 + lift, tip, b - side * wide * 0.80 + lift, a - side * wide + lift], 1).reshape(-1, 3)


def bark():
    mat = fs.plain("bark", "#7d5238", 0.9)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    coord, stretch, noise, ramp, bump = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeMapping"), nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeValToRGB"), nodes.new("ShaderNodeBump")
    stretch.inputs["Scale"].default_value = (22, 22, 5)
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.0, 6
    links.new(coord.outputs["Object"], stretch.inputs[0])
    links.new(stretch.outputs[0], noise.inputs["Vector"])
    links.new(noise.outputs[0], ramp.inputs[0])
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.36, kit.rgb("#4b3426")
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.66, kit.rgb("#96745a")
    links.new(ramp.outputs[0], fs.principled(mat).inputs["Base Color"])
    links.new(noise.outputs[0], bump.inputs["Height"])
    bump.inputs["Distance"].default_value = 0.03
    links.new(bump.outputs[0], fs.principled(mat).inputs["Normal"])
    return mat


class Trees:
    """A handful of trees of four kinds. `weather` sets colour and what has fallen, `sway` bends wood and leaves for a frame."""

    def __init__(self, drawn):
        self.leaf = fs.plain("tree", "#ffffff", 0.45)
        nodes, links = self.leaf.node_tree.nodes, self.leaf.node_tree.links
        tone, own, add, self.paint, shine, both = (nodes.new(f"ShaderNode{n}") for n in ("VertexColor", "ObjectInfo", "MapRange", "Mix", "BsdfTranslucent", "MixShader"))
        tone.layer_name, self.paint.data_type = "Color", "RGBA"
        shift = nodes.new("ShaderNodeMath")
        links.new(own.outputs["Random"], add.inputs["Value"])  # no two trees quite the same green
        add.inputs["To Min"].default_value, add.inputs["To Max"].default_value = -0.12, 0.12
        links.new(tone.outputs["Color"], shift.inputs[0])
        links.new(add.outputs["Result"], shift.inputs[1])
        links.new(shift.outputs[0], self.paint.inputs[0])
        # Rime sits on the side of a leaf that faces the sky.
        self.rime = nodes.new("ShaderNodeMix")
        self.rime.data_type = "RGBA"
        up, split, top, self.much = (nodes.new(f"ShaderNode{n}") for n in ("NewGeometry", "SeparateXYZ", "MapRange", "Math"))
        links.new(up.outputs["Normal"], split.inputs[0])
        links.new(split.outputs["Z"], top.inputs["Value"])
        top.inputs["From Min"].default_value, top.inputs["From Max"].default_value = -1.5, 0.15
        links.new(top.outputs["Result"], self.much.inputs[0])
        self.much.operation, self.much.inputs[1].default_value = "MULTIPLY", 0.0
        links.new(self.much.outputs[0], self.rime.inputs[0])
        links.new(self.paint.outputs[2], self.rime.inputs[6])
        self.rime.inputs[7].default_value = kit.rgb("#eef4fb")
        self.grey = nodes.new("ShaderNodeHueSaturation")
        links.new(self.rime.outputs[2], self.grey.inputs["Color"])
        links.new(self.grey.outputs[0], fs.principled(self.leaf).inputs["Base Color"])
        links.new(self.grey.outputs[0], shine.inputs["Color"])
        both.inputs[0].default_value = 0.50  # sun through the leaves
        links.new(fs.principled(self.leaf).outputs[0], both.inputs[1])
        links.new(shine.outputs[0], both.inputs[2])
        links.new(both.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
        skin = bark()
        self.kinds = {}
        for kind in KINDS:
            at, parent, radius, children, way, wide, tall = skeleton(kind)
            wood, faces = wood_mesh(at, parent, radius)
            leaves = Leaves(at, radius, children, way, KINDS[kind][-1], np.random.default_rng(KINDS[kind][0] + 100))
            w = drawn(wood, faces, None, f"{kind}_wood", skin)
            l = drawn(leaves.points(leaves.at, 0, 0, 0, 0, 0), leaves.faces(), np.repeat(leaves.tone, 6)[:, None] * np.ones((1, 3)), f"{kind}_leaves", self.leaf, smooth=False)
            self.kinds[kind] = dict(wood=wood, leaves=leaves, meshes=(w.data, l.data), tall=tall, wide=wide)
            print("TREE", kind, len(at), "twigs", leaves.count, "leaves", flush=True)
            for o in (w, l):
                bpy.data.objects.remove(o, do_unlink=True)
        for i, (kind, x, y, size) in enumerate(PLACES):
            for mesh in self.kinds[kind]["meshes"]:
                obj = fs.link(bpy.data.objects.new(f"tree{i}", mesh))
                obj.location, obj.scale = (x, y, 0), [size] * 3
        for i, (kind, x, y) in enumerate((("oak", -5.5, -13.0), ("maple", -1.8, -14.5), ("birch", 2.2, -13.5), ("linden", 6.0, -14.0))):
            for mesh in self.kinds[kind]["meshes"]:  # behind us: only the shiny fruit sees them, in place of a bare horizon
                obj = fs.link(bpy.data.objects.new(f"behind{i}", mesh))
                obj.location, obj.scale = (x, y, -0.6), (2.0, 1.4, 1.5)
                obj.visible_shadow = obj.visible_diffuse = obj.visible_camera = False
        self.state = dict(bare=0.0, droop=0.0, curl=0.0)
        self.done = None

    def weather(self, dry=0.0, frost=0.0, bare=None, droop=0.0, curl=None):
        k = min(1.0, dry * 1.1)
        mixed = lambda a, b: tuple(np.array(kit.rgb(a)[:3]) * (1 - k) + np.array(kit.rgb(b)[:3]) * k) + (1.0,)
        self.paint.inputs[6].default_value, self.paint.inputs[7].default_value = mixed("#47832a", "#5f4a30"), mixed("#c3e56c", "#bda676")
        self.much.inputs[1].default_value = min(1.0, 1.15 * frost)
        self.state = dict(bare=0.90 * dry ** 1.2 if bare is None else bare, droop=max(droop, 0.45 * dry), curl=0.8 * dry if curl is None else curl)

    def sway(self, push, wave, flutter=0.02, steady=0.0, stream=0.0, across=None):
        """`push` bends the crowns by that share of their height, `steady` leans them for good and `stream` draws them out downwind. `wave` runs in radians, and so does `across`, the leaves' second beat."""
        key = (*self.state.values(), push, wave, flutter, steady, stream, across)
        if key == self.done:
            return
        self.done = key
        for i, tree in enumerate(self.kinds.values()):
            tall, wide = tree["tall"], tree["wide"]
            def moved(p):
                high = np.clip(p[:, 2] / tall, 0, 1.2)
                out = np.hypot(p[:, 0], p[:, 1]) / wide
                bend = high ** 1.7 * tall
                branch = out * tall * push * 0.8
                q = p.copy()
                q[:, 0] += bend * (steady + push * math.sin(wave + i * 1.7)) + branch * 0.5 * np.sin(wave + 2.1 * p[:, 2] + 1.3 * p[:, 1] + i)
                q[:, 1] += bend * 0.3 * push * math.sin(wave + i * 2.3)
                if stream:  # the lee side is pulled out and the windward side pressed in
                    lee = p[:, 0] / wide
                    q[:, 0] += 0.36 * stream * wide * high * np.where(lee > 0, 1.7 * lee, 0.55 * -lee)
                q[:, 2] += branch * np.sin(wave + 2.6 * p[:, 0] + 1.7 * p[:, 1] + i) - 0.5 * bend * steady ** 2 - 0.10 * out * high * self.state["droop"] * tall * 0.4
                return q
            wood, leaves = tree["meshes"]
            wood.vertices.foreach_set("co", moved(tree["wood"]).astype(np.float32).ravel())
            wood.update()
            q = tree["leaves"].points(moved(tree["leaves"].at), self.state["bare"], self.state["droop"], flutter, wave, self.state["curl"], stream, across)
            leaves.vertices.foreach_set("co", q.astype(np.float32).ravel())
            leaves.update()
