"""A big plant network that teaches the small one: Pl@ntNet's ViT-B/14 for PlantCLEF 2024 (CC BY 4.0,
https://zenodo.org/records/10848263). It knows 7,806 species from 1.4 million photos. It is far too big for a phone, so
it only helps while training.

python teacher.py STORE PLANTNET PHOTOS... [--steps 4500] [--out runs/teacher]

PLANTNET is model_best.pth.tar out of that download. This keeps what it knows about leaves, swaps its 7,806 species for
our plants, and shows it our photos the way train.py does. Then train.py --teacher runs/teacher learns from it.
"""
import argparse
import concurrent.futures as cf
import copy
import math
import time

import numpy as np
import torch
import torch.nn.functional as F

WIDTH, DEPTH, HEADS, PATCH, LEARNT = 768, 12, 12, 14, 518
MEAN, SPREAD = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)


class Block(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.norm1, self.norm2 = torch.nn.LayerNorm(WIDTH, 1e-6), torch.nn.LayerNorm(WIDTH, 1e-6)
        self.qkv, self.proj = torch.nn.Linear(WIDTH, 3 * WIDTH), torch.nn.Linear(WIDTH, WIDTH)
        self.fc1, self.fc2 = torch.nn.Linear(WIDTH, 4 * WIDTH), torch.nn.Linear(4 * WIDTH, WIDTH)
        self.ls1, self.ls2 = torch.nn.Parameter(torch.ones(WIDTH)), torch.nn.Parameter(torch.ones(WIDTH))

    def forward(self, x):
        n, t, _ = x.shape
        q, k, v = self.qkv(self.norm1(x)).view(n, t, 3, HEADS, WIDTH // HEADS).permute(2, 0, 3, 1, 4)
        x = x + self.ls1 * self.proj(F.scaled_dot_product_attention(q, k, v).transpose(1, 2).reshape(n, t, WIDTH))
        return x + self.ls2 * self.fc2(F.gelu(self.fc1(self.norm2(x))))


class Teacher(torch.nn.Module):
    """Pictures from 0 to 1, any size that is a multiple of 14. `see` gives what it saw, `head` the species."""

    def __init__(self, species):
        super().__init__()
        self.patch = torch.nn.Conv2d(3, WIDTH, PATCH, PATCH)
        self.cls, self.reg = torch.nn.Parameter(torch.zeros(1, 1, WIDTH)), torch.nn.Parameter(torch.zeros(1, 4, WIDTH))
        self.place = torch.nn.Parameter(torch.zeros(1, (LEARNT // PATCH) ** 2, WIDTH))
        self.blocks = torch.nn.ModuleList(Block() for _ in range(DEPTH))
        self.norm, self.head = torch.nn.LayerNorm(WIDTH, 1e-6), torch.nn.Linear(WIDTH, species)
        self.register_buffer("mean", torch.tensor(MEAN).view(1, 3, 1, 1), persistent=False)
        self.register_buffer("spread", torch.tensor(SPREAD).view(1, 3, 1, 1), persistent=False)

    def see(self, x):
        x = self.patch((x - self.mean) / self.spread)
        side = LEARNT // PATCH
        place = self.place
        if x.shape[-2:] != (side, side):
            place = F.interpolate(place.view(1, side, side, WIDTH).permute(0, 3, 1, 2), size=x.shape[-2:], mode="bicubic", antialias=True).flatten(2).transpose(1, 2)
        x = torch.cat([self.cls.expand(x.shape[0], -1, -1), self.reg.expand(x.shape[0], -1, -1), x.flatten(2).transpose(1, 2) + place], 1)
        for b in self.blocks:
            x = b(x)
        x = self.norm(x)
        # What the whole picture is, and the average of its patches: the second helps with beds.
        return x[:, 0], x[:, 5:].mean(1)


def load(path):
    # weights_only: a file from the internet must not be able to run anything.
    with torch.serialization.safe_globals([argparse.Namespace]):
        raw = torch.load(path, map_location="cpu", weights_only=True)
    raw = raw.get("state_dict_ema") or raw.get("state_dict") or raw.get("model") or raw
    new = {}
    for k, v in raw.items():
        k = k.removeprefix("module.").replace("patch_embed.proj", "patch").replace("cls_token", "cls").replace("reg_token", "reg").replace("pos_embed", "place")
        k = k.replace("attn.", "").replace("mlp.", "").replace("ls1.gamma", "ls1").replace("ls2.gamma", "ls2")
        new[k] = v
    model = Teacher(len(new["head.bias"]))
    print(model.load_state_dict(new, strict=False))
    return model.eval().requires_grad_(False)


class Tutor(torch.nn.Module):
    """The teacher with our answers instead of its own."""

    def __init__(self, answers, body=None):
        super().__init__()
        self.body = body or Teacher(1)
        self.body.head = torch.nn.Identity()
        self.name = torch.nn.Sequential(torch.nn.LayerNorm(2 * WIDTH, 1e-6), torch.nn.Dropout(0.2), torch.nn.Linear(2 * WIDTH, answers))

    def forward(self, x):
        return self.name(torch.cat(self.body.see(x), 1))


def main():
    from train import ANSWERS, HERE, NOTHING, Photos, by_kind, disturb, feeding, in_beds, often, score

    a = argparse.ArgumentParser()
    a.add_argument("store"); a.add_argument("plantnet"); a.add_argument("photos", nargs="+"); a.add_argument("--steps", type=int, default=4500); a.add_argument("--batch", type=int, default=64)
    a.add_argument("--rate", type=float, default=3e-5); a.add_argument("--beds", type=float, default=0.35); a.add_argument("--out", default="runs/teacher")
    a = a.parse_args()
    began = time.time()
    torch.manual_seed(1)
    photos = Photos(a.photos, a.store)
    known = photos.may.any(1)
    train = np.nonzero(known & (photos.part > 1))[0]
    soil = train[photos.may[train][:, ANSWERS.index(NOTHING)]]
    may = torch.from_numpy(photos.may).cuda()
    net = Tutor(len(ANSWERS), load(a.plantnet)).requires_grad_(True).cuda()
    # The first layers know what a leaf edge is and hardly move. The new answers start from nothing and move most.
    groups = [{"params": net.name.parameters(), "lr": a.rate * 20}, {"params": net.body.norm.parameters(), "lr": a.rate}]
    groups += [{"params": b.parameters(), "lr": a.rate * 0.75 ** (DEPTH - 1 - i)} for i, b in enumerate(net.body.blocks)]
    for part in (net.body.patch.parameters(), [net.body.cls], [net.body.reg], [net.body.place]):
        for w in part:
            w.requires_grad_(False)
    opt = torch.optim.AdamW(groups, weight_decay=0.03)
    rates = [g["lr"] for g in opt.param_groups]
    slow = copy.deepcopy(net).requires_grad_(False).eval()
    gen = torch.Generator("cuda").manual_seed(1)
    ready, stop = feeding(photos, train, soil, often(photos, train, a.beds), a.batch, (1, 0))
    print(f"{len(train)} photos to learn from, {time.time() - began:.0f} s to start", flush=True)

    def exam(use):
        picks = np.nonzero(known & (photos.part == use))[0]
        out = []
        with torch.no_grad(), torch.autocast("cuda"), cf.ThreadPoolExecutor(4) as pool:
            for x in pool.map(photos.take, [picks[i:i + 256] for i in range(0, len(picks), 256)]):
                out.append(slow(F.interpolate(x.cuda().float() / 255, size=252, mode="bilinear", antialias=True, align_corners=False)).float())
        p, fits = by_kind(torch.cat(out).softmax(1)), may[torch.from_numpy(picks).cuda()]
        s = score(p, fits)
        return f"first guess {s['first']}, best three {s['three']}, in beds {in_beds(p, fits, [photos.rows[i] for i in picks])}"

    note = time.time()
    for step in range(a.steps):
        x, picks, ground, _ = ready.get()
        x, ground = x.cuda(non_blocking=True), None if ground is None else ground.cuda(non_blocking=True)
        for g, rate in zip(opt.param_groups, rates):
            g["lr"] = rate * min(1, (step + 1) / 400) * (0.5 + 0.5 * math.cos(math.pi * step / a.steps))
        net.train()
        with torch.autocast("cuda", torch.bfloat16):
            logs = net(disturb(x, ground, gen)).float().log_softmax(1)
        loss = -(0.9 * logs.masked_fill(~may[picks.cuda()], -1e4).logsumexp(1) + 0.1 * logs.mean(1)).mean()
        opt.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        torch._foreach_lerp_(list(slow.parameters()), list(net.parameters()), 1 - min(0.999, (step + 1) / (step + 10)))
        if (step + 1) % 250 == 0:
            print(f"{step + 1}/{a.steps}  loss {loss.item():.3f}  {(time.time() - note) / 250 * 1000:.0f} ms a step", flush=True)
            note = time.time()
        if (step + 1) % 2000 == 0 or step + 1 == a.steps:
            print(f"CHECK at {step + 1}: {exam(1)}", flush=True)
            (HERE / a.out).mkdir(parents=True, exist_ok=True)
            torch.save({"kinds": ANSWERS, "state": slow.state_dict(), "steps": step + 1}, HERE / a.out / "best.pt")
            note = time.time()
    stop.set()
    print("TEST", exam(0), f"{time.time() - began:.0f} s")


if __name__ == "__main__":
    main()
