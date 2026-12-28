import { describe, expect, it } from 'vitest'
import { HARMFUL, deathsIn, plantsAt, risksIn } from './days.ts'
import { SAMPLE_CONFIG, SAMPLE_GARDEN } from './sample.ts'
import { SEASON, runSeason, seasonEnd } from './season.ts'
import { isOn, lasting, shareOf, troubledWeather, waterAt, weatherOn } from './trouble.ts'
import { wholeYear } from './weather.ts'

const config = { ...SAMPLE_CONFIG, ...wholeYear('2024') }
const season = runSeason(SAMPLE_GARDEN, config, { hose: 'equal', swaps: false })
const setting = { latitude: config.latitude, weather: troubledWeather(config) }
const deaths = deathsIn(season, setting)

describe('a year', () => {
  it('plays the first 18 weeks exactly like the season the benchmark measured', () => {
    for (const hose of ['equal', 'brain', 'bids'] as const) {
      const short = runSeason(SAMPLE_GARDEN, SAMPLE_CONFIG, { hose, swaps: false })
      expect(runSeason(SAMPLE_GARDEN, config, { hose, swaps: false }).weeks.slice(0, SEASON)).toEqual(short.weeks)
    }
  })
  it('is planned one season at a time', () => {
    expect([0, 17, 18, 35, 36, 51].map((w) => seasonEnd(w, 52))).toEqual([18, 18, 36, 36, 52, 52])
  })
})

describe('danger', () => {
  it('says exactly how much health every plant loses that week', () => {
    season.weeks.forEach((w, week) => {
      for (const { id, loses } of risksIn(season, week, setting)) {
        const i = w.plants.findIndex((p) => p.id === id)
        const [before, after] = [week ? season.weeks[week - 1].plants[i].health : 0.8, w.plants[i].health]
        expect(after).toBeCloseTo(Math.min(1, Math.max(0, before - loses)), 6)
      }
    })
  })
  it('puts the worst off first, and a plant only loses health when something is worse than its health', () => {
    season.weeks.forEach((_, week) => {
      const risks = risksIn(season, week, setting)
      expect(risks.map((r) => r.loses)).toEqual(risks.map((r) => r.loses).toSorted((a, b) => b - a))
      for (const { id, loses, dangers } of risks) {
        const health = week ? season.weeks[week - 1].plants.find((p) => p.id === id)!.health : 0.8
        if (loses > 1e-9) expect(dangers[0].harm).toBeGreaterThan(Math.min(HARMFUL, 1 - health))
        if (dangers[0].harm > HARMFUL) expect(loses).toBeGreaterThan(0)
      }
    })
  })
})

describe('days', () => {
  it('meet the weeks at every weekend', () => {
    season.weeks.forEach((w, i) => {
      plantsAt(season, (i + 1) * 7 - 1e-6, deaths, setting).forEach((p, k) => {
        if (!w.plants[k].alive) return expect(p.alive).toBe(false)
        expect(p.health).toBeCloseTo(Math.max(0.03, w.plants[k].health), 2)
        expect(p.soil).toBeCloseTo(w.plants[k].soil, 2)
        expect(p.size).toBeCloseTo(w.plants[k].size, 2)
      })
    })
  })
  it('put every death inside the week it happened, and the plant lives until that hour', () => {
    expect(deaths.length).toBeGreaterThan(0)
    for (const d of deaths) {
      expect(Math.floor(d.time / 7)).toBe(d.week)
      const at = (t: number) => plantsAt(season, t, deaths, setting).find((p) => p.id === d.id)!.alive
      expect([at(d.time - 0.05), at(d.time + 0.001)]).toEqual([true, false])
    }
  })
  it('know what killed each plant', () => {
    const dry = deaths.filter((d) => d.week < SEASON)
    expect(dry.length).toBeGreaterThan(0)
    // The demo summer has a drought in it.
    expect(new Set(dry.map((d) => d.cause))).toEqual(new Set(['thirst']))
    expect(deaths.some((d) => d.week > 26 && d.cause === 'cold')).toBe(true)
  })
  it('let the cold strike before dawn and everything else by day', () => {
    const icy = { ...config, weeklyWater: 160, troubles: [{ kind: 'cold' as const, fromWeek: 3, weeks: 6, strength: 1 }] }
    const frozen = runSeason(SAMPLE_GARDEN, icy, { hose: 'equal', swaps: false })
    const lost = deathsIn(frozen, { ...setting, weather: troubledWeather(icy) }).filter((d) => d.week < 10)
    const kinds = (cause: string) => [...new Set(lost.filter((d) => d.cause === cause).map((d) => d.id.split('-')[0]))].sort()
    expect(kinds('cold')).toEqual(['basil', 'pepper', 'tomato'])
    // An equal share is far too much for the small ones, and cold soil dries slowly.
    expect(kinds('drowning')).toEqual(['carrot', 'lettuce'])
    for (const d of lost) {
      const hour = (d.time % 1) * 24
      if (d.cause === 'cold') expect(hour).toBeLessThan(7)
      else expect(hour > 4 && hour < 20).toBe(true)
    }
  })
})

describe('a trouble that starts mid week', () => {
  const cut = { kind: 'drought' as const, fromWeek: 2 + 3 / 7, weeks: 1, strength: 1 }
  it('counts for the days it covers', () => {
    expect([1, 2, 3, 4].map((w) => Math.round(shareOf(cut, w) * 7))).toEqual([0, 4, 3, 0])
    expect(waterAt(2, { ...config, troubles: [cut] })).toBeCloseTo(config.weeklyWater * (1 - 0.8 * (4 / 7)))
    expect([16, 17, 23, 24].map((d) => isOn(cut, d))).toEqual([false, true, true, false])
  })
  it('is at full force on the day itself', () => {
    const heat = { ...cut, kind: 'heat' as const }
    expect(weatherOn({ ...config, troubles: [heat] }, 17).tMean).toBeCloseTo(config.weather[2].tMean + 10)
    expect(weatherOn({ ...config, troubles: [heat] }, 16).tMean).toBe(config.weather[2].tMean)
  })
  it('says how long it lasts in words', () => {
    expect([1 / 7, 1, 10 / 7, 3].map((weeks) => lasting({ weeks }))).toEqual(['1 day', '1 week', '10 days', '3 weeks'])
  })
})
