import { expect, test } from 'vitest'
import { BEDS } from './beds.ts'
import { growLawn, justEnough, lawnArea } from './lawn.ts'
import { SAMPLE_CONFIG } from './sample.ts'

const { weather, latitude } = SAMPLE_CONFIG
const run = (litres: number) => growLawn(weather, latitude, BEDS, litres)

test('a dry lawn goes brown and sleeps, a watered one stays green', () => {
  expect(run(0).at(-1)!.health).toBeLessThan(0.3)
  expect(run(0).every((p) => p.alive)).toBe(true)
  const enough = justEnough(weather, latitude, BEDS)
  expect(run(enough).every((p) => p.health > 0.75)).toBe(true)
  expect(run(enough - 40).every((p) => p.health > 0.75)).toBe(false)
})

test('its thirst is the whole lawn, not one tuft', () => {
  const week = run(500)[5]
  const mm = week.thirst / lawnArea(BEDS)
  expect(mm).toBeGreaterThan(20)
  expect(mm).toBeLessThan(80)
})

test('a drought that cuts the tap turns the lawn brown, and it greens up again after', () => {
  const enough = justEnough(weather, latitude, BEDS)
  const lawn = growLawn(weather, latitude, BEDS, weather.map((_, week) => (week >= 6 && week < 14 ? enough * 0.2 : enough)))
  expect(lawn[5].health).toBeGreaterThan(0.75)
  expect(lawn[13].health).toBeLessThan(0.4)
  expect(lawn.at(-1)!.health).toBeGreaterThan(lawn[13].health)
})
