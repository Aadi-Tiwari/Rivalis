import { runSeason } from './season.ts'
import type { PlayJob } from './tryout.ts'

self.onmessage = ({ data: { plants, config, hose } }: MessageEvent<PlayJob>) => self.postMessage(runSeason(plants, config, { hose, swaps: false }))
