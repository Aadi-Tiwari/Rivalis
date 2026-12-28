import { expect, test } from 'vitest'
import { AGENTS } from './sim/agents.ts'
import { harvestOf } from './sim/advice.ts'
import { foodIn } from './sim/everyday.ts'
import { SEASON, runSeason } from './sim/season.ts'
import { reaches } from './sim/sprinklers.ts'
import { pouredIn } from './sim/tryout.ts'
import type { Hose } from './sim/types.ts'
import { wholeYear } from './sim/weather.ts'
import { winner } from './sim/winner.ts'
import { DEMO } from './store.ts'

const config = { latitude: DEMO.latitude, ...wholeYear('2024'), weeklyWater: DEMO.weeklyWater, watering: DEMO.watering, troubles: DEMO.troubles }
const run = (hose: Hose, swaps: boolean) => {
  const season = runSeason(DEMO.plants, config, { hose, swaps })
  return { id: hose, harvest: Math.round(harvestOf(season, SEASON)), food: foodIn(season), water: Math.round(pouredIn(season, SEASON)), season }
}

test('the garden people see first says the same thing in harvest, food and water', () => {
  const [ours, same] = [run(AGENTS, DEMO.canMove), run('equal', false)]
  expect(winner([ours, same])).toBe(AGENTS)
  expect(ours.food).toBeGreaterThan(same.food)
  expect(ours.water).toBeLessThan(same.water)
})
test('it is a usual result, not a lucky one', () => {
  const [ours, same] = [run(AGENTS, DEMO.canMove), run('equal', false)]
  expect(Math.abs(ours.harvest - 57)).toBeLessThanOrEqual(6)
  expect(Math.abs(same.harvest - 33)).toBeLessThanOrEqual(6)
})
test('every plant in it stands under a sprinkler', () => {
  for (const p of DEMO.plants) expect(DEMO.watering.sprinklers.some((s) => reaches(s, p)), p.id).toBe(true)
})
