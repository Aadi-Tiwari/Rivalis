// Random gardens in random weather, written the way the app describes them to a plant.
// node voices/states.ts 1200 1 voices/data/states.jsonl
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { BEDS } from '../src/sim/beds.ts'
import { runSeason } from '../src/sim/season.ts'
import { SPECIES } from '../src/sim/species.ts'
import { TROUBLES, troubledWeather } from '../src/sim/trouble.ts'
import type { PlantSpec, SpeciesId, Trouble, TroubleKind } from '../src/sim/types.ts'
import { LATITUDE, YEARS, summer } from '../src/sim/weather.ts'
import { namesOf } from '../src/story.ts'
import { AGENTS } from '../src/sim/agents.ts'
import { LAWN_ID, growLawn, justEnough, withLawn } from '../src/sim/lawn.ts'
import { characterOf } from '../src/talk/character.ts'
import { notesOf } from '../src/talk/facts.ts'
import { promptFor } from '../src/talk/prompt.ts'

const [count, seed, out] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]]
let s = seed * 7919
const rand = () => {
  s = (s + 0x6d2b79f5) >>> 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)]
const ALL = Object.keys(SPECIES) as SpeciesId[]

const rows: string[] = []
while (rows.length < count) {
  const plants: PlantSpec[] = []
  for (let kinds = 3 + Math.floor(rand() * 3); kinds > 0; kinds--) {
    const species = pick(ALL)
    if (plants.some((p) => p.species === species)) continue
    for (let n = 1 + Math.floor(rand() * 3); n > 0; n--) {
      const bed = pick(BEDS)
      plants.push({ id: `${species}-${n}`, species, x: bed.x + (rand() - 0.5) * (bed.width - 0.3), z: bed.z + (rand() - 0.5) * (bed.depth - 0.3), startSize: 0.1 + rand() * 0.6 })
    }
  }
  const troubles: Trouble[] = rand() < 0.75 ? [{ kind: pick(Object.keys(TROUBLES) as TroubleKind[]), fromWeek: 3 + Math.floor(rand() * 8), weeks: 1 + Math.floor(rand() * 7), strength: 0.3 + rand() * 0.7 }] : []
  const config = { latitude: LATITUDE, ...summer(pick(YEARS)), weeklyWater: plants.length * (2 + rand() * 9), troubles }
  const weather = troubledWeather(config)
  const tap = Math.round((justEnough(weather, LATITUDE, BEDS) * rand() * 1.3) / 10) * 10
  const season = withLawn(runSeason(plants, config, { hose: AGENTS, swaps: false }), growLawn(weather, LATITUDE, BEDS, tap), tap)
  const names = { ...namesOf(plants), [LAWN_ID]: 'Lawn' }
  // Three moments from each garden, in trouble more often than not.
  for (let n = 0; n < 3 && rows.length < count; n++) {
    const t = troubles[0]
    const week = t && rand() < 0.7 ? Math.min(17, t.fromWeek + Math.floor(rand() * t.weeks)) : 1 + Math.floor(rand() * 17)
    const alive = season.weeks[week].plants.filter((p) => p.alive)
    if (!alive.length) continue
    const { id, species } = pick(alive)
    rows.push(JSON.stringify({ garden: rows.length, species, name: names[id], system: promptFor({ name: names[id], character: characterOf(id, species), notes: notesOf(id, season, week, names, weather[week], troubles) }) }))
  }
}
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, `${rows.join('\n')}\n`)
console.log(`${rows.length} moments`)
