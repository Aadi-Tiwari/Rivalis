// Does a thirsty plant in the simulation lose as much harvest as a real one? FAO: harvest lost = Ky x water use lost, with a Ky
// measured for each crop. Irrigation and Drainage Paper 56, equation 90 and Table 24, https://www.fao.org/4/x0490e/x0490e0e.htm
import { growPlant, seedling, dailyThirst, soilCapacity } from './grow.ts'
import { daySun } from './sun.ts'
import type { SpeciesId } from './types.ts'
import { LATITUDE, YEARS, summer } from './weather.ts'

/** The growth rule in grow.ts was fitted on these. */
export const FITTED: [SpeciesId, number][] = [['beans', 1.15], ['cabbage', 0.95], ['onion', 1.1], ['pepper', 1.1], ['watermelon', 1.1]]
/** These only check it. */
export const CHECKED: [SpeciesId, number][] = [['corn', 1.25], ['peas', 1.15], ['potato', 1.1], ['sunflower', 0.95], ['tomato', 1.05]]

/** One plant alone in the sun through a real summer, given this share of all the water it wants. */
function season(species: SpeciesId, year: string, share: number) {
  let p = seedling({ id: 'a', species, x: 0, z: 0 })
  // A plant with plenty sets how much water there is to have.
  let easy = p
  let used = 0
  for (const weather of summer(year).weather) {
    const sun = daySun(LATITUDE, weather.dayOfYear).length
    const dry = { ...weather, rain: 0 }
    const wish = 7 * dailyThirst(easy, weather.et0, 1) + Math.max(0, soilCapacity(easy) - easy.soil)
    easy = growPlant(easy, sun, sun, wish, 0, dry).next
    const r = growPlant(p, sun, sun, wish * share, 0, dry)
    used += r.used
    p = r.next
  }
  return { used, harvest: p.size * p.health }
}

const SHARES = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4]
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

/** Each cell: water use lost, harvest lost in the simulation and harvest lost by the book. */
export const table = (crops: [SpeciesId, number][]) => crops.map(([id, ky]) => ({
  id,
  cells: SHARES.map((share) => {
    const runs = YEARS.map((year) => {
      const [full, less] = [season(id, year, 1), season(id, year, share)]
      return { water: 1 - less.used / full.used, harvest: 1 - less.harvest / full.harvest }
    })
    const water = mean(runs.map((r) => r.water))
    return { water, harvest: mean(runs.map((r) => r.harvest)), book: Math.min(1, ky * water) }
  }),
}))
/** How far the simulation is from the book, on average, as a share of the harvest. */
export const gap = (rows: ReturnType<typeof table>) => mean(rows.flatMap((r) => r.cells.map((c) => Math.abs(c.harvest - c.book))))
