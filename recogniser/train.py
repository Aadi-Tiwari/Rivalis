"""Teaches a small network to name garden plants from a photo.

python train.py STORE PHOTOS... [--steps 30000] [--out runs/two] [--minutes 8]

PHOTOS are folders made by photos.py and beds_photos.py. STORE is where they are packed for fast reading.
It starts from a network that already knows everyday pictures (EfficientNet-B0, ImageNet) and learns our plants on top.
Photos are split by photographer: nobody whose photo is in the test took one in training, so it can't pass by
remembering somebody's garden. With --minutes it stops after that long and carries on from there the next time.
"""
import argparse
import collections
import concurrent.futures as cf
import hashlib
import json
import math
import pathlib
import queue
import threading
import time

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image
from torchvision.models import EfficientNet_B0_Weights, efficientnet_b0

from photo_sets import ANSWERS, KIND_OF, NOTHING, STORED, leafy, pack, table

HERE = pathlib.Path(__file__).resolve().parent
SEEN = 224
# It learns on zoomed-in squares, so things look bigger there than in a whole photo. Showing it a larger picture afterwards
# evens that out: 2 more in 100 squares of beds right on the settings photos than at 224. 288 was no better on beds, and slower.
SHOWN = 256
# A kind needs this many photos to learn from, and must be among the best three this often, to be answered at all. With
# settings photos from fewer people than FEW there is no telling how often that is.
LEAST, ABLE, FEW = 60, 0.4, 8
# A plant with fewer bed photos than this needs help from its close-ups.
ENOUGH = 12
MEAN, SPREAD = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)


def group(person):
    """0 to 9, fixed for each person. 0 is the test, 1 is for choosing settings, the rest is training."""
    return int(hashlib.sha256(f"plants{person}".encode()).hexdigest(), 16) % 10


def crowd(x, soil, gen):
    """Makes some close-ups look like a square cut out of a whole bed: a patch of the same plant again and again, one
    plant with other kinds crowding in from the sides, or one plant on bare soil. The plant in the middle is the answer."""
    n, dev = len(x), x.device
    r = lambda lo, hi, *shape: lo + (hi - lo) * torch.rand(shape or (n, 1, 1, 1), generator=gen, device=dev)
    half = F.interpolate(x, scale_factor=0.5, mode="area")
    sway = lambda: half.roll(int(torch.randint(0, 40, (1,), generator=gen, device=dev)), 3)
    x = torch.where(r(0, 1) < 0.22, torch.cat([torch.cat([half, sway().flip(3)], 3), torch.cat([sway().flip(3), sway()], 3)], 2), x)
    # An uneven blob, wide enough to keep most of the plant.
    line = torch.linspace(-1, 1, SEEN, device=dev)
    ragged = F.interpolate(r(-0.3, 0.3, n, 1, 6, 6), size=SEEN, mode="bicubic", align_corners=False)
    away = ((line[None, None, None, :] / r(0.55, 1.1)) ** 2 + (line[None, None, :, None] / r(0.55, 1.1)) ** 2).sqrt() + ragged
    mine = ((1 - away) * 14 + 0.5).clamp(0, 1)
    around = x.roll(1, 0)
    if soil is not None:
        around = torch.where(r(0, 1) < 0.4, soil, around)
    return torch.where(r(0, 1) < 0.4, x * mine + around * (1 - mine), x)


def cut(x, gen, low=0.3):
    """Random crop, tilt and flip."""
    n, dev = len(x), x.device
    r = lambda lo, hi: lo + (hi - lo) * torch.rand(n, generator=gen, device=dev)
    zoom, stretch, tilt = r(low, 1).sqrt(), torch.exp(r(-0.25, 0.25)), r(-0.3, 0.3)
    flip = torch.where(r(0, 1) < 0.5, -1.0, 1.0)
    a, b = zoom * stretch, zoom / stretch
    room = lambda s: (1 - s).clamp(min=0) * r(-1, 1)
    turn = torch.stack([torch.stack([flip * a * tilt.cos(), -b * tilt.sin(), room(a)], 1), torch.stack([flip * a * tilt.sin(), b * tilt.cos(), room(b)], 1)], 1)
    return F.grid_sample(x.float() / 255, F.affine_grid(turn, (n, 3, SEEN, SEEN), align_corners=False), padding_mode="reflection", align_corners=False)


def arrange(x, soil, gen):
    """What the camera points at. x is bytes, answer is 0 to 1."""
    return crowd(cut(x, gen), None if soil is None else cut(soil, gen), gen)


def phone(x, gen):
    """What a phone in a garden does to it: far away, hard sun, wrong colours."""
    n, dev = len(x), x.device
    # A plant in a photo of a whole bed is only a few dozen pixels wide.
    small = int(torch.randint(48, SEEN + 1, (1,), generator=gen, device=dev))
    half = n // 2
    x = torch.cat([F.interpolate(F.interpolate(x[:half], size=small, mode="area"), size=SEEN, mode="bilinear", align_corners=False), x[half:]])
    v = lambda lo, hi: (lo + (hi - lo) * torch.rand(n, generator=gen, device=dev))[:, None, None, None]
    # Hard sun: one side of a slanted line is in shade.
    line = torch.linspace(-1, 1, SEEN, device=dev)
    slant = v(-3.14, 3.14)
    lit = ((line[None, None, None, :] * slant.cos() + line[None, None, :, None] * slant.sin() - v(-0.7, 0.7)) * 9).sigmoid()
    x = torch.where(v(0, 1) < 0.25, x * (1 - lit * v(0.3, 0.65)), x)
    x = x * v(0.6, 1.4)
    x = (x - x.mean((1, 2, 3), keepdim=True)) * v(0.7, 1.35) + x.mean((1, 2, 3), keepdim=True)
    grey = x.mean(1, keepdim=True)
    x = grey + (x - grey) * v(0.65, 1.35)
    return (x * (1 + 0.1 * (torch.rand(n, 3, 1, 1, generator=gen, device=dev) - 0.5))).clamp(0, 1)


def disturb(x, soil, gen):
    return phone(arrange(x, soil, gen), gen)


class Namer(torch.nn.Module):
    def __init__(self, answers, pretrained=True):
        super().__init__()
        self.net = efficientnet_b0(weights=EfficientNet_B0_Weights.IMAGENET1K_V1 if pretrained else None)
        self.net.classifier[1] = torch.nn.Linear(self.net.classifier[1].in_features, answers)
        self.register_buffer("mean", torch.tensor(MEAN).view(1, 3, 1, 1))
        self.register_buffer("spread", torch.tensor(SPREAD).view(1, 3, 1, 1))
        self.register_buffer("heat", torch.ones(()))

    def forward(self, x):
        return self.net((x - self.mean) / self.spread) / self.heat


class Photos:
    """All folders as one long list, with who took each photo and which plants it may be."""

    def __init__(self, folders, store):
        with cf.ThreadPoolExecutor(12) as pool:
            parts = [pack(f, pathlib.Path(store), pool) for f in folders]
        self.rows = [r for rows, _ in parts for r in rows]
        self.packs = [p for _, p in parts]
        self.starts = np.cumsum([0] + [len(p) for p in self.packs])
        self.may = np.zeros((len(self.rows), len(ANSWERS)), bool)
        for i, r in enumerate(self.rows):
            self.may[i, r[3]] = True
        self.part = np.array([group(r[2]) for r in self.rows])

    def take(self, picks):
        out = np.empty((len(picks), STORED, STORED, 3), np.uint8)
        for j, i in enumerate(picks):
            k = int(np.searchsorted(self.starts, i, "right")) - 1
            out[j] = self.packs[k][i - self.starts[k]]
        return torch.from_numpy(out).permute(0, 3, 1, 2).contiguous()


@torch.no_grad()
def answer(model, photos, picks, batch=256):
    model.eval()
    out = []
    with cf.ThreadPoolExecutor(4) as pool, torch.autocast("cuda"):
        for x in pool.map(photos.take, [picks[i:i + batch] for i in range(0, len(picks), batch)]):
            out.append(model(F.interpolate(x.cuda().float() / 255, size=SHOWN, mode="bilinear", antialias=True, align_corners=False)).float())
    return torch.cat(out)


KINDS = list(dict.fromkeys(KIND_OF[a] for a in ANSWERS))


def by_kind(p):
    """Adds up the types of one plant: a red lettuce and a cos lettuce are both lettuce."""
    where = torch.tensor([KINDS.index(KIND_OF[a]) for a in ANSWERS], device=p.device)
    return torch.zeros(len(p), len(KINDS), device=p.device).index_add_(1, where, p)


def score(p, may, quiet=()):
    """First guess and best three over the kinds it may answer. Each kind counts the same. A photo that may be several kinds counts for none of them alone."""
    may = by_kind(may.float()) > 0
    top = p.topk(3, 1).indices
    hit = may.gather(1, top)
    one = may.sum(1) == 1
    truth = may.float().argmax(1)
    each = {}
    for i, k in enumerate(KINDS):
        mine = one & (truth == i)
        if mine.any() and k not in quiet:
            each[k] = {"photos": int(mine.sum()), "first": round(hit[mine, 0].float().mean().item(), 3), "three": round(hit[mine].any(1).float().mean().item(), 3)}
    fair = lambda key: round(sum(v[key] for v in each.values()) / len(each), 4)
    return {"photos": sum(v["photos"] for v in each.values()), "kinds": len(each), "first": fair("first"), "three": fair("three"), "each": each}


def in_beds(p, may, rows):
    """The same, on squares cut out of photos of beds and fields only. Every photo counts the same, not every kind: most kinds have none."""
    may = by_kind(may.float()) > 0
    top = may.gather(1, p.topk(3, 1).indices).cpu()
    each = {}
    for i, r in enumerate(rows):
        if len(r) > 5 and r[2].startswith("bed ") and r[3] != [ANSWERS.index(NOTHING)]:
            each.setdefault(r[1], []).append((float(top[i, 0]), float(top[i].any())))
    fair = lambda k: round(float(np.mean([np.mean([h[k] for h in v]) for v in each.values()])), 3) if each else None
    return {"photos": len(each), "first": fair(0), "three": fair(1)}


def weak(photos, train, check, p):
    """The kinds it had better not answer. Every photographer has one vote: most settings photos of radish are one person's
    pictures of leaves that slugs had been at."""
    learned, hits = [set() for _ in KINDS], [{} for _ in KINDS]
    kinds = by_kind(torch.from_numpy(photos.may).float()).numpy() > 0
    top = p.topk(3, 1).indices.cpu().numpy()
    for i in train:
        for k in np.nonzero(kinds[i])[0]:
            learned[k].add(photos.rows[i][1])
    for t, i in zip(top, check):
        mine = np.nonzero(kinds[i])[0]
        if len(mine) == 1:
            hits[mine[0]].setdefault(photos.rows[i][2], []).append(mine[0] in t)
    return [k for k, l, h in zip(KINDS, learned, hits)
            if k != NOTHING and (len(l) < LEAST or (len(h) >= FEW and np.mean([np.mean(v) for v in h.values()]) < ABLE))]


def often(photos, train, beds):
    """How often each photo comes up. Plants with few photos more, what people really grow and the plants that have a
    character of their own more, plants somebody planted more.
    Squares out of real beds get a share of their own, `beds`, split over the kinds and not over the types: lettuce has ten
    types and most of the bed photos, and with a share for each of those any low green row was lettuce. Everyday plants with
    few bed photos or none have their planted, mostly leafy close-ups count as bed photos too."""
    first = photos.may[train].argmax(1)
    kind = np.array([KINDS.index(KIND_OF[ANSWERS[i]]) for i in first])
    bed = np.array([len(photos.rows[i]) > 5 for i in train])
    about = table("kinds.csv")
    usual = {k["kind"]: float(k["usual"]) for k in about} | {k["like"]: 1 for k in about} | {NOTHING: 0}
    for k, name in enumerate(KINDS):
        mine = kind == k
        if usual[name] == 1 and len({photos.rows[i][1] for i in train[mine & bed]}) < ENOUGH:
            planted = [j for j in np.nonzero(mine & ~bed)[0] if photos.rows[train[j]][4]]
            small = photos.take(train[planted])[:, :, ::4, ::4].permute(0, 2, 3, 1).numpy()
            bed[[j for j, square in zip(planted, small) if leafy(square) > 0.45]] = True
    pull = np.array([{1: 2, 0.1: 0.7}.get(usual[k], 1) for k in KINDS])[kind] * np.array([1.5 if photos.rows[i][4] else 1 for i in train])
    pull /= np.where(bed, np.bincount(kind[bed], minlength=len(KINDS))[kind].clip(1) ** 0.75, np.sqrt(np.bincount(first[~bed], minlength=len(ANSWERS))[first].clip(1)))
    pull[bed] *= beds / pull[bed].sum()
    pull[~bed] *= (1 - beds) / pull[~bed].sum()
    return pull


class Wild:
    """Photos of beds and fields nobody put a name to. The teacher says what is in them, square by square, so a photo with
    ten plants in it teaches ten plants. The beds we score the finder on stay out, and so does everything by the people who
    took those, and by the people in the test and settings photos."""

    def __init__(self, folder):
        folder = pathlib.Path(folder)
        marked = {b["author"] for b in json.loads((HERE / "beds/labels.json").read_text(encoding="utf-8"))}
        files = [folder / r["file"] for r in json.loads((folder / "list.json").read_text(encoding="utf-8")) if r["author"] not in marked and group("bed " + r["author"]) > 1]

        def small(path):
            photo = Image.open(path).convert("RGB")
            photo.thumbnail((800, 800))
            return photo

        with cf.ThreadPoolExecutor(12) as pool:
            self.photos = list(pool.map(small, files))

    def take(self, n, dice):
        """Squares the size the scan page cuts, and some bigger ones."""
        out = np.empty((n, STORED, STORED, 3), np.uint8)
        for j, i in enumerate(dice.integers(len(self.photos), size=n)):
            photo = self.photos[i]
            side = min(max(photo.size) * dice.uniform(0.13, 0.42), *photo.size)
            x, y = dice.uniform(0, photo.width - side), dice.uniform(0, photo.height - side)
            out[j] = np.asarray(photo.resize((STORED, STORED), Image.BICUBIC, box=(x, y, x + side, y + side)))
        return torch.from_numpy(out).permute(0, 3, 1, 2).contiguous()


def feeding(photos, train, soil, pull, batch, seed, wild=None):
    """Fills a queue with batches in the background: photos, which ones they are, as many squares of bare ground, and half
    as many squares nobody named."""
    ready, stop = queue.Queue(12), threading.Event()
    chance = np.cumsum(pull / pull.sum())

    def feed(seed):
        dice = np.random.default_rng(seed)
        while not stop.is_set():
            picks = train[np.minimum(np.searchsorted(chance, dice.random(batch)), len(train) - 1)]
            job = (photos.take(picks).pin_memory(), torch.from_numpy(picks), photos.take(dice.choice(soil, batch)).pin_memory() if len(soil) > 40 else None, wild.take(batch // 2, dice).pin_memory() if wild else None)
            while not stop.is_set():
                try:
                    ready.put(job, timeout=1)
                    break
                except queue.Full:
                    pass

    for i in range(6 if wild else 4):
        threading.Thread(target=feed, args=((*seed, i),), daemon=True).start()
    return ready, stop


def main():
    a = argparse.ArgumentParser()
    a.add_argument("store"); a.add_argument("photos", nargs="+"); a.add_argument("--steps", type=int, default=30000); a.add_argument("--batch", type=int, default=128)
    a.add_argument("--rate", type=float, default=6e-4); a.add_argument("--out", default="runs/two"); a.add_argument("--seed", type=int, default=1); a.add_argument("--minutes", type=float, default=1e9)
    a.add_argument("--beds", type=float, default=0.35, help="the share of what it learns from that is squares out of real beds")
    a.add_argument("--start", help="a finished run with the same answers to go on from, instead of the everyday pictures")
    a.add_argument("--teacher", help="a run of teacher.py to learn from, on top of the names")
    a.add_argument("--wild", help="a folder made by beds_photos.py: photos the teacher names")
    a = a.parse_args()
    began = time.time()
    torch.manual_seed(a.seed)
    torch.backends.cudnn.benchmark = True
    photos = Photos(a.photos, a.store)
    known = photos.may.any(1)
    sets = {k: np.nonzero(known & w)[0] for k, w in {"test": photos.part == 0, "check": photos.part == 1, "train": photos.part > 1}.items()}
    out = HERE / a.out
    out.mkdir(parents=True, exist_ok=True)

    train = sets["train"]
    pull = often(photos, train, a.beds)
    soil = train[photos.may[train][:, ANSWERS.index(NOTHING)]]
    may = torch.from_numpy(photos.may).cuda()

    model = Namer(len(ANSWERS)).cuda()  # not channels_last: on the card this was made on a step then takes seven times as long
    if a.start:
        assert torch.load(HERE / a.start / "best.pt", map_location="cpu")["kinds"] == ANSWERS
        # Not best.pt itself: in there the kinds it had better not answer are silenced.
        model.load_state_dict(torch.load(HERE / a.start / "state.pt", map_location="cuda")["slow"])
        model.heat.fill_(1)
    slow = Namer(len(ANSWERS), pretrained=False).cuda()
    slow.load_state_dict(model.state_dict())
    head = list(model.net.classifier.parameters())
    body = [p for n, p in model.named_parameters() if "classifier" not in n]
    opt = torch.optim.AdamW([{"params": body, "lr": a.rate}, {"params": head, "lr": a.rate * 4}], weight_decay=0.02)
    rates = [g["lr"] for g in opt.param_groups]
    gen, scaler = torch.Generator("cuda").manual_seed(a.seed), torch.amp.GradScaler()
    step, resume = 0, out / "state.pt"
    if resume.exists():
        s = torch.load(resume, map_location="cuda")
        step = s["step"]
        model.load_state_dict(s["model"]); slow.load_state_dict(s["slow"]); opt.load_state_dict(s["opt"]); scaler.load_state_dict(s["scaler"])
        gen.manual_seed(a.seed + step)
    print(f"{len(known)} photos, {len(KINDS)} kinds, {len(ANSWERS)} answers,", {k: len(v) for k, v in sets.items()}, f"from step {step}, {time.time() - began:.0f} s to start", flush=True)

    tutor = None
    if a.teacher:
        from teacher import Tutor
        taught = torch.load(HERE / a.teacher / "best.pt", map_location="cpu")
        assert taught["kinds"] == ANSWERS
        tutor = Tutor(len(ANSWERS))
        tutor.load_state_dict(taught["state"])
        tutor = tutor.cuda().half().eval().requires_grad_(False)
    ready, stop = feeding(photos, train, soil, pull, a.batch, (a.seed, step), Wild(a.wild) if a.wild else None)
    parts = lambda m: [v for v in m.state_dict().values() if v.dtype.is_floating_point]
    whole = lambda m: [v for v in m.state_dict().values() if not v.dtype.is_floating_point]
    note, noted = time.time(), step
    while step < a.steps and time.time() - began < a.minutes * 60:
        model.train()
        x, picks, ground, unnamed = ready.get()
        x, ground = x.cuda(non_blocking=True), None if ground is None else ground.cuda(non_blocking=True)
        for g, rate in zip(opt.param_groups, rates):
            g["lr"] = rate * min(1, (step + 1) / 500) * (0.5 + 0.5 * math.cos(math.pi * step / a.steps))
        x, fits = arrange(x, ground, gen), may[picks.cuda()]
        if tutor:
            if unnamed is not None:
                x = torch.cat([x, cut(unnamed.cuda(non_blocking=True), gen, 0.7)])
            # The teacher sees the clear picture and the small one what a phone makes of it. Where we know the name, half of
            # the answer is the teacher's and half is the teacher's choice among the plants it can be.
            with torch.no_grad():
                told = tutor(x.half()).float().softmax(1)
                named = told[:len(fits)] * fits + 1e-6 * fits
                told[:len(fits)] = 0.5 * told[:len(fits)] + 0.5 * named / named.sum(1, keepdim=True)
        with torch.autocast("cuda"):
            said = model(phone(x, gen))
        logs = said.float().log_softmax(1)
        # Any of the plants it may be is right. A little of the weight goes to all others, so it never gets too sure.
        loss = -(told * logs).sum(1).mean() if tutor else -(0.9 * logs.masked_fill(~fits, -1e4).logsumexp(1) + 0.1 * logs.mean(1)).mean()
        opt.zero_grad(set_to_none=True)
        scaler.scale(loss).backward()
        scaler.step(opt)
        scaler.update()
        step += 1
        with torch.no_grad():
            torch._foreach_lerp_(parts(slow), parts(model), 1 - min(0.999, step / (step + 9)))
            for s, m in zip(whole(slow), whole(model)):
                s.copy_(m)
        if step % 1000 == 0:
            print(f"{step}/{a.steps}  loss {loss.item():.3f}  {(time.time() - note) / (step - noted) * 1000:.0f} ms a step", flush=True)
            note, noted = time.time(), step
    stop.set()
    torch.save({"step": step, "model": model.state_dict(), "slow": slow.state_dict(), "opt": opt.state_dict(), "scaler": scaler.state_dict()}, out / "state.pt")

    # A plant it can't tell well enough, or has hardly seen, is one it had better not answer at all. Only the settings photos decide.
    logits, fits = answer(slow, photos, sets["check"]), may[torch.from_numpy(sets["check"]).cuda()]
    quiet = weak(photos, train, sets["check"], by_kind(logits.softmax(1)))
    hush = torch.tensor([KIND_OF[x] in quiet for x in ANSWERS], device="cuda")
    with torch.no_grad():
        slow.net.classifier[1].bias[hush] = -1e4
    logits = logits.masked_fill(hush, -1e4)

    # Make "80% sure" mean right 8 times in 10, using the settings photos only. On close-ups it may be surer than on beds,
    # and beds are what people show it, so squares out of beds decide this, every photo with one vote.
    of_bed = [(i, photos.rows[k][1]) for i, k in enumerate(sets["check"]) if len(photos.rows[k]) > 5]
    from_one = collections.Counter(name for _, name in of_bed)
    told = torch.zeros(len(logits), device="cuda")
    told[[i for i, _ in of_bed]] = torch.tensor([1 / from_one[name] for _, name in of_bed], device="cuda")
    told *= ~(fits & hush).any(1)
    cost = lambda h: -((logits / h).log_softmax(1).masked_fill(~fits, -1e4).logsumexp(1) * told).sum() / told.sum()
    heats = torch.linspace(0.3, 2.5, 111)
    slow.heat.fill_(heats[torch.stack([cost(h) for h in heats]).argmin()])
    said = by_kind((logits / slow.heat).softmax(1))
    s, beds = score(said, fits, quiet), in_beds(said, fits, [photos.rows[i] for i in sets["check"]])
    print(f"CHECK at {step}: {s['kinds']} kinds, first guess {s['first']:.4f}, in best three {s['three']:.4f}, in beds {beds}, heat {slow.heat.item():.2f}, {time.time() - began:.0f} s, left out {len(quiet)}: {' '.join(quiet)}", flush=True)
    torch.save({"kinds": ANSWERS, "state": slow.state_dict(), "quiet": quiet, "shown": SHOWN}, out / "best.pt")
    if step < a.steps:
        raise SystemExit(3)

    logits, exam = answer(slow, photos, sets["test"]), may[torch.from_numpy(sets["test"]).cuda()]
    p = by_kind(logits.softmax(1))
    report = score(p, exam, quiet)
    report["left_out"] = quiet
    report["beds"] = in_beds(p, exam, [photos.rows[i] for i in sets["test"]])
    fits = by_kind(exam.float()) > 0
    sure, guess = p.max(1)
    right = fits.gather(1, guess[:, None])[:, 0].float()
    report["sure"] = [{"at_least": t, "share": round((sure >= t).float().mean().item(), 3), "right": round(right[sure >= t].mean().item(), 3)} for t in (0.5, 0.7, 0.9)]
    one = (fits.sum(1) == 1).nonzero()[:, 0]
    wrong = torch.zeros(len(KINDS), len(KINDS)).index_put_((fits[one].float().argmax(1).cpu(), guess[one].cpu()), torch.ones(len(one)), accumulate=True).fill_diagonal_(0)
    both = wrong + wrong.T
    report["mixups"] = [[KINDS[i // len(KINDS)], KINDS[i % len(KINDS)], int(both.flatten()[i])] for i in torch.triu(both).flatten().topk(10).indices.tolist()]
    report["trained_on"] = len(train)
    report["people"] = {k: len({photos.rows[i][2] for i in v}) for k, v in sets.items()}
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print("TEST  first guess", report["first"], " best three", report["three"], " in beds", report["beds"], report["sure"], "\nmix-ups", report["mixups"], flush=True)


if __name__ == "__main__":
    main()
