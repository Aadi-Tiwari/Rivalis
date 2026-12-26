"""Portrait loops: every plant breathes, looks about and blinks, happy and thirsty, on the flat colours of the plant menu.

.venv/Scripts/python portraits.py -- OUT_DIR [--lane=0/3] [--frames=0-95] [--size=768] [--samples=48] [crop[:dry] ...]
Frames land in OUT_DIR/<crop>[-dry]/0000.png. A loop closes by itself: every movement is a whole number of waves.
"""
import math
import pathlib
import random
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import bpy
import numpy as np
from mathutils import Vector

import filmset as fs
import plantkit as kit
from actors import Actor, ease, lids, one_age
from film import OPEN, TAU, blink, glance

SECONDS, FPS = 4, 24
FRAMES = SECONDS * FPS
BURIED = {"carrot", "beet", "radish", "turnip", "onion", "garlic", "potato", "sweetpotato"}  # the soil hides most of these
WILT = 0.30  # thirsty leaves hang, but the plant keeps its colour


class Sitter(Actor):
    """A plant at one age. Without a neck it bends along its length, up to the eyes, and the face moves as one piece."""

    def __init__(self, crop, dry):
        self.wilt = WILT if dry else 0.0
        crop_, age, out = one_age((crop, 1.0 + self.wilt))
        out = {k: np.asarray(v)[None] for k, v in out.items()}
        bpy.data.batch_remove(list(bpy.data.objects))
        kit.clear_scene()
        self.take(crop, {**out, "ages": np.array([age], np.float32)}, (0, 0, 0), 1.0, 0.0, 1.0, self.wilt)

    def weights(self, tag, p):
        if self.stalked:
            return super().weights(tag, p)
        if tag == "soil":
            return np.zeros(len(p), np.float32)
        return np.asarray(ease(p[:, 2] / self.reach), np.float32)

    def pivot(self):
        if self.stalked:
            return super().pivot()
        eyes = np.array([s for tag, s in self.spots.items() if tag.startswith("eye")])
        self.middle = eyes.mean(0)
        self.reach = max(0.04, float(self.middle[2]) * 0.86)
        return np.array([self.middle[0], self.middle[1] * 0.5, 0.0], np.float32)


def stage(crop, dry, size, samples):
    """The set of `filmset.film_face`, kept for a whole loop."""
    actor = Sitter(crop, dry)
    bpy.context.view_layer.update()
    eyes = [o for tag, o in actor.parts.items() if tag.startswith("eye")]
    actor.play(age=actor.ages[0])
    mid = sum((Vector(o.location) for o in eyes), Vector()) / len(eyes)
    wall = fs.plain("wall", "#f3dca4" if dry else "#cfeac6", 1.0)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 6, 0), rotation=(math.radians(90), 0, 0))
    bpy.context.object.data.materials.append(wall)
    fs.sky(fs.LOOKS["clear"])
    nodes, links = wall.node_tree.nodes, wall.node_tree.links
    glow = nodes.new("ShaderNodeEmission")
    glow.inputs["Color"].default_value = fs.principled(wall).inputs["Base Color"].default_value
    links.new(glow.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    head = fs.CROPS[crop]["head"]
    span, shift = fs.CROPS[crop].get("portrait", (head * 4.07, 0.0))
    if crop in BURIED:
        # The ground has the colour of the wall, so it only shows by what it hides. The face sits low, to leave room for the leaves.
        bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
        bpy.context.object.data.materials.append(wall)
        shift += span * 0.15
    reach = span * 62 / 36
    actor.lively = 1.0 if actor.stalked else min(0.75, 0.55 * span / mid.z)  # a tall climber leans from the ground, and must not swing out of the picture
    fs.camera((mid.x, mid.y - reach, mid.z + shift + span * 0.10), (mid.x, mid.y, mid.z + shift), 62, reach, 11)
    scene = bpy.context.scene
    scene.view_settings.view_transform, scene.view_settings.look, scene.view_settings.exposure = "Standard", "None", 0.0
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    c = scene.cycles
    c.device, c.samples, c.use_denoising, c.denoising_use_gpu = "GPU", samples, True, True
    c.use_adaptive_sampling, c.adaptive_threshold, c.seed, c.use_animated_seed = True, 0.02, 3, False
    scene.render.use_persistent_data = True
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.image_settings.file_format, scene.render.image_settings.compression = "PNG", 15
    return actor


def pose(actor, dry, t, r):
    """`r` holds the habits of this plant, so 38 loops side by side never move in step."""
    wave = lambda n, at=0.0: math.sin(TAU * n * t / SECONDS + r["at"] + at)
    s = actor.lively
    side = r["side"]
    if dry:
        sag = 0.5 + 0.5 * wave(1)
        shut = blink([r["blink"]], t, SECONDS, long=0.7)
        return dict(age=actor.ages[0], pitch=s * (0.05 + 0.06 * sag), roll=s * 0.035 * wave(1, 1.0), breath=0.012 * wave(2), sway=(0.006 * s * wave(1, 2.0), 0), bob=0.012, bob_at=TAU * t / SECONDS + r["at"],
                    **lids(-2 + 12 * sag, shut), gaze=glance([(0.5 * r["blink"] + 0.2, (0.16 * side, -0.18)), (r["blink"] + 1.2, (0.0, -0.05))], t % SECONDS, SECONDS, quick=0.3), mood=1.0, worry=0.8)
    shut = blink([r["blink"], r["blink"] + 0.36 if r["twice"] else r["blink"]], t, SECONDS, long=0.24)
    look = glance([(r["look"], (0.34 * side, 0.06)), (r["look"] + 1.3, (0.0, 0.0))], t % SECONDS, SECONDS)
    lean = float(np.exp(-(((t - r["look"] - 0.8 + SECONDS / 2) % SECONDS - SECONDS / 2) / 0.65) ** 2))
    return dict(age=1.0, pitch=s * 0.030 * wave(2), roll=s * (0.035 * wave(1) + 0.045 * side * lean), yaw=s * 0.06 * side * lean, breath=0.009 * wave(2, 1.0), sway=(0.009 * s * wave(1, 0.5), 0.004 * s * wave(1)),
                bob=0.030, bob_at=TAU * t / SECONDS + r["at"], **lids(OPEN, shut), gaze=look)


def habits(crop):
    r = random.Random("portrait" + crop)
    look = r.uniform(0.5, 1.6)
    return dict(at=r.random() * TAU, side=r.choice((-1, 1)), look=look, blink=look + r.choice((-0.10, 1.25, 1.9)), twice=r.random() < 0.3)


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    options = dict(a[2:].split("=", 1) for a in args if a.startswith("--") and "=" in a)
    out, *jobs = [a for a in args if not a.startswith("--")]
    jobs = jobs or [c + d for c in sorted(fs.CROPS) for d in ("", ":dry")]
    lane, lanes = (int(v) for v in options.get("lane", "0/1").split("/"))
    first, last = (int(v) for v in options.get("frames", f"0-{FRAMES - 1}").split("-"))
    step = int(options.get("step", 1))
    kit.FILM = True
    for job in jobs[lane::lanes]:
        crop, _, dry = job.partition(":")
        folder = pathlib.Path(out) / (crop + ("-dry" if dry else ""))
        frames = [f for f in range(first, last + 1, step) if not (folder / f"{f:04d}.png").exists()]
        if not frames:
            continue
        folder.mkdir(parents=True, exist_ok=True)
        began = time.time()
        bpy.data.batch_remove(list(bpy.data.objects))
        kit.clear_scene()
        actor = stage(crop, bool(dry), int(options.get("size", 768)), int(options.get("samples", 48)))
        ready, r = time.time(), habits(crop)
        for f in frames:
            actor.play(**pose(actor, bool(dry), f / FPS, r))
            part = folder / f"{f:04d}.part.png"
            bpy.context.scene.render.filepath = str(part)
            bpy.ops.render.render(write_still=True)
            part.replace(folder / f"{f:04d}.png")
        print(f"LOOP {job} set {ready - began:.1f}s, {(time.time() - ready) / len(frames):.2f}s a frame", flush=True)


if __name__ == "__main__":
    main()
