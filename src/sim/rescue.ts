// Looks for a way to keep plants alive that are going to die. It adds one fix at a time, plays the season with each,
// and stops when nobody dies or nothing helps any more.
import { harvestOf, ideasFor, type Change, type Idea } from './advice.ts'
import type { Bed } from './beds.ts'
import { foodIn } from './everyday.ts'
import { SEASON } from './season.ts'
import { troubledWeather } from './trouble.ts'
import { pouredIn, withChange, type PlayJob, type Plot } from './tryout.ts'
import type { GardenConfig, Hose, Season } from './types.ts'

export interface Toll { dies: number; harvest: number; /** Kilos. */ food: number; litres: number }
export interface Rescue {
  steps: Idea[]
  /** All the steps together. */
  change: Change
  before: Toll
  after: Toll
}
/** Plays a season. Null when nobody is waiting for the answer any more. */
export type Play = (job: PlayJob) => Promise<Season | null>

const MOST_STEPS = 4
/** Nobody gets rescued by simply using far more water. */
const MOST_WATER = 2
/** Points a fix has to add, out of 150, before it is worth the work. */
const WORTH_IT = 2

const lost = (s: Season) => s.weeks.at(-1)!.plants.filter((p) => !p.alive).length
/** Being alive counts for half as much as a full harvest. */
const worth = (s: Season) => harvestOf(s) + 50 * (1 - lost(s) / s.layout.length)
export const tollOf = (s: Season): Toll => ({ dies: lost(s), harvest: harvestOf(s), food: foodIn(s), litres: pouredIn(s) })

const toHarvest = (c: GardenConfig): GardenConfig => ({ ...c, weather: c.weather.slice(0, SEASON), typical: c.typical.slice(0, SEASON) })

export async function findRescue({ plants, config, hose, beds, canWait }: Plot & { hose: Hose; beds: Bed[]; canWait: boolean }, play: Play): Promise<Rescue | null> {
  // The full rehearsal is slow, so the search asks the network alone. The answer is checked the slow way at the end.
  let quick: Hose = hose === 'rehearsed' ? 'brain' : hose
  const run = (plot: Plot, how: Hose) => play({ plants: plot.plants, config: toHarvest(plot.config), hose: how })
  let at: Plot = { plants, config }
  const [before, start] = await Promise.all([run(at, hose), run(at, quick)])
  if (!before || !start) return null
  // Now and then only the slow way loses anyone. Then the search has to go the slow way too.
  if (!lost(start)) quick = hose
  let now = lost(start) ? start : before
  let steps: Idea[] = []
  let change: Change = {}

  while (steps.length < MOST_STEPS && lost(now)) {
    const here = toHarvest(at.config)
    const waited = steps.some((s) => s.kind === 'later')
    const ideas = ideasFor({ layout: at.plants, beds, config: here, season: now, weather: troubledWeather(here), week: 0, year: canWait && !waited ? at.config.typical : undefined })
    let best: { idea: Idea; season: Season } | null = null
    // Turning the tap up is the last resort. In a drought it is not among the ideas at all.
    const lastResort = ideas.filter((i) => i.kind === 'supply' && i.change.weeklyWater! <= MOST_WATER * config.weeklyWater)
    for (const round of [ideas.filter((i) => i.kind !== 'supply'), lastResort]) {
      const seasons = await Promise.all(round.map((i) => run(withChange(at, i.change), quick)))
      for (const [i, season] of seasons.entries()) {
        if (!season) return null
        if (worth(season) >= (best ? worth(best.season) : worth(now) + WORTH_IT)) best = { idea: round[i], season }
      }
      if (best) break
    }
    if (!best) break
    at = withChange(at, best.idea.change)
    now = best.season
    // Covers for three more plants, or a bit more water still, belong to the job that is already on the list.
    const same = steps.find((s) => s.kind === best.idea.kind && s.kind !== 'move')
    steps = [...steps.filter((s) => s !== same), { ...best.idea, helps: [...new Set([...(same?.helps ?? []), ...best.idea.helps])] }]
    change = { ...change, ...best.idea.change }
  }
  if (!steps.length) return null
  const checked = await run(at, hose)
  if (!checked || worth(checked) < worth(before) + WORTH_IT) return null
  return { steps, change, before: tollOf(before), after: tollOf(checked) }
}
