"""Build crops, export them for the web app and render previews.

blender/.venv/Scripts/python blender/build.py -- [--no-render] [--cpu] [--threads=7] [--out=DIR] [--look] [crop ...]

--out builds into DIR/models, DIR/thumbs and DIR/previews, so a running site never reads a half-written file.
--look builds only the full-grown plant and renders its portrait and whole figure, for quick checks. Nothing is exported.
"""
import importlib
import math
import pathlib
import sys

import bpy
from mathutils import Vector

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import plantkit as kit  # noqa: E402
from catalog import CROPS, STAGES  # noqa: E402

MODELS = HERE.parent / "public" / "models"
PREVIEWS = HERE / "previews"
THUMBS = HERE.parent / "public" / "thumbs"


def materials(leaf_texture):
    return {
        "leaf": kit.material("leaf", leaf_texture, 0.58),
        "pinnate": kit.material("sepal", "pinnate", 0.58) if leaf_texture != "pinnate" else None,
        "glossy": kit.material("glossy", leaf_texture, 0.50),
        "fibre": kit.material("stem", "fibre", 0.65),
        "wood": kit.material("wood", "wood", 0.80),
        "skin": kit.material("skin", "skin", 0.32, coat=0.45),
        "matte": kit.material("matte", None, 0.75),
        "eye": kit.material("eye", None, 0.08, coat=1.0),
    }


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def bounds(root):
    corners = [o.matrix_world @ Vector(c) for o in root.children_recursive if o.type == "MESH" for c in o.bound_box]
    return ([min(c[i] for c in corners) for i in range(3)], [max(c[i] for c in corners) for i in range(3)])


def light_scene(cpu=False, threads=7):
    scene = bpy.context.scene
    lamps = (("key", 3.4, (1.0, 0.92, 0.80), (46, 10, -36)), ("rim", 1.4, (0.85, 0.95, 1.0), (62, 0, 150)))
    for name, energy, color, angles in lamps:
        lamp = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
        lamp.data.energy, lamp.data.angle, lamp.data.color = energy, 0.06, color
        lamp.rotation_euler = [math.radians(a) for a in angles]
        scene.collection.objects.link(lamp)
    world = bpy.data.worlds.new("sky")
    background = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None) if world.node_tree else None
    if background:
        background.inputs["Color"].default_value = (0.70, 0.82, 0.92, 1)
        background.inputs["Strength"].default_value = 0.75
    scene.world = world
    scene.view_settings.view_transform = "Standard"
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    if cpu:  # A quick look while something else has the graphics card.
        scene.cycles.samples = 14
        scene.render.threads_mode, scene.render.threads = "FIXED", threads
        return
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == "OPTIX"
    scene.cycles.device = "GPU"


def shoot(path, target, distance, height, size, lens=60, swing=0.10):
    scene = bpy.context.scene
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.lens = lens
    camera.location = (target[0] + distance * swing, target[1] - distance, height)
    scene.collection.objects.link(camera)
    aim(camera, target)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.image_settings.file_format = "WEBP" if path.suffix == ".webp" else "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def visible(crop):
    """How much of the plant a portrait shows, in metres, and how far its middle sits from the eyes."""
    return CROPS[crop].get("portrait", (CROPS[crop]["head"] * 4.07, 0.0))


def portrait(crop, grown, path, size, low=0.0):
    eyes = [o for o in grown.children_recursive if "_eye_" in o.name]
    spot = grown.location + sum((o.location for o in eyes), Vector()) / 2
    span, shift = visible(crop)
    shift += span * low
    distance = span * 70 / 36
    shoot(path, (spot.x, spot.y, spot.z + shift), distance, spot.z + shift + span * 0.10, size, lens=70, swing=0.0)


def look(crop, root, folder, threads):
    """Two quick pictures of one plant: its portrait, and all of it."""
    low, high = bounds(root)
    ground = kit.Part()
    ground.add([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [(0, 1, 2, 3)],
               [kit.rgb("#cdc3aa")] * 4, [[(0, 0), (1, 0), (1, 1), (0, 1)]])
    ground.to_object("ground", kit.material("soil", None, 0.95))
    light_scene(True, threads)
    portrait(crop, root, folder / f"{crop}_face.png", (440, 440))
    tall, wide = high[2] - low[2], high[0] - low[0]
    span = max(tall, wide) * 1.12
    shoot(folder / f"{crop}_whole.png", ((high[0] + low[0]) / 2, 0, tall * 0.5), span * 60 / 36, tall * 0.5 + span * 0.35, (440, 440))


def preview(crop, roots, cpu=False, threads=7):
    soil = kit.material("soil", None, 0.95)
    cursor = 0.0
    tallest = 0.0
    backdrop = []
    for root in roots:
        low, high = bounds(root)
        root.location.x = cursor - low[0]
        cursor += high[0] - low[0] + 0.10
        tallest = max(tallest, high[2])
        mound = kit.Part()
        kit.Body((root.location.x, 0, -0.015), 0.13, 0.22).add_to(mound, lambda up, t: kit.rgb("#5e402c"))
        backdrop.append(mound.to_object("mound", soil))
    ground = kit.Part()
    ground.add([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [(0, 1, 2, 3)],
               [kit.rgb("#b9ab8c")] * 4, [[(0, 0), (1, 0), (1, 1), (0, 1)]])
    backdrop.append(ground.to_object("ground", soil))
    light_scene(cpu, threads)
    bpy.context.scene.render.film_transparent = False

    wide = max(cursor, tallest * 1.7)
    shoot(PREVIEWS / f"{crop}.png", (cursor / 2, 0, tallest * 0.46), wide * 1.85, tallest * 1.05,
          (1600, max(420, min(1000, round(1600 * tallest * 1.5 / wide)))))
    grown = roots[3]
    portrait(crop, grown, PREVIEWS / f"{crop}_close.png", (1000, 1000))

    # Cut-out portrait for the plant picker.
    others = [part for root in roots if root != grown for part in root.children_recursive]
    for obj in backdrop + others:
        obj.hide_render = True
    bpy.context.scene.render.film_transparent = True
    low = 0.0
    if CROPS[crop].get("sunk") or crop in ("potato", "sweetpotato"):
        # The ground cuts out what is under it. The face sits lower, to leave room for the leaves.
        ground = backdrop[-1]
        ground.hide_render, ground.is_holdout, low = False, True, 0.15
    portrait(crop, grown, THUMBS / f"{crop}.webp", (176, 176), low)


def main():
    global MODELS, PREVIEWS, THUMBS
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    options = dict(a[2:].split("=", 1) for a in args if a.startswith("--") and "=" in a)
    threads = int(options.get("threads", 7))
    if "out" in options:
        out = pathlib.Path(options["out"])
        MODELS, PREVIEWS, THUMBS = out / "models", out / "previews", out / "thumbs"
    crops = [a for a in args if not a.startswith("--")] or list(CROPS)
    for folder in (MODELS, PREVIEWS, THUMBS):
        folder.mkdir(parents=True, exist_ok=True)
    for crop in crops:
        spec = CROPS[crop]
        kit.clear_scene()
        mats = materials(spec.get("leaf_texture", "pinnate"))
        mats["pinnate"] = mats["pinnate"] or mats["leaf"]
        family = importlib.import_module(spec["family"])
        stages = [s for s in STAGES if s[0] == "s3"] if "--look" in args else STAGES
        roots = [family.build(f"{crop}_{stage}", spec, mats, growth, ripe, wilt)
                 for stage, growth, ripe, wilt in stages]
        bpy.context.view_layer.update()
        if "--look" in args:
            print(f"LOOK {crop} triangles {kit.triangle_count(roots[0])}", flush=True)
            look(crop, roots[0], PREVIEWS, threads)
            continue
        kit.export_glb(roots, MODELS / f"{crop}.glb")
        size = (MODELS / f"{crop}.glb").stat().st_size / 1e6
        print(f"BUILT {crop} {size:.1f} MB, triangles {[kit.triangle_count(r) for r in roots]}", flush=True)
        if "--no-render" not in args:
            preview(crop, roots, "--cpu" in args, threads)


if __name__ == "__main__":
    main()
