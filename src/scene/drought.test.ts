import { describe, expect, it } from 'vitest'
import type { WeatherWeek } from '../sim/types.ts'
import { driedOut, stages } from './drought.ts'

const dull = Array.from({ length: 30 }, () => ({ rain: 0 }) as WeatherWeek)
const taps = (supply: number, from: number, to: number) => dull.map((_, k) => ({ supply: k >= from && k < to ? supply : 100 }))

describe('how dried out the yard looks', () => {
  it('is fresh until the water runs short, and only a little dry after the first days', () => {
    const weeks = taps(60, 8, 18)
    expect(driedOut(weeks, dull, 100, 56)).toBe(0)
    expect(driedOut(weeks, dull, 100, 59)).toBeLessThan(0.06)
  })
  it('gets drier every day and never jumps', () => {
    const weeks = taps(20, 8, 18)
    let before = 0
    for (let day = 56; day < 126; day += 0.5) {
      const now = driedOut(weeks, dull, 100, day)
      expect(now).toBeGreaterThanOrEqual(before)
      expect(now - before).toBeLessThan(0.03)
      before = now
    }
    expect(before).toBeCloseTo(1)
  })
  it('is worse in a stronger drought', () => {
    expect(driedOut(taps(20, 8, 12), dull, 100, 84)).toBeGreaterThan(driedOut(taps(60, 8, 12), dull, 100, 84))
  })
  it('comes back with water, and faster with rain', () => {
    const weeks = taps(20, 2, 8), rain = dull.map((w, k) => (k >= 8 ? { ...w, rain: 40 } : w))
    const [end, tap, wet] = [driedOut(weeks, dull, 100, 56), driedOut(weeks, dull, 100, 63), driedOut(weeks, rain, 100, 63)]
    expect(tap).toBeLessThan(end)
    expect(wet).toBeLessThan(tap)
    expect(driedOut(weeks, dull, 100, 98)).toBe(0)
  })
  it('shows in the soil and the grass before the leaves, and leaves die last', () => {
    const early = stages(0.25), middle = stages(0.55), late = stages(1)
    expect(early.lawn).toBeGreaterThan(0.4)
    expect(early.leaves).toBe(0)
    expect(middle.leaves).toBeGreaterThan(0.5)
    expect(middle.dead).toBe(0)
    expect(late).toEqual({ soil: 1, lawn: 1, leaves: 1, dead: 1 })
  })
})
