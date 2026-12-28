"""Packs a trained brain for the app, plus the seasons the app must reproduce. python export.py runs/nine/best.pt"""
import base64
import json
import pathlib
import sys

import torch

import garden as g
from plant_brain import PlantBrain, look, open_taps, settle
from practice import standard_heads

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
SPRINKLED = 300.0  # litres a week, let out by the spray heads that cover the two demo beds


def play(case, sprinkled):
    """Litres every plant gets in every week when the network runs the water."""
    s = g.named(torch.tensor([[[float(p["spec"][k]) for k in g.SPEC] for p in case["plants"]]]), g.SPEC)
    x, z = (torch.tensor([[p[k] for p in case["plants"]]]) for k in "xz")
    sky, typical = ({k: torch.tensor([[float(w.get(k, k == "clear")) for w in case[name]]]) for k in g.SKY} for name in ("sky", "typical"))
    heads = {k: v.double() for k, v in standard_heads(1, "cpu").items()} if sprinkled else None
    scale = SPRINKLED / case["weeklyWater"] if sprinkled else 1
    state, weekly, litres = g.seedlings(s, torch.ones_like(x, dtype=torch.bool)), torch.tensor([case["weeklyWater"] * scale]), []
    for week in range(18):
        now = {k: v[:, week] for k, v in sky.items()}
        sun, day = g.sunlight(state, s, x, z, torch.tensor([case["latitude"]]), now["dayOfYear"], now["clear"])
        left = torch.tensor([0.0 if now["rain"] >= g.WET_WEEK else case["tap"][week] * scale])
        good = 1.0
        if heads:
            covers = g.coverage(heads, s, x, z, state["alive"], now["wind"])
            reach = covers.sum(2)
            good = reach.sum(1) / (reach > 1e-6).sum(1).clamp(min=1)
        marks, need, room = look(state, s, sun, day, week, 18, now, typical, left * good, weekly * good)
        wish = brain(marks, need, room, state["alive"])
        got = open_taps(*wish, covers, left)[1] if heads else settle(*wish, left)
        state = g.grow(state, s, got, sun, day, now)
        litres.append([round(v, 4) for v in got[0].tolist()])
    return litres


with torch.no_grad():
    checks = [{**{k: case[k] for k in ("year", "weeklyWater", "trouble")}, "plants": case["specs"], "litres": play(case, False), "sprinkled": play(case, True)}
              for case in json.loads((HERE / "data/parity.json").read_text())[:7]]
(HERE.parent / "src/sim/brain.check.json").write_text(json.dumps(checks), encoding="utf-8", newline="\n")
print(numbers, "numbers,", 2 * len(checks), "check seasons")
