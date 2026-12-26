import { describe, expect, it } from 'vitest'
import { SPECIES } from '../sim/species.ts'
import { heightOf, radiusOf } from '../sim/sun.ts'
import { seedling } from '../sim/grow.ts'
import { grownFrom, sizeWords } from './size.ts'

const planted = (species: 'lettuce' | 'tomato', size: ReturnType<typeof grownFrom>) => seedling({ id: 'a', species, x: 0, z: 0, ...size })

describe('grownFrom', () => {
  it('plants what the photo shows: as wide and as tall as it was measured', () => {
    const own = { wide: 0.2, tall: 0.2 }, p = planted('lettuce', grownFrom('lettuce', own, [own], 1))
    expect(2 * radiusOf(p) * p.wide!).toBeCloseTo(0.2, 2)
    expect(heightOf(p)).toBeCloseTo(0.2, 2)
  })

  it('makes every plant bigger when the bed turns out to be bigger', () => {
    const own = { wide: 0.1, tall: 0.1 }
    expect(grownFrom('lettuce', own, [own], 2).startSize).toBeCloseTo(2 * grownFrom('lettuce', own, [own], 1).startSize, 5)
  })

  it('never plants anything outside what its kind can be', () => {
    for (const wide of [0.001, 0.05, 0.5, 9]) {
      const { startSize, tall, wide: broad } = grownFrom('tomato', { wide, tall: wide * 5 }, [{ wide, tall: wide * 5 }], 1)
      expect(startSize).toBeGreaterThanOrEqual(0.1)
      expect(startSize).toBeLessThanOrEqual(1)
      expect(tall! * startSize * SPECIES.tomato.maxHeight).toBeLessThan(2.3)
      expect(broad).toBeLessThanOrEqual(1.3)
    }
  })

  it('keeps plants of one kind apart in size, but not one bad reading ten times as big', () => {
    const alike = [0.2, 0.22, 0.18, 0.21].map((wide) => ({ wide, tall: null }))
    const small = grownFrom('tomato', alike[2], alike, 1), big = grownFrom('tomato', { wide: 2, tall: null }, alike, 1)
    expect(small.startSize).toBeLessThan(grownFrom('tomato', alike[1], alike, 1).startSize)
    expect(big.startSize).toBeLessThan(2 * small.startSize)
    expect(small.tall).toBeUndefined()
  })
})

describe('sizeWords', () => {
  it('says the size in round numbers, and leaves out a height nobody can see', () => {
    expect(sizeWords([{ wide: 0.243, tall: 0.18 }], 1)).toBe('About 25 cm wide and 20 cm tall')
    expect(sizeWords([{ wide: 0.62, tall: null }], 2)).toBe('About 1.2 m wide')
    expect(sizeWords([], 1)).toBe('')
  })
})
