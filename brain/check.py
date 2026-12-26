"""Does the training copy of the simulation match the app? python check.py"""
import json
import pathlib

import torch

import garden as g

torch.set_default_dtype(torch.float64)
worst = {}
for case in json.loads((pathlib.Path(__file__).parent / "data" / "parity.json").read_text()):
    s = g.named(torch.tensor([[[p["spec"][k] for k in g.SPEC] for p in case["plants"]]]), g.SPEC)
    x, z = (torch.tensor([[p[k] for p in case["plants"]]]) for k in "xz")
    raw = {k: torch.tensor([[float(w.get(k, 1 if k == "clear" else 0)) for w in case["raw"]]]) for k in g.SKY}
    t = case["trouble"]
    sky, _ = g.with_troubles(raw, torch.tensor([g.KINDS.index(t["kind"])]), torch.tensor([t["fromWeek"]]), torch.tensor([t["weeks"]]),
                             torch.tensor([t["strength"]]), torch.tensor([[case["weeklyWater"]]]))
    state = g.seedlings(s, torch.ones_like(x, dtype=torch.bool))
    for i, want in enumerate(case["weeks"]):
        w = {k: v[:, i] for k, v in sky.items()}
        for k in g.SKY:
            worst["sky"] = max(worst.get("sky", 0), abs(w[k].item() - float(case["sky"][i].get(k, 1 if k == "clear" else 0))))
        sun, day = g.sunlight(state, s, x, z, torch.tensor([case["latitude"]]), w["dayOfYear"], w["clear"])
        state = g.grow(state, s, torch.tensor([want["litres"]]), sun, day, w)
        for k in ("size", "health", "soil", "air", "sun"):
            worst[k] = max(worst.get(k, 0), (state[k] - torch.tensor([want[k]])).abs().max().item())
        assert state["alive"].tolist() == [want["alive"]], "different plants are alive"
print({k: f"{v:.1e}" for k, v in worst.items()})
print("PASS" if max(worst.values()) < 1e-6 else "FAIL")
