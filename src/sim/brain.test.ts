import { expect, test } from 'vitest'
import { BEDS } from './beds.ts'
import checks from './brain.check.json'
import { settle } from './brain.ts'
import { runSeason, thoughtsAt } from './season.ts'
import { coverBeds } from './sprinklers.ts'
import type { PlantSpec, Trouble } from './types.ts'
import { LATITUDE, summer } from './weather.ts'

/** Litres a week in the sprinkled check seasons. brain/export.py plays the same. */
const SPRINKLED = 300

test('the app runs the trained network exactly as it was trained', () => {
  let worst = 0
  for (const c of checks) {
    const plants = c.plants as PlantSpec[]
    const config = { latitude: LATITUDE, ...summer(c.year), weeklyWater: c.weeklyWater, troubles: [c.trouble as Trouble] }
    const watering = { control: 'auto' as const, byHand: false, sprinklers: coverBeds(BEDS, SPRINKLED), cans: {} }
    for (const [setup, litres] of [[config, c.litres], [{ ...config, weeklyWater: SPRINKLED, watering }, c.sprinkled]] as const) {
      const { weeks } = runSeason(plants, setup, { hose: 'brain', swaps: false })
      weeks.forEach((w, i) => plants.forEach((p, j) => { worst = Math.max(worst, Math.abs(w.litres[p.id] - litres[i][j])) }))
    }
  }
  expect(worst).toBeLessThan(0.01)
})

test('one price never hands out more than there is, or more than anyone asked for', () => {
  const all = [{ want: 5, worth: 1 }, { want: 1, worth: 8 }, { want: 9, worth: 2 }, { want: 0, worth: 0 }]
  const got = settle(all, 7)
  expect(got.reduce((a, b) => a + b)).toBeCloseTo(7)
  got.forEach((l, i) => expect(l).toBeLessThanOrEqual(all[i].want + 1e-9))
  expect(settle(all, 100)).toEqual([5, 1, 9, 0])
})

test('looking inside a week shows the same decision the season made', () => {
  const c = checks[2]
  const config = { latitude: LATITUDE, ...summer(c.year), weeklyWater: c.weeklyWater, troubles: [c.trouble as Trouble] }
  const season = runSeason(c.plants as PlantSpec[], config, { hose: 'brain', swaps: false })
  for (const week of [0, 7, 17]) {
    const { thoughts, total, plants } = thoughtsAt(season, config, week)
    settle(thoughts, total).forEach((l, i) => expect(l).toBeCloseTo(season.weeks[week].litres[plants[i].id] ?? 0, 6))
    thoughts.forEach((t, i) => { if (plants[i].alive) expect(t.heard.reduce((a, b) => a + b)).toBeCloseTo(1, 6) })
  }
})
