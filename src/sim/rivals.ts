import { SPECIES } from './species.ts'
import { daySun, radiusOf, shadeFrom } from './sun.ts'
import type { PlantState, WeatherWeek } from './types.ts'

/** Two plants that want the same thing. `taker` ends up with more of it, `loser` with less. */
export interface Rivalry {
  taker: string
  loser: string
  over: 'sun' | 'soil'
  /** Hours of sun a day, or the share of the loser's soil that both drink from. */
  amount: number
  /** The loser is short of it, so this one is worth fixing. */
  hurts: boolean
}

const WORTH_SAYING = { sun: 0.75, soil: 0.18 }

/** Share of circle b that circle a covers. */
function overlap(a: { x: number; z: number; r: number }, b: { x: number; z: number; r: number }): number {
  const d = Math.hypot(a.x - b.x, a.z - b.z)
  if (d >= a.r + b.r) return 0
  if (d <= Math.abs(a.r - b.r)) return Math.min(1, (a.r / b.r) ** 2)
  const slice = (p: number, q: number) => {
    const angle = Math.acos((d * d + p * p - q * q) / (2 * d * p))
    return p * p * (angle - Math.sin(2 * angle) / 2)
  }
  return (slice(a.r, b.r) + slice(b.r, a.r)) / (Math.PI * b.r ** 2)
}

/** Who is in whose way this week, worst first. */
export function rivalries(plants: PlantState[], weather: WeatherWeek, latitude: number): Rivalry[] {
  const living = plants.filter((p) => p.alive)
  const hours = daySun(latitude, weather.dayOfYear)
  const found: Rivalry[] = []
  for (const loser of living) {
    for (const taker of living) {
      if (taker === loser) continue
      const sun = hours.reduce((t, h) => t + shadeFrom(taker, loser, h), 0) * (weather.clear ?? 1)
      if (sun > WORTH_SAYING.sun) found.push({ taker: taker.id, loser: loser.id, over: 'sun', amount: sun, hurts: loser.sunHours < SPECIES[loser.species].sunMin })
      const soil = overlap({ ...taker, r: radiusOf(taker) * 1.2 }, { ...loser, r: radiusOf(loser) * 1.2 })
      // Each pair once, told from the side of the smaller plant.
      const smaller = radiusOf(loser) < radiusOf(taker) || (radiusOf(loser) === radiusOf(taker) && loser.id > taker.id)
      if (smaller && soil > WORTH_SAYING.soil) found.push({ taker: taker.id, loser: loser.id, over: 'soil', amount: soil, hurts: loser.waterStress > 0.1 })
    }
  }
  const weight = (r: Rivalry) => (r.hurts ? 10 : 0) + (r.over === 'sun' ? r.amount / 4 : r.amount)
  return found.sort((a, b) => weight(b) - weight(a))
}
