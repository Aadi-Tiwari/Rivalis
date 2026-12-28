import { expect, it } from 'vitest'
import saved from '../data/harvest-check.json'
import { CHECKED, FITTED, gap, table } from './thirst-check.ts'

const [fitted, checked] = [table(FITTED), table(CHECKED)]

it('costs a thirsty crop about the harvest the FAO says it does', () => {
  expect(gap(fitted)).toBeLessThan(0.05)
  // Crops the growth rule was not fitted on.
  expect(gap(checked)).toBeLessThan(0.08)
  for (const { cells } of [...fitted, ...checked]) for (const c of cells) if (c.water < 0.45) expect(Math.abs(c.harvest - c.book)).toBeLessThan(0.14)
})

it('costs more harvest the less water there is', () => {
  for (const { cells } of [...fitted, ...checked]) expect(cells.map((c) => c.harvest)).toEqual(cells.map((c) => c.harvest).toSorted((a, b) => a - b))
})

it('says on the page what the check found', () => {
  expect([saved.fitted, saved.checked]).toEqual([gap(fitted), gap(checked)].map((v) => Math.round(v * 1000) / 1000))
})
