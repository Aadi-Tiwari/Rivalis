"""The garden simulation from src/sim, rewritten so thousands of gardens grow at once and gradients flow through them.

parity.ts exports seasons from the app, and `python check.py` proves both versions agree.
Shapes: B gardens, P plants, W weeks. A padded slot is a plant that was never alive.
"""
import math

import torch

STORED, PORE_ROOM, AIR_NEEDED = 0.155, 0.21, 0.1
DRAINS, DRAINS_SOAKED = 0.5, 0.1
FOLLOWS, DOWNHILL, SLIDE, TEMPERATURE_MARGIN = 0.3, 0.45, 0.6, 8
GALE_DAMAGE, HAIL_DAMAGE, FOLIAGE_DENSITY = 0.3, 0.5, 2.4
SPEC = ["sunMin", "sunMax", "coldest", "hottest", "kcMid", "rootDepth", "dryLimit", "canopyDays", "maxHeight", "maxRadius"]
SKY = ["dayOfYear", "tMax", "tMean", "et0", "rain", "clear", "soaked", "wind", "hail"]


def named(tensor, names):
    return {n: tensor[..., i] for i, n in enumerate(names)}


def capacity(s):
    return STORED * s["rootDepth"] * 1000 * math.pi * s["maxRadius"] ** 2


def height(s, size):
    return s["maxHeight"] * size.clamp(min=0.08)


def radius(s, size):
    return s["maxRadius"] * size.clamp(min=0.15)


def sun_path(latitude, day):
    """Sun height and direction for the middle of all 24 hours. latitude, day: (B,)."""
    hours = torch.arange(24, device=day.device, dtype=day.dtype) + 0.5
    lat = (latitude * math.pi / 180)[:, None]
    decl = (23.45 * math.pi / 180 * torch.sin(2 * math.pi * (284 + day) / 365))[:, None]
    turn = (hours - 12)[None] * 15 * math.pi / 180
    up = torch.sin(lat) * torch.sin(decl) + torch.cos(lat) * torch.cos(decl) * torch.cos(turn)
    east = -torch.cos(decl) * torch.sin(turn)
    south = torch.sin(lat) * torch.cos(decl) * torch.cos(turn) - torch.cos(lat) * torch.sin(decl)
    ground = torch.hypot(east, south).clamp(min=1e-9)
    return torch.asin(up.clamp(-1, 1)), east / ground, south / ground


@torch.no_grad()
def sunlight(state, s, x, z, latitude, day, clear):
    """Direct sun hours for every plant, and the length of the day. Shade passes no gradient."""
    altitude, sx, sz = sun_path(latitude, day)
    shining = altitude > 0
    dx, dz = x[:, None, :] - x[:, :, None], z[:, None, :] - z[:, :, None]  # target i, blocker j
    r, h = radius(s, state["size"]), height(s, state["size"])
    along = dx[..., None] * sx[:, None, None] + dz[..., None] * sz[:, None, None]
    across = (dx[..., None] * sz[:, None, None] - dz[..., None] * sx[:, None, None]).abs()
    rj = r[:, None, :, None]
    half = (rj ** 2 - across ** 2).clamp(min=0).sqrt()
    over = (h[:, None, :] - h[:, :, None])[..., None] / torch.tan(altitude.clamp(min=1e-6))[:, None, None]
    enter = (along - half).clamp(min=0)
    leave = torch.minimum(along + half, over)
    depth = (leave - enter).clamp(min=0) / torch.cos(altitude)[:, None, None]
    other = ~torch.eye(x.shape[1], dtype=torch.bool, device=x.device)[None, :, :, None]
    blocks = (across < rj) & other & state["alive"][:, None, :, None]
    left = torch.exp(-(FOLIAGE_DENSITY * depth * blocks).sum(2))
    hours = (left * shining[:, None]).sum(2) * clear[:, None]
    return hours * state["alive"], shining.sum(1).to(hours.dtype)


def seedlings(s, planted, start_size=0.08):
    size = torch.full_like(s["kcMid"], start_size) if isinstance(start_size, float) else start_size
    return {"size": size, "health": torch.full_like(size, 0.8), "soil": capacity(s) * 0.8, "alive": planted.clone(),
            "sun": torch.zeros_like(size), "stress": torch.zeros_like(size), "air": torch.ones_like(size)}


def thirst(state, s, et0, light_share):
    """Litres a day with no shortage."""
    kc = 0.5 + (s["kcMid"] - 0.5) * state["size"]
    return et0 * kc * math.pi * radius(s, state["size"]) ** 2 * (0.35 + 0.65 * light_share)


def grow(state, s, litres, sun, day_length, w):
    """One week. litres: (B, P). w: this week's weather, each (B,)."""
    share_of_light = sun / day_length[:, None].clamp(min=1)
    cap = capacity(s)
    full = cap * (1 + PORE_ROOM / STORED)
    demand = thirst(state, s, w["et0"][:, None], share_of_light)
    rain = w["rain"][:, None] * math.pi * s["maxRadius"] ** 2
    drains = torch.where(w["soaked"] > 0, DRAINS_SOAKED, DRAINS)[:, None]
    soil, supply, air = state["soil"], 0.0, 0.0
    for _ in range(7):
        soil = torch.minimum(soil + (litres + rain) / 7, full)
        breath = ((PORE_ROOM - (soil / cap - 1).clamp(min=0) * STORED) / AIR_NEEDED).clamp(0, 1)
        share = (soil / (cap * (1 - s["dryLimit"]))).clamp(0, 1) * breath
        soil = soil - torch.minimum(soil, demand * share)
        soil = soil - (soil - cap).clamp(min=0) * drains
        supply = supply + share / 7
        air = air + breath / 7
    sun_ok = torch.where(sun < s["sunMin"], sun / s["sunMin"], 1 - ((sun - s["sunMax"]) / 8).clamp(0, 1)).clamp(0, 1)
    hot = ((w["tMean"][:, None] - s["hottest"]) / TEMPERATURE_MARGIN).clamp(0, 1) * (0.3 + 0.7 * share_of_light)
    cold = ((s["coldest"] - w["tMean"][:, None]) / TEMPERATURE_MARGIN).clamp(0, 1)
    score = torch.minimum(torch.minimum(sun_ok, supply), torch.minimum(1 - hot, 1 - cold))
    battered = (w["wind"][:, None] * GALE_DAMAGE * (height(s, state["size"]) / 1.7).clamp(max=1) + w["hail"][:, None] * HAIL_DAMAGE)
    health = (state["health"] + torch.minimum((score - DOWNHILL) * SLIDE, (score - state["health"]) * FOLLOWS) - battered).clamp(0, 1)
    size = (state["size"] * (1 - w["hail"][:, None] * 0.3) + score * health * 7 / s["canopyDays"]).clamp(0, 1)
    live = state["alive"]
    keep = lambda new, old: torch.where(live, new, old)
    return {"size": keep(size, state["size"]), "health": keep(health, state["health"]), "soil": keep(soil, state["soil"]),
            "sun": keep(sun, state["sun"]), "stress": keep(1 - supply, state["stress"]), "air": keep(air, state["air"]),
            "alive": live & (health > 0.02)}


POINTS, BLOWN_AWAY = 97, 0.35
_i = torch.arange(POINTS, dtype=torch.float64)
DROPS = torch.stack([((_i + 0.5) / POINTS).sqrt() * torch.cos(_i * math.pi * (3 - math.sqrt(5))),
                     ((_i + 0.5) / POINTS).sqrt() * torch.sin(_i * math.pi * (3 - math.sqrt(5)))])


@torch.no_grad()
def coverage(heads, s, x, z, alive, wind):
    """Share of each litre let out of a sprinkler that reaches each plant, (B, S, P). heads: x, z, reach and lands, each (B, S)."""
    drops = DROPS.to(x)
    dx = heads["x"][..., None] + heads["reach"][..., None] * drops[0] - 0.0
    dz = heads["z"][..., None] + heads["reach"][..., None] * drops[1]
    far = (dx[..., None] - x[:, None, None]) ** 2 + (dz[..., None] - z[:, None, None]) ** 2
    near = ((far <= s["maxRadius"][:, None, None] ** 2) & alive[:, None, None]).to(x.dtype)
    arrives = heads["lands"] * torch.where(heads["lands"] < 1, 1 - BLOWN_AWAY * wind[:, None], 1.0)
    return (near / near.sum(-1, keepdim=True).clamp(min=1)).sum(2) * (arrives / POINTS)[..., None]


def with_troubles(sky, kind, start, weeks, strength, weekly):
    """trouble.ts. One trouble per garden and call; kinds are numbered as in KINDS. Returns new sky and litres per week."""
    week = torch.arange(sky["et0"].shape[1], device=weekly.device)[None]
    on = (week >= start[:, None]) & (week < (start + weeks)[:, None])
    is_kind = lambda k: on & (kind == KINDS.index(k))[:, None]
    much = lambda k: strength[:, None] * MOST[k]
    sky = dict(sky)
    water = torch.where(is_kind("drought"), weekly * (1 - much("drought") / 100), weekly)
    f = is_kind("flood")
    sky["rain"], sky["soaked"] = torch.where(f, sky["rain"] + much("flood"), sky["rain"]), torch.where(f, 1.0, sky["soaked"])
    f = is_kind("smoke")
    sky["clear"] = torch.where(f, sky["clear"] * (1 - much("smoke") / 100), sky["clear"])
    sky["et0"] = torch.where(f, sky["et0"] * (1 - 0.75 * much("smoke") / 100), sky["et0"])
    f = is_kind("wind")
    sky["wind"], sky["et0"] = torch.where(f, much("wind") / 100, sky["wind"]), torch.where(f, sky["et0"] * (1 + 0.4 * much("wind") / 100), sky["et0"])
    sky["hail"] = torch.where(is_kind("hail"), much("hail") / 100, sky["hail"])
    change = is_kind("heat") * much("heat") - is_kind("cold") * much("cold")
    sky["et0"] = sky["et0"] * ((sky["tMean"] + change + 17.8) / (sky["tMean"] + 17.8)).clamp(min=0.1)
    return {**sky, "tMean": sky["tMean"] + change, "tMax": sky["tMax"] + change}, water


KINDS = ["none", "drought", "flood", "heat", "cold", "smoke", "wind", "hail"]
MOST = {"drought": 80, "flood": 300, "heat": 10, "cold": 14, "smoke": 80, "wind": 100, "hail": 100}
WET_WEEK = 25
