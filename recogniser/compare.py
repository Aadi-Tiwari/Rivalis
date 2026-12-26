"""Scores an older network and a newer one on the same photos, both by the names the older one knew.

python compare.py PHOTOS runs/one runs/two

The first version knew 33 plants, some of them several kinds under one name: its "cabbage" was also kale and broccoli.
A photo counts as right when the network says any kind that name stood for. The photos are the ones neither network
learned from. The newer one has ten times as many names to be wrong with, so it is also scored with only those 33 allowed,
and the way the scan page reads a bed, where a mango tree counts for less than a tomato ("usual" in kinds.csv).
"""
import collections
import concurrent.futures as cf
import csv
import json
import pathlib
import sys

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

from photo_sets import FAMILY, KIND_OF, KINDS, NOTHING
from train import SEEN, Namer, group

ONCE = {"cabbage": FAMILY, "beet": ["beet", "chard", "seabeet"], "squash": ["squash", "zucchini"], "radish": ["radish", "wildradish"], "carrot": ["carrot", "wildcarrot"],
        "turnip": ["turnip", "fieldmustard", "pakchoi", "napa"], "beans": ["beans", "runnerbean"], "onion": ["onion", "springonion"], "grass": ["grass", "crabgrass", "foxtail", "ornamentalgrass", "pampasgrass", "bamboo"]}

folder, older, newer = map(pathlib.Path, sys.argv[1:4])
rows = [r for r in csv.reader((folder / "photos.csv").open(encoding="utf-8")) if group(r[3]) == 0]
names = sorted({r[0] for r in csv.reader((folder / "photos.csv").open(encoding="utf-8"))})
truth = torch.tensor([names.index(r[0]) for r in rows])


def load(r):
    image = Image.open(folder / r[0] / f"{r[1]}.jpg").convert("RGB")
    side = min(image.size)
    x, y = (image.width - side) // 2, (image.height - side) // 2
    return np.asarray(image.resize((288, 288), Image.BILINEAR, box=(x, y, x + side, y + side)))


with cf.ThreadPoolExecutor(12) as pool:
    photos = torch.from_numpy(np.stack(list(pool.map(load, rows)))).permute(0, 3, 1, 2)


@torch.no_grad()
def say(run, bed=False):
    """How sure a network is of every old name, then of everything that is none of them, one column for each such kind."""
    saved = torch.load(run / "best.pt", map_location="cpu")
    net = Namer(len(saved["kinds"]), pretrained=False).eval()
    net.load_state_dict(saved["state"])
    # Each network gets the picture it was made for: the first ones the middle 224 of 288 pixels, later ones the whole square.
    edge, shown = (288 - SEEN) // 2, saved.get("shown")
    see = lambda x: F.interpolate(x, size=shown, mode="bilinear", antialias=True, align_corners=False) if shown else x[:, :, edge:288 - edge, edge:288 - edge]
    p = torch.cat([net(see(photos[i:i + 128].float() / 255)).softmax(1) for i in range(0, len(photos), 128)])
    if bed:
        usual = {k["kind"]: float(k["usual"]) for k in KINDS} | {NOTHING: 1}
        p = p * torch.tensor([usual[KIND_OF[a]] for a in saved["kinds"]])
        p = p / p.sum(1, keepdim=True)
    home = {k: names.index(n) for n in names for k in ONCE.get(n, [n])}
    extra = {}
    where = [home[k] if k in home else extra.setdefault(k, len(names) + len(extra)) for k in (a if a in names else KIND_OF[a] for a in saved["kinds"])]
    return torch.zeros(len(p), len(names) + len(extra)).index_add_(1, torch.tensor(where), p), names + list(extra)


def fair(p):
    top = p.topk(3, 1).indices
    first, three = top[:, 0] == truth, (top == truth[:, None]).any(1)
    share = lambda hit: [round(hit[truth == i].float().mean().item(), 3) for i in range(len(names))]
    return share(first), share(three)


out = {"photos": len(rows)}
for name, (p, called) in (("older", say(older)), ("newer", say(newer)), ("newer, read as a bed", say(newer, bed=True))):
    for label, q in ((name, p), (f"{name}, only these {len(names)} allowed", p[:, : len(names)])):
        first, three = fair(q)
        out[label] = {"first": round(float(np.mean(first)), 4), "three": round(float(np.mean(three)), 4), "each": dict(zip(names, zip(first, three)))}
        print(f"{label:44} first guess {out[label]['first']:.4f}  in best three {out[label]['three']:.4f}")
    if name == "newer":
        for i, n in enumerate(names):
            wrong = collections.Counter(called[j] for j in p[truth == i].argmax(1).tolist() if j != i)
            print(f"  {n:12} {out['older']['each'][n][0]:.2f} -> {out[name]['each'][n][0]:.2f}  taken for", ", ".join(f"{k} {c}" for k, c in wrong.most_common(5)))
(newer / "compare.json").write_text(json.dumps(out, indent=1))
