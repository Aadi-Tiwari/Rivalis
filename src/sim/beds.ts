import type { Position } from './types.ts'

export interface Bed extends Position { width: number; depth: number }

/** Two raised beds, 4 ft by 12 ft, with a path between them. A gardener can reach the middle of each. */
export const BEDS: Bed[] = [
  { x: 0, z: -0.85, width: 3.6, depth: 1.2 },
  { x: 0, z: 0.85, width: 3.6, depth: 1.2 },
]
/** Room for more, one behind and one in front. */
export const MORE_BEDS: Bed[] = [
  { x: 0, z: -2.55, width: 3.6, depth: 1.2 },
  { x: 0, z: 2.55, width: 3.6, depth: 1.2 },
]
export const MAX_PLANTS = 36
const EDGE = 0.1

export const inBed = (spot: Position, beds: Bed[]) =>
  beds.find((b) => Math.abs(spot.x - b.x) <= b.width / 2 && Math.abs(spot.z - b.z) <= b.depth / 2)

/** The nearest place to `spot` where something can be planted. */
export function insideBeds(spot: Position, beds = BEDS): Position {
  const options = beds.map((b) => ({
    x: Math.max(b.x - b.width / 2 + EDGE, Math.min(b.x + b.width / 2 - EDGE, spot.x)),
    z: Math.max(b.z - b.depth / 2 + EDGE, Math.min(b.z + b.depth / 2 - EDGE, spot.z)),
  }))
  const far = (o: Position) => Math.hypot(o.x - spot.x, o.z - spot.z)
  return options.reduce((a, b) => (far(b) < far(a) ? b : a))
}
