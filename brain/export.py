"""Packs a trained brain for the app, plus three seasons the app must reproduce. python export.py runs/long/best.pt"""
import base64
import json
import pathlib
import sys

import torch

import garden as g
from plant_brain import PlantBrain, look, settle

HERE = pathlib.Path(__file__).resolve().parent


def pack(t):
    return base64.b64encode(t.float().contiguous().numpy().tobytes()).decode()


brain = PlantBrain()
weights = torch.load(HERE / sys.argv[1], map_location="cpu")
brain.load_state_dict(weights)
layers = {}
for key, t in weights.items():
    name, part = key.rsplit(".", 1)
    layer = layers.setdefault(name, {})
    if part == "weight":
        layer.update(rows=t.shape[0], cols=t.shape[1] if t.dim() == 2 else 1, w=pack(t))
    else:
        layer["b"] = pack(t)
numbers = sum(t.numel() for t in weights.values())
(HERE.parent / "src/data/brain.json").write_text(json.dumps({"numbers": numbers, "layers": layers}), encoding="utf-8", newline="\n")

# The app does its sums in double precision, so the check does too.
torch.set_default_dtype(torch.float64)
brain.double()
checks = []
for case in json.loads((HERE / "data/parity.json").read_text())[:7]:
    s = g.named(torch.tensor([[[float(p["spec"][k]) for k in g.SPEC] for p in case["plants"]]]), g.SPEC)
    x, z = (torch.tensor([[p[k] for p in case["plants"]]]) for k in "xz")
    sky, typical = ({k: torch.tensor([[float(w.get(k, k == "clear")) for w in case[name]]]) for k in g.SKY} for name in ("sky", "typical"))
    state, weekly, litres = g.seedlings(s, torch.ones_like(x, dtype=torch.bool)), torch.tensor([case["weeklyWater"]]), []
    with torch.no_grad():
        for week in range(18):
            now = {k: v[:, week] for k, v in sky.items()}
            sun, day = g.sunlight(state, s, x, z, torch.tensor([case["latitude"]]), now["dayOfYear"], now["clear"])
            left = torch.tensor([0.0 if now["rain"] >= g.WET_WEEK else case["tap"][week]])
            marks, need, room = look(state, s, sun, day, week, 18, now, typical, left, weekly)
            got = settle(*brain(marks, need, room, state["alive"]), left)
            state = g.grow(state, s, got, sun, day, now)
            litres.append([round(v, 4) for v in got[0].tolist()])
    checks.append({"plants": case["specs"], "year": case["year"], "weeklyWater": case["weeklyWater"], "trouble": case["trouble"], "litres": litres})
(HERE.parent / "src/sim/brain.check.json").write_text(json.dumps(checks), encoding="utf-8", newline="\n")
print(numbers, "numbers,", len(checks), "check seasons")
