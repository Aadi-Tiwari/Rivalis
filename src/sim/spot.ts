import type { Bed } from './beds.ts'
import { seedling } from './grow.ts'
import { SPECIES } from './species.ts'
import { daySun, directSunHours } from './sun.ts'
import type { PlantSpec, Position, SpeciesId } from './types.ts'

const STEP = 0.15
const MARGIN = 0.18
const JUNE = 172
/** What a plant gains from having elbow room, so a garden spreads out instead of bunching up. */
const ROOM = 0.3

/** How much two full-grown plants would crowd each other here. Above 0 they fit. */
export const gapAt = (spot: Position, species: SpeciesId, plants: PlantSpec[]) => Math.min(1, ...plants.map((p) =>
  Math.hypot(p.x - spot.x, p.z - spot.z) - 0.7 * (SPECIES[p.species].maxRadius + SPECIES[species].maxRadius)))

/** Tries the whole garden: enough sun once everyone is grown, room for its leaves, little shade on the others. */
export function bestSpot(species: SpeciesId, plants: PlantSpec[], beds: Bed[], latitude: number): Position {
  const s = SPECIES[species]
  const hours = daySun(latitude, JUNE)
  const grown = plants.map((p) => ({ ...seedling(p), size: 1 }))
  const before = grown.map((p) => directSunHours(p, grown, hours))
  let best = { x: beds[0].x, z: beds[0].z }
  let top = -Infinity
  for (const b of beds) {
    for (let x = b.x - b.width / 2 + MARGIN; x <= b.x + b.width / 2 - MARGIN + 0.001; x += STEP) {
      for (let z = b.z - b.depth / 2 + MARGIN; z <= b.z + b.depth / 2 - MARGIN + 0.001; z += STEP) {
        const gap = gapAt({ x, z }, species, plants)
        // Crowding matters most, so skip the slow part when it cannot win.
        if (4 * Math.min(0, gap) + 1 + ROOM < top) continue
        const me = { ...seedling({ id: '?', species, x, z }), size: 1 }
        const sun = directSunHours(me, grown, hours)
        const fits = sun < s.sunMin ? sun / s.sunMin : 1 - Math.max(0, sun - (s.sunMax ?? 24)) / 8
        const near = grown.filter((p) => Math.hypot(p.x - x, p.z - z) < 1.6)
        const shade = near.reduce((t, p) => {
          const left = directSunHours(p, [...grown, me], hours)
          const need = SPECIES[p.species].sunMin
          return t + Math.max(0, Math.min(need, before[grown.indexOf(p)]) - left) / need
        }, 0)
        const score = fits - shade + 4 * Math.min(0, gap) + ROOM * Math.min(1, gap / 0.9)
        if (score > top) { top = score; best = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 } }
      }
    }
  }
  return best
}
