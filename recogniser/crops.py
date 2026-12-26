"""How well can the network name each labelled group, if somebody else had already found it?

python crops.py runs/one [tune|test]

Cuts squares of a few sizes out of every labelled group and averages the answers. This measures the network alone, without
the search for plants around it.
"""
import json
import pathlib
import sys

import numpy as np
import torch
from PIL import Image, ImageDraw

from photo_sets import KIND_OF
from train import SEEN, Namer

HERE = pathlib.Path(__file__).resolve().parent
ALIKE = {"cabbage": ["cabbage", "broccoli", "cauliflower", "kale"], "beet": ["beet", "chard"], "squash": ["squash", "zucchini"]}  # one name each in the first version
SIZES = (0.1, 0.16, 0.25)


def squares(photo, areas, most=12, seen=SEEN):
    """Evenly spread squares whose middle lies on the group, at each size."""
    w, h = photo.size
    mask = Image.new("L", (w // 4, h // 4))
    for a in areas:
        ImageDraw.Draw(mask).polygon([(u * w / 4, v * h / 4) for u, v in a], fill=255)
    ys, xs = np.nonzero(np.asarray(mask))
    out = []
    for size in SIZES:
        side = size * max(w, h)
        step = max(1, len(xs) // most)
        for x, y in list(zip(xs * 4, ys * 4))[step // 2::step][:most]:
            left, top = max(0, min(w - side, x - side / 2)), max(0, min(h - side, y - side / 2))
            out.append(np.asarray(photo.resize((seen, seen), Image.BILINEAR, box=(left, top, left + side, top + side))))
    return torch.from_numpy(np.stack(out)).permute(0, 3, 1, 2).float() / 255


def main():
    run = pathlib.Path(sys.argv[1])
    use = sys.argv[2] if len(sys.argv) > 2 else None
    saved = torch.load(run / "best.pt", map_location="cpu")
    kinds = saved["kinds"]
    model = Namer(len(kinds), pretrained=False)
    model.load_state_dict(saved["state"])
    model.eval()
    first = len(kinds) < 40
    count = {}
    for bed in json.loads((HERE / "beds/labels.json").read_text(encoding="utf-8")):
        if use and bed["use"] != use:
            continue
        photo = Image.open(HERE / f"beds/photos/{bed['name']}.jpg").convert("RGB")
        for g in bed["groups"]:
            with torch.no_grad():
                p = model(squares(photo, g["areas"], seen=saved.get("shown", SEEN))).softmax(1)
            p = p.clamp(min=0.13 / len(kinds)).log().mean(0).softmax(0)  # as vote() in namer.ts
            # Types of one plant count together, and soil is not an answer.
            plants = {}
            for k, v in zip(kinds, p.tolist()):
                if k != "nothing":
                    plants[KIND_OF.get(k, k)] = plants.get(KIND_OF.get(k, k), 0) + v
            top = sorted(plants.items(), key=lambda kv: -kv[1])[:3]
            fits = [bool(set(ALIKE.get(n, [n]) if first else [n]) & set(g["kinds"])) for n, _ in top]
            scored = g["sure"] in ("sure", "likely")
            how = ("right" if fits[0] else "close" if any(fits) else "wrong") if scored else "-"
            c = count.setdefault(bed["use"], {})
            c[how] = c.get(how, 0) + 1
            print(f"{bed['use']} {how:6} {bed['name'][:16]:17}{g['what'][:38]:40}", ", ".join(f"{n} {v:.2f}" for n, v in top))
    print(count)


if __name__ == "__main__":
    main()
