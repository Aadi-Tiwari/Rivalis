import { MathUtils, Vector3 } from 'three'
import type { Bed } from '../sim/beds.ts'
import { heightOf, radiusOf } from '../sim/sun.ts'
import { buildFrom } from './build.ts'
import type { PlantState } from '../sim/types.ts'
import type { Seat } from './Flyer.tsx'
import { roomy, sideways } from '../screen.ts'

export type Shot = 'garden' | 'water' | 'hero'

const SHOTS: Record<Shot, () => Seat> = {
  garden: () => roomy()
    ? { from: new Vector3(0.05, 2.9, 6.9), at: new Vector3(0, 0.42, 0) }
    : { from: new Vector3(0.2, 5.2, 13), at: new Vector3(0, -0.75, 0) },
  water: () => roomy()
    ? { from: new Vector3(0, 8.6, 0.6), at: new Vector3(0, 0, 0.04) }
    : { from: new Vector3(0, 12, 0.8), at: new Vector3(0, 0, 0.04) },
  hero: () => roomy()
    ? { from: new Vector3(-0.55, 1.18, 5.39), at: new Vector3(-0.55, 0.8, 0) }
    : { from: new Vector3(0, 1.87, 8.78), at: new Vector3(0, 1.25, 0) },
}

/** The shots are framed for the two demo beds. Other gardens move the camera in or out. */
export function framed(shot: Shot, beds: Bed[]): Seat {
  const { from, at } = SHOTS[shot]()
  const deep = Math.max(...beds.map((b) => b.z + b.depth / 2)) - Math.min(...beds.map((b) => b.z - b.depth / 2))
  const k = Math.max(0.72, Math.max(...beds.map((b) => b.width)) / 3.6, 1 + (deep / 2.9 - 1) * 0.62)
  const middle = new Vector3(0, 0, (Math.max(...beds.map((b) => b.z)) + Math.min(...beds.map((b) => b.z))) / 2)
  return { from: from.multiplyScalar(k).add(middle), at: at.multiplyScalar(k).add(middle) }
}

/** Half the height of the picture at one metre, with the 34 degree lens the garden uses. */
const HALF = Math.tan((17 * Math.PI) / 180)

/** A close-up of one plant: from the side where the fewest others stand in front of it, or from straight above. */
export function closeUp(p: PlantState, plants: PlantState[], above: boolean): Seat {
  const tall = heightOf(p) * 1.08 * buildFrom(p).tall, broad = Math.max(0.1, radiusOf(p))
  // The bars and the side panel cover the edges, so leave room round the plant.
  const across = Math.min(1, (innerWidth / innerHeight) * (roomy() ? 0.62 : 0.9))
  const at = new Vector3(p.x, tall * (above ? 0.4 : 0.52), p.z)
  if (above) {
    const away = Math.max(0.75, (broad * 1.7) / HALF / across)
    return { from: new Vector3(p.x, tall + away, p.z + (tall + away) * 0.06), at }
  }
  const away = Math.max(0.8, (tall * 0.74) / HALF, (broad * 1.45) / HALF / across) + broad * 0.5
  const others = plants.filter((o) => o.id !== p.id)
  const inWay = (turn: number, lift: number) => {
    const [x, z] = [Math.sin(turn), Math.cos(turn)]
    return others.reduce((sum, o) => {
      const [dx, dz] = [o.x - p.x, o.z - p.z]
      const along = dx * x + dz * z, aside = Math.abs(dx * z - dz * x)
      if (along <= 0 || along > away) return sum
      const sight = at.y + Math.tan(lift) * along
      return sum + Math.max(0, radiusOf(o) + broad * 0.7 - aside) * Math.max(0, heightOf(o) * buildFrom(o).tall + 0.12 - sight * 0.8)
    }, 0) + Math.abs(turn) * 0.012 + (lift - 0.3) * 0.05
  }
  let best = { turn: 0.22, lift: 0.3, cost: Infinity }
  for (const lift of [0.3, 0.55, 0.8]) for (let i = -8; i <= 8; i++) {
    const cost = inWay(i * 0.18, lift)
    if (cost < best.cost) best = { turn: i * 0.18, lift, cost }
  }
  const flat = Math.cos(best.lift) * away
  return { from: new Vector3(p.x + Math.sin(best.turn) * flat, at.y + Math.sin(best.lift) * away, p.z + Math.cos(best.turn) * flat), at }
}

/** Where one plant's face is, looking across the garden at the others. */
export function eyesOf(p: PlantState | undefined, plants: PlantState[]): Seat {
  if (!p) return { from: new Vector3(-2.7, 1.25, 3.3), at: new Vector3(0.2, 0.3, 0) }
  const tall = Math.max(0.16, heightOf(p) * 0.85)
  const inside = Math.hypot(p.x, p.z) < 0.5
  const middle = inside ? 0 : Math.atan2(-p.z, -p.x)
  const far = inside ? 2 : Math.hypot(p.x, p.z)
  const spot = (turn: number, away: number) => new Vector3(p.x + Math.cos(middle + turn) * away, tall, p.z + Math.sin(middle + turn) * away)
  // A neighbour right next to it would fill half the picture, so it looks past the near ones. The far ones are what there is to see.
  const inFace = (turn: number) => {
    const eye = spot(turn, 0.2)
    return plants.reduce((sum, o) => {
      const [dx, dz] = [o.x - eye.x, o.z - eye.z]
      const away = Math.max(0.05, Math.hypot(dx, dz))
      if (o.id === p.id || (heightOf(o) * 1.1 - tall) / away < -0.3) return sum
      const half = Math.atan(Math.max(0.1, radiusOf(o)) / away)
      const off = Math.abs(MathUtils.euclideanModulo(Math.atan2(dz, dx) - middle - turn + Math.PI, 2 * Math.PI) - Math.PI)
      return sum + Math.max(0, 0.48 + half - off) * half * half
    }, Math.abs(turn) * 0.05)
  }
  let best = 0
  for (let i = 1; i <= 14; i++) for (const turn of [i * 0.12, i * -0.12]) if (inFace(turn) < inFace(best)) best = turn
  return { from: spot(best, 0.2), at: spot(best, far).setY(inside ? tall : tall * 0.8) }
}

export interface Covered { left: number; right: number; bottom: number }
/** Pixels that the bars take off the top and the bottom. On a wide screen an open tray stands on the lower one. On an upright phone there is always a sheet. */
const bars = (c: Covered) => (sideways() ? { top: 60, low: 112 } : roomy() ? { top: 84, low: c.bottom ? c.bottom + 154 : 128 } : { top: 152, low: 409 })

/** How far to slide the picture so its middle lands in the middle of what the panels leave free. */
export function slideFor(shot: string, beds: Bed[], c: Covered) {
  const { top, low } = bars(c)
  const y = shot === 'water' ? (low - top) / 2 : c.bottom * (beds.length > 2 ? 0.55 : 0.34)
  return { x: (c.right - c.left) / 2, y }
}

/** The beds from above, far enough up that both fit between the bars, the tray and the side panel. */
export function overhead(beds: Bed[], c: Covered | undefined): Seat {
  const seat = framed('water', beds)
  if (!c) return seat
  const { top, low } = bars(c)
  const margin = roomy() ? 0.8 : 0.3
  const across = Math.max(...beds.map((b) => b.x + b.width / 2)) - Math.min(...beds.map((b) => b.x - b.width / 2)) + margin
  const deep = Math.max(...beds.map((b) => b.z + b.depth / 2)) - Math.min(...beds.map((b) => b.z - b.depth / 2)) + margin
  const metre = Math.min((innerWidth - c.left - c.right) / across, (innerHeight - top - low) / deep)
  const away = seat.from.clone().sub(seat.at)
  return { from: seat.at.clone().add(away.setLength(Math.max(away.length(), innerHeight / 2 / HALF / Math.max(40, metre)))), at: seat.at }
}

/** Counts how often somebody asked for the whole view again. The camera watches it. */
export const trip = { asked: 0 }
export const goBack = () => { trip.asked++ }
