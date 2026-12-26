import type { PlantState, Position } from './types.ts'
import { radiusOf } from './sun.ts'

/** Depth of water a puddle leaves as it soaks in, mm. */
const PUDDLE_DEPTH = 30
/** Roots reach a little past the leaves. */
export const rootRadius = (p: PlantState) => Math.max(0.08, radiusOf(p) * 1.2)
export const puddleRadius = (litres: number) => Math.sqrt(litres / (PUDDLE_DEPTH * Math.PI))

/** The same water in goes small enough to sink in over the roots instead of running off past them. */
export function inGoes(p: PlantState, litres: number): number[] {
  const most = PUDDLE_DEPTH * Math.PI * (rootRadius(p) * 0.9) ** 2
  const goes = Math.min(12, Math.ceil(litres / most))
  return Array.from({ length: goes }, () => litres / goes)
}

/** Even samples across a unit disc. */
const DISC: Position[] = Array.from({ length: 61 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 61)
  const a = i * Math.PI * (3 - Math.sqrt(5))
  return { x: r * Math.cos(a), z: r * Math.sin(a) }
})

export interface Soak {
  /** Litres that reach each plant's roots. */
  to: Record<string, number>
  /** Litres that land where nothing is rooted. */
  missed: number
}

/** Pour water on one spot and see whose roots catch it. */
export function pourAt(plants: PlantState[], spot: Position, litres: number): Soak {
  const to: Record<string, number> = {}
  let missed = 0
  const reach = puddleRadius(litres)
  const drop = litres / DISC.length
  for (const d of DISC) {
    const x = spot.x + d.x * reach
    const z = spot.z + d.z * reach
    const near = plants.filter((p) => p.alive && Math.hypot(p.x - x, p.z - z) <= rootRadius(p))
    if (!near.length) missed += drop
    for (const p of near) to[p.id] = (to[p.id] ?? 0) + drop / near.length
  }
  return { to, missed }
}
