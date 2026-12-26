"""Renders the garden as film stills: the same cast, bed and camera in every kind of weather.

The stills are pinned as frames for the video models, which only add the movement.
.venv/Scripts/python filmset.py -- OUT_DIR shot [shot ...] [--small]
Shots: grow_000 .. grow_100, dry_000 .. dry_100, any key of LOOKS, face_<crop>, sad_<crop>
"""
import functools
import importlib
import math
import pathlib
import random
import sys

import bpy
import numpy as np
from mathutils import Euler, Quaternion, Vector

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import plantkit as kit  # noqa: E402
from catalog import CROPS  # noqa: E402

# Drawing the leaf and wood textures is slow, and every shot uses the same ones.
kit._leaf_maps = functools.cache(kit._leaf_maps)
kit._surface_maps = functools.cache(kit._surface_maps)

# crop, x, y (smaller is nearer the camera), size on set
CAST = [
    ("eggplant", -1.42, 0.12, 1.1), ("carrot", -0.86, -0.34, 1.45), ("lettuce", -0.24, -0.32, 1.4),
    ("tomato", 0.42, 0.24, 0.8), ("pepper", 0.92, -0.02, 1.2), ("watermelon", 1.5, -0.26, 1.0),
]
BED = (-2.15, 2.15, -0.62, 0.62)
SOIL = 0.30

# sun: height and heading in degrees, strength. sky: zenith and horizon colours, brightness.
LOOKS = {
    "clear": dict(sun=(40, -38, 5.4, "#ffe6bd"), sky=("#2f7fd6", "#a9d4f5", 1.0), clouds=0.4),
    "gold": dict(sun=(13, -62, 4.6, "#ffb469"), sky=("#6f9fd6", "#ffd9a8", 0.85), clouds=0.45),
    "drought": dict(sun=(62, -20, 5.6, "#fff0cf"), sky=("#9fc3dc", "#f3e7c9", 1.15), clouds=0.0, dry=1.0, droop=0.9, mood="tired"),
    "heat": dict(sun=(30, -50, 6.0, "#ffc27a"), sky=("#f0b469", "#ffe0a0", 1.15), clouds=0.0, dry=0.55, droop=0.35, mood="tired", haze=("#ffd9a0", 0.014)),
    "flood": dict(sun=(50, 20, 0.5, "#cfdcea"), sky=("#7b8d9e", "#b4c3cf", 1.0), clouds=0.9, exposure=1.75, water=0.045, wet=1.0, rain=900, mood="worried"),
    "hail": dict(sun=(50, 20, 0.7, "#d8e2ee"), sky=("#6d7b8b", "#aab7c4", 0.95), clouds=0.95, exposure=1.75, wet=0.6, hail=520, mood="worried"),
    "cold": dict(sun=(9, -70, 1.7, "#ffd9c2"), sky=("#8fb1dc", "#e6ecf6", 0.9), clouds=0.2, frost=0.8, haze=("#e6effa", 0.014), exposure=1.6, mood="worried"),
    "smoke": dict(sun=(17, -14, 3.0, "#ffa060"), sky=("#a8693f", "#e0a066", 0.8), clouds=0.0, haze=("#d9b08c", 0.05), exposure=1.25, mood="worried"),
    "wind": dict(sun=(34, -40, 1.8, "#f0f0e6"), sky=("#7f9ab4", "#c9d6df", 0.95), clouds=0.9, lean=0.26, exposure=1.4, mood="worried"),
    "night": dict(sun=(46, -44, 1.5, "#a9c4ff"), sky=("#142552", "#3a5596", 0.8), exposure=1.9, clouds=0.0, stars=True, mood="asleep", fireflies=34),
}
MOODS = {"happy": (-52, "happy"), "tired": (2, "worried"), "worried": (-40, "worried"), "asleep": (62, "happy")}


def principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def scatter(child, spots):
    """Copies `child` to every (position, up, turn, size) without making thousands of objects."""
    verts, faces = [], []
    for at, up, turn, size in spots:
        up = Vector(up).normalized()
        side = up.orthogonal().normalized()
        side.rotate(Quaternion(up, turn))
        ahead = up.cross(side)
        r = size * 0.8774  # An equal-sided triangle with an area of size squared.
        at = Vector(at)
        base = len(verts)
        verts += [at + (side * math.cos(a) + ahead * math.sin(a)) * r for a in (0, 2.0944, 4.18879)]
        faces.append((base, base + 1, base + 2))
    mesh = bpy.data.meshes.new("spots")
    mesh.from_pydata(verts, [], faces)
    carrier = link(bpy.data.objects.new("spots", mesh))
    carrier.instance_type, carrier.use_instance_faces_scale = "FACES", True
    carrier.show_instancer_for_render = False
    child.parent, child.location = carrier, (0, 0, 0)


def soften(mat, amount):
    """Fades a texture towards flat colour, so wood reads as wood and not as stripes."""
    blend, links = next(n for n in mat.node_tree.nodes if n.type == "MIX"), mat.node_tree.links
    texture, tint = (blend.inputs[i].links[0].from_socket for i in (6, 7))
    links.new(tint, blend.inputs[6])
    links.new(texture, blend.inputs[7])
    blend.inputs[0].default_value = 1 - amount
    return mat


def plain(name, color, rough=0.8, **inputs):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = principled(mat)
    node.inputs["Base Color"].default_value = kit.rgb(color)
    node.inputs["Roughness"].default_value = rough
    for key, value in inputs.items():
        node.inputs[key.replace("_", " ")].default_value = value
    return mat


def dried(green, straw, dry):
    return between(green, straw, min(1, dry * 1.15))


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def weather_materials(mats, look):
    """Wet things shine, frozen things turn white on top."""
    wet, frost = look.get("wet", 0), look.get("frost", 0)
    for mat in mats:
        node, nodes, links = principled(mat), mat.node_tree.nodes, mat.node_tree.links
        if wet:
            node.inputs["Roughness"].default_value *= 1 - 0.55 * wet
            node.inputs["Coat Weight"].default_value = 0.7 * wet
        if frost and mat.name not in ("eye",):
            normal, noise = nodes.new("ShaderNodeNewGeometry"), nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = 90
            split, add, power = nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeMath"), nodes.new("ShaderNodeMapRange")
            links.new(normal.outputs["Normal"], split.inputs[0])
            links.new(split.outputs["Z"], add.inputs[0])
            links.new(noise.outputs[0], add.inputs[1])
            links.new(add.outputs[0], power.inputs["Value"])
            power.inputs["From Min"].default_value, power.inputs["From Max"].default_value = 0.75, 1.45
            power.inputs["To Max"].default_value = frost
            blend = nodes.new("ShaderNodeMix")
            blend.data_type = "RGBA"
            old = node.inputs["Base Color"].links
            if old:
                links.new(old[0].from_socket, blend.inputs[6])
            else:
                blend.inputs[6].default_value = node.inputs["Base Color"].default_value
            blend.inputs[7].default_value = (0.86, 0.93, 1.0, 1)
            links.new(power.outputs["Result"], blend.inputs[0])
            links.new(blend.outputs[2], node.inputs["Base Color"])


def pose(root, mood, look_at=None):
    lid, mouth = MOODS[mood]
    for obj in root.children_recursive:
        if "_lid_" in obj.name:
            obj.rotation_euler.x = math.radians(lid)
        elif "_mouth_" in obj.name:
            obj.hide_render = not obj.name.endswith(mouth)
        elif "_eye_" in obj.name and look_at is not None:
            way = Vector(look_at) - obj.matrix_world.translation
            obj.rotation_euler = Euler((math.asin(max(-0.4, min(0.4, way.z / way.length))) * 0.9, 0,
                                        max(-0.6, min(0.6, math.atan2(way.x, -way.y)))), "ZXY")


def plant(crop, growth, wilt, name=None):
    spec = CROPS[crop]
    mats = {
        "leaf": kit.material("leaf", spec.get("leaf_texture", "pinnate"), 0.52),
        "pinnate": kit.material("sepal", "pinnate", 0.55),
        "glossy": kit.material("glossy", spec.get("leaf_texture", "pinnate"), 0.45),
        "fibre": kit.material("stem", "fibre", 0.6), "wood": kit.material("wood", "wood", 0.8),
        "skin": kit.material("skin", "skin", 0.28, coat=0.5), "matte": kit.material("matte", None, 0.75),
        "eye": kit.material("eye", None, 0.06, coat=1.0),
    }
    # Light shines through real leaves.
    for key in ("leaf", "pinnate", "glossy"):
        principled(mats[key]).inputs["Subsurface Weight"].default_value = 0.25
        principled(mats[key]).inputs["Subsurface Radius"].default_value = (0.012, 0.02, 0.004)
    family = importlib.import_module(spec["family"])
    ripe = max(0.0, min(1.0, (growth - 0.25) / 0.7))
    return family.build(name or crop, spec, mats, growth, ripe, wilt), list(mats.values())


def soil(look):
    x0, x1, y0, y1 = BED
    nx, ny = 560, 190
    xs, ys = np.linspace(x0, x1, nx), np.linspace(y0, y1, ny)
    grid = kit._fbm(7, 5, 6)
    fine = kit._fbm(40, 9, 3)
    size = grid.shape[0]
    pick = lambda t, k: (t[np.ix_(((ys - y0) * k * size / 4).astype(int) % size, ((xs - x0) * k * size / 4).astype(int) % size)])  # noqa: E731
    rough = pick(grid, 1) * 0.05 + pick(fine, 2) * 0.016
    dry = look.get("dry", 0)
    cracks = pick(kit._cell_edges(9, 3), 1.7) * dry
    height = rough * (1 - 0.7 * dry) - cracks * 0.03
    dark, pale = np.array(kit.rgb("#5a3a24")[:3]), np.array(kit.rgb("#b08a5e")[:3])
    tone = dark * (0.65 + 0.8 * pick(fine, 2)[..., None]) * (1 - dry) + pale * (0.75 + 0.35 * pick(grid, 1)[..., None]) * dry
    tone = tone * (1 - 0.75 * cracks[..., None])
    part = kit.Part()
    height[:2] = height[-2:] = 0.0
    verts = [(x, y, SOIL + height[j, i]) for j, y in enumerate(ys) for i, x in enumerate(xs)]
    faces = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)]
    part.add(verts, faces, [(*c, 1) for c in tone.reshape(-1, 3)], [[(0, 0)] * 4] * len(faces))
    mat = kit.material("soil", None, 0.95)
    part.to_object("soil", mat)
    crumb = plain("crumb", dried("#4a2f1d", "#a17c54", dry), 0.95)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
    seed = bpy.context.object
    seed.data.materials.append(crumb)
    rng = random.Random(4)
    scatter(seed, [((rng.uniform(x0, x1), rng.uniform(y0, y1), SOIL + 0.024), [rng.gauss(0, 1) for _ in range(3)],
                    rng.random() * 6, 0.004 + 0.013 * rng.random() ** 3) for _ in range(2200)])
    seed.scale.z = 0.7
    return [mat, crumb]


def box(name, center, size, mat, bevel=0.008, tint="#c99b66", along="x"):
    part = kit.Part()
    cx, cy, cz = center
    sx, sy, sz = (s / 2 for s in size)
    corners = [(cx + a * sx, cy + b * sy, cz + c * sz) for c in (-1, 1) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)]
    long, wide = (size[0], size[2]) if along == "x" else (size[2], size[0])
    u, v = wide / 0.26, long / 1.9
    off = random.Random(name).random()
    uv = [(off, off), (off, off + v), (off + u, off + v), (off + u, off)] if along == "x" else [(off, off), (off + u, off), (off + u, off + v), (off, off + v)]
    part.add(corners, faces, [kit.rgb(tint)] * 8, [uv] * 6)
    obj = part.to_object(name, mat)
    obj.data.shade_flat()
    edge = obj.modifiers.new("bevel", "BEVEL")
    edge.width, edge.segments = bevel, 2
    return obj


def garden(look):
    dry = look.get("dry", 0)
    wood = soften(kit.material("planks", "wood", 0.72), 0.5)
    x0, x1, y0, y1 = BED
    for row in range(2):
        z = 0.085 + row * 0.165
        box(f"front{row}", (0, y0 - 0.02, z), (x1 - x0 + 0.08, 0.04, 0.16), wood, tint="#b98a58" if row else "#a97c4d")
        box(f"back{row}", (0, y1 + 0.02, z), (x1 - x0 + 0.08, 0.04, 0.16), wood, tint="#a97c4d")
        for x in (x0, x1):
            box(f"side{row}{x}", (x, 0, z), (0.04, y1 - y0, 0.16), wood, tint="#a97c4d")
    for x in (x0 - 0.01, x1 + 0.01):
        box(f"post{x}", (x, y0 - 0.02, 0.19), (0.09, 0.09, 0.38), wood, tint="#9b7044", along="z")
    fence = soften(kit.material("fence", "wood", 0.85), 0.6)
    for i in range(44):
        x = -6.2 + i * 0.285
        box(f"picket{i}", (x, 3.6, 0.68), (0.279, 0.03, 1.36 + 0.03 * math.sin(i * 9)), fence, tint=("#b9a184", "#a99174", "#c2ab8e")[i % 3], along="z")

    lawn = plain("lawn", dried("#5c8f33", "#c2a866", dry), 0.95)
    bpy.ops.mesh.primitive_plane_add(size=60)
    bpy.context.object.data.materials.append(lawn)
    blade = kit.Part()
    rng = random.Random(2)
    tones = [kit.rgb(dried(g, d, dry)) for g, d in (("#3f7a1e", "#bb9f5a"), ("#5f9a2a", "#d6bf7c"), ("#7bb036", "#a8904e"))]
    for _ in range(46):
        a, r, lean = rng.random() * 6.28, rng.random() * 0.09, rng.uniform(0.01, 0.05)
        h, w = rng.uniform(0.05, 0.12), 0.004
        px, py, dx, dy = r * math.cos(a), r * math.sin(a), math.cos(a * 3), math.sin(a * 3)
        c = rng.choice(tones)
        blade.add([(px - w * dy, py + w * dx, 0), (px + w * dy, py - w * dx, 0), (px + dx * lean * 0.5, py + dy * lean * 0.5, h * 0.7), (px + dx * lean, py + dy * lean, h)],
                  [(0, 1, 2), (0, 2, 3)], [kit.mix(c, kit.rgb("#2b4a18"), 0.5)] * 2 + [c, kit.mix(c, kit.rgb("#e8f08a"), 0.15)], [[(0, 0)] * 3] * 2)
    grass = kit.material("grass", None, 0.7)
    tuft = blade.to_object("tuft", grass)
    spots = []
    while len(spots) < 15000:
        x, y = rng.uniform(-5.5, 5.5), rng.uniform(-2.8, 3.5)
        if not (x0 - 0.06 < x < x1 + 0.06 and y0 - 0.06 < y < y1 + 0.06):
            spots.append(((x, y, 0), (rng.gauss(0, 0.08), rng.gauss(0, 0.08), 1), rng.random() * 6.28, rng.uniform(0.7, 1.35)))
    scatter(tuft, spots)

    # Loose, uneven trees far behind the fence. The lens blurs them.
    leafy = plain("tree", dried("#6aa544", "#a89c58", dry), 0.55)
    principled(leafy).inputs["Subsurface Weight"].default_value = 0.3
    bpy.ops.mesh.primitive_plane_add(size=1)
    leaf = bpy.context.object
    leaf.scale = (1, 0.6, 1)
    leaf.data.materials.append(leafy)
    bark = plain("bark", "#5b4630", 0.9)
    spots = []
    for tx, ty, tz, spread in ((-5.4, 8.6, 2.7, 1.9), (-2.2, 10.5, 2.3, 1.5), (0.9, 11.5, 2.2, 1.3), (3.6, 9.2, 3.0, 2.0), (7.0, 9.8, 2.6, 1.8)):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.11, depth=tz, location=(tx, ty, tz * 0.5))
        bpy.context.object.data.materials.append(bark)
        for k in range(22):
            d = Vector([rng.gauss(0, 1) for _ in range(3)]).normalized() * spread * (0.0 if k == 0 else rng.uniform(0.25, 0.8))
            puff = spread * (0.6 if k == 0 else rng.uniform(0.26, 0.42))
            for _ in range(620):
                n = Vector([rng.gauss(0, 1) for _ in range(3)]).normalized()
                spots.append(((tx + d.x + n.x * puff, ty + d.y + n.y * puff, tz + d.z * 0.75 + n.z * puff * 0.75),
                              n + Vector([rng.gauss(0, 0.5) for _ in range(3)]), rng.random() * 6, rng.uniform(0.07, 0.15)))
    scatter(leaf, spots)
    return [wood, fence, grass, lawn, leafy]


def sky(look):
    scene = bpy.context.scene
    world = scene.world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    back = next((n for n in nodes if n.type == "BACKGROUND"), None) or nodes.new("ShaderNodeBackground")
    out = next((n for n in nodes if n.type == "OUTPUT_WORLD"), None) or nodes.new("ShaderNodeOutputWorld")
    links.new(back.outputs[0], out.inputs["Surface"])
    zenith, horizon, power = look["sky"]
    back.inputs["Strength"].default_value = power
    coord, split, ramp = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeMapRange")
    links.new(coord.outputs["Generated"], split.inputs[0])
    links.new(split.outputs["Z"], ramp.inputs["Value"])
    ramp.inputs["From Min"].default_value, ramp.inputs["From Max"].default_value = 0.0, 0.55
    blue = nodes.new("ShaderNodeMix")
    blue.data_type = "RGBA"
    blue.inputs[6].default_value, blue.inputs[7].default_value = kit.rgb(horizon), kit.rgb(zenith)
    links.new(ramp.outputs["Result"], blue.inputs[0])
    last = blue.outputs[2]
    if look.get("clouds"):
        noise, cover, cloud = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeMapRange"), nodes.new("ShaderNodeMix")
        stretch = nodes.new("ShaderNodeMapping")
        stretch.inputs["Scale"].default_value = (1.6, 1.6, 5.0)
        links.new(coord.outputs["Generated"], stretch.inputs[0])
        links.new(stretch.outputs[0], noise.inputs["Vector"])
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.7, 9
        links.new(noise.outputs[0], cover.inputs["Value"])
        cover.inputs["From Min"].default_value, cover.inputs["From Max"].default_value = 0.66 - look["clouds"] * 0.3, 0.80 - look["clouds"] * 0.1
        cloud.data_type = "RGBA"
        links.new(cover.outputs["Result"], cloud.inputs[0])
        links.new(last, cloud.inputs[6])
        cloud.inputs[7].default_value = kit.mix(kit.rgb(horizon), kit.rgb("#ffffff"), 0.75 if power > 0.8 else 0.12)
        last = cloud.outputs[2]
    if look.get("stars"):
        dots, sharp, add = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeMapRange"), nodes.new("ShaderNodeMix")
        dots.inputs["Scale"].default_value = 260
        links.new(coord.outputs["Generated"], dots.inputs["Vector"])
        links.new(dots.outputs[0], sharp.inputs["Value"])
        sharp.inputs["From Min"].default_value, sharp.inputs["From Max"].default_value = 0.735, 0.80
        add.data_type = "RGBA"
        links.new(sharp.outputs["Result"], add.inputs[0])
        links.new(last, add.inputs[6])
        add.inputs[7].default_value = (3, 3, 3.4, 1)
        last = add.outputs[2]
    links.new(last, back.inputs["Color"])

    up, heading, strength, color = look["sun"]
    lamp = link(bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")))
    lamp.data.energy, lamp.data.angle, lamp.data.color = strength, 0.02 if strength > 1 else 0.6, kit.rgb(color)[:3]
    lamp.rotation_euler = (math.radians(90 - up), 0, math.radians(heading))
    fill = link(bpy.data.objects.new("fill", bpy.data.lights.new("fill", "AREA")))
    fill.data.energy, fill.data.size, fill.location = 26 * power, 4, (1.5, -4.5, 2.6)
    aim(fill, (0, 0, 0.5))
    if look.get("haze"):
        color, thick = look["haze"]
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 5, 3))
        cube = bpy.context.object
        cube.scale = (30, 18, 8)
        fog = bpy.data.materials.new("fog")
        fog.use_nodes = True
        n = fog.node_tree.nodes
        n.remove(principled(fog))
        vol = n.new("ShaderNodeVolumeScatter")
        vol.inputs["Color"].default_value, vol.inputs["Density"].default_value = kit.rgb(color), thick
        fog.node_tree.links.new(vol.outputs[0], next(x for x in n if x.type == "OUTPUT_MATERIAL").inputs["Volume"])
        cube.data.materials.append(fog)


def extras(look, tops):
    rng = random.Random(8)
    if look.get("water"):
        x0, x1, y0, y1 = BED
        pool = plain("pool", "#6d5238", 0.04, IOR=1.33, Coat_Weight=1.0)
        nodes, links = pool.node_tree.nodes, pool.node_tree.links
        noise, bump = nodes.new("ShaderNodeTexNoise"), nodes.new("ShaderNodeBump")
        noise.inputs["Scale"].default_value, bump.inputs["Strength"].default_value = 34, 0.35
        links.new(noise.outputs[0], bump.inputs["Height"])
        links.new(bump.outputs[0], principled(pool).inputs["Normal"])
        for w, d, z in ((x1 - x0, y1 - y0, SOIL + look["water"] - 0.012), (14, 8, 0.05)):
            bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, z))
            bpy.context.object.scale = (w, d, 1)
            bpy.context.object.data.materials.append(pool)
    ball = lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=9, radius=1)  # noqa: E731
    def seed(op, mat, scale=(1, 1, 1)):
        op()
        bpy.context.object.data.materials.append(mat)
        bpy.context.object.scale = scale
        return bpy.context.object
    any_way = lambda: [rng.gauss(0, 1) for _ in range(3)]  # noqa: E731
    if look.get("rain"):
        drop = seed(ball, plain("rain", "#f2f8fd", 0.05, Alpha=0.5), (0.018, 0.018, 1))
        scatter(drop, [((rng.uniform(-3, 3), rng.uniform(-2.6, 2.4), rng.uniform(0.1, 3.0)), (0.07, 0, 1), 0, rng.uniform(0.05, 0.11)) for _ in range(look["rain"])])
    if look.get("hail"):
        stones = []
        for i in range(look["hail"]):
            r = rng.uniform(0.007, 0.017)
            low = i % 5 < 3
            at = (rng.uniform(*BED[:2]), rng.uniform(*BED[2:]), SOIL + 0.03 + r * 0.6) if low else (rng.uniform(-2.6, 2.6), rng.uniform(-1.2, 1.4), rng.uniform(0.4, 2.4))
            stones.append((at, any_way(), 0, r))
        scatter(seed(ball, plain("ice", "#f4faff", 0.15, Subsurface_Weight=0.4)), stones)
    if look.get("leaves"):
        loose = [((rng.uniform(-2.6, 2.6), rng.uniform(-1.2, 1.6), rng.uniform(0.35, 2.0)), any_way(), rng.random() * 6, rng.uniform(0.03, 0.055)) for _ in range(look["leaves"])]
        bpy.ops.mesh.primitive_circle_add(vertices=10, radius=0.8, fill_type="NGON")
        leaf = bpy.context.object
        leaf.scale = (1, 0.45, 1)
        leaf.data.materials.append(plain("loose", "#8fae3f", 0.7))
        scatter(leaf, loose)
    if look.get("fireflies"):
        glow = plain("glow", "#fff2a0", 1, Emission_Strength=22.0)
        principled(glow).inputs["Emission Color"].default_value = kit.rgb("#ffe066")
        scatter(seed(ball, glow), [((rng.uniform(-2.2, 2.2), rng.uniform(-0.9, 1.6), rng.uniform(0.45, 1.8)), any_way(), 0, 0.007) for _ in range(look["fireflies"])])


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def camera(location, target, lens, focus, fstop):
    cam = link(bpy.data.objects.new("camera", bpy.data.cameras.new("camera")))
    cam.location, cam.data.lens = location, lens
    aim(cam, target)
    cam.data.dof.use_dof, cam.data.dof.focus_distance, cam.data.dof.aperture_fstop = True, focus, fstop
    bpy.context.scene.camera = cam


def render(path, size, samples, exposure, film="AgX"):
    scene = bpy.context.scene
    scene.view_settings.exposure = exposure
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = "GPU", samples, True
    scene.cycles.volume_step_rate = 4
    scene.view_settings.view_transform = film
    scene.view_settings.look = "AgX - Punchy" if film == "AgX" else "None"
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def between(a, b, t):
    """The weather part way from one look to another."""
    if isinstance(b, str):
        return "#%02x%02x%02x" % tuple(round(int(a[i:i + 2], 16) * (1 - t) + int(b[i:i + 2], 16) * t) for i in (1, 3, 5))
    if isinstance(b, tuple):
        return tuple(between(x, y, t) for x, y in zip(a, b))
    return a + (b - a) * t


def drying(t):
    a, b = LOOKS["clear"], LOOKS["drought"]
    return {**{k: between(a[k], b[k], t) for k in ("sun", "sky", "clouds")}, "dry": t, "droop": 0.9 * t, "wilt": t,
            "mood": "happy" if t < 0.3 else "worried" if t < 0.6 else "tired"}


def film_garden(shot, out, small):
    growth = int(shot[5:]) / 100 if shot.startswith("grow_") else 1.0
    look = LOOKS["clear"] if shot.startswith("grow_") else drying(int(shot[4:]) / 100) if shot.startswith("dry_") else LOOKS[shot]
    mats = garden(look) + soil(look)
    droop = look.get("droop", 0)
    tops = []
    for crop, x, y, size in CAST:
        if growth <= 0.02:
            continue
        soft = crop in ("lettuce", "pepper", "tomato", "eggplant")
        root, own = plant(crop, max(0.05, growth), look.get("wilt", 1 if droop > 0.5 else 0) if soft else 0)
        mats += own
        root.location, root.scale = (x, y, SOIL + 0.012), [size] * 3
        root.rotation_euler = (0, look.get("lean", 0) * (1.0 if crop in ("tomato", "eggplant", "pepper") else 0.35), random.Random(crop).uniform(-0.12, 0.12))
        bpy.context.view_layer.update()
        pose(root, look.get("mood", "happy"), None if look.get("mood") == "asleep" else (0.1, -5.0, 1.05))
        tops.append((x, y))
    weather_materials({m.name: m for m in mats}.values(), look)
    sky(look)
    extras(look, tops)
    camera((0.04, -5.0, 1.06), (0.04, 0, 0.80), 44, 4.95, 0.75)
    render(out / f"{shot}.png", (768, 416) if small else (1536, 832), 48 if small else 160, look.get("exposure", 1.1))


def film_face(crop, out, small, mood):
    """A portrait on one flat colour, so the clip can sit in any panel."""
    wilt = 1 if mood == "worried" else 0
    root, mats = plant(crop, 1.0, 0)
    bpy.context.view_layer.update()
    pose(root, "tired" if wilt else "happy")
    eyes = [o for o in root.children_recursive if "_eye_" in o.name]
    mid = sum((o.matrix_world.translation for o in eyes), Vector()) / len(eyes)
    head = CROPS[crop]["head"]
    wall = plain("wall", "#cfeac6" if not wilt else "#f3dca4", 1.0)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 6, 0), rotation=(math.radians(90), 0, 0))
    bpy.context.object.data.materials.append(wall)
    look = LOOKS["clear"]
    sky(look)
    # Even light on the wall, so its colour stays flat.
    nodes, links = wall.node_tree.nodes, wall.node_tree.links
    glow = nodes.new("ShaderNodeEmission")
    glow.inputs["Color"].default_value = principled(wall).inputs["Base Color"].default_value
    links.new(glow.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    # Wide enough to see what kind of plant it is, as in the plant menu.
    span, shift = CROPS[crop].get("portrait", (head * 4.07, 0.0))
    reach = span * 62 / 36
    camera((mid.x, mid.y - reach, mid.z + shift + span * 0.10), (mid.x, mid.y, mid.z + shift), 62, reach, 11)
    render(out / f"{'sad' if wilt else 'face'}_{crop}.png", (384, 384) if small else (768, 768), 64 if small else 128, 0.0, "Standard")


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    small = "--small" in args
    out, *shots = [a for a in args if not a.startswith("--")]
    out = pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for shot in shots:
        # Thousands of grass tufts: removing them one by one takes longer than the render.
        bpy.data.batch_remove(list(bpy.data.objects))
        kit.clear_scene()
        if shot.startswith(("face_", "sad_")):
            kind, crop = shot.split("_", 1)
            film_face(crop, out, small, "worried" if kind == "sad" else "happy")
        else:
            film_garden(shot, out, small)
        print("SHOT", shot, flush=True)


if __name__ == "__main__":
    main()
