"""Runs a trained brain on the very gardens the bidding was recorded on, and shows who does better where.

python compare.py runs/three/best.pt
"""
import json
import pathlib
import sys

import torch

import garden as g
from plant_brain import PlantBrain, look, settle
from train import MOST_PLANTS, WEEKS

HERE, dev = pathlib.Path(__file__).resolve().parent, torch.device("cuda")
data = json.loads((HERE / "data/teacher.json").read_text())["seasons"]
species = torch.tensor(json.loads((HERE / "data/species.json").read_text()), device=dev)
pad = lambda rows, fill=0.0: torch.tensor([list(r) + [fill] * (MOST_PLANTS - len(r)) for r in rows], device=dev)
planted = pad([[1.0] * len(v["x"]) for v in data]) > 0
s = g.named(species[pad([v["kinds"] for v in data], 0).long()], g.SPEC)
x, z, size = (pad([v[k] for v in data]) for k in ("x", "z", "size"))
sky, typical = ({k: torch.tensor([[w[i] for w in v[n]] for v in data], device=dev) for i, k in enumerate(g.SKY)} for n in ("sky", "typical"))
lat, weekly = (torch.tensor([v[k] for v in data], device=dev) for k in ("latitude", "weekly"))
tap = torch.tensor([v["tap"] for v in data], device=dev)
given = torch.stack([pad([v["litres"][w] for v in data]) for w in range(WEEKS)], 1)
count = planted.sum(1)


@torch.no_grad()
def season(brain):
    state, poured = g.seedlings(s, planted, size), []
    for week in range(WEEKS):
        now = {k: v[:, week] for k, v in sky.items()}
        sun, day = g.sunlight(state, s, x, z, lat, now["dayOfYear"], now["clear"])
        left = torch.where(now["rain"] >= g.WET_WEEK, 0.0, tap[:, week])
        if brain is None:
            litres = given[:, week]
        else:
            marks, need, room = look(state, s, sun, day, week, WEEKS, now, typical, left, weekly)
            litres = settle(*brain(marks, need, room, state["alive"]), left)
        state = g.grow(state, s, litres, sun, day, now)
        poured.append(litres.sum(1) / weekly)
    mean = lambda v: (v * planted).sum(1) / count
    return mean(state["size"] * state["health"]), mean(state["alive"].float()), mean(state["size"]), torch.stack(poured, 1)


appetite = (torch.pi * s["maxRadius"] ** 2 * s["kcMid"] * 52.5 * planted).sum(1)
enough, dry = weekly / appetite, 1 - tap.min(1).values / weekly
length = (tap < weekly[:, None] * 0.999).sum(1)
groups = {"all": dry > -1, "no drought": dry < 0.01, "mild drought": (dry >= 0.01) & (dry < 0.4), "hard drought": dry >= 0.4,
          "hard and long": (dry >= 0.4) & (length >= 9), "like the benchmark": (dry > 0.35) & (dry < 0.65) & (length >= 8) & (enough > 0.45) & (enough < 0.75)}
arid = typical["rain"].sum(1) < 90
young = (size * planted).max(1).values < 0.1
sacramento = (lat - 38.58).abs() < 0.1
mild = (typical["tMean"].min(1).values > 9) & (typical["tMean"].max(1).values < 29)
groups |= {"dry summer": arid & young & mild, "  long drought": arid & young & mild & (dry > 0.3) & (length >= 8), "  and short of water": arid & young & mild & (dry > 0.3) & (length >= 8) & (enough < 0.7),
           "  sacramento drought": sacramento & young & (dry > 0.3) & (length >= 8)}
bids = season(None)
for run in sys.argv[1:]:
    brain = PlantBrain().to(dev)
    brain.load_state_dict(torch.load(run, map_location=dev))
    mine = season(brain)
    print(run)
    for name, rows in groups.items():
        gap = (mine[0] - bids[0])[rows]
        print(f"  {name:20} {int(rows.sum()):5}  harvest {bids[0][rows].mean():.3f} -> {mine[0][rows].mean():.3f} ({gap.mean():+.3f} +-{1.96 * gap.std() / len(gap) ** 0.5:.3f})"
              f"  alive {bids[1][rows].mean():.3f} -> {mine[1][rows].mean():.3f}  size {bids[2][rows].mean():.3f} -> {mine[2][rows].mean():.3f}")
    rows = groups["  long drought"]
    for name, r in (("bids", bids), ("brain", mine)):
        print("  water by week", name, " ".join(f"{v:.2f}" for v in r[3][rows].mean(0).tolist()))
