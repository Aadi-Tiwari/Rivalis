"""The trees and bushes round the yard.

.venv/Scripts/python trees.py -- [--out=DIR] [--look] [--sprigs]
All of them go into public/models/trees.glb, standing on the ground at the origin. Every tree comes twice: `oak` for
the front row and `oak_far`, with fewer and bigger sprigs, for the rows behind it. --look renders them on the
processor and exports nothing. --sprigs only draws the leaf picture.

A crown is a few hundred small cards, each one a picture of a sprig with a dozen real leaves on it. The second UV map
is for the wind: how far along the sprig a point is, and a number that tells the sprigs apart. The picture has each sprig
twice, in leaf in the upper half and bare in the lower half, so a frost or a drought can strip them one by one.
"""
import math
import pathlib
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import build as studio  # noqa: E402
import plantkit as kit  # noqa: E402
from plantkit import Part, blade, curve, empty, frame, mix, rgb, tube  # noqa: E402

BARK = (rgb("#7d5238"), rgb("#96694a"))
SHEET = 1024
GOLDEN = 2.399963
BARE = (rgb("#80634c"), rgb("#a08468"))


# --- the picture of leaves ---------------------------------------------------

def sprig(leaves, twigs, bare, left, low, size, seed):
    """A twig that forks, with loose leaves that leave gaps between them. It fills a square whose lower left corner is given."""
    rng = random.Random(seed)
    greens = [rgb(c) for c in ("#5f9a35", "#74ad41", "#4f8a31", "#86b94c", "#6aa23a")]
    foot = Vector((left + size / 2, low + size * 0.02, 0))
    size *= 0.87  # A leaf that crosses into the next square would show up cut in half.
    layer = 0
    # Side twigs first, so the middle one lies over them.
    arms = [(0.20, 1.02, 0.42), (0.15, -0.98, 0.44), (0.46, 0.74, 0.34), (0.42, -0.80, 0.34), (0.0, rng.uniform(-0.08, 0.08), 0.80)]
    for start, turn, long in arms:
        turn += rng.uniform(-0.12, 0.12)
        root = foot + Vector((0, start * size * 0.80, 0))
        way = Vector((math.sin(turn), math.cos(turn), 0))
        curl = Vector((-way.y, way.x, 0)) * rng.uniform(-0.10, 0.10)
        stem = [root + (way * t + curl * t * t) * size * long + Vector((0, 0, size * 0.02)) for t in (i / 8 for i in range(9))]
        tube(twigs, stem, size * 0.010, size * 0.004, rgb("#6f7f3a"), rgb("#88a04a"), sides=6)
        # Thicker than life, or nothing would be left of it a few metres away.
        tube(bare, stem, size * 0.017, size * 0.007, *BARE, sides=6)
        count = 9 if long > 0.6 else 5
        for i in range(count):
            t = 1.0 if i == count - 1 else 0.22 + 0.72 * i / (count - 1) if long < 0.6 else 0.30 + 0.66 * i / (count - 1)
            at = stem[min(8, round(t * 8))]
            side = 1 if i % 2 else -1
            spread = turn + (0 if i == count - 1 else side * rng.uniform(0.75, 1.15) * (1.1 - 0.35 * t))
            leaf_way = Vector((math.sin(spread), math.cos(spread), rng.uniform(-0.15, 0.25)))
            size_now = size * rng.uniform(0.185, 0.235) * (1.08 if i == count - 1 else 1)
            green = greens[rng.randrange(5)]
            layer += 1
            reach = leaf_way.normalized() * size_now * rng.uniform(0.55, 0.8)
            tube(bare, [at, at + reach * 0.5 + Vector((0, 0, size * 0.01)), at + reach + curl * 0.3], size * 0.009, size * 0.005, *BARE, sides=5)
            matrix = frame(at + Vector((0, 0, size * (0.01 + 0.008 * layer))), leaf_way, roll=rng.uniform(-0.65, 0.65))
            blade(leaves, matrix, size_now, size_now * rng.uniform(0.50, 0.62), (mix(green, rgb("#3f7a2a"), 0.25), mix(green, rgb("#b7d873"), 0.35)), nu=14, half=4, droop=rng.uniform(0.15, 0.6), cup=0.35)


def sprigs(path):
    """The four sprigs in leaf, over the same four without a leaf on them."""
    return np.concatenate([draw(path.with_name("sprigs-bare.png"), True), draw(path, False)])


def draw(path, stripped):
    """Draws four sprigs from straight above, then carries their colour out past the edges so nothing goes dark in the distance."""
    kit.clear_scene()
    leaves, twigs, bare = Part(), Part(), Part()
    for k in range(4):
        sprig(leaves, twigs, bare, k % 2, k // 2, 1.0, 40 + k)
    if stripped:
        bare.to_object("bare", kit.material("twig", None, 0.8))
    else:
        leaves.to_object("leaves", kit.material("leaf", "pinnate", 0.6))
        twigs.to_object("twigs", kit.material("twig", None, 0.8))
    scene = bpy.context.scene
    studio.light_scene(True, 14)
    scene.cycles.samples = 48
    # Even light, with just enough from one side to show the folds. The sun in the app does the rest.
    for lamp in [o for o in scene.objects if o.type == "LIGHT"]:
        lamp.data.energy = 1.5 if lamp.name == "key" else 0.0
        lamp.rotation_euler = (math.radians(26), math.radians(-18), 0)
    next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs["Color"].default_value = (1, 1, 1, 1)
    next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs["Strength"].default_value = 0.85
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.type, camera.data.ortho_scale, camera.location = "ORTHO", 2.0, (1, 1, 5)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x = scene.render.resolution_y = SHEET
    scene.render.film_transparent = True
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = "PNG", "RGBA"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)

    image = bpy.data.images.load(str(path))
    pixels = np.empty(SHEET * SHEET * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(SHEET, SHEET, 4)
    alpha = pixels[..., 3:]
    paint, weight = pixels[..., :3] * (alpha > 0.5), (alpha > 0.5).astype(np.float32)
    filled, known = paint.copy(), weight.copy()
    reach = 1
    while known.min() == 0 and reach < SHEET:
        far, much = np.zeros_like(filled), np.zeros_like(known)
        for dy, dx in ((0, reach), (0, -reach), (reach, 0), (-reach, 0)):
            far += np.roll(filled, (dy, dx), (0, 1))
            much += np.roll(known, (dy, dx), (0, 1))
        new = (known == 0) & (much > 0)
        filled = np.where(new, far / np.maximum(much, 1e-6), filled)
        known = np.where(new, 1, known)
        reach = reach + 1 if reach < 6 else reach * 2
    pixels[..., :3] = filled
    # A picture format may throw away the colour of a point nobody can see, so leave every point a trace.
    pixels[..., 3] = np.maximum(pixels[..., 3], 3 / 255)
    return pixels


def foliage(pixels, cut=False):
    """`cut` drops the traces in the see-through parts, which only a render would show."""
    image = bpy.data.images.new("sprigs", SHEET, SHEET * 2, alpha=True)
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    mat = bpy.data.materials.new("foliage")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.8
    picture, tint, blend = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeVertexColor"), nodes.new("ShaderNodeMix")
    picture.image, tint.layer_name = image, "Color"
    blend.data_type, blend.blend_type = "RGBA", "MULTIPLY"
    blend.inputs[0].default_value = 1.0
    links.new(picture.outputs["Color"], blend.inputs[6])
    links.new(tint.outputs["Color"], blend.inputs[7])
    links.new(blend.outputs[2], bsdf.inputs["Base Color"])
    edge = picture.outputs["Alpha"]
    if cut:
        sharp = nodes.new("ShaderNodeMath")
        sharp.operation, sharp.inputs[1].default_value = "GREATER_THAN", 0.4
        links.new(edge, sharp.inputs[0])
        edge = sharp.outputs[0]
    links.new(edge, bsdf.inputs["Alpha"])
    return mat


# --- trees -------------------------------------------------------------------

class Crown:
    """Cards that hang round a set of balls. Remembers a normal and a wind number for each point."""

    def __init__(self, balls, rng):
        self.balls, self.rng, self.part = balls, rng, Part()
        self.normals, self.wind = [], []
        self.middle = sum((c * r ** 3 for c, r in balls), Vector()) / sum(r ** 3 for _, r in balls)
        self.low = min(c.z - r for c, r in balls)
        self.high = max(c.z + r for c, r in balls)
        k = np.arange(26) + 0.5
        z = 1 - 2 * k / 26
        self.ways = np.stack([np.sqrt(1 - z * z) * np.cos(k * GOLDEN), np.sqrt(1 - z * z) * np.sin(k * GOLDEN), z], -1)
        self.sky = 0.35 + 0.65 * np.clip(z * 0.7 + 0.5, 0, 1)

    def light(self, spot):
        """How much sky a point sees past the rest of the crown, 0..1."""
        free = np.ones(len(self.ways))
        for c, r in self.balls:
            to = np.array(c - spot)
            along = self.ways @ to
            miss = np.maximum(0, to @ to - along ** 2)
            inside = to @ to < (r * 0.72) ** 2
            free = np.where((miss < (r * 0.72) ** 2) & ((along > 0) | inside), free * 0.35, free)
        return float((free * self.sky).sum() / self.sky.sum())

    def card(self, at, out, size, tint):
        rng = self.rng
        # Sprigs point out and a little up, and lie at all sorts of angles, so the crown looks full from every side.
        way = (out + Vector((rng.uniform(-0.9, 0.9), rng.uniform(-0.9, 0.9), rng.uniform(-0.55, 0.85)))).normalized()
        m = frame(at - way * size * 0.42, way, up=out + Vector((0, 0, 0.35)), roll=rng.uniform(-0.8, 0.8))
        wide, fold = size * 0.5, size * 0.13
        points = [m @ Vector((x * wide, y * size, (0 if x == 0 else -fold) - 0.10 * size * y * y)) for y in (0, 1) for x in (-1, 0, 1)]
        cell = rng.randrange(4)
        left, low, flip = cell % 2 * 0.5, cell // 2 * 0.5, rng.random() < 0.5
        uv = [(left + 0.5 * ((1 - x) if flip else x), 0.5 + (low + 0.5 * y) / 2) for y in (0, 1) for x in (0, 0.5, 1)]
        faces = [(0, 1, 4, 3), (1, 2, 5, 4)]
        colors = []
        for p in points:
            light = self.light(p)
            rise = (p.z - self.low) / (self.high - self.low)
            shade = 0.30 + 0.86 * light ** 1.15 + 0.10 * rise
            cool = mix((0.80, 1.0, 0.92, 1), (1.04, 1.0, 0.86, 1), min(1.0, light * 1.25))
            colors.append(tuple(shade * c * t for c, t in zip(cool, tint))[:3] + (1.0,))
            ball = min(self.balls, key=lambda b: (p - b[0]).length / b[1])
            soft = ((p - ball[0]).normalized() * 0.62 + (p - self.middle).normalized() * 0.42 + out * 0.15 + Vector((0, 0, 0.22))).normalized()
            self.normals.append(soft)
        phase = rng.random()
        self.wind += [(phase, y) for y in (0.0, 1.0) for _ in range(3)]
        self.part.add(points, faces, colors, [[uv[i] for i in f] for f in faces])

    def fill(self, count, size, tints):
        rng = self.rng
        total = sum(r ** 2 for _, r in self.balls)
        for c, r in self.balls:
            many = max(5, round(count * r ** 2 / total))
            start = rng.uniform(0, 6)
            for i in range(many):
                z = 1 - 2 * (i + 0.5) / many
                a = i * GOLDEN + start
                out = Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
                at = c + out * r * rng.uniform(0.72, 1.0)
                # Leaves deep inside another ball would never be seen.
                if any((at - o).length < s * 0.62 for o, s in self.balls if o is not c):
                    continue
                self.card(at, out, size * rng.uniform(0.82, 1.18), mix(tints[0], tints[1], rng.random()))

    def to_object(self, name, mat, parent):
        obj = self.part.to_object(name, mat, parent)
        mesh = obj.data
        second = mesh.uv_layers.new(name="Wind")
        spots = [self.wind[loop.vertex_index] for loop in mesh.loops]
        second.data.foreach_set("uv", [v for s in spots for v in s])
        mesh.uv_layers.active_index = 0
        mesh.normals_split_custom_set_from_vertices([tuple(n) for n in self.normals])
        return obj


def limb(wood, start, end, thick, thin, sag, rng, sides):
    """A branch that leaves on its own line and curls up to where its leaves are."""
    steps = 7
    side = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * (end - start).length * 0.07
    line = [start.lerp(end, t) + Vector((0, 0, -sag * math.sin(math.pi * t))) + side * math.sin(math.pi * t) for t in (i / steps for i in range(steps + 1))]
    tube(wood, line, thick, thin, *BARK, sides=sides)
    return line


def tree(name, seed, tall, bare, wide, balls, lean, thick, tints, cards, far, forks=1):
    """`balls` places the clumps of leaves: (turn, out, up, size), as shares of the crown."""
    made = []
    for distant in (False, True):
        rng = random.Random(seed)
        wood = Part()
        sides = 6 if distant else 11
        crown_low = tall * bare
        spots = [(Vector((math.cos(a) * o * wide, math.sin(a) * o * wide, crown_low + (tall - crown_low) * u)), r * wide) for a, o, u, r in balls]
        for fork in range(forks):
            foot = Vector(((fork - (forks - 1) / 2) * thick * 1.7, 0, -0.05))
            top = Vector((lean[0] + (fork - (forks - 1) / 2) * wide * 0.5, lean[1], crown_low + (tall - crown_low) * 0.62))
            stem = [foot.lerp(top, t) + Vector((math.sin(t * 5 + seed) * 0.035, math.cos(t * 4 + seed) * 0.035 - 0.035, 0)) * tall * 0.4 * t for t in (i / 12 for i in range(13))]
            # Roots flare where the trunk meets the ground.
            tube(wood, stem, thick, thick * 0.34, *BARK, sides=sides, bulge=lambda t: 1 + 0.75 * math.exp(-t * 22))
            if not distant or forks == 1:
                for k, (c, r) in enumerate(spots):
                    if k % forks != fork:
                        continue
                    t = 0.40 + 0.45 * (c.z - crown_low) / (tall - crown_low)
                    limb(wood, stem[round(t * 12)], c - Vector((0, 0, r * 0.15)), thick * 0.42, thick * 0.12, 0.10 * r, rng, 4 if distant else 7)
        crown = Crown(spots, rng)
        crown.fill(far if distant else cards, (0.62 if distant else 0.44) * (tall / 3) ** 0.5, tints)
        root = empty(f"{name}_far" if distant else name)
        wood.to_object(f"{root.name}_wood", MATS["bark"], root)
        crown.to_object(f"{root.name}_leaves", MATS["foliage"], root)
        made.append(root)
    return made


def bush(name, seed, balls, tints, cards):
    crown = Crown([(Vector((x, y, z)), r) for x, y, z, r in balls], random.Random(seed))
    crown.fill(cards, 0.36, tints)
    root = empty(name)
    crown.to_object(f"{name}_leaves", MATS["foliage"], root)
    return [root]


MATS = {}
FRESH, DEEP, SUNNY, SOFT = (1.02, 1.04, 0.86, 1), (0.74, 0.90, 0.80, 1), (1.18, 1.12, 0.80, 1), (0.90, 1.02, 0.94, 1)


def forest():
    ring = lambda n, out, up, size, turn=0.0: [(turn + i * 2 * math.pi / n, out, up, size) for i in range(n)]  # noqa: E731
    made = []
    made += tree("oak", 3, 3.0, 0.30, 1.12, ring(5, 0.58, 0.36, 0.46, 0.4) + ring(4, 0.40, 0.68, 0.44, 0.9) + [(0, 0.0, 0.86, 0.42), (0, 0, 0.45, 0.45)],
                 (0.05, 0.03), 0.105, (FRESH, SOFT), 430, 120)
    made += tree("linden", 8, 3.6, 0.27, 0.90, ring(4, 0.50, 0.22, 0.46) + ring(4, 0.48, 0.50, 0.50, 0.8) + ring(3, 0.30, 0.76, 0.42, 0.3) + [(0, 0.02, 0.93, 0.32), (0, 0, 0.42, 0.5)],
                 (-0.04, 0.06), 0.095, (SOFT, DEEP), 430, 120)
    made += tree("maple", 14, 2.7, 0.34, 1.20, ring(6, 0.66, 0.34, 0.40, 0.2) + ring(4, 0.36, 0.70, 0.44, 0.5) + [(1.1, 0.10, 0.88, 0.36), (0, 0, 0.44, 0.44)],
                 (-0.08, 0.02), 0.100, (SUNNY, FRESH), 420, 115)
    made += tree("birch", 21, 3.3, 0.32, 0.98, ring(3, 0.62, 0.24, 0.40, 0.7) + ring(4, 0.56, 0.52, 0.42, 0.1) + ring(3, 0.34, 0.80, 0.38, 1.4) + [(0, 0, 0.94, 0.28), (0, 0, 0.45, 0.42)],
                 (0.02, -0.03), 0.072, (SUNNY, SOFT), 420, 115, forks=2)
    made += bush("bush", 31, [(0, 0, 0.36, 0.44), (0.46, 0.08, 0.28, 0.36), (-0.44, -0.06, 0.30, 0.38), (0.10, -0.30, 0.24, 0.32), (-0.12, 0.30, 0.26, 0.33)], (FRESH, DEEP), 130)
    made += bush("shrub", 37, [(0, 0, 0.50, 0.42), (0.26, 0.10, 0.34, 0.38), (-0.26, -0.10, 0.36, 0.38), (0.04, 0.02, 0.80, 0.28)], (SUNNY, DEEP), 110)
    return made


def look(roots, path):
    """Everything in a row, lit like the plants."""
    x = 0.0
    for r in roots:
        low, high = studio.bounds(r)
        x += (high[0] - low[0]) / 2
        r.location.x = x
        x += (high[0] - low[0]) / 2 + 0.15
    ground = Part()
    ground.add([(-30, -30, 0), (60, -30, 0), (60, 30, 0), (-30, 30, 0)], [(0, 1, 2, 3)], [rgb("#7fae4c")] * 4, [[(0, 0), (1, 0), (1, 1), (0, 1)]])
    ground.to_object("ground", kit.material("soil", None, 0.95))
    bpy.context.view_layer.update()
    studio.light_scene(True, 14)
    studio.shoot(path, (x / 2, 0, 1.7), x * 1.95, 2.6, (2200, 560), lens=70, swing=0.0)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = next((pathlib.Path(a[6:]) for a in args if a.startswith("--out=")), studio.MODELS)
    sheet = HERE / "previews" / "sprigs.png"
    sheet.parent.mkdir(exist_ok=True)
    pixels = sprigs(sheet)
    if "--sprigs" in args:
        return
    kit.clear_scene()
    MATS.update(foliage=foliage(pixels, "--look" in args), bark=kit.material("bark", "wood", 0.9))
    roots = forest()
    bpy.context.view_layer.update()
    for r in roots:
        low, high = studio.bounds(r)
        print("TREE", r.name, "triangles", kit.triangle_count(r), "size", [round(b - a, 2) for a, b in zip(low, high)])
    if "--look" in args:
        look(roots, HERE / "previews" / "trees.png")
        return
    kit.export_glb(roots, out / "trees.glb")
    print(f"BUILT trees {(out / 'trees.glb').stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
