"""Teaches the plant brain by letting gardens live whole seasons and passing the harvest back through every week.

python train.py --steps 3000 --batch 2048 [--device cuda] [--out runs/name]
"""
import argparse
import copy
import json
import math
import pathlib
import time

import torch

import garden as g
from plant_brain import PlantBrain, look, settle

HERE = pathlib.Path(__file__).resolve().parent
WEEKS, MOST_PLANTS = 18, 24
PARCHED = 0.4  # share of gardens that practise a long drought in a rainless summer, the hardest case


class Skies:
    """Random real summers (and winters) with the average of five other years as the forecast."""

    def __init__(self, device):
        self.sum, self.lat, self.names = [], [], []
        for path in sorted((HERE / "data" / "weather").glob("*.json")):
            d = json.loads(path.read_text())
            days = torch.tensor([[v or 0.0 for v in d[k]] for k in ("temperature_2m_max", "temperature_2m_mean", "et0_fao_evapotranspiration", "precipitation_sum")])
            self.sum.append(torch.cat([torch.zeros(4, 1), days.double().cumsum(1)], 1))
            self.lat.append(d["latitude"])
            self.names.append(path.stem)
        self.sum = torch.stack(self.sum).to(device)
        self.lat = torch.tensor(self.lat, device=device, dtype=torch.float32)
        wet = (self.sum[:, 3, -1] / self.sum[:, 2, -1]).float()  # rain over evaporation
        self.dry = 1 / wet.clamp(min=0.12)  # dry places come up more often
        self.driest = self.names.index("sacramento")

    def draw(self, n, gen, dev, parched):
        """`parched` gardens get a rainless Californian summer from late spring."""
        place = torch.where(parched, self.driest, torch.multinomial(self.dry, n, replacement=True, generator=gen))
        years = torch.rand((n, 19), generator=gen, device=dev).argsort(1)[:, :6]  # one real year, five for the forecast
        spring = 70 + torch.randint(80, (n,), generator=gen, device=dev)
        start = torch.where(torch.rand(n, generator=gen, device=dev) < 0.9, spring, torch.randint(365, (n,), generator=gen, device=dev))
        start = torch.where(parched, 100 + torch.randint(45, (n,), generator=gen, device=dev), start)
        first = (years * 365.25).long() + start[:, None]
        week = first[:, :, None] + 7 * torch.arange(WEEKS, device=dev)
        total = self.sum[place][:, None].expand(-1, 6, -1, -1)
        at = lambda t: total.gather(3, t[:, :, None].expand(-1, -1, 4, -1))
        mean = ((at(week + 7) - at(week)) / 7).float()  # garden, year, field, week
        day = ((start[:, None] + 7 * torch.arange(WEEKS, device=dev)) % 365 + 1).float()
        blank = torch.zeros(n, WEEKS, device=dev)
        def sky(m):
            return {"dayOfYear": day, "tMax": m[:, 0], "tMean": m[:, 1], "et0": m[:, 2].clamp(min=0.05), "rain": m[:, 3] * 7,
                    "clear": blank + 1, "soaked": blank, "wind": blank, "hail": blank}
        return self.lat[place], sky(mean[:, 0]), sky(mean[:, 1:].mean(1))


def draw_gardens(n, species, gen, dev):
    """Three to six kinds, up to six of each, in the two demo beds. Every kind varies a little, so nothing is learned by name."""
    r = lambda *shape: torch.rand(shape, generator=gen, device=dev)
    kinds = r(n, len(species)).argsort(1)[:, :6]
    slot = (r(n, MOST_PLANTS) * (3 + (r(n, 1) * 4).floor())).long().clamp(max=5)
    spec = species[kinds.gather(1, slot)]
    wobble = 1 + (torch.rand((n, 6, spec.shape[-1]), generator=gen, device=dev) - 0.5) * 0.3
    wobble[..., 1] = 1  # the shade limit is 24 for sun plants, so leave it alone
    spec = spec * wobble.gather(1, slot[..., None].expand(-1, -1, spec.shape[-1]))
    planted = r(n, MOST_PLANTS).argsort(1).argsort(1) < (2 + r(n, 1) * 23)
    x = (r(n, MOST_PLANTS) - 0.5) * 3.3
    z = (r(n, MOST_PLANTS) - 0.5) * 0.9 + torch.where(r(n, MOST_PLANTS) < 0.5, -0.85, 0.85)
    # People leave room between plants. One garden in six is planted by someone who doesn't.
    reach, crammed = spec[..., g.SPEC.index("maxRadius")], r(n) < 1 / 6
    apart = torch.hypot(x[:, :, None] - x[:, None], z[:, :, None] - z[:, None])
    clash = apart < 0.7 * (reach[:, :, None] + reach[:, None])
    keep = planted.clone()
    for i in range(1, MOST_PLANTS):
        keep[:, i] &= ~(clash[:, i, :i] & keep[:, :i]).any(1)
    planted = torch.where(crammed[:, None], planted, keep)
    size = torch.where(r(n, 1) < 0.85, torch.tensor(0.08, device=dev), r(n, MOST_PLANTS) * 0.92 + 0.08)
    return g.named(spec, g.SPEC), planted, x, z, size


def live(brain, world, keep_grad=True):
    """Runs one season. brain is a PlantBrain, or 'size' / 'same' for the simple ways to water."""
    s, planted, x, z, size, lat, sky, typical, weekly, water = world
    state = g.seedlings(s, planted, size)
    used, bright = 0.0, 0.0
    for week in range(WEEKS):
        now = {k: v[:, week] for k, v in sky.items()}
        sun, day = g.sunlight(state, s, x, z, lat, now["dayOfYear"], now["clear"])
        left = torch.where(now["rain"] >= g.WET_WEEK, 0.0, water[:, week])
        if isinstance(brain, str):
            ask = (g.radius(s, state["size"]) ** 2 * s["kcMid"] if brain == "size" else torch.ones_like(x)) * state["alive"]
            litres = left[:, None] * ask / ask.sum(1, keepdim=True).clamp(min=1e-9)
        else:
            marks, need, room = look(state, s, sun, day, week, WEEKS, now, typical, left, weekly)
            litres = settle(*brain(marks, need, room, state["alive"]), left)
        state = g.grow(state, s, litres, sun, day, now)
        used = used + litres.sum(1)
        bright = bright + (state["health"] * planted).sum(1) / planted.sum(1) / WEEKS
    count = planted.sum(1)
    mean = lambda v: (v * planted).sum(1) / count
    return {"harvest": mean(state["size"] * state["health"]), "alive": mean(state["alive"].float()),
            "safe": mean((state["health"] / 0.3).clamp(max=1)), "bright": bright, "used": used / water.sum(1).clamp(min=1)}


def draw_world(n, species, skies, gen, dev):
    r = lambda: torch.rand(n, generator=gen, device=dev)
    parched = r() < PARCHED
    lat, sky, typical = skies.draw(n, gen, dev, parched)
    s, planted, x, z, size = draw_gardens(n, species, gen, dev)
    size = torch.where(parched[:, None], 0.08, size)
    appetite = (math.pi * s["maxRadius"] ** 2 * s["kcMid"] * 7.5 * 7 * planted).sum(1)
    # Mostly short of water, because a garden with plenty teaches nothing about sharing.
    weekly = (appetite * torch.where(r() < 0.75, 0.15 + r() * 0.6, 0.6 + r() * 0.6))[:, None]
    weekly = torch.where(parched[:, None], appetite[:, None] * (0.4 + r() * 0.4)[:, None], weekly)
    water = weekly.expand(-1, WEEKS)
    for turn, chance in enumerate((0.85, 0.25)):  # most gardens get one trouble, some get two
        kind = torch.where(r() < 0.4, 1, (1 + r() * 7).long().clamp(max=7))  # droughts are the hardest, so practise them more
        kind = torch.where(r() < chance, kind, 0)
        start = (r() * 14).long() + 1
        if turn == 0:
            kind, start = torch.where(parched, 1, kind), torch.where(parched, 3 + (r() * 8).long(), start)
        long = kind == 1
        weeks = torch.where(kind == 7, 1, torch.where(long, 4 + (r() * 15).long(), 1 + (r() * 5).long()))
        weeks = torch.where(long & (r() < 0.5), WEEKS, weeks)  # half the droughts never end
        if turn == 0:
            weeks = torch.where(parched, WEEKS, weeks)
        sky, after = g.with_troubles(sky, kind, start, weeks, 0.2 + 0.8 * r(), weekly)
        water = torch.minimum(water, after)
    return s, planted, x, z, size, lat, sky, typical, weekly[:, 0], water


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--steps", type=int, default=3000); a.add_argument("--batch", type=int, default=2048)
    a.add_argument("--device", default="cuda"); a.add_argument("--out", default="runs/one"); a.add_argument("--seed", type=int, default=1)
    a.add_argument("--rate", type=float, default=2e-3); a.add_argument("--resume")
    a = a.parse_args()
    dev = torch.device(a.device)
    torch.manual_seed(a.seed)
    gen, exam = torch.Generator(dev).manual_seed(a.seed), torch.Generator(dev).manual_seed(999)
    species = torch.tensor(json.loads((HERE / "data" / "species.json").read_text()), device=dev)
    skies = Skies(dev)
    test = draw_world(1024 if dev.type == "cuda" else 128, species, skies, exam, dev)
    brain = PlantBrain().to(dev)
    if a.resume:
        brain.load_state_dict(torch.load(a.resume, map_location=dev))
    print("numbers it can tune:", sum(p.numel() for p in brain.parameters()), "climates:", len(skies.lat), flush=True)
    goal = lambda r: r["harvest"] + 0.1 * r["safe"] + 0.05 * r["bright"] - 0.002 * r["used"]
    with torch.no_grad():
        for kind in ("same", "size"):
            r = live(kind, test)
            print(kind, {k: round(v.mean().item(), 4) for k, v in r.items()}, "goal", round(goal(r).mean().item(), 4), flush=True)
    opt = torch.optim.AdamW(brain.parameters(), a.rate, weight_decay=1e-4)
    out = HERE / a.out
    out.mkdir(parents=True, exist_ok=True)
    began, best, log = time.time(), -9.0, []
    calm = copy.deepcopy(brain)  # a running average of the weights, steadier than the last step
    for step in range(a.steps + 1):
        if step % max(1, a.steps // 60) == 0:
            with torch.no_grad():
                r = live(calm, test)
            row = {"step": step, "seconds": round(time.time() - began), **{k: round(v.mean().item(), 4) for k, v in r.items()}, "goal": round(goal(r).mean().item(), 4)}
            log.append(row)
            print(row, flush=True)
            (out / "log.json").write_text(json.dumps(log))
            if row["goal"] > best:
                best = row["goal"]
                torch.save(calm.state_dict(), out / "best.pt")
        for group in opt.param_groups:
            group["lr"] = a.rate * min(1, (step + 1) / 100) * (0.5 + 0.5 * math.cos(math.pi * step / max(1, a.steps)))
        loss = -goal(live(brain, draw_world(a.batch, species, skies, gen, dev))).mean()
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(brain.parameters(), 1.0)
        opt.step()
        with torch.no_grad():
            keep = min(0.99, (step + 1) / (step + 10))
            for slow, now in zip(calm.parameters(), brain.parameters()):
                slow.lerp_(now, 1 - keep)


if __name__ == "__main__":
    main()
