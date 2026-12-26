import { describe, expect, it } from 'vitest'
import type { GardenConfig, PlantState, TroubleKind, WeatherWeek } from './types.ts'
import { growPlant, seedling, soilCapacity } from './grow.ts'
import { pourAt } from './pour.ts'
import { runSeason } from './season.ts'
import { daySun, directSunHours, shadeFrom, sunAt } from './sun.ts'
import { SAMPLE_CONFIG, SAMPLE_GARDEN } from './sample.ts'
import { troubledWeather, waterAt } from './trouble.ts'

const grown = (id: string, species: PlantState['species'], x: number, z: number): PlantState => ({
  ...seedling({ id, species, x, z }), size: 1,
})
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)
const july = SAMPLE_CONFIG.weather[9]
const week = (p: PlantState, litres: number, poured = 0, weather: WeatherWeek = july, sun = 13) =>
  growPlant(p, sun, 14, litres, poured, weather)

describe('sun', () => {
  it('stands at 90 minus latitude at noon on the equinox, due south', () => {
    const sun = sunAt(37.7, 81, 12)
    expect((sun.altitude * 180) / Math.PI).toBeCloseTo(52.3, 0)
    expect(sun.toSun.z).toBeCloseTo(1, 5)
  })

  it('rises in the east and sets in the west', () => {
    expect(sunAt(37.7, 172, 7).toSun.x).toBeGreaterThan(0)
    expect(sunAt(37.7, 172, 17).toSun.x).toBeLessThan(0)
  })

  it('casts noon shade north of a tall plant, not south of it', () => {
    const tomato = grown('t', 'tomato', 0, 0)
    const noon = sunAt(37.7, 172, 12)
    expect(shadeFrom(tomato, grown('n', 'lettuce', 0, -0.45), noon)).toBeGreaterThan(0)
    expect(shadeFrom(tomato, grown('s', 'lettuce', 0, 0.45), noon)).toBe(0)
  })

  it('leaves a lone plant in full sun', () => {
    const p = grown('a', 'basil', 0, 0)
    const hours = daySun(37.7, 172)
    expect(directSunHours(p, [p], hours)).toBe(hours.length)
  })
})

describe('water', () => {
  it('is conserved: added = used + drained + change in soil', () => {
    for (const [litres, poured] of [[0, 0], [3, 0], [15, 10], [80, 200]]) {
      const p = grown('t', 'tomato', 0, 0)
      const r = week(p, litres, poured)
      expect(r.used + r.next.drained + (r.next.soil - p.soil)).toBeCloseTo(r.added, 8)
    }
  })

  it('shade lowers how much a plant uses', () => {
    const lettuce = grown('l', 'lettuce', 0, 0)
    expect(week(lettuce, 10, 0, july, 4).used).toBeLessThan(week(lettuce, 10).used)
  })

  it('running dry hurts', () => {
    const p = { ...grown('t', 'tomato', 0, 0), soil: 0 }
    expect(week(p, 0).next.health).toBeLessThan(p.health)
  })

  it('a pour is shared by the roots it lands on, and the rest is missed', () => {
    const [a, b] = [grown('a', 'pepper', 0, 0), grown('b', 'pepper', 0.3, 0)]
    const between = pourAt([a, b], { x: 0.15, z: 0 }, 2)
    expect(between.to.a).toBeCloseTo(between.to.b, 0)
    expect(sum(between.to) + between.missed).toBeCloseTo(2, 8)
    expect(pourAt([a, b], { x: 1.5, z: 0 }, 2)).toEqual({ to: {}, missed: expect.closeTo(2, 8) })
  })
})

describe('air', () => {
  it('roots breathe freely in damp soil and suffocate in flooded soil', () => {
    const p = grown('l', 'lettuce', 0, 0)
    expect(week(p, 3).next.air).toBeCloseTo(1, 8)
    const flooded = { ...july, rain: 300, soaked: true }
    let wet = p
    for (let i = 0; i < 4; i++) wet = week(wet, 0, 0, flooded).next
    expect(wet.soil).toBeGreaterThan(soilCapacity(p))
    expect(wet.air).toBeLessThan(0.5)
    expect(wet.health).toBeLessThan(p.health)
  })
})

describe('troubles', () => {
  const health = (config: GardenConfig, week: number) => {
    const end = runSeason(SAMPLE_GARDEN, config, { hose: 'equal', swaps: false }).weeks[week].plants
    return end.reduce((t, p) => t + p.health, 0) / end.length
  }
  const calm: GardenConfig = { ...SAMPLE_CONFIG, weeklyWater: 160, troubles: [] }

  it.each<TroubleKind>(['drought', 'flood', 'heat', 'cold', 'smoke', 'wind', 'hail'])('%s at full strength hurts the garden', (kind) => {
    // One storm is judged right after it hits. The rest wear plants down until the season ends.
    const [weeks, check] = kind === 'hail' ? [1, 6] : [12, 17]
    const troubles = [{ kind, fromWeek: 6, weeks, strength: 1 }]
    expect(health({ ...calm, troubles }, check)).toBeLessThan(health(calm, check) - 0.05)
  })

  it('only touches the weeks it covers', () => {
    const config = { ...calm, troubles: [{ kind: 'heat' as const, fromWeek: 5, weeks: 2, strength: 1 }] }
    const changed = troubledWeather(config).map((w, i) => w !== calm.weather[i])
    expect(changed.flatMap((c, i) => (c ? [i] : []))).toEqual([5, 6])
  })
})

describe('bidding', () => {
  const plan = { hose: 'bids', swaps: true } as const
  const config = SAMPLE_CONFIG
  const season = runSeason(SAMPLE_GARDEN, config, plan)

  it('hands out the water without creating or losing any', () => {
    const pours = [{ week: 3, x: -1.35, z: 0.8, litres: 12 }]
    for (const w of runSeason(SAMPLE_GARDEN, { ...config, pours }, plan).weeks) {
      expect(sum(w.litres) + sum(w.poured) + w.missed + w.saved).toBeCloseTo(waterAt(w.week, config), 6)
      expect(Math.min(...Object.values(w.litres), w.saved)).toBeGreaterThanOrEqual(-1e-9)
    }
  })

  it('never leaves the garden expecting to do worse than an equal split', () => {
    for (const w of season.weeks) {
      const total = (key: 'withShare' | 'withPlan') => Object.values(w.bids).reduce((t, b) => t + b[key], 0)
      expect(total('withPlan')).toBeGreaterThan(total('withShare') - 0.02)
    }
  })

  it('shows water moving only from plants that got less than an equal share to plants that got more', () => {
    const flows = season.weeks.flatMap((w) => w.flows.map((f) => ({ ...f, w })))
    expect(flows.length).toBeGreaterThan(0)
    for (const { from, to, litres, w } of flows) {
      expect(litres).toBeGreaterThan(0)
      expect(w.litres[from] + litres).toBeLessThanOrEqual(w.share + 1e-9)
      expect(w.litres[to] - litres).toBeGreaterThanOrEqual(w.share - 1e-9)
    }
  })

  it('only swaps spots when the garden gains, and never adds or drops a spot', () => {
    for (const s of season.swaps) expect(s.gainAll).toBeGreaterThan(0)
    const spots = (list: { x: number; z: number }[]) => list.map((p) => `${p.x},${p.z}`).sort()
    expect(spots(season.layout)).toEqual(spots(SAMPLE_GARDEN))
  })

  it('beats simple watering in this drought', () => {
    const health = (hose: 'best' | 'equal' | 'bids') =>
      runSeason(SAMPLE_GARDEN, config, { hose, swaps: false }).weeks.at(-1)!.plants.reduce((t, p) => t + p.health, 0)
    expect(health('bids')).toBeGreaterThan(health('best'))
    expect(health('bids')).toBeGreaterThan(health('equal'))
  })

  it('turns the hose off when it pours with rain', () => {
    const troubles = [{ kind: 'flood' as const, fromWeek: 4, weeks: 1, strength: 0.6 }]
    const flooded = runSeason(SAMPLE_GARDEN, { ...config, troubles }, plan).weeks[4]
    expect(sum(flooded.litres)).toBe(0)
  })

  it('cannot see trouble coming', () => {
    const calm = runSeason(SAMPLE_GARDEN, { ...config, troubles: [] }, plan)
    const before = (s: typeof season) => s.weeks.slice(0, config.troubles![0].fromWeek)
    expect(season.swaps).toEqual(calm.swaps)
    expect(before(season)).toEqual(before(calm))
    expect(season.weeks.at(-1)!.waterUsed).not.toBeCloseTo(calm.weeks.at(-1)!.waterUsed, 1)
  })

  it('gives the same season every time', () => {
    expect(runSeason(SAMPLE_GARDEN, config, plan)).toEqual(season)
  })
})
