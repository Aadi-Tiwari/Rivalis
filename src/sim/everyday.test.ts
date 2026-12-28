import { describe, expect, it } from 'vitest'
import { cans, kilos, round } from './everyday.ts'
import { KILOS, foodOn } from './food.ts'
import type { PlantState } from './types.ts'

const plant = (change: Partial<PlantState>) => ({ id: 'a', species: 'tomato', x: 0, z: 0, size: 1, health: 1, alive: true, ...change }) as PlantState

describe('everyday units', () => {
  it('turns the published tables into kilos per plant', () => {
    // 165 pounds from 100 feet with a plant every 24 inches is 50 plants of 3.3 pounds.
    expect(KILOS.tomato).toBeCloseTo(1.497, 2)
    expect(KILOS.strawberry).toBeCloseTo(0.151, 2)
    expect(KILOS.lavender).toBeUndefined()
  })

  // Cornell published its own pounds per plant (Reiners, 2017). Home harvests vary a lot, so only the size has to agree.
  it.each([['cabbage', 2], ['carrot', 1 / 8], ['beet', 5 / 16], ['cauliflower', 1.75], ['sweetpotato', 2], ['potato', 2.5], ['spinach', 1 / 8], ['turnip', 7 / 16], ['broccoli', 19 / 16], ['beans', 1 / 4]] as const)(
    '%s is in the same range as a second source', (id, pounds) => {
      const ours = KILOS[id]! / 0.45359
      expect(ours / pounds).toBeGreaterThan(0.15)
      expect(ours / pounds).toBeLessThan(3)
    })

  it('counts half a harvest for a plant that got halfway, and nothing for a dead one', () => {
    expect(foodOn([plant({ size: 0.5 })])).toBeCloseTo(KILOS.tomato! / 2)
    expect(foodOn([plant({ alive: false }), plant({ species: 'fern' })])).toBe(0)
  })

  it('says it the way people do', () => {
    expect([kilos(2.44), kilos(162.3), kilos(80_900), cans(9), cans(275)]).toEqual(['2.4 kg', '162 kg', '81 tonnes', '1 watering can', '28 watering cans'])
    expect([round(924), round(5380), round(18_480), round(9_240_000)]).toEqual(['924', '5,380', '18,000', '9.2 million'])
  })
})
