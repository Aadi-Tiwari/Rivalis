// After a change, the same days are shown again from just before the first plant died, so nobody seems to come back to life.
import type { Death, Setting } from './sim/days.ts'
import { SEASON } from './sim/season.ts'
import type { Season } from './sim/types.ts'
import type { Outcome } from './sim/worker.ts'
import type { Garden } from './store.ts'

/** A garden and how its season went, from before the change. */
export interface Was { garden: Garden; outcome: Outcome; season: Season; setting: Setting; deaths: Death[] }

export interface Replay {
  was: Was
  /** The garden the change made. Any other change ends the replay. */
  garden: Garden
  mode: string
  from: number
  to: number
  /** seek: going to where it starts. play: the days go by. rest: paused, or done. */
  stage: 'seek' | 'play' | 'rest'
  /** Which of the two seasons is on screen. */
  side: 'without' | 'with'
  /** It had to go back in time, not on. */
  back: boolean
}

/** Days shown before the first death and after the last one. */
const [LEAD, TAIL] = [4, 3]
/** Seconds the whole replay takes, unless that would be slower than a day a second. */
const LONG = 10

const early = (deaths: Death[]) => deaths.filter((d) => d.week < SEASON)

/** Null when there is nothing left to show, because it all lies before today. */
export function startReplay(was: Was, garden: Garden, mode: string, time: number, today: number): Replay | null {
  const deaths = early(was.deaths)
  if (!deaths.length) return null
  const from = Math.max(today, 0, Math.floor(deaths[0].time - LEAD)) + 10 / 24
  const to = Math.min(SEASON * 7 - 1 / 24, deaths.at(-1)!.time + TAIL)
  return from < to ? { was, garden, mode, from, to, stage: 'seek', side: 'with', back: time > from } : null
}

export const replaySpeed = ({ from, to }: Replay) => Math.max(1, (to - from) / LONG)

/** Plants that died before the harvest and no longer do, or not until later. Placed where they died. */
export const savedFrom = (was: Death[], now: Death[]) =>
  early(was).filter((d) => !now.some((n) => n.id === d.id && n.time <= d.time + 1 && n.week < SEASON))

/** Plants that were dead at this moment and suddenly are not. */
export const revivedAt = (time: number, was: Death[], now: Death[], standing: { id: string }[]) =>
  was.filter((d) => d.time <= time && standing.some((p) => p.id === d.id) && !now.some((n) => n.id === d.id && n.time <= time)).length
