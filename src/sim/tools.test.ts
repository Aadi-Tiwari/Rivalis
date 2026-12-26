import { describe, expect, test } from 'vitest'
import { BEDS, MORE_BEDS, insideBeds } from './beds.ts'
import { seedling } from './grow.ts'
import { SAMPLE_CONFIG, SAMPLE_GARDEN } from './sample.ts'
import { runSeason } from './season.ts'
import { SPECIES } from './species.ts'
import { bestSpot, gapAt } from './spot.ts'
import { SPRINKLERS, coverage } from './sprinklers.ts'
import { shelterAt } from './things.ts'
import type { GardenConfig, Hose, Sprinkler, SprinklerKind, Watering, WeekResult } from './types.ts'

const manual = (w: Partial<Watering>): Watering => ({ control: 'manual', byHand: false, sprinklers: [], cans: {}, ...w })
const run = (hose: Hose, extra: Partial<GardenConfig>) => runSeason(SAMPLE_GARDEN, { ...SAMPLE_CONFIG, ...extra }, { hose, swaps: false }).weeks
const total = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)
const sprinkler = (kind: SprinklerKind, x = 0, z = 0.85, litres = 30): Sprinkler => ({ id: `${kind}-1`, kind, x, z, reach: SPRINKLERS[kind].reach, litres })
const lives = (weeks: WeekResult[]) => weeks.at(-1)!.plants.reduce((t, p) => t + p.health * p.size, 0)

describe('sprinklers', () => {
  const grown = SAMPLE_GARDEN.map((p) => ({ ...seedling(p), size: 1 }))
  test.each(Object.keys(SPRINKLERS) as SprinklerKind[])('every litre from a %s is accounted for', (kind) => {
    const c = coverage(sprinkler(kind), grown, { wind: 0.5 })
    expect(total(c.to) + c.missed + c.lost).toBeCloseTo(1)
  })
  test('wind carries spray away but not a soaker hose', () => {
    expect(coverage(sprinkler('rotor'), grown, { wind: 1 }).lost).toBeGreaterThan(coverage(sprinkler('rotor'), grown, {}).lost)
    expect(coverage(sprinkler('hose'), grown, { wind: 1 }).lost).toBe(0)
  })
  test('what comes out of the taps lands, misses, is lost or stays in the tap', () => {
    for (const hose of ['bids', 'brain', 'manual'] as Hose[]) {
      for (const w of run(hose, { watering: manual({ byHand: true, sprinklers: [sprinkler('rotor'), sprinkler('olla', 1)] }) })) {
        expect(total(w.litres) + w.missed + w.lost + w.saved).toBeCloseTo(w.supply)
        expect(total(w.cans) + total(w.runs)).toBeLessThanOrEqual(w.supply + 1e-6)
      }
    }
  })
  test('plants out of reach get nothing when nobody carries a can', () => {
    const [w] = run('manual', { watering: manual({ sprinklers: [sprinkler('spray', 1.15)] }) })
    expect(w.litres['pepper-2']).toBeGreaterThan(0)
    expect(w.litres['lettuce-1']).toBe(0)
  })
  test('turning everything off is worse than leaving it to the plants', () => {
    expect(lives(run('manual', { watering: manual({}) }))).toBeLessThan(lives(run('bids', {})))
  })
})

describe('things', () => {
  test('mulch saves water, and only for plants close to it', () => {
    const spot = SAMPLE_GARDEN[0]
    expect(shelterAt(spot, [{ id: 'm', kind: 'mulch', x: spot.x, z: spot.z }])?.evaporation).toBe(0.5)
    expect(shelterAt(spot, [{ id: 'm', kind: 'mulch', x: spot.x + 2, z: spot.z }])).toBeUndefined()
  })
  test('a gnome changes nothing', () => {
    expect(run('equal', { things: [{ id: 'g', kind: 'gnome', x: 0, z: 0 }] })).toEqual(run('equal', {}))
  })
  test('covers soften hail', () => {
    const troubles = [{ kind: 'hail' as const, fromWeek: 6, weeks: 1, strength: 1 }]
    const things = SAMPLE_GARDEN.map((p) => ({ id: `cover-${p.id}`, kind: 'cover' as const, x: p.x, z: p.z }))
    const after = (extra: Partial<GardenConfig>) => run('equal', { troubles, ...extra })[6].plants.reduce((t, p) => t + p.health, 0)
    expect(after({ things })).toBeGreaterThan(after({}))
  })
  test('a rain barrel only gives back rain it caught', () => {
    const weeks = run('bids', { things: [{ id: 'barrel-1', kind: 'barrel', x: 0, z: 0 }] })
    for (const w of weeks) expect(w.barrel).toBeLessThanOrEqual(200)
    const dry = run('bids', { weather: SAMPLE_CONFIG.weather.map((w) => ({ ...w, rain: 0 })), things: [{ id: 'barrel-1', kind: 'barrel', x: 0, z: 0 }] })
    expect(dry.every((w) => w.barrel === 0)).toBe(true)
  })
})

test('the best spot is in a bed and leaves room', () => {
  const beds = [...BEDS, ...MORE_BEDS]
  for (const species of ['sunflower', 'lettuce', 'watermelon'] as const) {
    const spot = bestSpot(species, SAMPLE_GARDEN, beds, SAMPLE_CONFIG.latitude)
    expect(insideBeds(spot, beds)).toEqual(spot)
    expect(gapAt(spot, species, SAMPLE_GARDEN)).toBeGreaterThanOrEqual(0)
  }
})

test('every plant in the app has its numbers', () => {
  for (const s of Object.values(SPECIES)) {
    expect(s.coldest).toBeLessThan(s.hottest)
    expect(s.dryLimit).toBeGreaterThan(0)
    expect(s.dryLimit).toBeLessThan(1)
  }
})
