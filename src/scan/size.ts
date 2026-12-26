import { SPECIES } from '../sim/species.ts'
import type { SpeciesId } from '../sim/types.ts'

/** Metres, as measured in the photo. */
export interface Measured { wide: number; tall: number | null }

const between = (low: number, v: number, high: number) => Math.min(high, Math.max(low, v))
/** The usual one of a group. A broad plant counts for more than a scrap of leaf that got a marker of its own. */
function usual(all: Measured[], of: (m: Measured) => number): number {
  const sorted = all.toSorted((a, b) => of(a) - of(b)), half = sorted.reduce((t, m) => t + m.wide, 0) / 2
  let sum = 0
  return of(sorted.find((m) => (sum += m.wide) >= half)!)
}
/** Those whose height shows. */
const seen = (all: Measured[]) => all.filter((m) => m.tall !== null)

/**
 * What a plant measured in a photo is in the garden: how grown it is, and how tall and broad for its kind at that size.
 * One reading can be off, because leaves overlap, so each plant is pulled halfway to the usual one of those that look like it.
 */
export function grownFrom(species: SpeciesId, own: Measured, alike: Measured[], scale: number): { startSize: number; tall?: number; wide: number } {
  const s = SPECIES[species]
  const typical = usual(alike, (m) => m.wide), high = seen(alike)
  const wide = Math.sqrt(between(0.5 * typical, own.wide, 2 * typical) * typical) * scale
  const tallest = high.length ? usual(high, (m) => m.tall!) : null
  const tall = tallest && Math.sqrt(between(0.5 * tallest, own.tall ?? tallest, 2 * tallest) * tallest) * scale
  const startSize = between(0.1, wide / (2 * s.maxRadius), 1)
  return {
    startSize, wide: between(0.8, wide / (2 * s.maxRadius * startSize), 1.3),
    ...(tall !== null && { tall: between(0.65, tall / (s.maxHeight * startSize), 1.4) }),
  }
}

/** "About 25 cm wide and 18 cm tall." The usual one of the group, rounded, because it is an estimate. */
export function sizeWords(alike: Measured[], scale: number): string {
  if (!alike.length) return ''
  const cm = (m: number) => (m < 1 ? `${Math.max(5, Math.round((m * 100) / 5) * 5)} cm` : `${m.toFixed(1)} m`)
  const wide = cm(usual(alike, (m) => m.wide) * scale), high = seen(alike)
  return high.length ? `About ${wide} wide and ${cm(usual(high, (m) => m.tall!) * scale)} tall` : `About ${wide} wide`
}
