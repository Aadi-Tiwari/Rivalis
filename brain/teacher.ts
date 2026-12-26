// Seasons run by the plants' own bidding, for the network to study before it practises alone.
// Uses the training weather (2000 to 2019, eight cities), never the years the benchmark is scored on.
// node brain/teacher.ts 3000
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { runSeason } from '../src/sim/season.ts'
import { SPECIES } from '../src/sim/species.ts'
import { TROUBLES, troubledWeather, waterAt } from '../src/sim/trouble.ts'
import type { GardenConfig, PlantSpec, SpeciesId, TroubleKind, WeatherWeek } from '../src/sim/types.ts'

const WEEKS = 18
const folder = new URL('./data/weather/', import.meta.url)
const FIELDS = ['temperature_2m_max', 'temperature_2m_mean', 'et0_fao_evapotranspiration', 'precipitation_sum']
const ids = Object.keys(SPECIES) as SpeciesId[]
const kinds = Object.keys(TROUBLES) as TroubleKind[]
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

interface City { latitude: number; days: number[][]; dry: number }

/** Dry places come up more often, as in train.py. */
function drawCity(rand: () => number, cities: City[]): City {
  let at = rand() * cities.reduce((t, c) => t + c.dry, 0)
  return cities.find((c) => (at -= c.dry) < 0) ?? cities[0]
}

function season(seed: number, cities: City[]) {
  let s = seed * 7919
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const city = drawCity(rand, cities)
  const years = Array.from({ length: 19 }, (_, i) => i).sort(() => rand() - 0.5).slice(0, 6)
  const start = rand() < 0.9 ? 70 + Math.floor(rand() * 80) : Math.floor(rand() * 365)
  const weekOf = (year: number, w: number): WeatherWeek => {
    const from = Math.floor(year * 365.25) + start + w * 7
    const [tMax, tMean, et0, rain] = city.days.map((d) => mean(d.slice(from, from + 7)))
    return { dayOfYear: ((start + w * 7) % 365) + 1, tMax, tMean, et0: Math.max(0.05, et0), rain: rain * 7 }
  }
  const weather = Array.from({ length: WEEKS }, (_, w) => weekOf(years[0], w))
  const typical = weather.map((now, w) => {
    const other = years.slice(1).map((y) => weekOf(y, w))
    return { dayOfYear: now.dayOfYear, tMax: mean(other.map((o) => o.tMax)), tMean: mean(other.map((o) => o.tMean)), et0: mean(other.map((o) => o.et0)), rain: mean(other.map((o) => o.rain)) }
  })
  const some = ids.toSorted(() => rand() - 0.5).slice(0, 3 + Math.floor(rand() * 4))
  const young = rand() < 0.85
  const crammed = rand() < 1 / 6
  const drawn: PlantSpec[] = Array.from({ length: 2 + Math.floor(rand() * 23) }, (_, i) => ({
    id: `p${i}`, species: some[Math.floor(rand() * some.length)], x: (rand() - 0.5) * 3.3, z: (rand() - 0.5) * 0.9 + (rand() < 0.5 ? -0.85 : 0.85), startSize: young ? 0.08 : 0.08 + rand() * 0.92,
  }))
  // Leaves room between plants, as in train.py.
  const plants: PlantSpec[] = []
  for (const p of drawn) {
    const near = (q: PlantSpec) => Math.hypot(p.x - q.x, p.z - q.z) < 0.7 * (SPECIES[p.species].maxRadius + SPECIES[q.species].maxRadius)
    if (crammed || !plants.some(near)) plants.push(p)
  }
  const appetite = plants.reduce((t, p) => t + Math.PI * SPECIES[p.species].maxRadius ** 2 * SPECIES[p.species].kcMid * 52.5, 0)
  const kind = rand() < 0.5 ? 'drought' : kinds[Math.floor(rand() * kinds.length)]
  const trouble = { kind, fromWeek: 1 + Math.floor(rand() * 13), weeks: kind === 'drought' ? (rand() < 0.5 ? WEEKS : 6 + Math.floor(rand() * 12)) : 1 + Math.floor(rand() * 5), strength: 0.2 + rand() * 0.8 }
  const config: GardenConfig = { latitude: city.latitude, weather, typical, weeklyWater: appetite * (rand() < 0.75 ? 0.15 + rand() * 0.6 : 0.6 + rand() * 0.6), troubles: [trouble] }
  const { weeks } = runSeason(plants, config, { hose: 'bids', swaps: false })
  const list = (w: WeatherWeek) => [w.dayOfYear, w.tMax, w.tMean, w.et0, w.rain, w.clear ?? 1, w.soaked ? 1 : 0, w.wind ?? 0, w.hail ?? 0]
  return {
    latitude: city.latitude, weekly: config.weeklyWater, kinds: plants.map((p) => ids.indexOf(p.species)), x: plants.map((p) => p.x), z: plants.map((p) => p.z), size: plants.map((p) => p.startSize),
    sky: troubledWeather(config).map(list), typical: typical.map(list), tap: weather.map((_, w) => waterAt(w, config)),
    litres: weeks.map((w) => plants.map((p) => Math.round(w.litres[p.id] * 1000) / 1000)),
    end: mean(weeks.at(-1)!.plants.map((p) => p.size * p.health)),
  }
}

if (!isMainThread) {
  const cities = readdirSync(folder).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const d = JSON.parse(readFileSync(new URL(f, folder), 'utf8'))
    const days = FIELDS.map((k) => (d[k] as (number | null)[]).map((v) => v ?? 0))
    return { latitude: d.latitude as number, days, dry: 1 / Math.max(0.12, mean(days[3]) / mean(days[2])) }
  })
  parentPort!.postMessage((workerData as number[]).map((n) => season(n, cities)))
} else {
  const count = Number(process.argv[2] ?? 3000)
  const parts = await Promise.all(Array.from({ length: 12 }, (_, t) => new Promise<object[]>((done, fail) => {
    new Worker(new URL(import.meta.url), { workerData: Array.from({ length: count }, (_, i) => i + 1).filter((i) => i % 12 === t) }).once('message', done).once('error', fail)
  })))
  writeFileSync(new URL('./data/teacher.json', import.meta.url), JSON.stringify({ species: ids, seasons: parts.flat() }))
  console.log(parts.flat().length, 'seasons')
}
