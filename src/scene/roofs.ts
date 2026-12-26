// Tunnels, shade sails and windbreaks as they really stand: sized to the plants they look after, and in nobody's way.
import { inBed, type Bed } from '../sim/beds.ts'
import { SPECIES } from '../sim/species.ts'
import { heightOf } from '../sim/sun.ts'
import { THINGS } from '../sim/things.ts'
import type { PlantState, Position, Thing } from '../sim/types.ts'
import { buildFrom } from './build.ts'
import { groundAt } from './ground.ts'

interface Box { x0: number; x1: number; z0: number; z1: number }
/** `y` is the ground it stands on and `high` how far it rises above that. */
export interface Roof extends Box { ids: string[]; y: number; high: number }
/** `round` shapes the arch: lower is boxier, with walls that go straight up first. */
export interface Tunnel extends Roof { round: number }
export interface Wall { x0: number; x1: number; z: number; high: number }
export interface Shelters { tunnels: Tunnel[]; sails: Roof[]; walls: Wall[] }

type Standing = Pick<PlantState, 'id' | 'species' | 'x' | 'z' | 'tall' | 'wide'>

/** Half the length and half the depth of one cover and of one sail. */
const [LONG, DEEP, SAIL] = [0.53, 0.43, 0.53]
/** What stays free along the inside of a bed: first the foot of a tunnel, and outside that the posts of a sail. */
const [FOOT, POST] = [0.08, 0.035]
const HEAD = 0.15
/** How far the middle of a sail hangs below its corners. */
export const SAG = 0.115

/** The top of a full-grown plant as it is drawn, taller or shorter than its kind by its own build. */
export const topOf = (p: Standing) => heightOf({ ...p, size: 1 } as PlantState) * 1.08 * buildFrom(p).tall
const leavesOf = (p: Standing) => { const b = buildFrom(p); return SPECIES[p.species].maxRadius * Math.max(b.wide, b.deep) }
export const under = (b: Box, p: Position) => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1
const overlap = (a: Box, b: Box, gap: number) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.z0 < b.z1 + gap && b.z0 < a.z1 + gap
const around = (boxes: Box[]): Box => ({
  x0: Math.min(...boxes.map((b) => b.x0)), x1: Math.max(...boxes.map((b) => b.x1)), z0: Math.min(...boxes.map((b) => b.z0)), z1: Math.max(...boxes.map((b) => b.z1)),
})
function inside(box: Box, bed: Bed | undefined, edge: number): Box {
  if (!bed) return box
  const [w, d] = [bed.width / 2 - edge, bed.depth / 2 - edge]
  return { x0: Math.max(box.x0, bed.x - w), x1: Math.min(box.x1, bed.x + w), z0: Math.max(box.z0, bed.z - d), z1: Math.min(box.z1, bed.z + d) }
}

/** How high the arch is over this spot, from the ground it stands on. 0 outside it. */
export function archAt(t: Tunnel, { x, z }: Position): number {
  const s = 1 - ((z - (t.z0 + t.z1) / 2) / ((t.z1 - t.z0) / 2)) ** 2
  return x < t.x0 || x > t.x1 || s <= 0 ? 0 : t.high * s ** (t.round / 2)
}

/** Puts things of one kind that touch each other together, so three covers in a row are one tunnel. */
function joined(kind: Thing['kind'], half: [number, number], things: Thing[], beds: Bed[], edge: number, gap: number, grow: (box: Box, t: Thing) => Box) {
  let groups = things.filter((t) => t.kind === kind).map((t) => {
    const bed = inBed(t, beds)
    const box = grow({ x0: t.x - half[0], x1: t.x + half[0], z0: t.z - half[1], z1: t.z + half[1] }, t)
    return { ids: [t.id], bed, y: groundAt(t, beds), ...inside(box, bed, edge) }
  })
  for (let again = true; again;) {
    again = false
    for (const a of groups) {
      const b = groups.find((g) => g !== a && g.bed === a.bed && overlap(a, g, gap))
      if (!b) continue
      groups = [...groups.filter((g) => g !== a && g !== b), { ...a, ...around([a, b]), ids: [...a.ids, ...b.ids] }]
      again = true
      break
    }
  }
  return groups
}

export function sheltersOf(things: Thing[], plants: Standing[], beds: Bed[]): Shelters {
  const { reach } = THINGS.cover
  const tunnels = joined('cover', [LONG, DEEP], things, beds, FOOT, 0.12, (box, t) => {
    const mine = plants.filter((p) => inBed(p, beds) === inBed(t, beds) && Math.hypot(p.x - t.x, p.z - t.z) <= reach!)
    return around([box, ...mine.map((p) => { const r = leavesOf(p) * 0.9; return { x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r } })])
  }).map(({ bed: _, ...box }): Tunnel => {
    const guests = plants.filter((p) => under(box, p))
    const [middle, half] = [(box.z0 + box.z1) / 2, (box.z1 - box.z0) / 2]
    const round = guests.some((p) => topOf(p) > 0.8) ? 0.5 : 0.85
    // A head near the side needs a higher arch than one under the ridge.
    const needs = guests.map((p) => (topOf(p) + 0.08) / (1 - Math.min(0.88, (Math.abs(p.z - middle) + HEAD) / half) ** 2) ** (round / 2))
    return { ...box, round, high: Math.max(0.72, ...needs) }
  })

  const sails = joined('shade', [SAIL, SAIL], things, beds, POST, 0.12, (box) => box).map(({ bed: _, ...sail }): Roof => {
    const box = { ...sail }
    const over = tunnels.filter((t) => t.y === box.y && overlap(t, box, 0))
    // Its posts stand beside a tunnel, not in it.
    for (const t of over) { box.z0 = Math.min(box.z0, t.z0 - FOOT + POST); box.z1 = Math.max(box.z1, t.z1 + FOOT - POST) }
    const blocked = (x: number) => plants.some((p) => Math.abs(p.x - x) < HEAD && (Math.abs(p.z - box.z0) < HEAD || Math.abs(p.z - box.z1) < HEAD))
    for (let i = 0; i < 4 && blocked(box.x0); i++) box.x0 -= 0.09
    for (let i = 0; i < 4 && blocked(box.x1); i++) box.x1 += 0.09
    const near = plants.filter((p) => { const r = leavesOf(p) * 0.8; return overlap(box, { x0: p.x - r, x1: p.x + r, z0: p.z - r, z1: p.z + r }, 0) })
    return { ...box, high: Math.max(1.24, ...near.map((p) => topOf(p) + 0.14 + SAG), ...over.map((t) => t.high + 0.08 + SAG)) }
  })

  const walls = things.filter((t) => t.kind === 'windbreak').map((t) => ({ x0: t.x - 0.6, x1: t.x + 0.6, z: t.z, high: groundAt(t, beds) + 0.88 }))
  return { tunnels, sails, walls }
}

/** The highest thing between two spots a little apart, so a watering can knows how far up to stay. */
export function clearOver({ tunnels, sails }: Shelters, plants: PlantState[], x0: number, x1: number, z: number): number {
  const strip = { x0, x1, z0: z - 0.2, z1: z + 0.2 }
  return Math.max(0,
    ...plants.filter((p) => overlap(strip, { x0: p.x - HEAD, x1: p.x + HEAD, z0: p.z - HEAD, z1: p.z + HEAD }, 0)).map((p) => heightOf(p) * 1.08 * buildFrom(p).tall),
    ...[...tunnels, ...sails].filter((r) => overlap(strip, r, 0)).map((r) => r.y + r.high))
}
