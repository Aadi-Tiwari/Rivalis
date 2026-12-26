"""Which photos there are, and which plants each one may be.

A photo of "Brassica oleracea" could be a cabbage, kale or broccoli, and iNaturalist often can't say which. Such a photo
lists every plant it may be, and training only asks for one of them. Photos somebody looked at are in sorted.csv.
"""
import concurrent.futures as cf
import csv
import hashlib
import json
import pathlib
import sys

import numpy as np
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
STORED = 256
NOTHING = "nothing"


def table(name):
    path = HERE / name
    return list(csv.DictReader(path.open(encoding="utf-8"))) if path.exists() else []


KINDS = table("kinds.csv")
TYPES = {}
for t in table("types.csv"):
    TYPES.setdefault(t["kind"], []).append(t["type"])
# What the network can answer. A plant with types is only ever answered as one of them.
ANSWERS = [a for k in KINDS for a in TYPES.get(k["kind"], [k["kind"]])] + [NOTHING]
PLACE = {a: i for i, a in enumerate(ANSWERS)}
KIND_OF = {a: k["kind"] for k in KINDS for a in TYPES.get(k["kind"], [k["kind"]])} | {NOTHING: NOTHING}
SORTED = {r["photo"]: r["answer"] for r in table("sorted.csv")}
FAMILY = ["cabbage", "kale", "broccoli", "cauliflower", "sprouts", "kohlrabi"]


def by_name(kind, name, grown):
    """The kinds a photo may show, from its folder, the exact name on iNaturalist and whether somebody planted it."""
    last = name.split()[-1] if name.count(" ") > 1 else ""
    if name.startswith("Brassica oleracea"):
        exact = {"capitata": "cabbage", "sabellica": "kale", "palmifolia": "kale", "acephala": "kale", "viridis": "kale", "italica": "broccoli", "botrytis": "cauliflower", "gemmifera": "sprouts", "gongylodes": "kohlrabi"}
        return [exact[last]] if last in exact else FAMILY
    if name.startswith("Brassica rapa"):
        exact = {"rapa": "turnip", "chinensis": "pakchoi", "pekinensis": "napa"}
        return [exact[last]] if last in exact else ["turnip", "pakchoi", "napa"] if grown else ["fieldmustard"]
    if name.startswith("Raphanus"):
        return ["radish"] if last == "sativus" else ["radish", "wildradish"] if grown else ["wildradish"]
    if name.startswith("Daucus carota"):
        return ["carrot"] if last == "sativus" else ["carrot", "wildcarrot"] if grown else ["wildcarrot"]
    if name.startswith("Beta vulgaris"):
        exact = {"maritima": "seabeet", "cicla": "chard", "vulgaris": "beet"}
        return [exact[last]] if last in exact else ["beet", "chard"] if grown else ["beet", "chard", "seabeet"]
    if name.startswith(("Cucurbita pepo", "Cucurbita melopepo")):
        return ["squash", "zucchini"]
    if name.startswith("Phaseolus coccineus"):
        return ["runnerbean"]
    return [] if kind == "cabbage" else [kind]


def answers(kinds):
    return [PLACE[a] for k in kinds for a in TYPES.get(k, [k])]


def rows(folder):
    """photo id, file, person, plants it may be (as places in ANSWERS), grown by somebody"""
    folder = pathlib.Path(folder)
    late = HERE / "names.csv"  # exact names for photos downloaded before photos.csv had a column for them
    names = {r[0]: (r[1], r[2] == "1") for r in csv.reader(late.open(encoding="utf-8"))} if late.exists() else {}
    out = []
    for r in csv.reader((folder / "photos.csv").open(encoding="utf-8")):
        name, grown = (r[7], r[8] == "1") if len(r) > 8 else names.get(r[2], ("", False))
        choice = SORTED.get(r[1])
        may = [] if choice == "drop" else [PLACE[choice]] if choice in PLACE else answers([choice]) if choice else answers(by_name(r[0], name, grown))
        out.append((r[1], folder / r[0] / f"{r[1]}.jpg", r[3], may, grown))
    return out


def square(path, box=None):
    image = Image.open(path).convert("RGB")
    if box:
        image = image.crop(box)
    side = min(image.size)
    x, y = (image.width - side) // 2, (image.height - side) // 2
    return np.asarray(image.resize((STORED, STORED), Image.BILINEAR, box=(x, y, x + side, y + side)))


def leafy(pixels):
    """Share of a square that has the colour of a leaf, by the same rule as the scan page (looks.ts)."""
    c = pixels.astype(np.float32) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4) @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]], np.float32) / np.array([0.95047, 1, 1.08883], np.float32)
    c = np.where(c > 0.008856, np.cbrt(c), 7.787 * c + 16 / 116)
    light, red, yellow = 116 * c[..., 1] - 16, 500 * (c[..., 0] - c[..., 1]), 200 * (c[..., 1] - c[..., 2])
    leaf = (red < -7) & (yellow > 2) | (red < -4) & (light > 25) & (yellow > -12) | (red > 8) & (yellow < red * 1.25) & (light < 62) | (red > 3) & (yellow < -4) & (light > 18) & (light < 68) | (np.hypot(red, yellow) > 58)
    return float((leaf & (light > 11) & (light < 97)).mean())


def bed_rows(folder):
    """Squares of many sizes out of photos of whole beds and fields. beds.csv says which photos a person kept, and as what."""
    folder = pathlib.Path(folder)
    out = []
    for r in table("beds.csv"):
        path = folder / r["file"]
        photo = Image.open(path).convert("RGB")
        dice = np.random.default_rng(int(hashlib.sha256(r["file"].encode()).hexdigest()[:8], 16))
        may = [PLACE[r["answer"]]] if r["answer"] in PLACE else answers([r["answer"]])
        kept = 0
        for _ in range(60):
            side = int(min(photo.size) * dice.uniform(0.16, 0.8) ** 1.2)
            x, y = int(dice.integers(0, photo.width - side + 1)), int(dice.integers(int((photo.height - side) * 0.12), photo.height - side + 1))
            green = leafy(np.asarray(photo.resize((40, 40), Image.BILINEAR, box=(x, y, x + side, y + side))))
            if (green > 0.5) if r["answer"] != NOTHING else (green < 0.12):
                out.append((f"{r['file']}#{kept}", path, "bed " + r["author"], may, True, (x, y, x + side, y + side)))
                kept += 1
            if kept == 14:
                break
    return out


def bare_rows(folder):
    """Soil, bark, planks, paving and fingers: squares without a leaf in them, out of photos of plants somebody grows."""
    out = []
    for r in rows(folder):
        if not r[4] or len(out) >= 2500:
            continue
        photo = Image.open(r[1]).convert("RGB")
        dice = np.random.default_rng(int(r[0]) % 2**32)
        for _ in range(6):
            side = int(min(photo.size) * dice.uniform(0.33, 0.6))
            x, y = int(dice.integers(0, photo.width - side + 1)), int(dice.integers(0, photo.height - side + 1))
            box = (x, y, x + side, y + side)
            if leafy(np.asarray(photo.resize((40, 40), Image.BILINEAR, box=box))) < 0.03:
                out.append((f"{r[0]}#bare", r[1], r[2], [PLACE[NOTHING]], True, box))
                break
    return out


def pack(folder, store, pool):
    """All photos of a folder in one file that can be read in any order without opening 100,000 files."""
    folder, store = pathlib.Path(folder), pathlib.Path(store)
    if folder.name == "bare" and (store / "bare.json").exists():
        # Finding squares without a leaf means opening thousands of photos, so once is enough.
        all_rows = [(i, None, person, [PLACE[NOTHING]], True) for i, person in json.loads((store / "bare.json").read_text())]
        return all_rows, np.memmap(store / f"bare.{STORED}.dat", np.uint8, "r", shape=(len(all_rows), STORED, STORED, 3))
    whole = (folder / "photos.csv").exists()
    all_rows = bare_rows(folder.parent) if folder.name == "bare" else rows(folder) if whole else bed_rows(folder)
    # Rows are only ever added at the end while photos.py runs. Squares cut out of beds change with beds.csv, so each cut has its own file.
    key = "" if whole or folder.name == "bare" else "." + hashlib.sha256(repr([(r[0], r[5]) for r in all_rows]).encode()).hexdigest()[:8]
    file = store / f"{folder.name}{key}.{STORED}.dat"
    note = file.with_suffix(".json")
    done = json.loads(note.read_text())["count"] if note.exists() else 0
    if done < len(all_rows):
        with file.open("r+b" if done else "wb") as f:
            f.seek(done * STORED * STORED * 3)
            for i in range(done, len(all_rows), 2000):
                for s in pool.map(lambda r: square(r[1], *r[5:]), all_rows[i:i + 2000]):
                    f.write(s.tobytes())
                f.flush()
        note.write_text(json.dumps({"count": len(all_rows)}))
        if folder.name == "bare":
            (store / "bare.json").write_text(json.dumps([[r[0], r[2]] for r in all_rows]))
    return all_rows, np.memmap(file, np.uint8, "r", shape=(len(all_rows), STORED, STORED, 3))


if __name__ == "__main__":
    # python photo_sets.py STORE PHOTOS...: packs everything beforehand, which needs no graphics card.
    with cf.ThreadPoolExecutor(12) as threads:
        for name in sys.argv[2:]:
            print(name, len(pack(name, sys.argv[1], threads)[0]))
