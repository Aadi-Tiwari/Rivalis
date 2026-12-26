"""The film cast: plants that grow, wilt, breathe, blink and get hit by hail.

A builder makes one plant at one age. `ages` builds it at many, with the same points in the same order each time
(`plantkit.FILM`), and keeps the results in a file. An Actor blends between them and then moves the points for the frame.
.venv/Scripts/python actors.py -- CACHE_DIR crop [crop ...]
"""
import importlib
import math
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

GROWN = [0.07, 0.10, 0.135, 0.18, 0.23, 0.285, 0.345, 0.41, 0.48, 0.55, 0.62, 0.69, 0.76, 0.83, 0.90, 0.95, 1.0]
WILTED = [0.12, 0.25, 0.40, 0.55, 0.70, 0.85, 1.0]
# One line of ages: 0 to 1 is growth, 1 to 2 is wilting at full size.
AGES = GROWN + [1 + w for w in WILTED]


def one_age(job):
    """Every point and colour of one plant at one age. The names are the parts, the arrays their points."""
    crop, age = job
    import bpy
    import filmset
    import plantkit as kit
    kit.FILM = True
    if bpy.data.objects:
        bpy.data.batch_remove(list(bpy.data.objects))
        bpy.data.batch_remove(list(bpy.data.meshes))
    root, _ = filmset.plant(crop, min(1.0, age), max(0.0, age - 1), crop)
    out = {"neck": np.array(root.get("neck", (0, 0, 0)), np.float32), "head_r": np.float32(root.get("head_r", 0)),
           "head_from": np.array(root.get("head_from", (0, 0)))}
    for obj in root.children:
        tag = obj.name[len(crop) + 1:].split(".")[0]
        n = len(obj.data.vertices)
        at, color = np.empty(n * 3, np.float32), np.empty(n * 4, np.float32)
        obj.data.vertices.foreach_get("co", at)
        obj.data.color_attributes["Color"].data.foreach_get("color", color)
        out[f"{tag}/at"], out[f"{tag}/color"] = at.reshape(n, 3), color.reshape(n, 4)
        out[f"{tag}/spot"] = np.array(obj.location, np.float32)
    return crop, age, out


def make_ages(folder, crops, ages=AGES, workers=11):
    folder = pathlib.Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    found = {}
    with ProcessPoolExecutor(workers) as pool:
        for crop, age, out in pool.map(one_age, [(c, a) for c in crops for a in ages]):
            found.setdefault(crop, {})[age] = out
    for crop, by_age in found.items():
        first = by_age[ages[0]]
        for age, out in by_age.items():
            wrong = [k for k in first if k not in out or out[k].shape != first[k].shape]
            assert not wrong and len(out) == len(first), (crop, age, wrong)
        np.savez(folder / f"{crop}.npz", ages=np.array(ages, np.float32), **{k: np.stack([by_age[a][k] for a in ages]) for k in first})
        print("AGES", crop, len(ages), sum(v.shape[0] for k, v in first.items() if k.endswith("/at")), "points", flush=True)


def ease(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def turn_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def turn_y(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def turn_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


REST = dict(age=1.0, pitch=0.0, roll=0.0, yaw=0.0, breath=0.0, sway=(0.0, 0.0), bob=0.0, bob_at=0.0, flutter=0.0, flutter_at=0.0, stream=0.0, asleep=0.0,
            lid=-52.0, squint=0.0, gaze=(0.0, 0.0), mood=0.0, worry=0.0, hits=(), growth_lean=0.0,
            rise=0.0, heave=0.0, awake=(0.0, 0.0), stiff=0.0)  # rise lifts the head, heave lifts the leaves, awake opens the left or right eye of a sleeper,
# and stiff keeps a head from slanting with its stem when it is blown far over


def lids(rest, shut):
    """The pose of the eyes between `rest` degrees and shut. A shut eye lies back in the head, with its lashes across the middle."""
    return dict(lid=rest + (1.0 - rest) * shut, asleep=float(shut))


class Actor:
    """One plant on set. `play` moves it into the pose for a frame."""

    def __init__(self, crop, folder, place, size, turn=0.0):
        with np.load(pathlib.Path(folder) / f"{crop}.npz") as f:
            self.take(crop, {k: f[k] for k in f.files}, place, size, turn)

    def take(self, crop, data, place, size, turn, growth=1.0, wilt=0.0):
        import bpy
        import filmset
        import plantkit as kit
        self.crop, self.data, self.ages = crop, data, data["ages"]
        for tag in [t for t in data if t.startswith("lid") and t.endswith("/color") and data[t].shape[1] == 209]:
            data[tag][:, 114:133] = data[tag][:, 95:114]  # all points of this row meet in one spot, where the baked shade goes black
        shade, kit.shade = kit.shade, None
        family = importlib.import_module(filmset.CROPS[crop]["family"])
        slow, family.shade = family.shade, lambda root, **_: root  # colours come from the file
        kit.shade, kit.FILM = shade, True
        self.root, self.mats = filmset.plant(crop, growth, wilt, crop)
        family.shade = slow
        self.root.location, self.root.scale, self.root.rotation_euler = place, [size] * 3, (0, 0, turn)
        self.size, self.turn = size, turn
        self.parts = {o.name[len(crop) + 1:].split(".")[0]: o for o in self.root.children}
        for tag, obj in self.parts.items():
            obj.hide_render = tag in ("mouth_worried", "soil")  # the bed on set has soil of its own
            obj.rotation_mode = "QUATERNION" if tag.startswith(("eye", "lid")) else "XYZ"
        self.stalked = float(self.data["head_r"][-1]) > 0  # the head sits on a stem and can nod by itself
        self.last_age, self.pieces = None, {}
        bpy.context.view_layer.update()

    def blend(self, key, age):
        """A smooth curve through the ages. Growing and wilting are two curves that meet at full size."""
        table, ages = self.data[key], self.ages
        if len(ages) == 1:
            return table[0].astype(np.float32)
        k = int(np.clip(np.searchsorted(ages, age, "right") - 1, 0, len(ages) - 2))
        x0, x1 = ages[k], ages[k + 1]
        t = float(np.clip((age - x0) / (x1 - x0), 0, 1))
        if t == 0:
            return table[k].astype(np.float32)
        def slope(i):
            if i in (0, len(ages) - 1) or ages[i] == 1.0:
                a, b = (i - 1, i) if i == k + 1 else (i, i + 1)
                return (table[b] - table[a]) / (ages[b] - ages[a])
            return (table[i + 1] - table[i - 1]) / (ages[i + 1] - ages[i - 1])
        h = x1 - x0
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * table[k] + (t3 - 2 * t2 + t) * h * slope(k) + (3 * t2 - 2 * t3) * table[k + 1] + (t3 - t2) * h * slope(k + 1)).astype(np.float32)

    def weights(self, tag, p):
        """How much of the head's movement each point follows."""
        if self.stalked:
            if tag.startswith(("eye", "lid", "brow", "mouth")):
                return np.ones(len(p), np.float32)
            start = {"fruit": 0, "leaves": 1}.get(tag)
            soft = ease((p[:, 2] - (self.neck[2] - 1.6 * self.head_r)) / (1.6 * self.head_r)) if tag == "stems" else np.zeros(len(p), np.float32)
            if start is not None:
                soft[int(self.data["head_from"][0][start]):] = 1
            return soft
        if self.crop == "watermelon":
            d = np.linalg.norm((p - self.middle) / (1, 1, 0.9), axis=1) / self.reach
            return ease((1.75 - d) / 0.7) if tag not in ("leaves", "flowers") else ease((1.35 - d) / 0.35)
        lift = ease(p[:, 2] / self.reach)
        return lift * (0.35 if self.crop == "lettuce" and tag == "leaves" else 0.0 if tag == "soil" else 1)

    def pivot(self):
        """Where the head turns, and how big it is."""
        if self.stalked:
            self.neck = self.blend("neck", self.age)
            self.head_r = float(self.blend("head_r", self.age))
            return self.neck
        body = self.now["fruit" if "fruit" in self.now else "head"]
        front = body if self.crop != "watermelon" else body[-(37 * 80):]
        low, high = front.min(0), front.max(0)
        self.middle, self.reach = (low + high) / 2, float(high[2] - low[2]) * (0.52 if self.crop == "watermelon" else 0.8)
        return np.array([self.middle[0], self.middle[1], 0.0], np.float32)

    def play(self, **pose):
        from mathutils import Matrix
        now = {**REST, **pose}
        self.age = now["age"]
        fresh = self.age != self.last_age
        if fresh:
            self.now = {tag: self.blend(f"{tag}/at", self.age) for tag in self.parts}
            self.spots = {tag: self.blend(f"{tag}/spot", self.age) for tag in self.parts if tag.startswith(("eye", "lid"))}
            whole = [p for tag, p in self.now.items() if tag in ("stems", "leaves", "fruit", "head")] or [p for tag, p in self.now.items() if tag not in self.spots]
            self.tall = max(float(p[:, 2].max()) for p in whole)
            self.hub = self.pivot()
            self.share = {tag: self.weights(tag, p)[:, None] for tag, p in self.now.items() if tag not in self.spots}
            self.spot_share = {tag: 1.0 if self.stalked else float(self.weights(tag, s[None])[0]) for tag, s in self.spots.items()}
        nod = turn_z(now["yaw"]) @ turn_y(now["roll"]) @ turn_x(now["pitch"])
        grow = 1 + now["breath"]
        middle = self.hub + (0, 0, self.head_r * 0.7) if self.stalked else self.middle

        def moved(p, w):
            turned = (p - middle) * (1 + (grow - 1) * w) + middle - self.hub
            if self.stalked:
                q = p + w * (turned @ nod.T + self.hub - p)
            else:  # bends along its length, so the foot stays in the ground
                q = p + w * (turned @ nod.T + self.hub - p)
            high = np.clip(p[:, 2:3] / self.tall, 0, 1.2)
            if now["stiff"] and self.stalked:
                high = high + w * now["stiff"] * ((self.neck[2] + 0.5 * self.head_r) / self.tall - high)
            sway = np.array([[now["sway"][0], now["sway"][1], 0.0]]) * self.tall
            q = q + sway * high ** 1.7
            q[:, 2:3] -= np.abs(sway).sum() * 0.35 * high ** 2 * np.linalg.norm(now["sway"])
            if now["rise"]:
                q[:, 2:3] += w * now["rise"] * (self.head_r if self.stalked else self.reach)
            if now["bob"] or now["flutter"] or now["stream"] or now["heave"]:
                away = p[:, :2] - self.hub[None, :2] * high
                r = np.linalg.norm(away, axis=1, keepdims=True)
                round_ = np.arctan2(away[:, 1:2], away[:, 0:1])
                free = (1 - w) * (r > 0.02) * np.clip((r - 0.02) / 0.05, 0, 1)
                q[:, 2:3] += free * r * now["bob"] * np.sin(now["bob_at"] + 2 * round_ + 5 * high)
                q[:, 2:3] += free * r * now["heave"]
                q[:, 0:1] += free * r * now["stream"]  # a gale combs the leaves to one side
                q[:, 2:3] += free * now["stream"] * 0.35 * away[:, 0:1]
                if now["flutter"]:
                    wave = now["flutter_at"]
                    q[:, 2:3] += free * r * now["flutter"] * np.sin(wave - 9 * p[:, 0:1] + 3 * round_)
                    q[:, 0:1] += free * r * now["flutter"] * 0.6 * np.sin(2 * wave + 7 * p[:, 2:3] - 11 * p[:, 0:1] + round_)
            for at, push, width in now["hits"]:  # dips where a stone landed
                near = np.exp(-(((p - np.asarray(at)) / width) ** 2).sum(1, keepdims=True))
                q = q + near * np.asarray(push) * (1 - w)
            return q.astype(np.float32)

        for tag, p in self.now.items():
            obj = self.parts[tag]
            if tag in self.spots:
                w = self.spot_share[tag]
                spot = moved(self.spots[tag][None], np.array([[w]], np.float32))[0]
                open_ = now["awake"][tag.endswith("R")]
                lid, asleep = now["lid"] + (-8 - now["lid"]) * open_, now["asleep"] * (1 - open_)
                look = Matrix(nod.tolist()) if w > 0.5 or self.stalked else Matrix.Identity(3)
                if tag.startswith("eye"):
                    # The globe itself grows with the plant, so its points are blended too.
                    local = Matrix((turn_z(now["gaze"][0]) @ turn_x(-now["gaze"][1])).tolist())
                else:
                    local = Matrix(turn_x(math.radians(lid)).tolist())
                shut = max(float(ease((lid - 5) / 45)), asleep)  # an eye sinks in a little behind a shut lid
                if asleep:  # in deep sleep the whole eye lies back in the head, and the lid is a soft swelling
                    spot = spot + np.array(look) @ (0, asleep * 0.74 * float(np.ptp(p[:, 0])) / (2 if tag.startswith("eye") else 2.3), 0)
                obj.location, obj.rotation_quaternion = spot.tolist(), (look @ local).to_quaternion()
                k = 1 - (0.20 + 0.25 * asleep if tag.startswith("eye") else 0.09) * shut
                obj.scale = (k, k, 1.12 * k)
                q = p
                if not fresh:
                    continue
            elif tag == "mouth_happy":
                q = moved(p + (self.now["mouth_worried"] - p) * now["mood"], self.share[tag])
            elif tag == "mouth_worried":
                continue
            elif tag.startswith("brow"):
                side = 1 if tag.endswith("R") else -1
                mid = p.mean(0)
                span = float(np.ptp(p[:, 0]))
                inner = np.clip(-side * (p[:, 0:1] - mid[0]) / span, -0.5, 0.5)
                q = p.copy()
                q[:, 2:3] += span * (now["worry"] * (0.10 + 0.55 * inner) - 0.35 * now["squint"])
                q = moved(q, self.share[tag])
            elif tag == "fruit" and now["stiff"] and self.stalked:  # every fruit is carried along whole
                own, w = self.islands(tag), self.share[tag]
                size = np.bincount(own)[:, None]
                heart = np.stack([np.bincount(own, p[:, i]) for i in range(3)], 1) / size
                carried = moved(heart.astype(np.float32), np.zeros((len(size), 1), np.float32)) - heart
                q = np.where(w > 0.5, moved(p, w), p + carried[own]).astype(np.float32)
            else:
                q = moved(p, self.share[tag])
            mesh = obj.data
            mesh.vertices.foreach_set("co", q.ravel())
            if fresh:
                mesh.color_attributes["Color"].data.foreach_set("color", np.clip(self.blend(f"{tag}/color", self.age), 0, 1).ravel())
            mesh.update()
        self.last_age = self.age

    def islands(self, tag):
        """For every point the number of the separate piece it belongs to."""
        if tag not in self.pieces:
            mesh = self.parts[tag].data
            n = len(mesh.vertices)
            ends = np.empty(len(mesh.edges) * 2, np.int32)
            mesh.edges.foreach_get("vertices", ends)
            a, b = ends.reshape(-1, 2).T
            own = np.arange(n)
            while True:
                low = np.minimum(own[a], own[b])
                new = own.copy()
                np.minimum.at(new, a, low)
                np.minimum.at(new, b, low)
                new = new[new]
                if (new == own).all():
                    break
                own = new
            self.pieces[tag] = np.unique(own, return_inverse=True)[1]
        return self.pieces[tag]

    def soft_lids(self):
        """Paints the lids in the colour of the skin round them, with one dark lash line at the edge."""
        from plantkit import INK
        from surface import FLESH
        self.play()
        flesh = np.array(FLESH.get({"eggplant": "aubergine"}.get(self.crop, self.crop), (0.92, 0.92, 0.92)))
        for tag in [t for t in self.spots if t.startswith("lid")]:
            near = []
            if not self.stalked:  # these carry their colour in the texture, and their lids match it already
                paint = self.data[f"{tag}/color"].copy()
                paint[:, np.arange(paint.shape[1]) < 19, :3] = INK[:3]
                self.data[f"{tag}/color"] = paint
                continue
            for skin in [t for t in ("fruit", "head") if t in self.now]:
                far = np.linalg.norm(self.now[skin] - self.spots[tag], axis=1)
                pick = far.argsort()[:50]
                near += list(zip(far[pick], self.data[f"{skin}/color"][-1 if len(self.ages) == 1 else list(self.ages).index(1.0)][pick, :3]))
            tone = np.median([c for _, c in sorted(near, key=lambda n: n[0])[:50]], axis=0) * flesh
            paint = self.data[f"{tag}/color"].copy()
            row = np.arange(paint.shape[1]) // 19
            paint[:, row == 0, :3], paint[:, row > 0, :3] = INK[:3], tone
            self.data[f"{tag}/color"] = paint
        self.last_age = None

    def world(self, tags=None):
        """Points and faces as they stand on set, for things that land on them."""
        self.root.update_tag()
        out = []
        for tag, obj in self.parts.items():
            if tag.startswith(("eye", "lid", "brow", "mouth")) or tags and tag not in tags:
                continue
            n = len(obj.data.vertices)
            p = np.empty(n * 3, np.float32)
            obj.data.vertices.foreach_get("co", p)
            p = p.reshape(n, 3) * self.size @ turn_z(self.turn).T + np.array(self.root.location)
            out.append((tag, p, [tuple(f.vertices) for f in obj.data.polygons]))
        return out


if __name__ == "__main__":
    folder, *crops = sys.argv[sys.argv.index("--") + 1:]
    make_ages(folder, crops)
