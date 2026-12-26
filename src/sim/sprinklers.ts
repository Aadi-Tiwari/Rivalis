import type { Bed } from './beds.ts'
import { SPECIES } from './species.ts'
import type { PlantState, Position, Sprinkler, SprinklerKind, WeatherWeek } from './types.ts'

export const SPRINKLERS: Record<SprinklerKind, {
  name: string
  what: string
  /** Metres. How far it throws, and how far it can be set to throw. */
  reach: number
  least: number
  most: number
  /** Share of its water that reaches the soil. The rest drifts off or dries in the air. */
  lands: number
  /** Litres a week when it is first put down. */
  start: number
  /** Litres it lets out in an hour, for turning litres into minutes. Typical garden sizes, our estimate. */
  perHour?: number
}> = {
  // FAO Irrigation Water Management Training Manual 4, Table 8: water put down at the roots 90%, sprinklers 75%.
  // Water at the roots is the yardstick here, so anything that sprays keeps 75 of every 90 litres.
  rotor: { name: 'Sprinkler', what: 'Covers a wide circle. Loses some water to the air.', reach: 1.2, least: 0.6, most: 2.2, lands: 0.75 / 0.9, start: 40, perHour: 160 },
  spray: { name: 'Spray head', what: 'A small circle for one corner of a bed.', reach: 0.6, least: 0.3, most: 0.9, lands: 0.75 / 0.9, start: 20, perHour: 90 },
  hose: { name: 'Soaker hose', what: 'Leaks along its length. Good for rows.', reach: 0.8, least: 0.3, most: 1.7, lands: 1, start: 20, perHour: 60 },
  olla: { name: 'Clay pot', what: 'Buried and filled by hand. Slowly waters the roots around it.', reach: 0.35, least: 0.25, most: 0.45, lands: 1, start: 8 },
}
const HOSE_WIDTH = 0.14
/** The patch of soil a plant grows into and drinks from. Rain counts the same patch. */
export const groundRadius = (p: Pick<PlantState, 'species'>) => SPECIES[p.species].maxRadius
/** Extra share of spray a full gale carries away. Our estimate. */
const BLOWN_AWAY = 0.35
const POINTS = 97

/** Even samples across the ground one sprinkler wets. */
function wets(s: Sprinkler): Position[] {
  return Array.from({ length: POINTS }, (_, i) => {
    if (s.kind === 'hose') {
      const along = ((i + 0.5) / POINTS) * 2 - 1
      const aside = (((i * 0.618) % 1) * 2 - 1) * HOSE_WIDTH
      const [x, z] = [along * s.reach, aside]
      const [c, d] = [Math.cos(s.turn ?? 0), Math.sin(s.turn ?? 0)]
      return { x: s.x + x * c + z * d, z: s.z - x * d + z * c }
    }
    const r = Math.sqrt((i + 0.5) / POINTS) * s.reach
    const a = i * Math.PI * (3 - Math.sqrt(5))
    return { x: s.x + r * Math.cos(a), z: s.z + r * Math.sin(a) }
  })
}

export interface Coverage {
  /** Share of each litre let out that reaches each plant's roots. */
  to: Record<string, number>
  /** Share that lands where nothing is planted. */
  missed: number
  /** Share that never reaches the ground. */
  lost: number
}

/** Who one sprinkler waters, per litre let out of the tap. */
export function coverage(s: Sprinkler, plants: PlantState[], weather: Pick<WeatherWeek, 'wind'>): Coverage {
  const { lands } = SPRINKLERS[s.kind]
  const arrives = lands * (lands < 1 ? 1 - BLOWN_AWAY * (weather.wind ?? 0) : 1)
  const to: Record<string, number> = {}
  let missed = 0
  const drop = arrives / POINTS
  for (const { x, z } of wets(s)) {
    const near = plants.filter((p) => p.alive && Math.hypot(p.x - x, p.z - z) <= groundRadius(p))
    if (!near.length) missed += drop
    for (const p of near) to[p.id] = (to[p.id] ?? 0) + drop / near.length
  }
  return { to, missed, lost: 1 - arrives }
}

/** Can this sprinkler wet the soil this plant grows in? */
export const reaches = (s: Sprinkler, spot: Position) => {
  const [dx, dz] = [spot.x - s.x, spot.z - s.z]
  if (s.kind !== 'hose') return Math.hypot(dx, dz) <= s.reach
  const [c, d] = [Math.cos(s.turn ?? 0), Math.sin(s.turn ?? 0)]
  return Math.abs(dx * c - dz * d) <= s.reach + 0.1 && Math.abs(dx * d + dz * c) <= HOSE_WIDTH + 0.1
}

/** Spray heads down the middle of each bed, thrown just wide enough to reach its edges and no further. */
export function coverBeds(beds: Bed[], weeklyWater: number): Sprinkler[] {
  const { least, most } = SPRINKLERS.spray
  const heads = beds.flatMap((b) => {
    const rows = Math.ceil(b.depth / (2 * most))
    const reach = Math.max(least, Math.min(most, b.depth / rows / 2))
    const count = Math.max(1, Math.ceil(b.width / (1.5 * reach)))
    return Array.from({ length: rows * count }, (_, i) => ({
      x: b.x - b.width / 2 + (b.width / count) * ((i % count) + 0.5), z: b.z - b.depth / 2 + (b.depth / rows) * (Math.floor(i / count) + 0.5), reach,
    }))
  })
  const round = (v: number) => Math.round(v * 100) / 100
  return heads.map((h, i) => ({ id: `spray-${i + 1}`, kind: 'spray', x: round(h.x), z: round(h.z), reach: round(h.reach), litres: Math.floor(weeklyWater / heads.length) }))
}
