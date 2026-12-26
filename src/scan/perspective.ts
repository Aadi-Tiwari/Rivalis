import type { Bed } from '../sim/beds.ts'
import type { Position } from '../sim/types.ts'

/** A point in a photo, as fractions of its width and height. */
export interface Spot { u: number; v: number }
/** Bed corners in the photo: back left, back right, front right, front left. */
export type Corners = [Spot, Spot, Spot, Spot]
/** What the photo file says about the camera. */
export interface Lens { /** Focal length as it would be on 35 mm film. Phones are usually 24 to 28. */ mm?: number }

/**
 * Turns a point in the photo into a place in the bed, undoing the camera's perspective.
 * A flat rectangle seen from any angle is a projective map of the unit square (Heckbert 1989).
 */
function lens([a, b, c, d]: Corners) {
  const sx = a.u - b.u + c.u - d.u
  const sy = a.v - b.v + c.v - d.v
  const dx1 = b.u - c.u, dx2 = d.u - c.u, dy1 = b.v - c.v, dy2 = d.v - c.v
  const det = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / det
  const h = (dx1 * sy - sx * dy1) / det
  return [b.u - a.u + g * b.u, d.u - a.u + h * d.u, a.u, b.v - a.v + g * b.v, d.v - a.v + h * d.v, a.v, g, h, 1]
}

export function photoToBed(corners: Corners, bed: Bed): (spot: Spot) => Position {
  const m = lens(corners)
  return ({ u, v }) => {
    const A = m[0] - m[6] * u, B = m[1] - m[7] * u, C = u - m[2]
    const D = m[3] - m[6] * v, E = m[4] - m[7] * v, F = v - m[5]
    const k = A * E - B * D
    return {
      x: bed.x + ((C * E - B * F) / k - 0.5) * bed.width,
      z: bed.z + ((A * F - C * D) / k - 0.5) * bed.depth,
    }
  }
}

/** The other way round: where a place in the bed shows up in the photo. */
export function bedToPhoto(corners: Corners, bed: Bed): (at: Position) => Spot {
  const m = lens(corners)
  return ({ x, z }) => {
    const s = (x - bed.x) / bed.width + 0.5, t = (z - bed.z) / bed.depth + 0.5
    const k = m[6] * s + m[7] * t + 1
    return { u: (m[0] * s + m[1] * t + m[2]) / k, v: (m[3] * s + m[4] * t + m[5]) / k }
  }
}

export const insideBed = (p: Position, bed: Bed) =>
  Math.abs(p.x - bed.x) <= bed.width / 2 && Math.abs(p.z - bed.z) <= bed.depth / 2

/** Lenses are named for a 36 by 24 mm film, which is this far across. */
const FILM = 43.27
/** What most phones have, and how far a real one may be from it, as a share. */
const USUAL = 27, SPREAD = 0.25
/** People slip by about this much of the photo when they mark a corner. */
const SLIP = 0.006
/** How far above the soil the camera was, in metres, for somebody standing by a raised bed. */
const STANDING = 1.25

/** The two sides of the bed and its back left corner as the camera saw them, for a lens of this length. */
function sides(corners: Corners, w: number, h: number, mm: number) {
  const m = lens(corners)
  const f = (mm / FILM) * Math.hypot(w, h)
  const ray = (i: number) => [(m[i] - 0.5 * m[6 + i]) * (w / f), (m[3 + i] - 0.5 * m[6 + i]) * (h / f), m[6 + i]]
  return [ray(0), ray(1), ray(2)]
}
const size = (a: number[]) => Math.hypot(...a)
const dot = (a: number[], b: number[]) => a.reduce((t, v, i) => t + v * b[i], 0)

/** Which lens it probably was. In a real rectangle the sides meet at a right angle, and only one lens makes that so. */
function lensOf(corners: Corners, w: number, h: number): number {
  const skew = (c: Corners, mm: number) => { const [a, b] = sides(c, w, h, mm); return dot(a, b) / size(a) / size(b) }
  let best = { cost: Infinity, mm: USUAL }
  for (let step = -20; step <= 20; step++) {
    const mm = USUAL * Math.exp(step / 20)
    const now = skew(corners, mm)
    // Seen nearly straight on, a tiny slip of a corner swings the angle a lot. Then the usual lens counts for more.
    let shaky = 1e-9
    corners.forEach((_, i) => (['u', 'v'] as const).forEach((side) => {
      const moved = corners.map((c, n) => (n === i ? { ...c, [side]: c[side] + 0.001 } : c)) as Corners
      shaky += (((skew(moved, mm) - now) / 0.001) * SLIP) ** 2
    }))
    const cost = (step / 20 / SPREAD) ** 2 + now ** 2 / shaky
    if (cost < best.cost) best = { cost, mm }
  }
  return best.mm
}

/**
 * The bed's shape and a guess at its size in metres. The shape is geometry. The size is a guess, because a big bed far
 * away and a small bed up close make the same photo: it takes the camera to be where a standing person holds a phone.
 */
export function measureBed(corners: Corners, w: number, h: number, { mm }: Lens = {}): { width: number; depth: number } {
  // A very wide lens bends straight lines, and the sums no longer hold for either of them.
  const [across, back, corner] = sides(corners, w, h, mm && mm >= 18 ? mm : lensOf(corners, w, h))
  const up = [across[1] * back[2] - across[2] * back[1], across[2] * back[0] - across[0] * back[2], across[0] * back[1] - across[1] * back[0]]
  const metres = STANDING / (Math.abs(dot(up, corner)) / size(up))
  const width = size(across) * metres, depth = size(back) * metres
  return Number.isFinite(width * depth) && depth > 0 ? { width, depth } : { width: 2.4, depth: 1.2 }
}

/** How far down a phone points when somebody takes in the ground in front of them. */
const TILT = Math.PI / 4

/** Without corners the ground is taken to be flat, seen by somebody standing. Good enough to tell near from far. */
export function openGround(w: number, h: number, { mm = USUAL }: Lens = {}): (spot: Spot) => Position {
  const f = (mm / FILM) * Math.hypot(w, h)
  return ({ u, v }) => {
    const [x, y] = [((u - 0.5) * w) / f, ((v - 0.5) * h) / f]
    const down = Math.max(0.2, y * Math.cos(TILT) + Math.sin(TILT)), out = Math.cos(TILT) - y * Math.sin(TILT)
    return { x: (STANDING * x) / down, z: (-STANDING * out) / down }
  }
}

export interface Ground {
  /** Whether this spot is ground we are looking at. */
  has: (spot: Spot) => boolean
  /** How long a metre is there, as a share of the photo's height. */
  metre: (spot: Spot) => number
}

export function groundOf(corners: Corners | null, w: number, h: number, seen: Lens = {}): Ground {
  const flat = openGround(w, h, seen)
  const across = (to: (s: Spot) => Position) => (spot: Spot) => {
    const [a, b] = [to(spot), to({ ...spot, u: spot.u + 0.02 })]
    return (0.02 * w) / h / Math.max(1e-6, Math.hypot(b.x - a.x, b.z - a.z))
  }
  if (!corners) return { has: () => true, metre: across(flat) }
  const bed = { x: 0, z: 0, ...measureBed(corners, w, h, seen) }
  const edges = corners.map((c, i) => [corners[(i + 3) % 4], c])
  return {
    // Leaves hang over the edge, so the outline gets a little slack.
    has: ({ u, v }) => edges.every(([a, b]) => ((b.u - a.u) * (v - a.v) - (b.v - a.v) * (u - a.u)) / Math.hypot(b.u - a.u, b.v - a.v) > -0.012),
    metre: across(photoToBed(corners, bed)),
  }
}
