import { describe, expect, test } from 'vitest'
import { revive, DEMO } from '../store.ts'
import { waterSources } from '../story.ts'
import { harvestOf, ideasFor } from './advice.ts'
import { BEDS, inBed } from './beds.ts'
import { seedling } from './grow.ts'
import { inGoes } from './pour.ts'
import { rivalries } from './rivals.ts'
import { SAMPLE_CONFIG, SAMPLE_GARDEN } from './sample.ts'
import { runSeason } from './season.ts'
import { coverBeds, coverage, reaches } from './sprinklers.ts'
import { troubledWeather } from './trouble.ts'
import { judged, pouredIn, withChange } from './tryout.ts'
import type { GardenConfig, Hose, PlantSpec } from './types.ts'

const auto = { control: 'auto' as const, byHand: false, sprinklers: coverBeds(BEDS, 300), cans: {} }
const situation = (extra: Partial<GardenConfig>, hose: Hose = 'bids', plants: PlantSpec[] = SAMPLE_GARDEN, week = 8) => {
  const config: GardenConfig = { ...SAMPLE_CONFIG, weeklyWater: 300, watering: auto, ...extra }
  const season = runSeason(plants, config, { hose, swaps: false })
  return { layout: season.layout, beds: BEDS, config, season, weather: troubledWeather(config), week }
}
const grown = (p: PlantSpec) => ({ ...seedling(p), size: 1 })

describe('covering the beds with sprinklers', () => {
  test('every plant in the demo garden is reached', () => {
    for (const p of SAMPLE_GARDEN) expect(auto.sprinklers.some((s) => reaches(s, p)), p.id).toBe(true)
  })
  test('they stand in the beds and share out the week’s water', () => {
    expect(auto.sprinklers.every((s) => inBed(s, BEDS))).toBe(true)
    expect(auto.sprinklers.reduce((t, s) => t + s.litres, 0)).toBeCloseTo(300, -1)
  })
  test('a new plant outside every circle gets nothing until you do something about it', () => {
    const far = grown({ id: 'mint-1', species: 'mint', x: 1.5, z: 0.85 })
    const near = { ...auto.sprinklers[0], x: -1.4, z: 0.85 }
    expect(coverage(near, [far], {}).to['mint-1'] ?? 0).toBe(0)
  })
})

describe('who is in whose way', () => {
  const [weather] = troubledWeather(SAMPLE_CONFIG).slice(8)
  test('a tomato right beside a lettuce takes its sun and shares its soil', () => {
    const plants = [grown({ id: 'tomato-1', species: 'tomato', x: 0, z: 0.3 }), grown({ id: 'lettuce-1', species: 'lettuce', x: 0, z: 0 })]
    const found = rivalries(plants, weather, 38.6)
    expect(found.some((r) => r.over === 'sun' && r.taker === 'tomato-1' && r.loser === 'lettuce-1')).toBe(true)
    expect(found.filter((r) => r.over === 'soil')).toHaveLength(1)
  })
  test('plants at opposite ends leave each other alone', () => {
    const plants = [grown({ id: 'tomato-1', species: 'tomato', x: -1.6, z: 0.9 }), grown({ id: 'lettuce-1', species: 'lettuce', x: 1.6, z: -0.9 })]
    expect(rivalries(plants, weather, 38.6)).toEqual([])
  })
})

describe('advice', () => {
  test('a plant no sprinkler reaches gets one suggested right beside it', () => {
    const s = situation({ watering: { ...auto, sprinklers: auto.sprinklers.filter((k) => k.x < 0) } })
    const idea = ideasFor(s).find((i) => i.kind === 'sprinkler')!
    const added = idea.change.watering!.sprinklers.at(-1)!
    expect(s.layout.filter((p) => idea.helps.includes(p.id)).every((p) => reaches(added, p))).toBe(true)
  })
  test('the can is only suggested when somebody is thirsty and the plants run the water', () => {
    expect(ideasFor(situation({})).some((i) => i.kind === 'can')).toBe(true)
    expect(ideasFor(situation({ watering: { ...auto, control: 'manual' } })).some((i) => i.kind === 'can')).toBe(false)
  })
  test('more water is only suggested when the tap runs dry, and never in a drought', () => {
    const drought = [{ id: 'd', kind: 'drought' as const, fromWeek: 8, weeks: 10, strength: 0.4 }]
    expect(ideasFor(situation({ weeklyWater: 100, troubles: [] }, 'rehearsed')).some((i) => i.kind === 'supply')).toBe(true)
    expect(ideasFor(situation({ weeklyWater: 100, troubles: drought }, 'rehearsed')).some((i) => i.kind === 'supply')).toBe(false)
    expect(ideasFor(situation({ weeklyWater: 900, troubles: [] }, 'rehearsed')).some((i) => i.kind === 'supply')).toBe(false)
  })
  test('the gain it promises is what you get when you do it', () => {
    const s = situation({})
    const idea = ideasFor(s).find((i) => i.kind === 'can')!
    const before = { harvest: harvestOf(s.season), litres: pouredIn(s.season) }
    const plot = withChange({ plants: s.layout, config: s.config }, idea.change)
    const tried = judged(idea, runSeason(plot.plants, plot.config, { hose: 'bids', swaps: false }), before)
    const after = runSeason(s.layout, { ...s.config, ...idea.change }, { hose: 'bids', swaps: false })
    expect(before.harvest + tried.gain).toBeCloseTo(harvestOf(after))
  })
})

test('the rescue pour really does fix a thirsty plant', () => {
  const plants: PlantSpec[] = [{ id: 'pepper-1', species: 'pepper', x: 0, z: 0.85 }]
  const config: GardenConfig = { ...SAMPLE_CONFIG, weeklyWater: 60, watering: { ...auto, sprinklers: [] } }
  const at = (pours: GardenConfig['pours']) => runSeason(plants, { ...config, pours }, { hose: 'bids', swaps: false }).weeks[8]
  const [dry, weather] = [at([]), troubledWeather(config)[8]]
  const p = dry.plants[0]
  expect(p.waterStress).toBeGreaterThan(0.3)
  const goes = inGoes(p, waterSources(p, dry, weather).rescue)
  const helped = at(goes.map((litres) => ({ week: 8, litres, x: p.x, z: p.z })))
  expect(helped.plants[0].waterStress).toBeLessThan(0.1)
})

test('gardens saved back when every plant had a pipe open with sprinklers', () => {
  const old = { place: 'Fresno', weeklyWater: 90, watering: { control: 'auto', drippers: true, sprinklers: [], drip: {} } }
  const now = revive(old as never)
  expect(now.place).toBe('Fresno')
  expect(now.watering).toEqual(DEMO.watering)
  expect(revive({ watering: { ...auto, byHand: true } }).watering.byHand).toBe(true)
})
