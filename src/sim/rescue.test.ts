import { describe, expect, test } from 'vitest'
import { BEDS } from './beds.ts'
import { breathing, growPlant, seedling, soilCapacity } from './grow.ts'
import { findRescue, tollOf, type Play } from './rescue.ts'
import { SAMPLE_CONFIG, SAMPLE_GARDEN } from './sample.ts'
import { runSeason } from './season.ts'
import { withChange } from './tryout.ts'
import type { GardenConfig, PlantSpec, Trouble } from './types.ts'
import { usualYear } from './weather.ts'

const play: Play = async ({ plants, config, hose }) => runSeason(plants, config, { hose, swaps: false })
const config = (troubles: Trouble[], extra: Partial<GardenConfig> = {}): GardenConfig =>
  ({ ...SAMPLE_CONFIG, troubles, watering: { control: 'auto', byHand: true, sprinklers: [], cans: {} }, ...extra })
const save = (c: GardenConfig, plants: PlantSpec[] = SAMPLE_GARDEN, canWait = false) => findRescue({ plants, config: c, hose: 'brain', beds: BEDS, canWait }, play)

describe('saving plants', () => {
  test('a flood that kills the garden is answered with a drain, and the promise holds when you do it', async () => {
    const c = config([{ kind: 'flood', fromWeek: 8, weeks: 5, strength: 1 }])
    const rescue = (await save(c))!
    expect(rescue.before.dies).toBeGreaterThan(10)
    expect(rescue.after.dies).toBe(0)
    expect(rescue.steps.map((s) => s.kind)).toContain('drain')
    const done = withChange({ plants: SAMPLE_GARDEN, config: c }, rescue.change)
    expect(tollOf(runSeason(done.plants, done.config, { hose: 'brain', swaps: false }))).toEqual(rescue.after)
  })
  test('hail is answered with covers', async () => {
    const rescue = (await save(config([{ kind: 'hail', fromWeek: 8, weeks: 5, strength: 1 }])))!
    expect(rescue.steps.map((s) => s.kind)).toContain('cover')
    expect(rescue.after.dies).toBeLessThan(rescue.before.dies / 2)
  })
  test('nobody turns the tap up in a drought', async () => {
    const rescue = await save(config([{ kind: 'drought', fromWeek: 8, weeks: 10, strength: 1 }]))
    expect(rescue?.steps.some((s) => s.kind === 'supply') ?? false).toBe(false)
  })
  test('more water comes last, and never more than double', async () => {
    const rescue = await save(config([], { weeklyWater: 12 }))
    expect(rescue?.change.weeklyWater ?? 0).toBeLessThanOrEqual(24)
  })
  test('there is nothing to do when nobody dies', async () => {
    expect(await save(config([], { weeklyWater: 200 }))).toBeNull()
  })
  test('tomatoes in December wait for spring, unless they are already in the ground', async () => {
    const tomatoes = SAMPLE_GARDEN.filter((p) => p.species === 'tomato' || p.species === 'pepper')
    const year = usualYear(new Date('2026-12-26'))
    const c = config([], { weather: year, typical: year, weeklyWater: 60 })
    const rescue = (await save(c, tomatoes, true))!
    expect(rescue.steps[0].kind).toBe('later')
    expect(rescue.change.later).toBeGreaterThan(10)
    expect(rescue.change.later).toBeLessThan(24)
    expect(rescue.after.dies).toBeLessThan(rescue.before.dies)
    expect((await save(c, tomatoes))?.steps.some((s) => s.kind === 'later') ?? false).toBe(false)
  })
})

test('a drain pipe lets roots breathe while the ground around them is full', () => {
  const lettuce: PlantSpec = { id: 'lettuce-1', species: 'lettuce', x: 0, z: 0 }
  const flood = { ...SAMPLE_CONFIG.weather[8], rain: 180, soaked: true }
  const after = (things: { id: string; kind: 'drain'; x: number; z: number }[]) => {
    const p = { ...seedling(lettuce, things), soil: soilCapacity(lettuce) }
    return growPlant(p, 10, 14, 0, 0, flood).next
  }
  const [without, piped] = [after([]), after([{ id: 'drain-1', kind: 'drain', x: 0.5, z: 0 }])]
  expect(piped.air).toBeGreaterThan(without.air + 0.3)
  expect(breathing(piped, piped.soil)).toBeGreaterThan(0.9)
})
