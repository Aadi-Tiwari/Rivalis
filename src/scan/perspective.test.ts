import { describe, expect, it } from 'vitest'
import { groundOf, insideBed, measureBed, openGround, photoToBed, sizeUp, type Corners } from './perspective.ts'

const bed = { x: 0, z: 0, width: 2.4, depth: 1.2 }

/** A pinhole camera looking down at the bed, used as the ground truth. */
function camera(x: number, z: number) {
  const height = 1.7, back = 2.2, tilt = 0.6
  const y = -height, d = z - back
  const depth = -d * Math.cos(tilt) - y * Math.sin(tilt)
  const up = y * Math.cos(tilt) - d * Math.sin(tilt)
  return { u: 0.5 + (0.9 * x) / depth, v: 0.5 - (0.9 * up) / depth }
}
const corners: Corners = [camera(-1.2, -0.6), camera(1.2, -0.6), camera(1.2, 0.6), camera(-1.2, 0.6)]

describe('photoToBed', () => {
  it('finds where a plant really stands from where it is in the photo', () => {
    const toBed = photoToBed(corners, bed)
    for (const [x, z] of [[0, 0], [-0.9, -0.4], [1.1, 0.5], [0.3, -0.55]]) {
      const found = toBed(camera(x, z))
      expect(found.x).toBeCloseTo(x, 6)
      expect(found.z).toBeCloseTo(z, 6)
    }
  })

  it('works when the bed is seen straight from above', () => {
    const flat: Corners = [{ u: 0.1, v: 0.2 }, { u: 0.9, v: 0.2 }, { u: 0.9, v: 0.8 }, { u: 0.1, v: 0.8 }]
    expect(photoToBed(flat, bed)({ u: 0.5, v: 0.5 }).x).toBeCloseTo(0)
    expect(photoToBed(flat, bed)({ u: 0.9, v: 0.8 }).z).toBeCloseTo(0.6)
  })

  it('knows a tap on the lawn is outside the bed', () => {
    expect(insideBed(photoToBed(corners, bed)(camera(1.6, 0)), bed)).toBe(false)
  })
})

/** A bed as a real camera sees it: this lens, a 4:3 photo, held this high and turned a little to the side. */
function shoot(width: number, depth: number, mm: number, { height = 1.25, away = 1.6, turn = 0.3 } = {}): Corners {
  const f = (mm / 43.27) * 5, tilt = Math.atan2(height, away)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const [x0, z0] = [(a * width) / 2, (b * depth) / 2]
    const [x, z] = [x0 * Math.cos(turn) - z0 * Math.sin(turn), x0 * Math.sin(turn) + z0 * Math.cos(turn) - away]
    const far = -z * Math.cos(tilt) + height * Math.sin(tilt), down = height * Math.cos(tilt) + z * Math.sin(tilt)
    return { u: 0.5 + (f * x) / far / 4, v: 0.5 + (f * down) / far / 3 }
  }) as Corners
}

describe('measureBed', () => {
  it('reads the shape and size off the photo when the lens and the height are what it takes them for', () => {
    for (const [width, depth] of [[1.2, 1.2], [2.4, 1.2], [1, 2]]) {
      const size = measureBed(shoot(width, depth, 27), 4, 3, { mm: 27 })
      expect(size.width).toBeCloseTo(width, 3)
      expect(size.depth).toBeCloseTo(depth, 3)
    }
  })

  it('keeps the shape right from any height, though the size is then wrong', () => {
    const size = measureBed(shoot(2, 1, 27, { height: 1.7, away: 2.2 }), 4, 3, { mm: 27 })
    expect(size.width / size.depth).toBeCloseTo(2, 2)
    expect(size.width).toBeLessThan(1.6)
  })

  it('finds the shape within a tenth for a phone photo that does not say which lens', () => {
    for (const mm of [24, 26, 28]) {
      const size = measureBed(shoot(2.4, 1.2, mm), 4, 3)
      expect(Math.abs(size.width / size.depth / 2 - 1)).toBeLessThan(0.1)
    }
  })

  it('gives a size a person can work with even for a crossed outline', () => {
    const [a, b, c, d] = shoot(2, 1, 27)
    const size = measureBed([a, c, b, d], 4, 3)
    expect(Number.isFinite(size.width) && Number.isFinite(size.depth)).toBe(true)
  })
})

describe('open ground', () => {
  it('puts what is lower in the photo nearer, and spreads what is higher', () => {
    const to = openGround(4, 3)
    expect(to({ u: 0.5, v: 0.8 }).z).toBeGreaterThan(to({ u: 0.5, v: 0.3 }).z)
    const wide = (v: number) => to({ u: 0.7, v }).x - to({ u: 0.3, v }).x
    expect(wide(0.2)).toBeGreaterThan(wide(0.8))
  })

  it('takes the whole photo when no corners are marked, and only the bed when they are', () => {
    expect(groundOf(null, 4, 3).has({ u: 0.01, v: 0.02 })).toBe(true)
    const bedOnly = groundOf(corners, 4, 3)
    expect(bedOnly.has({ u: 0.01, v: 0.02 })).toBe(false)
    const middle = corners.reduce((t, c) => ({ u: t.u + c.u / 4, v: t.v + c.v / 4 }), { u: 0, v: 0 })
    expect(bedOnly.has(middle)).toBe(true)
  })
})

/** Where a point this high above the bed shows up, for the same camera as `shoot`. */
function above(x: number, high: number, z: number, mm: number, { height = 1.25, away = 1.6 } = {}) {
  const f = (mm / 43.27) * 5, tilt = Math.atan2(height, away), up = height - high, back = z - away
  const far = -back * Math.cos(tilt) + up * Math.sin(tilt), down = up * Math.cos(tilt) + back * Math.sin(tilt)
  return { u: 0.5 + (f * x) / far / 4, v: 0.5 + (f * down) / far / 3 }
}

describe('sizeUp', () => {
  const ground = groundOf(shoot(2.4, 1.2, 27, { turn: 0 }), 4, 3, { mm: 27 })
  it('reads the width and height of a plant within a tenth, wherever it stands in the bed', () => {
    for (const [x, z] of [[0, 0], [-0.9, -0.4], [0.8, 0.4]]) {
      for (const [wide, tall] of [[0.3, 0.25], [0.2, 0.6]]) {
        const foot = above(x, 0, z, 27), across = ((above(x + wide / 2, 0, z, 27).u - above(x - wide / 2, 0, z, 27).u) * 4) / 3
        const top = above(x, tall, z, 27).v, behind = above(x, 0, z - wide / 2, 27).v - above(x, 0, z + wide / 2, 27).v
        const size = sizeUp(ground, foot, across, Math.hypot(foot.v - top, behind))
        expect(Math.abs(size.wide / wide - 1)).toBeLessThan(0.1)
        expect(Math.abs(size.tall! / tall - 1)).toBeLessThan(0.1)
      }
    }
  })

  it('does not make up a height for a photo taken from straight above', () => {
    const flat = groundOf([{ u: 0.1, v: 0.2 }, { u: 0.9, v: 0.2 }, { u: 0.9, v: 0.8 }, { u: 0.1, v: 0.8 }], 4, 3, { mm: 27 })
    expect(sizeUp(flat, { u: 0.5, v: 0.5 }, 0.2, 0.2).tall).toBeNull()
  })
})
