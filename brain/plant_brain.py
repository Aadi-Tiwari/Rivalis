"""The network inside every plant.

Each plant sees only itself, this week's sky, a typical forecast and how much water the garden has. Then the plants
swap messages twice (attention), and each one answers two questions: how many litres do I want, and how much is a
litre worth to me? A single price per litre settles it, so a plant never gets more than it asked for.
"""
import math

import torch
from torch import nn

import garden as g

AHEAD = (1, 2, 4)
WIDTH, HEADS, ROUNDS = 48, 4, 2


def look(state, s, sun, day, week, weeks, now, typical, left, weekly):
    """Everything one plant knows, as numbers near 1. Mirrored by src/sim/brain.ts; keep the order the same."""
    size, health, soil = state["size"], state["health"], state["soil"]
    cap = g.capacity(s)
    need = g.thirst(state, s, now["et0"][:, None], sun / day[:, None].clamp(min=1)) * 7 * state["alive"]
    room = (cap - soil).clamp(min=0) * state["alive"]
    everyone = lambda v: v[:, None].expand_as(size)
    all_need = need.sum(1).clamp(min=0.1)
    all_room = room.sum(1)
    marks = [
        s["sunMin"] / 12, (s["sunMax"] - 4) / 20, s["coldest"] / 40, s["hottest"] / 40, s["kcMid"], s["rootDepth"], s["dryLimit"],
        s["canopyDays"] / 84, s["maxHeight"] / 2, s["maxRadius"] * 2,
        size, health, soil / cap, (soil / (cap * (1 - s["dryLimit"]))).clamp(max=1.5), state["air"],
        sun / 15, (sun / s["sunMin"]).clamp(max=2),
        everyone(now["et0"]) / 8, everyone(now["rain"]).clamp(max=100) / 50, everyone(now["soaked"]), everyone(now["wind"]), everyone(now["hail"]), everyone(now["clear"]),
        (now["tMean"][:, None] - s["hottest"]).clamp(-16, 16) / 8, (s["coldest"] - now["tMean"][:, None]).clamp(-16, 16) / 8,
        torch.log1p(need), torch.log1p(room), torch.log1p(cap), need / all_need[:, None],
        everyone((left / all_need).clamp(max=4)), everyone((weekly / all_need).clamp(max=4)), everyone((left / (all_need + all_room)).clamp(max=4)),
        everyone(torch.full_like(left, (weeks - week) / 18)), everyone(state["alive"].sum(1).to(size.dtype) / 24),
    ]
    for k in AHEAD:
        i = min(week + k, weeks - 1)
        marks += [everyone(typical["et0"][:, i]) / 8, everyone(typical["rain"][:, i]).clamp(max=100) / 50,
                  (typical["tMean"][:, i][:, None] - s["hottest"]).clamp(-16, 16) / 8,
                  (s["coldest"] - typical["tMean"][:, i][:, None]).clamp(-16, 16) / 8]
    return torch.stack(marks, -1), need, room


class Talk(nn.Module):
    """One round of messages: listen to every living plant, then think."""

    def __init__(self):
        super().__init__()
        self.calm, self.calm2 = nn.LayerNorm(WIDTH), nn.LayerNorm(WIDTH)
        self.ask, self.offer, self.say = (nn.Linear(WIDTH, WIDTH, bias=False) for _ in range(3))
        self.mix = nn.Linear(WIDTH, WIDTH)
        self.think, self.answer = nn.Linear(WIDTH, WIDTH * 2), nn.Linear(WIDTH * 2, WIDTH)

    def forward(self, h, alive):
        b, p, _ = h.shape
        split = lambda t: t.view(b, p, HEADS, -1).transpose(1, 2)
        c = self.calm(h)
        score = split(self.ask(c)) @ split(self.offer(c)).transpose(-1, -2) / math.sqrt(WIDTH // HEADS)
        score = score.masked_fill(~alive[:, None, None, :], -1e9)
        heard = (score.softmax(-1) @ split(self.say(c))).transpose(1, 2).reshape(b, p, -1)
        h = h + self.mix(heard)
        return h + self.answer(torch.relu(self.think(self.calm2(h))))


class PlantBrain(nn.Module):
    def __init__(self, marks=46):
        super().__init__()
        self.see = nn.Linear(marks, WIDTH)
        self.talk = nn.ModuleList(Talk() for _ in range(ROUNDS))
        self.calm, self.bid = nn.LayerNorm(WIDTH), nn.Linear(WIDTH, 2)
        nn.init.zeros_(self.bid.weight)
        with torch.no_grad():
            self.bid.bias.copy_(torch.tensor([0.0, 0.0]))

    def forward(self, marks, need, room, alive):
        h = torch.relu(self.see(marks))
        for t in self.talk:
            h = t(h, alive)
        want, worth = self.bid(self.calm(h)).unbind(-1)
        # At most twice a refill plus this week's drink, because soil can hold extra for a while. Worth is per litre.
        return torch.sigmoid(want) * 2 * (need + room) * alive, torch.exp(worth.clamp(-4, 4)) * alive


def settle(want, worth, left):
    """One price clears the market: litres = min(want, worth / price). Nobody goes above what they asked for."""
    enough = want.sum(1) <= left
    level = want / worth.clamp(min=1e-9)  # the share of money at which this plant is full
    level = torch.where(worth > 0, level, torch.zeros_like(level))
    order = level.argsort(1)
    w, v, l = want.gather(1, order), worth.gather(1, order), level.gather(1, order)
    spent = torch.cat([torch.zeros_like(w[:, :1]), w.cumsum(1)[:, :-1]], 1)
    hungry = v.flip(1).cumsum(1).flip(1).clamp(min=1e-9)
    tide = (left[:, None] - spent) / hungry
    at = (tide <= l).float().argmax(1, keepdim=True)
    share = tide.gather(1, at)
    return torch.where(enough[:, None], want, torch.minimum(want, worth * share))


ROUNDS_OF_TAPS, STEPS = 2, 8


def open_taps(want, worth, covers, total):
    """Run times for sprinklers that bring every plant as close as they can to what it would get from its own tap.

    Each step turns a sprinkler up when the plants under it are short and down when they have too much. If that takes more
    water than there is, everyone settles for less at a higher price and the sprinklers are set again.
    """
    reach = covers.sum(2)
    wets = (reach > 1e-6).to(want.dtype)
    good = reach.sum(1) / wets.sum(1).clamp(min=1)  # litres that arrive for each litre let out
    budget = total * good
    runs = (total / wets.sum(1).clamp(min=1))[:, None] * wets
    for turn in range(ROUNDS_OF_TAPS):
        goal = settle(want, worth, budget)
        for _ in range(STEPS):
            got = (runs[:, :, None] * covers).sum(1)
            runs = runs * (covers * (goal / got.clamp(min=1e-6))[:, None]).sum(2) / reach.clamp(min=1e-6)
        if turn < ROUNDS_OF_TAPS - 1:
            budget = budget * (total / runs.sum(1).clamp(min=1e-6)).clamp(0.25, 4)
    runs = runs * (total / runs.sum(1).clamp(min=1e-6)).clamp(max=1)[:, None]
    return runs, (runs[:, :, None] * covers).sum(1)
