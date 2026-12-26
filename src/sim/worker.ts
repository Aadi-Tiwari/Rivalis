import { AGENTS } from './agents.ts'
import { runSeason } from './season.ts'
import type { GardenConfig, PlantSpec, Season } from './types.ts'

export interface Job { id: number; plants: PlantSpec[]; config: GardenConfig; canMove: boolean }
export interface Outcome {
  id: number
  /** The plants run the water. */
  plants: Season
  /** You do. */
  you: Season
  /** Everyone gets the same. */
  same: Season
}

self.onmessage = ({ data }: MessageEvent<Job>) => {
  const outcome: Outcome = {
    id: data.id,
    plants: runSeason(data.plants, data.config, { hose: AGENTS, swaps: data.canMove }),
    you: runSeason(data.plants, data.config, { hose: 'manual', swaps: false }),
    same: runSeason(data.plants, data.config, { hose: 'equal', swaps: false }),
  }
  self.postMessage(outcome)
}
