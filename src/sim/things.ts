import type { GardenConfig, Position, Shelter, Thing, ThingKind } from './types.ts'

interface ThingInfo {
  name: string
  what: string
  /** Metres around it that it helps. Decorations help nobody. */
  reach?: number
  help?: Partial<Shelter>
}

// Mulch follows FAO-56, chapter 10: soil evaporation drops about 5% for every 10% of ground covered.
// The RHS says gravel alone doesn’t fix wet soil, a drain that carries water away does: rhs.org.uk/soil-composts-mulches/waterlogging-flooding
// Shade cloth is the common 40% garden grade. The other strengths are our estimates.
export const THINGS: Record<ThingKind, ThingInfo> = {
  mulch: { name: 'Straw mulch', what: 'Bare soil under it dries half as fast.', reach: 0.45, help: { evaporation: 0.5 } },
  drain: { name: 'Drain pipe', what: 'Carries water away from the roots, even when the ground is full.', reach: 0.9, help: { drains: 0.85 } },
  shade: { name: 'Shade cloth', what: 'Blocks 40% of the sun. Saves shade lovers and lettuce in a heat wave.', reach: 0.55, help: { light: 0.6 } },
  cover: { name: 'Frost cover', what: 'Keeps plants 2°C warmer in the cold and stops most hail.', reach: 0.55, help: { warm: 2, hail: 0.2, light: 0.85 } },
  windbreak: { name: 'Windbreak', what: 'Halves the wind for everyone close by.', reach: 1, help: { wind: 0.5 } },
  barrel: { name: 'Rain barrel', what: 'Saves 200 L of rain off a roof and tops you up in a drought.' },
  gnome: { name: 'Gnome', what: 'Does nothing. Judges everyone.' },
  lamp: { name: 'Lantern', what: 'Lights up when the garden sleeps.' },
  stones: { name: 'Stepping stones', what: 'So nobody treads on the grass.' },
  bath: { name: 'Bird bath', what: 'Watch who turns up.' },
}

export const NO_SHELTER: Shelter = { evaporation: 1, light: 1, warm: 0, wind: 1, hail: 1, drains: 0 }

/** What the things around a plant do for it. Two of the same kind do not add up. */
export function shelterAt(spot: Position, things: Thing[] = []): Shelter | undefined {
  const near = things.filter((t) => Math.hypot(t.x - spot.x, t.z - spot.z) <= (THINGS[t.kind].reach ?? -1))
  if (!near.length) return undefined
  const all = { ...NO_SHELTER }
  for (const { help } of new Set(near.map((t) => THINGS[t.kind]))) {
    all.evaporation *= help?.evaporation ?? 1
    all.light *= help?.light ?? 1
    all.wind *= help?.wind ?? 1
    all.hail *= help?.hail ?? 1
    all.drains = Math.max(all.drains, help?.drains ?? 0)
    all.warm += help?.warm ?? 0
  }
  return all
}

/** How wide the solid ones are, from the middle, in metres. Nobody can grow there. */
const SOLID: Partial<Record<ThingKind, number>> = { barrel: 0.3, bath: 0.23, gnome: 0.11, lamp: 0.11 }
/** Half as long as a windbreak is, and the room a stem needs beside it. */
const [HURDLE, STEM] = [0.62, 0.13]

/** The nearest spot where a thing doesn't stand in the middle of a plant. The same spot when nothing is in the way. */
export function clearOf(kind: ThingKind, spot: Position, plants: Position[]): Position {
  const room = SOLID[kind]
  if (kind !== 'windbreak' && !room) return spot
  const free = (s: Position) => plants.every((p) => (room ? Math.hypot(p.x - s.x, p.z - s.z) >= room + STEM * 0.6 : Math.abs(p.x - s.x) > HURDLE || Math.abs(p.z - s.z) >= STEM))
  if (free(spot)) return spot
  // A windbreak only steps forward or back. The others go round.
  const ways = room ? 16 : 2
  for (let r = 0.04; r < 1; r += 0.04) for (let i = 0; i < ways; i++) {
    const a = Math.PI / 2 + (i / ways) * Math.PI * 2
    const s = { x: Math.round((spot.x + Math.cos(a) * r) * 100) / 100, z: Math.round((spot.z + Math.sin(a) * r) * 100) / 100 }
    if (free(s)) return s
  }
  return spot
}

const BARREL_HOLDS = 200
/** Square metres of roof that drain into one barrel, and the share that makes it in. Our estimates. */
const ROOF = 10
const CAUGHT = 0.9

export const barrelRoom = (config: GardenConfig) => BARREL_HOLDS * (config.things ?? []).filter((t) => t.kind === 'barrel').length
export const barrelCatch = (rain: number, room: number) => (rain * ROOF * CAUGHT * room) / BARREL_HOLDS
