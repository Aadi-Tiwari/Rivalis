// Does bidding help? Random gardens, real summers, a surprise trouble, five ways to run the beds.
// node scripts/benchmark.ts [gardens] [seed] [out.json] [litres]
// With litres, the beds have sprinklers instead of someone watering plant by plant, and that is the week's supply.
import { writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { foodOn } from '../src/sim/everyday.ts'
import { runSeason } from '../src/sim/season.ts'
import { SPECIES } from '../src/sim/species.ts'
import { coverBeds } from '../src/sim/sprinklers.ts'
import { BEDS } from '../src/sim/beds.ts'
import { TROUBLES } from '../src/sim/trouble.ts'
import type { GardenConfig, Plan, PlantSpec, SpeciesId, TroubleKind } from '../src/sim/types.ts'
import { LATITUDE, YEARS, summer } from '../src/sim/weather.ts'

const SPRINKLED = Number(process.argv[5] ?? 0)

const ARMS: Record<string, Plan> = SPRINKLED ? {
  'same for all': { hose: 'equal', swaps: false },
  // Running every sprinkler for the same time is what a timer does. There is no by-size habit to compare with.
  'best simple': { hose: 'equal', swaps: false },
  bids: { hose: 'bids', swaps: false },
  rehearsed: { hose: 'rehearsed', swaps: false },
} : {
  'same for all': { hose: 'equal', swaps: false },
  'by size': { hose: 'bySize', swaps: false },
  'best simple': { hose: 'best', swaps: false },
  bids: { hose: 'bids', swaps: false },
  'bids + swaps': { hose: 'bids', swaps: true },
  brain: { hose: 'brain', swaps: false },
  rehearsed: { hose: 'rehearsed', swaps: false },
  'rehearsed + swaps': { hose: 'rehearsed', swaps: true },
}
/** Weekly water as a share of what the grown garden would like. */
const LEVEL = 0.6
const KINDS = Object.keys(TROUBLES) as TroubleKind[]
/** Fixed, so adding a plant to the app does not change published results. */
const KINDS_OF_PLANT = (Object.keys(SPECIES) as SpeciesId[]).slice(0, 22)

function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Three to five kinds of plant, up to four of each, like a real garden. */
function garden(rand: () => number): PlantSpec[] {
  const ids = [...KINDS_OF_PLANT]
  const plants: PlantSpec[] = []
  for (let kinds = 3 + Math.floor(rand() * 3); kinds > 0; kinds--) {
    const species = ids.splice(Math.floor(rand() * ids.length), 1)[0]
    const count = 1 + Math.floor(rand() * 4)
    for (let n = 0, tries = 0; n < count && tries < 200; tries++) {
      const bed = BEDS[Math.floor(rand() * BEDS.length)]
      const x = bed.x + (rand() - 0.5) * (bed.width - 0.3)
      const z = bed.z + (rand() - 0.5) * (bed.depth - 0.3)
      const room = (p: PlantSpec) => 0.7 * (SPECIES[p.species].maxRadius + SPECIES[species].maxRadius)
      if (plants.some((p) => Math.hypot(p.x - x, p.z - z) < room(p))) continue
      plants.push({ id: `${species}-${++n}`, species, x, z })
    }
  }
  return plants
}

/** Water a full-grown version of this garden would like in a hot week, litres. */
const appetite = (plants: PlantSpec[]) => plants.reduce(
  (t, p) => t + Math.PI * SPECIES[p.species].maxRadius ** 2 * SPECIES[p.species].kcMid * 7.5 * 7, 0)

type Row = { kind: TroubleKind; arm: string; alive: number; health: number; kilos: number; poured: number }[]

function trial(seed: number): Row {
  const rand = random(seed)
  const plants = garden(rand)
  const year = YEARS[Math.floor(rand() * YEARS.length)]
  const fromWeek = 5 + Math.floor(rand() * 5)
  return KINDS.flatMap((kind) => Object.entries(ARMS).map(([arm, plan]) => {
    const config: GardenConfig = {
      latitude: LATITUDE, ...summer(year), weeklyWater: SPRINKLED || appetite(plants) * LEVEL,
      watering: SPRINKLED ? { control: 'auto', byHand: false, sprinklers: coverBeds(BEDS, SPRINKLED), cans: {} } : undefined,
      troubles: [{ kind, fromWeek, weeks: kind === 'drought' ? 18 : kind === 'hail' ? 1 : 4, strength: 0.6 }],
    }
    const { weeks } = runSeason(plants, config, plan)
    const end = weeks.at(-1)!.plants
    return {
      kind, arm,
      alive: end.filter((p) => p.alive).length / end.length,
      health: end.reduce((t, p) => t + p.health * p.size, 0) / end.length,
      kilos: foodOn(end),
      poured: weeks.reduce((t, w) => t + w.supply - w.saved, 0),
    }
  }))
}

if (!isMainThread) {
  parentPort!.postMessage((workerData as number[]).map(trial))
} else {
  const gardens = Number(process.argv[2] ?? 240)
  const seed = Number(process.argv[3] ?? 1)
  const threads = Math.max(1, Math.min(12, availableParallelism() - 4))
  const started = performance.now()
  const parts = await Promise.all(Array.from({ length: threads }, (_, t) => new Promise<Row[]>((done, fail) => {
    const seeds = Array.from({ length: gardens }, (_, i) => seed * 100_000 + i).filter((_, i) => i % threads === t)
    new Worker(new URL(import.meta.url), { workerData: seeds, argv: process.argv.slice(2) }).once('message', done).once('error', fail)
  })))
  const rows = parts.flat()
  console.log(`${gardens} gardens, ${((performance.now() - started) / 1000).toFixed(0)} s. Yield = health x size, averaged over plants.`)
  const summary: Record<string, Record<string, { alive: number; harvest: number; kilos: number; litres: number }>> = {}
  for (const kind of KINDS) {
    console.log(`\n${TROUBLES[kind].name}, ${Math.round(TROUBLES[kind].most * 0.6)}${TROUBLES[kind].unit}`)
    const pick = (arm: string, key: 'alive' | 'health' | 'kilos' | 'poured') => rows.map((r) => r.find((x) => x.kind === kind && x.arm === arm)![key])
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
    summary[kind] = Object.fromEntries(Object.keys(ARMS).map((arm) => [arm, {
      alive: mean(pick(arm, 'alive')), harvest: mean(pick(arm, 'health')), kilos: mean(pick(arm, 'kilos')), litres: mean(pick(arm, 'poured')),
    }]))
    for (const arm of Object.keys(ARMS)) {
      const versus = (other: string) => {
        const d = pick(arm, 'health').map((h, i) => h - pick(other, 'health')[i])
        const m = mean(d)
        const half = 1.96 * Math.sqrt(mean(d.map((x) => (x - m) ** 2)) / d.length)
        return `${m >= 0 ? '+' : ''}${m.toFixed(3)} ±${half.toFixed(3)}`
      }
      console.log(`  ${arm.padEnd(13)} alive ${(mean(pick(arm, 'alive')) * 100).toFixed(1).padStart(5)}%  yield ${mean(pick(arm, 'health')).toFixed(3)}  vs same ${versus('same for all')}  vs best simple ${versus('best simple')}  vs bids ${versus('bids')}  water ${mean(pick(arm, 'poured')).toFixed(0)} L`)
    }
  }
  if (process.argv[4]) writeFileSync(process.argv[4], `${JSON.stringify({ gardens, seed, kinds: summary }, null, 1)}\n`)
}
