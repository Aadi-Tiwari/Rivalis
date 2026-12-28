"""Second school for the plant brain: the corrected growth rule, sprinklers as well as cans, and food counted in kilos.

python practice.py --steps 700 --batch 1024 --resume runs/six/best.pt --out runs/nine
"""
import argparse, copy, json, math, os, pathlib, time

import torch

import garden as g
from plant_brain import PlantBrain, look, open_taps, settle
from train import MOST_PLANTS, WEEKS, Skies, draw_world

HERE = pathlib.Path(__file__).resolve().parent
KILOS = json.loads((HERE / "data/kilos.json").read_text())
BEDS_Z = (-0.85, 0.85)


def polite(flag):
    """Lets other work on this PC go first."""
    waited = 0
    while flag and os.path.exists(flag) and open(flag).read().strip() == "wait" and waited < 3600:
        time.sleep(4); waited += 4
    return waited


def standard_heads(n, dev):
    """coverBeds() for the two demo beds: five spray heads down the middle of each."""
    x = torch.tensor([-1.44, -0.72, 0.0, 0.72, 1.44] * 2, device=dev).expand(n, -1)
    z = torch.tensor([BEDS_Z[0]] * 5 + [BEDS_Z[1]] * 5, device=dev).expand(n, -1)
    return {"x": x, "z": z, "reach": torch.full_like(x, 0.6), "lands": torch.full_like(x, 0.75 / 0.9)}


def draw_heads(n, gen, dev):
    r = lambda *shape: torch.rand(shape, generator=gen, device=dev)
    h = standard_heads(n, dev)
    odd = r(n, 1) < 0.4  # people put them where they like
    many = 3 + (r(n, 1) * 8).floor()
    there = torch.arange(10, device=dev)[None] < many
    own = {"x": (r(n, 10) - 0.5) * 3.4, "z": (r(n, 10) - 0.5) * 1.0 + torch.where(r(n, 10) < 0.5, *BEDS_Z), "reach": 0.4 + r(n, 10) * 1.0,
           "lands": torch.where(there, 0.75 / 0.9, 0.0)}
    return {k: torch.where(odd, own[k], h[k]) for k in h}


def draw_exam(n, species, skies, gen, dev, sprinkled, repeat=True):
    """Gardens drawn like scripts/benchmark.ts, but in the training years. Every garden meets all seven troubles."""
    r = lambda *shape: torch.rand(shape, generator=gen, device=dev)
    order = r(n, 22).argsort(1)[:, :5]
    kinds, many = 3 + (r(n) * 3).long(), 1 + (r(n, 5) * 4).long()
    many = many * (torch.arange(5, device=dev)[None] < kinds[:, None])
    slot = torch.arange(20, device=dev) // 4
    planted = (torch.arange(20, device=dev) % 4)[None] < many[:, slot]
    which = order[:, slot]
    pad = lambda t, v=0: torch.cat([t, torch.full((n, MOST_PLANTS - 20), v, dtype=t.dtype, device=dev)], 1)
    planted, which = pad(planted, False), pad(which)
    spec = species[which]
    reach = spec[..., g.SPEC.index("maxRadius")]
    x, z = torch.full((n, MOST_PLANTS), 99.0, device=dev), torch.full((n, MOST_PLANTS), 99.0, device=dev)
    done = ~planted
    for _ in range(40):  # tries again until it has room, like a person would
        for i in range(20):
            tx, tz = (r(n) - 0.5) * 3.3, (r(n) - 0.5) * 0.9 + torch.where(r(n) < 0.5, *BEDS_Z)
            clash = ((torch.hypot(x - tx[:, None], z - tz[:, None]) < 0.7 * (reach + reach[:, i:i + 1])) & done & planted).any(1)
            put = ~done[:, i] & ~clash
            x[:, i], z[:, i] = torch.where(put, tx, x[:, i]), torch.where(put, tz, z[:, i])
            done[:, i] |= put
        if done.all():
            break
    planted &= done
    x, z = torch.where(planted, x, 9.0), torch.where(planted, z, 9.0)
    s = g.named(spec, g.SPEC)
    years = r(n, 19).argsort(1)[:, :6]
    total = skies.sum[skies.driest]
    week = (years * 365.25).long()[:, :, None] + 120 + 7 * torch.arange(WEEKS, device=dev)
    mean = ((total[:, week + 7] - total[:, week]) / 7).float().permute(1, 2, 0, 3)
    day = ((120 + 7 * torch.arange(WEEKS, device=dev)) + 1).float().expand(n, -1)
    blank = torch.zeros(n, WEEKS, device=dev)
    sky = lambda m: {"dayOfYear": day, "tMax": m[:, 0], "tMean": m[:, 1], "et0": m[:, 2].clamp(min=0.05), "rain": m[:, 3] * 7, "clear": blank + 1, "soaked": blank, "wind": blank, "hail": blank}
    now, typical = sky(mean[:, 0]), sky(mean[:, 1:].mean(1))
    appetite = (math.pi * s["maxRadius"] ** 2 * s["kcMid"] * 52.5 * planted).sum(1)
    weekly = torch.full_like(appetite, 300.0) if sprinkled else appetite * 0.6
    start = 5 + (r(n) * 5).long()
    if repeat:  # every garden seven times, once per trouble
        again = lambda t: t.repeat_interleave(7, 0)
        kind = (1 + torch.arange(7, device=dev)).repeat(n)
        s, now, typical = ({k: again(v) for k, v in d.items()} for d in (s, now, typical))
        planted, x, z, weekly, start, which = (again(t) for t in (planted, x, z, weekly, start, which))
    else:
        kind = 1 + (r(n) * 7).long()
        kind = torch.where(r(n) < 0.25, 1, kind)
    m = len(kind)
    weeks = torch.where(kind == 1, 18, torch.where(kind == 7, 1, 4))
    strength = torch.full((m,), 0.6, device=dev) if repeat else 0.3 + 0.6 * r(m)
    now, water = g.with_troubles(now, kind, start, weeks, strength, weekly[:, None].expand(-1, WEEKS))
    lat = torch.full((m,), 38.58, device=dev)
    kilos = torch.tensor(KILOS, device=dev)[which]
    return (s, planted, x, z, torch.full_like(x, 0.08), lat, now, typical, weekly, water), kilos, kind


def live(brain, world, kilos, heads=None):
    s, planted, x, z, size, lat, sky, typical, weekly, water = world
    state = g.seedlings(s, planted, size)
    used, bright = 0.0, 0.0
    for week in range(WEEKS):
        now = {k: v[:, week] for k, v in sky.items()}
        sun, day = g.sunlight(state, s, x, z, lat, now["dayOfYear"], now["clear"])
        left = torch.where(now["rain"] >= g.WET_WEEK, 0.0, water[:, week])
        covers = g.coverage(heads, s, x, z, state["alive"], now["wind"]) if heads else None
        if isinstance(brain, str) and heads:
            there = (heads["lands"] > 0).to(left.dtype)
            runs = left[:, None] * there / there.sum(1, keepdim=True)
            litres, out = (runs[..., None] * covers).sum(1), left
        elif isinstance(brain, str):
            ask = (g.radius(s, state["size"]) ** 2 * s["kcMid"] if brain == "size" else torch.ones_like(x)) * state["alive"]
            litres = left[:, None] * ask / ask.sum(1, keepdim=True).clamp(min=1e-9)
            out = left
        elif heads:
            reach = covers.sum(2)
            good = reach.sum(1) / (reach > 1e-6).sum(1).clamp(min=1)
            marks, need, room = look(state, s, sun, day, week, WEEKS, now, typical, left * good, weekly * good)
            runs, litres = open_taps(*brain(marks, need, room, state["alive"]), covers, left)
            out = runs.sum(1)
        else:
            marks, need, room = look(state, s, sun, day, week, WEEKS, now, typical, left, weekly)
            litres = settle(*brain(marks, need, room, state["alive"]), left)
            out = litres.sum(1)
        state = g.grow(state, s, litres, sun, day, now)
        used = used + out
        bright = bright + (state["health"] * planted).sum(1) / planted.sum(1).clamp(min=1) / WEEKS
    count = planted.sum(1).clamp(min=1)
    mean = lambda v: (v * planted).sum(1) / count
    ripe = state["size"] * state["health"] * planted
    full = (kilos * planted).sum(1)
    harvest = mean(ripe)
    return {"harvest": harvest, "food": torch.where(full > 0.05, (ripe * kilos).sum(1) / full.clamp(min=0.05), harvest), "kilos": (ripe * kilos).sum(1),
            "alive": mean(state["alive"].float()), "safe": mean((state["health"] / 0.3).clamp(max=1)), "bright": bright,
            "used": used / water.sum(1).clamp(min=1), "litres": used}


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--steps", type=int, default=1500); a.add_argument("--batch", type=int, default=1024); a.add_argument("--rate", type=float, default=1e-3)
    a.add_argument("--out", default="runs/seven"); a.add_argument("--resume"); a.add_argument("--seed", type=int, default=7)
    a.add_argument("--price", type=float, default=0.06); a.add_argument("--food", type=float, default=0.5); a.add_argument("--flag"); a.add_argument("--share", type=float, default=0.25)
    a.add_argument("--exam", action="store_true")
    a = a.parse_args()
    if os.name == "nt":  # below normal, so everything else on this PC goes first
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x4000)
    dev = torch.device("cuda"); torch.manual_seed(a.seed)
    torch.cuda.set_per_process_memory_fraction(a.share)
    gen = torch.Generator(dev).manual_seed(a.seed)
    species = torch.tensor(json.loads((HERE / "data/species.json").read_text()), device=dev)
    skies = Skies(dev)
    kilo_list = torch.tensor(KILOS, device=dev)
    exams = {}
    for name, sprinkled in (("hand", False), ("spray", True)):
        world, kilos, kind = draw_exam(150, species, skies, torch.Generator(dev).manual_seed(4242), dev, sprinkled)
        exams[name] = (world, kilos, standard_heads(len(kind), dev) if sprinkled else None, kind)
    goal = lambda r: (1 - a.food) * r["harvest"] + a.food * r["food"] + 0.1 * r["safe"] + 0.03 * r["bright"] - a.price * r["used"]
    show = lambda r: {k: round(v.mean().item(), 4) for k, v in r.items()}

    @torch.no_grad()
    def sit(who):
        out = {}
        for name, (world, kilos, heads, kind) in exams.items():
            out[name] = live(who, world, kilos, heads)
        return out
    base = {k: show(v) for k, v in sit("size").items()}
    base["hand same"] = show(sit("same")["hand"])
    for k, v in base.items():
        print("simple", k, v, flush=True)
    brain = PlantBrain().to(dev)
    if a.resume:
        brain.load_state_dict(torch.load(HERE / a.resume, map_location=dev))

    def report(step, who, began):
        r = sit(who)
        row = {"step": step, "seconds": round(time.time() - began)}
        score = 0
        for name, v in r.items():
            m, b = show(v), base[name]
            row[name] = {k: m[k] for k in ("harvest", "food", "kilos", "alive", "used")} | {"more": f"{(m['harvest'] / b['harvest'] - 1) * 100:+.0f}% harvest {(m['kilos'] / b['kilos'] - 1) * 100:+.0f}% kilos {(m['litres'] / b['litres'] - 1) * 100:+.0f}% water"}
            score += goal(v).mean().item() / 2
        row["goal"] = round(score, 4)
        print(json.dumps(row), flush=True)
        return row
    began = time.time()
    if a.exam:
        report(0, brain, began); return
    out = HERE / a.out; out.mkdir(parents=True, exist_ok=True)
    opt = torch.optim.AdamW(brain.parameters(), a.rate, weight_decay=1e-4)
    calm, best, log, waited = copy.deepcopy(brain), -9.0, [], 0
    for step in range(a.steps + 1):
        if step % max(1, a.steps // 30) == 0:
            row = report(step, calm, began); log.append(row)
            (out / "log.json").write_text(json.dumps({"batch": a.batch, "price": a.price, "food": a.food, "simple": base, "rows": log}))
            if row["goal"] > best:
                best = row["goal"]; torch.save(calm.state_dict(), out / "best.pt")
        if step % 10 == 0:
            waited += polite(a.flag)
        for group in opt.param_groups:
            group["lr"] = a.rate * min(1, (step + 1) / 100) * (0.5 + 0.5 * math.cos(math.pi * step / max(1, a.steps)))
        half = a.batch // 4
        total = 0
        # A quarter each: any climate or a Sacramento summer, by hand or with sprinklers.
        for sprinkled in (False, True):
            for anywhere in (True, False):
                if anywhere:
                    world = draw_world(half, species, skies, gen, dev)
                    # The kinds are not returned, so food is judged by the plant's size and habits: find the nearest kind.
                    own = torch.stack([world[0][k] for k in g.SPEC], -1)
                    near = torch.cdist((own / species.abs().mean(0)).flatten(0, 1), species / species.abs().mean(0)).argmin(-1)
                    kilos = kilo_list[near].view(half, -1)
                    if sprinkled:
                        *rest, weekly, water = world
                        new = 120 * (500 / 120) ** torch.rand(half, generator=gen, device=dev)
                        world = (*rest, new, water / weekly[:, None] * new[:, None])
                else:
                    world, kilos, _ = draw_exam(half, species, skies, gen, dev, sprinkled, repeat=False)
                heads = draw_heads(half, gen, dev) if sprinkled else None
                part = -goal(live(brain, world, kilos, heads)).mean() / 4
                part.backward()  # one part at a time keeps the memory small
                total += part.item()
        torch.nn.utils.clip_grad_norm_(brain.parameters(), 1.0)
        opt.step(); opt.zero_grad()
        with torch.no_grad():
            keep = min(0.99, (step + 1) / (step + 10))
            for slow, now in zip(calm.parameters(), brain.parameters()):
                slow.lerp_(now, 1 - keep)
    print("waited for other work", waited, "s; most memory", round(torch.cuda.max_memory_allocated() / 1e9, 2), "GB", flush=True)


if __name__ == "__main__":
    main()
