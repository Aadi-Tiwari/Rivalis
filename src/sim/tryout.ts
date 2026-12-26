// Plays the season again with one idea, so advice is only given once it has worked.
import { harvestOf, type Change, type Idea, type Tried } from './advice.ts'
import type { GardenConfig, Hose, PlantSpec, Season } from './types.ts'

export interface Plot { plants: PlantSpec[]; config: GardenConfig }
export interface PlayJob extends Plot { hose: Hose }

/** Litres a week, over the weeks up to `end`. */
export const pouredIn = (s: Season, end = s.weeks.length) => s.weeks.slice(0, end).reduce((t, w) => t + w.supply - w.saved, 0) / end

/** Planting later means getting the weather those weeks usually have. */
function wait({ typical }: GardenConfig, weeks: number) {
  const usual = typical.map((_, i) => typical[(i + weeks) % typical.length])
  return { weather: usual, typical: usual }
}

export const withChange = ({ plants, config }: Plot, { plants: moved, later, ...rest }: Change): Plot => ({
  plants: moved ?? plants, config: { ...config, ...rest, ...(later && wait(config, later)) },
})

/** An idea with what it brought, from the season that was played with it. */
export const judged = (idea: Idea, season: Season, before: { harvest: number; litres: number }): Tried =>
  ({ ...idea, gain: harvestOf(season) - before.harvest, saves: before.litres - pouredIn(season) })
