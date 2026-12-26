import { describe, expect, it } from 'vitest'
import { replaySpeed, revivedAt, savedFrom, startReplay, type Was } from './replay.ts'
import type { Death } from './sim/days.ts'
import { DEMO } from './store.ts'

const died = (id: string, time: number): Death => ({ id, time, week: Math.floor(time / 7), cause: 'thirst' })
const was = (deaths: Death[]) => ({ deaths }) as Was
const deaths = [died('a', 80), died('b', 90.5), died('c', 200)]

describe('the replay after a change', () => {
  it('starts before the first death and ends after the last one before the harvest', () => {
    const r = startReplay(was(deaths), DEMO, 'plants', 100, 0)!
    expect(r.from).toBeLessThan(80)
    expect(r.to).toBeGreaterThan(90.5)
    expect(r.to).toBeLessThan(200)
    expect(r.back).toBe(true)
    expect(startReplay(was(deaths), DEMO, 'plants', 56, 0)!.back).toBe(false)
  })

  it('never goes back past today in a live garden', () => {
    expect(startReplay(was(deaths), DEMO, 'plants', 85, 85)!.from).toBeGreaterThan(85)
    expect(startReplay(was(deaths), DEMO, 'plants', 110, 110)).toBeNull()
  })

  it('has nothing to show when nobody died before the harvest', () => {
    expect(startReplay(was([died('c', 200)]), DEMO, 'plants', 10, 0)).toBeNull()
  })

  it('counts who was saved, but not who dies at the same time anyway', () => {
    expect(savedFrom(deaths, [died('b', 90.6), died('c', 200)]).map((d) => d.id)).toEqual(['a'])
    expect(savedFrom(deaths, []).map((d) => d.id)).toEqual(['a', 'b'])
  })

  it('notices plants that were dead a moment ago, and ignores ones that were dug up', () => {
    expect(revivedAt(95, deaths, [], [{ id: 'a' }, { id: 'b' }, { id: 'c' }])).toBe(2)
    expect(revivedAt(95, deaths, [], [{ id: 'b' }])).toBe(1)
    expect(revivedAt(70, deaths, [], [{ id: 'a' }])).toBe(0)
  })

  it('takes about ten seconds, and never less than a day a second', () => {
    expect(replaySpeed({ from: 0, to: 40 } as never)).toBeCloseTo(4)
    expect(replaySpeed({ from: 0, to: 5 } as never)).toBe(1)
  })
})
