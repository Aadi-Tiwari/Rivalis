// Exports whole seasons from the app's simulation, so the training copy can be checked against them.
// node brain/parity.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { BEDS } from '../src/sim/beds.ts'
import { runSeason } from '../src/sim/season.ts'
import { SPECIES } from '../src/sim/species.ts'
import { TROUBLES, troubledWeather, waterAt } from '../src/sim/trouble.ts'
import type { GardenConfig, PlantSpec, SpeciesId, TroubleKind } from '../src/sim/types.ts'
import { LATITUDE, YEARS, summer } from '../src/sim/weather.ts'

let s = 11
const rand = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 }
const ids = Object.keys(SPECIES) as SpeciesId[]
const kinds = Object.keys(TROUBLES) as TroubleKind[]
const out = Array.from({ length: 24 }, (_, n) => {
  const plants: PlantSpec[] = Array.from({ length: 3 + Math.floor(rand() * 14) }, (_, i) => {
    const bed = BEDS[Math.floor(rand() * 2)]
    return { id: `p${i}`, species: ids[Math.floor(rand() * ids.length)], x: bed.x + (rand() - 0.5) * 3.3, z: bed.z + (rand() - 0.5) * 0.9 }
  })
  const trouble = { kind: kinds[n % kinds.length], fromWeek: 3 + Math.floor(rand() * 8), weeks: 1 + Math.floor(rand() * 6), strength: 0.3 + rand() * 0.7 }
  const config: GardenConfig = { latitude: LATITUDE, ...summer(YEARS[n % YEARS.length]), weeklyWater: 20 + rand() * 180, troubles: [trouble] }
  const season = runSeason(plants, config, { hose: n % 2 ? 'equal' : 'bySize', swaps: false })
  return {
    latitude: config.latitude, weeklyWater: config.weeklyWater, trouble, raw: config.weather, sky: troubledWeather(config),
    typical: config.typical, tap: config.weather.map((_, w) => waterAt(w, config)), year: YEARS[n % YEARS.length], specs: plants,
    plants: plants.map((p) => ({ x: p.x, z: p.z, spec: { sunMax: 24, ...SPECIES[p.species] } })),
    weeks: season.weeks.map((w) => ({
      litres: plants.map((p) => w.litres[p.id]),
      size: w.plants.map((p) => p.size), health: w.plants.map((p) => p.health), soil: w.plants.map((p) => p.soil),
      air: w.plants.map((p) => p.air), sun: w.plants.map((p) => p.sunHours), alive: w.plants.map((p) => p.alive),
    })),
  }
})
mkdirSync(new URL('./data/', import.meta.url), { recursive: true })
writeFileSync(new URL('./data/parity.json', import.meta.url), JSON.stringify(out))
console.log(out.length, 'seasons')
