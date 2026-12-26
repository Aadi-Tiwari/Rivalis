import { describe, expect, it } from 'vitest'
import { colourWord, cutUp, describe as traitsOf, gather, lab, leafColour, measure, shaded, split, spreads, unlike, withEdges } from './looks.ts'

const W = 160, H = 120
const SOIL = [96, 72, 54], GREEN = [120, 170, 70], RED = [92, 30, 48]

/** Soil with round plants on it, a little noise on top. */
function garden(plants: { x: number; y: number; r: number; colour: number[] }[]) {
  const data = new Uint8ClampedArray(W * H * 4)
  let dice = 7
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const [r, g, b] = plants.find((p) => Math.hypot(p.x - x, p.y - y) < p.r)?.colour ?? SOIL
      dice = (dice * 16807) % 2147483647
      const noise = (dice % 21) - 10
      data.set([r + noise, g + noise, b + noise, 255], (y * W + x) * 4)
    }
  }
  return measure(data, W, H, new Uint8Array(W * H).fill(1))
}

describe('leafColour', () => {
  it('knows green and red leaves from soil, wood and paving', () => {
    const leaf = (r: number, g: number, b: number) => leafColour(lab(r, g, b))
    expect([leaf(120, 170, 70), leaf(60, 90, 50), leaf(92, 30, 48), leaf(170, 200, 190)]).toEqual([true, true, true, true])
    expect([leaf(96, 72, 54), leaf(150, 120, 90), leaf(140, 140, 138), leaf(60, 45, 35), leaf(230, 230, 230)]).toEqual([false, false, false, false, false])
  })
})

const GREEN_LEAF = { light: 66, red: -26, yellow: 44 }

describe('finding looks', () => {
  it('keeps two plants of one colour apart when the network calls them by different names', () => {
    const leaf = { colour: GREEN_LEAF, busy: 0.3, upright: 0, seen: Float32Array.of(1, 0) }
    const cos = { ...leaf, named: Float32Array.of(1, 0) }, frilly = { ...leaf, named: Float32Array.of(0, 1) }
    expect(unlike(cos, cos)).toBe(0)
    expect(unlike(cos, frilly)).toBeGreaterThan(0.65)
  })

  it('puts green and red plants in two groups and leaves the soil out', () => {
    const plants = [30, 70, 110].flatMap((x) => [{ x, y: 35, r: 13, colour: GREEN }, { x, y: 85, r: 13, colour: RED }])
    const small = garden(plants)
    const owner = cutUp(small, 120)
    const all = traitsOf(small, owner)
    const patches = [...withEdges(all, all.flatMap((p, i) => (p.leafy > 0.3 && p.doubt < 0.5 ? [i] : []))).keys()].map((i) => all[i])
    const flat = new Float32Array(1).fill(1)
    const group = gather(patches.length, (a, b) => unlike({ ...patches[a], seen: flat, named: flat }, { ...patches[b], seen: flat, named: flat }), (i) => patches[i].pixels, 0.75)
    expect(new Set(group).size).toBe(2)
    const top = new Set(patches.flatMap((p, i) => (p.y < 60 ? [group[i]] : [])))
    const bottom = new Set(patches.flatMap((p, i) => (p.y > 60 ? [group[i]] : [])))
    expect([top.size, bottom.size]).toEqual([1, 1])
    expect([...top][0]).not.toBe([...bottom][0])
  })

  it('gives one marker to each plant that stands alone, and several to a long row', () => {
    const mask = (inside: (x: number, y: number) => boolean) => Uint8Array.from({ length: W * H }, (_, i) => Number(inside(i % W, Math.floor(i / W))))
    const three = split(mask((x, y) => [30, 80, 130].some((c) => Math.hypot(c - x, 60 - y) < 14)), W, H, 3)
    expect(three.map((c) => Math.round(c.x / 10) * 10).sort((a, b) => a - b)).toEqual([30, 80, 130])
    const row = split(mask((x, y) => x > 10 && x < 150 && Math.abs(y - 60) < 12), W, H, 3)
    expect(row.length).toBeGreaterThan(3)
    expect(row.length).toBeLessThan(9)
  })
})

describe('gather', () => {
  it('stops at the distance it is given', () => {
    const at = [0, 0.1, 0.2, 5, 5.1]
    const apart = (a: number, b: number) => Math.abs(at[a] - at[b])
    expect(gather(5, apart, () => 1, 1)).toEqual([0, 0, 0, 1, 1])
    expect(new Set(gather(5, apart, () => 1, 0.05)).size).toBe(5)
  })
})

describe('shaded', () => {
  it('knows shade from another plant', () => {
    expect(shaded(lab(60, 85, 35), lab(120, 170, 70), 8)).toBe(true)
    expect(shaded(lab(92, 30, 48), lab(120, 170, 70), 8)).toBe(false)
    expect(shaded(lab(118, 168, 70), lab(120, 170, 70), 8)).toBe(false)
  })
})

describe('colourWord', () => {
  it('says what a gardener would', () => {
    expect(colourWord(lab(92, 30, 48))).toBe('dark red')
    expect(colourWord(lab(170, 200, 90))).toBe('pale green')
    expect(colourWord(lab(45, 70, 35))).toBe('dark green')
  })
})

describe('spreads', () => {
  /** Leaves of one look (0), round ones, each with a hole in every fourth column and row where soil shows. */
  const leaves = (plants: { x: number; y: number; r: number }[], look = () => 0) => Int16Array.from({ length: W * H }, (_, i) => {
    const x = i % W, y = Math.floor(i / W), at = plants.findIndex((p) => Math.hypot(p.x - x, p.y - y) < p.r)
    return at < 0 || x % 4 === 0 || y % 4 === 0 ? -1 : look()
  })
  const mark = (x: number, y: number, reach: number) => ({ x, y, reach, look: 0, most: 60, gap: 2 })

  it('measures lacy leaves as wide as they reach, not as wide as the solid bit in the middle', () => {
    const [{ wide, high }] = spreads(leaves([{ x: 60, y: 60, r: 24 }]), W, [mark(61, 61, 3)])
    expect(wide).toBeGreaterThan(40)
    expect(wide).toBeLessThan(52)
    expect(Math.abs(high / wide - 1)).toBeLessThan(0.05)
  })

  it('leaves out a plant of the same look that nobody marked, on the other side of bare soil', () => {
    const [{ wide }] = spreads(leaves([{ x: 40, y: 60, r: 16 }, { x: 90, y: 60, r: 16 }]), W, [mark(41, 61, 3)])
    expect(wide).toBeLessThan(36)
  })

  it('shares out a closed row between the plants in it', () => {
    const row = Int16Array.from({ length: W * H }, (_, i) => (Math.abs(Math.floor(i / W) - 60) < 12 ? 0 : -1))
    const sizes = spreads(row, W, [20, 60, 100, 140].map((x) => mark(x, 60, 12)))
    for (const { wide } of sizes) expect(Math.abs(wide - 41)).toBeLessThan(6)
  })

  it('stays quick on a photo that is one big plant', () => {
    const began = performance.now()
    spreads(new Int16Array(560 * 420), 560, [{ ...mark(280, 210, 40), most: 400 }])
    expect(performance.now() - began).toBeLessThan(1000)
  })
})
