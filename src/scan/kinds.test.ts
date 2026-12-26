import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { lensIn } from './exif.ts'
import { namesFor, plantsIn, search, typeOf, type Kind } from './kinds.ts'
import { best, vote } from './namer.ts'

const ANSWERS: Kind[] = [
  { id: 'lettuce-cos', name: 'Cos lettuce', like: 'lettuce', of: 'lettuce' },
  { id: 'lettuce-red', name: 'Red leaf lettuce', like: 'lettuce', of: 'lettuce' },
  { id: 'radish', name: 'Radish', like: 'radish' },
  { id: 'zinnia', name: 'Zinnia', like: 'marigold' },
  { id: 'nothing', name: 'Not a plant', like: 'grass' },
]

describe('best', () => {
  it('adds the types of one plant up before it compares plants', () => {
    const [first, second] = best(ANSWERS, [0.25, 0.25, 0.4, 0.05, 0.05])
    expect(first).toMatchObject({ id: 'lettuce', name: 'Lettuce', sure: 0.5 })
    expect(second).toMatchObject({ id: 'radish', sure: 0.4 })
  })

  it('names the type when that is clear, and never answers with soil', () => {
    const guesses = best(ANSWERS, [0.38, 0.02, 0.05, 0.05, 0.5])
    expect(guesses[0]).toMatchObject({ id: 'lettuce-cos', name: 'Cos lettuce' })
    expect(guesses.map((g) => g.id)).not.toContain('nothing')
  })
})

describe('vote', () => {
  const said = (kind: number, sure: number, of: number) => Array.from({ length: of }, (_, k) => (k === kind ? sure : (1 - sure) / (of - 1)))

  it('stays as sure as its looks however many plants it knows', () => {
    for (const of of [5, 33, 340]) expect(vote([1, 1, 1].map((weight) => ({ p: said(2, 0.9, of), weight })))[2]).toBeCloseTo(0.9, 1)
  })
  it('is not sure when the looks disagree', () => {
    const p = vote([{ p: said(1, 0.95, 340), weight: 1 }, { p: said(2, 0.95, 340), weight: 1 }])
    expect(Math.max(...p)).toBeLessThan(0.5)
  })
})

describe('search', () => {
  const all = plantsIn(ANSWERS)
  it('lists a plant with types once, and its types too', () => {
    expect(all.map((k) => k.name)).toEqual(['Cos lettuce', 'Lettuce', 'Radish', 'Red leaf lettuce', 'Zinnia'])
  })
  it('puts names that start with what was typed first', () => {
    expect(search(all, 'lett').map((k) => k.name)).toEqual(['Lettuce', 'Cos lettuce', 'Red leaf lettuce'])
    expect(search(all, 'orchid')).toEqual([])
  })
  it('knows a plant by its other names', () => {
    const more = [...all, { id: 'zucchini', name: 'Zucchini', also: 'Courgette', like: 'squash' as const }]
    expect(search(more, 'courg').map((k) => k.name)).toEqual(['Zucchini'])
  })
})

describe('namesFor', () => {
  const [cos, , radish] = ANSWERS
  const plain: Kind = { id: 'lettuce', name: 'Lettuce', like: 'lettuce' }
  const group = (kind: Kind, look: string) => ({ kind, look })

  it('tells two groups of one plant apart by how they look', () => {
    expect(namesFor([group(plain, 'dark red'), group(plain, 'frilly pale green'), group(radish, 'green')])).toEqual(['Dark red lettuce', 'Pale green lettuce', 'Radish'])
    expect(namesFor([group(cos, 'upright pale green'), group(cos, 'dark green')])).toEqual(['Pale green lettuce', 'Dark green lettuce'])
    expect(namesFor([group(plain, 'frilly green'), group(plain, 'green')])).toEqual(['Frilly green lettuce', 'Green lettuce'])
    const onion: Kind = { id: 'onion', name: 'Onion', like: 'onion' }
    expect(namesFor([group(onion, 'frilly green'), group(onion, 'green')])).toEqual(['Onion', 'Onion'])
    // Also when one of them is called by its type.
    expect(namesFor([group(plain, 'pale green'), group(plain, 'dark red'), group(cos, 'frilly pale green'), group(cos, 'green')])).toEqual(['Pale green lettuce', 'Dark red lettuce', 'Frilly pale green lettuce', 'Green lettuce'])
  })
})

/** The start of a JPEG with one Exif block that says 26 mm. */
function jpeg(little: boolean, mm: number) {
  const v = new DataView(new ArrayBuffer(80))
  const tiff = 12
  v.setUint16(0, 0xffd8); v.setUint16(2, 0xffe1); v.setUint16(4, 70); v.setUint32(6, 0x45786966)
  v.setUint16(tiff, little ? 0x4949 : 0x4d4d); v.setUint16(tiff + 2, 42, little); v.setUint32(tiff + 4, 8, little)
  v.setUint16(tiff + 8, 1, little); v.setUint16(tiff + 10, 0x8769, little); v.setUint16(tiff + 12, 4, little); v.setUint32(tiff + 14, 1, little); v.setUint32(tiff + 18, 26, little)
  v.setUint16(tiff + 26, 1, little); v.setUint16(tiff + 28, 0xa405, little); v.setUint16(tiff + 30, 3, little); v.setUint32(tiff + 32, 1, little); v.setUint16(tiff + 36, mm, little)
  return new Blob([v])
}

describe('lensIn', () => {
  it('reads the focal length in either byte order', async () => {
    expect(await lensIn(jpeg(true, 26))).toBe(26)
    expect(await lensIn(jpeg(false, 40))).toBe(40)
  })
  it('says nothing about a photo without one', async () => {
    expect(await lensIn(jpeg(true, 0))).toBeUndefined()
    expect(await lensIn(new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 0])]))).toBeUndefined()
    expect(await lensIn(new Blob(['not a photo']))).toBeUndefined()
  })
})

it('a red, a cos and a frilly lettuce each get their own picture, and a cabbage never gets one of them', () => {
  const plain = { id: 'lettuce', name: 'Lettuce', like: 'lettuce' } as const
  const type = (id: string) => ({ id, name: id, like: 'lettuce', of: 'lettuce' }) as const
  expect(typeOf(plain, 'frilly dark red')).toBe('lettuce-red')
  expect(typeOf(plain, 'upright pale green')).toBe('lettuce-cos')
  expect(typeOf(plain, 'frilly pale green')).toBe('lettuce-frilly')
  expect(typeOf(plain, 'green')).toBeUndefined()
  expect(typeOf(type('lettuce-cos'), 'dark red')).toBe('lettuce-red')
  // It took a green plant for a red type: the camera knows better.
  expect(typeOf(type('lettuce-red'), 'upright green')).toBe('lettuce-cos')
  // In the list of names there is no photo to go by.
  expect(typeOf(type('lettuce-red'))).toBe('lettuce-red')
  expect(typeOf({ id: 'cabbage-red', name: 'Red cabbage', like: 'cabbage', of: 'cabbage' }, 'purple')).toBe('cabbage-red')
  expect(typeOf({ id: 'chard', name: 'Chard', like: 'chard' }, 'dark red')).toBeUndefined()
})

it('every type has a model, a picture and its moving portraits', () => {
  for (const type of ['lettuce-cos', 'lettuce-red', 'lettuce-frilly', 'lettuce-head', 'cabbage-red']) {
    for (const file of [`models/${type}.glb`, `thumbs/${type}.webp`, ...['', '-dry'].flatMap((s) => ['faces', 'portraits'].flatMap((f) => [`${f}/${type}${s}.webp`, `${f}/${type}${s}.mp4`]))]) {
      expect(existsSync(`public/${file}`), file).toBe(true)
    }
  }
})
