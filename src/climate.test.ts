import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { offlineClimate, type Climate } from './climate.ts'
import { usualYear } from './sim/weather.ts'

const HERE = { latitude: 38.58, longitude: -121.49 }
/** Like the browser's: what was saved shows up as its keys. */
const shelf = (saved: Record<string, Climate>) => {
  const store = Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, JSON.stringify(v)]))
  return Object.defineProperty(store, 'getItem', { value: (k: string) => store[k] ?? null, enumerable: false })
}

describe('weather with no connection', () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 25, 12) }) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('is the usual year from that day on: a cold January, a hot July, no gaps', () => {
    const year = usualYear(new Date('2026-12-25'))
    expect(year).toHaveLength(52)
    expect(year[0].dayOfYear).toBe(359)
    expect(year[2].tMax).toBeLessThan(18)
    expect(year[29].tMax).toBeGreaterThan(31)
    expect(year.flatMap(Object.values).every(Number.isFinite)).toBe(true)
  })
  it('says it is not a forecast when nothing was saved', () => {
    vi.stubGlobal('localStorage', shelf({}))
    const climate = offlineClimate(HERE, '2026-12-25')
    expect(climate).toMatchObject({ now: 0, known: 0 })
    expect(climate.note).toContain('usual weather, not a forecast')
  })
  it('uses the newest saved copy for the same garden, moved on to today', () => {
    const copy = (day: number): Climate => ({ weather: [], typical: [], now: 0, known: day, fetched: new Date(2026, 11, day).getTime() })
    const at = `climate-year:${HERE.latitude},${HERE.longitude}`
    vi.stubGlobal('localStorage', shelf({
      [`${at},2026-12-20,2026-12-21`]: copy(21), [`${at},2026-12-20,2026-12-23`]: copy(23), [`${at},2026-12-01,2026-12-24`]: copy(24),
    }))
    const climate = offlineClimate(HERE, '2026-12-20')
    expect(climate).toMatchObject({ now: 5, known: 23 })
    expect(climate.note).toContain('saved on December 23')
  })
})
