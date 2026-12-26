"""First lesson: copy how the plants' own bidding splits the water, season after season.

python study.py --out runs/study [--resume runs/x.pt]
Afterwards train.py lets it practise alone and find something better.
"""
import argparse
import json
import math
import pathlib
import time

import torch

import garden as g
from plant_brain import PlantBrain, look, settle
from train import MOST_PLANTS, WEEKS

HERE = pathlib.Path(__file__).resolve().parent


def lessons(dev):
    """Replays every recorded season once and keeps what each plant saw and what it was given."""
    seasons = json.loads((HERE / "data/teacher.json").read_text())["seasons"]
    species = torch.tensor(json.loads((HERE / "data/species.json").read_text()), device=dev)
    pad = lambda rows, fill=0.0: torch.tensor([list(r) + [fill] * (MOST_PLANTS - len(r)) for r in rows], device=dev)
    planted = pad([[1.0] * len(s["x"]) for s in seasons]) > 0
    s = g.named(species[pad([s["kinds"] for s in seasons], 0).long()], g.SPEC)
    x, z, size = (pad([v[k] for v in seasons]) for k in ("x", "z", "size"))
    sky, typical = ({k: torch.tensor([[w[i] for w in v[name]] for v in seasons], device=dev) for i, k in enumerate(g.SKY)} for name in ("sky", "typical"))
    lat, weekly = (torch.tensor([v[k] for v in seasons], device=dev) for k in ("latitude", "weekly"))
    tap = torch.tensor([v["tap"] for v in seasons], device=dev)
    given = torch.stack([pad([v["litres"][w] for v in seasons]) for w in range(WEEKS)], 1)
    state, rows = g.seedlings(s, planted, size), []
    for week in range(WEEKS):
        now = {k: v[:, week] for k, v in sky.items()}
        sun, day = g.sunlight(state, s, x, z, lat, now["dayOfYear"], now["clear"])
        left = torch.where(now["rain"] >= g.WET_WEEK, 0.0, tap[:, week])
        rows.append((*look(state, s, sun, day, week, WEEKS, now, typical, left, weekly), state["alive"], left, given[:, week]))
        state = g.grow(state, s, given[:, week], sun, day, now)
    end = ((state["size"] * state["health"] * planted).sum(1) / planted.sum(1)).mean().item()
    print(f"replayed harvest {end:.4f}, recorded {sum(v['end'] for v in seasons) / len(seasons):.4f}", flush=True)
    return [torch.cat(c) for c in zip(*rows)]


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--out", default="runs/study"); a.add_argument("--resume"); a.add_argument("--steps", type=int, default=6000); a.add_argument("--rate", type=float, default=3e-3)
    a = a.parse_args()
    dev = torch.device("cuda")
    torch.manual_seed(3)
    with torch.no_grad():
        marks, need, room, alive, left, given = lessons(dev)
    use = (left > 0) & alive.any(1)
    marks, need, room, alive, left, given = (t[use] for t in (marks, need, room, alive, left, given))
    held = torch.rand(len(left), generator=torch.Generator(dev).manual_seed(1), device=dev) < 0.05
    brain = PlantBrain().to(dev)
    if a.resume:
        brain.load_state_dict(torch.load(HERE / a.resume, map_location=dev))

    def miss(i):
        got = settle(*brain(marks[i], need[i], room[i], alive[i]), left[i])
        return ((got - given[i]).abs().sum(1) / left[i]).mean()  # share of the water that went to the wrong plant

    train, test = (~held).nonzero()[:, 0], held.nonzero()[:, 0]
    opt, began = torch.optim.AdamW(brain.parameters(), a.rate, weight_decay=1e-4), time.time()
    print(len(train), "weeks to learn from,", len(test), "held back", flush=True)
    for step in range(a.steps + 1):
        for group in opt.param_groups:
            group["lr"] = a.rate * min(1, (step + 1) / 100) * (0.5 + 0.5 * math.cos(math.pi * step / a.steps))
        if step % (a.steps // 8) == 0:
            with torch.no_grad():
                print(f"{step}  {time.time() - began:.0f} s  water in the wrong place {miss(test).item():.3f}", flush=True)
        loss = miss(train[torch.randint(len(train), (2048,), device=dev)])
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(brain.parameters(), 1.0)
        opt.step()
    out = HERE / a.out
    out.mkdir(parents=True, exist_ok=True)
    torch.save(brain.state_dict(), out / "best.pt")


if __name__ == "__main__":
    main()
