import { MathUtils } from 'three'
import { inBed, type Bed } from '../sim/beds.ts'
import type { Position } from '../sim/types.ts'
import { framed } from './shots.ts'

/** The lawn sits below the soil in the raised beds. */
export const LAWN = -0.2
export const groundAt = (spot: Position, beds: Bed[]) => (inBed(spot, beds) ? 0 : LAWN)

/** How far out things can be placed. */
export function yardOf(beds: Bed[]) {
  const back = Math.min(...beds.map((b) => b.z - b.depth / 2)) - 0.9
  const front = Math.max(...beds.map((b) => b.z + b.depth / 2)) + 1.1
  const side = Math.max(...beds.map((b) => b.width / 2)) + 1.2
  return { back, front, side }
}
export function insideYard(spot: Position, beds: Bed[]): Position {
  const { back, front, side } = yardOf(beds)
  return { x: Math.max(-side, Math.min(side, spot.x)), z: Math.max(back, Math.min(front, spot.z)) }
}

/** Where the fence runs. The front stays behind the camera of the front page, so it never stands in the way. */
export function fenceOf(beds: Bed[]) {
  return {
    back: Math.min(...beds.map((b) => b.z - b.depth / 2)) - 1.5,
    front: Math.max(framed('hero', beds).from.z + 0.6, Math.max(...beds.map((b) => b.z + b.depth / 2)) + 3.4),
    side: Math.max(6.96, Math.max(...beds.map((b) => b.width / 2)) + 2.6),
  }
}
export type Fenced = ReturnType<typeof fenceOf>

/** Metres past the fence. Less than zero inside it. */
export function outside({ back, front, side }: Fenced, x: number, z: number) {
  const [dx, dz] = [Math.abs(x) - side, Math.max(back - z, z - front)]
  return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz)
}

/** Half the width of the path out of the gate. Nothing grows on it, and that is also where the camera hangs. */
export const GATE = 1.5

/** The lowest a camera may hang here: over the grass, over the fence, or over the treetops. */
export function lowest(fence: Fenced, x: number, z: number) {
  const past = outside(fence, x, z)
  const trees = z > fence.front ? Math.max(MathUtils.smoothstep(Math.abs(x), GATE * 0.6, GATE * 1.5), MathUtils.smoothstep(z - fence.front, 3, 4.5)) : 1
  return -0.08 + 0.78 * MathUtils.smoothstep(past, -0.6, -0.1) + trees * (3.1 * MathUtils.smoothstep(past, 0, 1.7) + 0.5 * Math.max(0, past - 1.2))
}
