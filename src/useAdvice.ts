import { useEffect, useState } from 'react'
import { harvestOf, ideasFor, type Tried } from './sim/advice.ts'
import type { Bed } from './sim/beds.ts'
import { play } from './players.ts'
import { findRescue, type Rescue } from './sim/rescue.ts'
import { SEASON, seasonEnd } from './sim/season.ts'
import { judged, pouredIn, withChange } from './sim/tryout.ts'
import type { GardenConfig, Hose, Season, WeatherWeek } from './sim/types.ts'

/** Points of harvest an idea has to add before it is worth your time. */
const WORTH_IT = 1
/** Milliseconds without a change before we start trying things. */
const PATIENCE = 350

interface Asked { season: Season; config: GardenConfig; weather: WeatherWeek[]; beds: Bed[]; week: number; hose: Hose; canWait: boolean }

const someDie = (s: Season) => s.weeks[Math.min(SEASON, s.weeks.length) - 1].plants.some((p) => !p.alive)

/** A plan that keeps plants alive which would die before the harvest. Undefined while it is still looking, null if there is none. */
export function useRescue(asked: Asked | null, on: boolean): Rescue | null | undefined {
  const [found, setFound] = useState<{ for: Season; rescue: Rescue | null } | null>(null)
  const { season, config, beds, hose, canWait } = asked ?? {}
  const dying = season !== undefined && someDie(season)
  useEffect(() => {
    if (!on || !dying || !season || !config || !beds || !hose || canWait === undefined) return
    let wanted = true
    const wait = setTimeout(async () => {
      const rescue = await findRescue({ plants: season.layout, config, hose, beds, canWait }, (job) => play(job, () => wanted))
      if (wanted) setFound({ for: season, rescue })
    }, PATIENCE)
    return () => { wanted = false; clearTimeout(wait) }
  }, [on, dying, season, config, beds, hose, canWait])
  return !dying ? null : found?.for === season ? found.rescue : undefined
}

/** Comes up with things to do next and plays the season again with each one. Only the ones that helped come back. */
export function useAdvice(asked: Asked | null, on: boolean): { ideas: Tried[]; busy: boolean } {
  const [found, setFound] = useState<{ for: Season | null; ideas: Tried[]; left: number }>({ for: null, ideas: [], left: 0 })
  const { season, config, weather, beds, week, hose } = asked ?? {}
  useEffect(() => {
    if (!on || !season || !config || !weather || !beds || week === undefined || !hose) return
    let wanted = true
    const wait = setTimeout(() => {
      const end = seasonEnd(week, season.weeks.length)
      const ideas = ideasFor({ layout: season.layout, beds, config, season, weather, week })
      const before = { harvest: harvestOf(season, end), litres: pouredIn(season, end) }
      const plot = { plants: season.layout, config: { ...config, weather: config.weather.slice(0, end), typical: config.typical.slice(0, end) } }
      setFound({ for: season, ideas: [], left: ideas.length })
      for (const idea of ideas) {
        void play({ ...withChange(plot, idea.change), hose }, () => wanted).then((played) => {
          if (!wanted) return
          const tried = played && judged(idea, played, before)
          setFound((f) => ({ ...f, left: f.left - 1, ideas: tried && tried.gain >= WORTH_IT ? [...f.ideas, tried].sort((a, b) => b.gain - a.gain) : f.ideas }))
        })
      }
    }, PATIENCE)
    return () => { wanted = false; clearTimeout(wait) }
  }, [on, season, config, weather, beds, week, hose])
  return { ideas: found.for === season ? found.ideas : [], busy: on && (found.for !== season || found.left > 0) }
}
