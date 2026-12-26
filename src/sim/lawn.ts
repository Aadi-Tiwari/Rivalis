import { growPlant, soilCapacity } from './grow.ts'
import type { Bed } from './beds.ts'
import { SEASON } from './season.ts'
import { SPECIES } from './species.ts'
import { daySun } from './sun.ts'
import type { PlantState, Season, WeatherWeek } from './types.ts'

export const LAWN_ID = 'lawn'
/** Litres in a week that keep the demo lawn alive but not lush. */
export const LAWN_START = 500
/** Dry grass goes brown and sleeps. It comes back with water, so it never drops to zero. */
const ASLEEP = 0.12
const PATCH = Math.PI * SPECIES.grass.maxRadius ** 2

/** Square metres of grass around the beds. The margins match how far things can be placed. */
export function lawnArea(beds: Bed[]): number {
  const depth = Math.max(...beds.map((b) => b.z + b.depth / 2)) - Math.min(...beds.map((b) => b.z - b.depth / 2)) + 2
  const width = 2 * (Math.max(...beds.map((b) => b.width / 2)) + 1.2)
  return width * depth - beds.reduce((t, b) => t + b.width * b.depth, 0)
}

/** The whole lawn, week by week, grown with the same rules as the plants. It has its own tap: the same litres every week, or a list of them. */
export function growLawn(weather: WeatherWeek[], latitude: number, beds: Bed[], tap: number | number[]): PlantState[] {
  const patches = lawnArea(beds) / PATCH
  const start: PlantState = {
    id: LAWN_ID, species: 'grass', x: 0, z: 0, size: 1, health: 0.9, soil: 0, alive: true,
    sunHours: 0, waterStress: 0, thirst: 0, air: 1, drained: 0,
  }
  let now = { ...start, soil: soilCapacity(start) * 0.8 }
  return weather.map((w, week) => {
    const litres = typeof tap === 'number' ? tap : tap[week]
    const day = daySun(latitude, w.dayOfYear).length
    const { next } = growPlant(now, day * (w.clear ?? 1), day, litres / patches, 0, w)
    now = { ...next, size: 1, alive: true, health: Math.max(ASLEEP, next.health) }
    return { ...now, thirst: next.thirst * patches, drained: next.drained * patches }
  })
}

/** The least water a week that keeps it green all season, as long as no drought cuts the tap. */
export function justEnough(weather: WeatherWeek[], latitude: number, beds: Bed[]): number {
  let [low, high] = [0, lawnArea(beds) * 80]
  const season = weather.slice(0, SEASON)
  const green = (l: number) => growLawn(season, latitude, beds, l).every((p) => p.health > 0.75)
  if (!green(high)) return Math.round(high / 10) * 10
  while (high - low > 5) {
    const middle = (low + high) / 2
    if (green(middle)) high = middle
    else low = middle
  }
  return Math.ceil(high / 10) * 10
}

/** The season with the lawn standing next to the plants, so they can all be read and talked to the same way. */
export const withLawn = (season: Season, lawn: PlantState[], tap: number[]): Season => ({
  ...season,
  weeks: season.weeks.map((w, i) => ({ ...w, plants: [...w.plants, lawn[i]], litres: { ...w.litres, [LAWN_ID]: tap[i] } })),
})
