import type { WeatherWeek } from '../sim/types.ts'

/** A drought at full strength leaves a fifth of the water. After five weeks of that everything is as dry as it gets. */
const DRIES = 0.25
/** With water again it takes about a month to look fresh. Real rain is quicker. */
const [RECOVERS, RAINED] = [0.25, 0.4]
/** Millimetres in a week that end a dry spell for the trees and the grass. */
const RAINY = 20

/** How dried out the yard is at a moment in the season, 0 to 1. Short weeks add up, so it changes a little every day and never all at once. */
export function driedOut(weeks: { supply: number }[], weather: WeatherWeek[], usual: number, time: number): number {
  let dry = 0
  for (let k = 0; k < weeks.length && k * 7 < time; k++) {
    const short = 1 - weeks[k].supply / usual
    const change = weather[k].rain >= RAINY ? -RAINED : short > 0.05 ? short * DRIES : -RECOVERS
    dry = Math.min(1, Math.max(0, dry + change * Math.min(1, time / 7 - k)))
  }
  return dry
}

const part = (dry: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (dry - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** What dries first: the soil and the short roots of the grass, then the leaves lose their colour, and at last they die and fall. */
export const stages = (dry: number) => ({ soil: part(dry, 0, 0.3), lawn: part(dry, 0.03, 0.42), leaves: part(dry, 0.28, 0.68), dead: part(dry, 0.6, 1) })
