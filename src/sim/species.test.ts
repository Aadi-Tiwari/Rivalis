import { expect, test } from 'vitest'
import water from '../data/water-check.json'
import { drinking, soilCapacity } from './grow.ts'
import { ESTIMATED, SPECIES } from './species.ts'
import type { PlantState, SpeciesId } from './types.ts'

/** Copied from FAO Irrigation and Drainage Paper 56: Kc mid (Table 12), shallowest root depth in metres and p (Table 22). */
const FAO: Partial<Record<SpeciesId, [number, number, number]>> = {
  tomato: [1.15, 0.7, 0.4], pepper: [1.05, 0.5, 0.3], eggplant: [1.05, 0.7, 0.45], lettuce: [1, 0.3, 0.3], cabbage: [1.05, 0.5, 0.45],
  spinach: [1, 0.3, 0.2], carrot: [1.05, 0.5, 0.35], beet: [1.05, 0.6, 0.5], radish: [0.9, 0.3, 0.3], onion: [1.05, 0.3, 0.3],
  beans: [1.05, 0.5, 0.45], peas: [1.15, 0.6, 0.35], cucumber: [1, 0.7, 0.5], squash: [1, 1, 0.35], zucchini: [0.95, 0.6, 0.5],
  watermelon: [1, 0.8, 0.4], strawberry: [0.85, 0.2, 0.2], corn: [1.15, 0.8, 0.5], potato: [1.15, 0.4, 0.35], sweetpotato: [1.15, 1, 0.65],
  broccoli: [1.05, 0.4, 0.45], cauliflower: [1.05, 0.4, 0.45], celery: [1.05, 0.3, 0.2], garlic: [1, 0.3, 0.3], turnip: [1.1, 0.5, 0.5],
  melon: [0.85, 0.9, 0.45], blueberry: [1.05, 0.6, 0.5], mint: [1.15, 0.4, 0.4], clover: [0.9, 0.6, 0.5], grass: [0.95, 0.5, 0.4],
}

test('every crop the FAO lists has its numbers, and every other one is marked as an estimate', () => {
  for (const id of Object.keys(SPECIES) as SpeciesId[]) {
    const { kcMid, rootDepth, dryLimit } = SPECIES[id]
    if (FAO[id]) expect([kcMid, rootDepth, dryLimit], id).toEqual(FAO[id])
    else expect(ESTIMATED, id).toContain(id)
  }
})

test('a drying plant slows down as in example 37 of the FAO paper: 67 of 160 mm gone is 0.97', () => {
  // p is 0.4 there, as it is for a tomato.
  const p = { species: 'tomato' } as PlantState
  expect(drinking(p, (soilCapacity(p) * (160 - 67)) / 160)).toBeCloseTo(0.97, 2)
})

test('a tomato drinks as much as real ones were measured to', () => {
  expect(water.inches).toBeGreaterThan(water.measured.low)
  expect(water.inches).toBeLessThan(water.measured.high)
  expect(water.day).toBeGreaterThanOrEqual(water.measured.day[0])
  expect(water.day).toBeLessThanOrEqual(water.measured.day[1])
})
