// The simulation decides once a week and works out the soil once a day. This reads the days back out of a finished season,
// so the clock can stop anywhere. The hours are an estimate: when in the day that kind of trouble does its harm.
import { DEAD, DOWNHILL, asBadAs, growPlant, healthStep, seedling, type Cause, type Diary } from './grow.ts'
import { daySun } from './sun.ts'
import type { PlantState, Season, Thing, WeatherWeek } from './types.ts'

interface Day { health: number; soil: number }
interface Week {
  /** At every midnight, eight in all. Health can pass below zero here. */
  days: Day[]
  cause: Cause
  daylight: number
}

export interface Setting { latitude: number; weather: WeatherWeek[]; things?: Thing[] }
export interface Death { id: string; /** Days since planting, with the hour as a fraction. */ time: number; week: number; /** What cost it the most health on the way down. */ cause: Cause }

const between = (a: number, b: number, t: number) => a + (b - a) * t

const beforeWeek = (season: Season, week: number, things?: Thing[]) =>
  (week ? season.weeks[week - 1].plants : season.layout.map((s) => seedling(s, things)))

function keepDiary(before: PlantState, after: PlantState, season: Season, week: number, { latitude, weather }: Setting): Diary {
  const { litres, poured } = season.weeks[week]
  const daylight = daySun(latitude, weather[week].dayOfYear).length
  const diary: Diary = { days: [], others: 1, battered: 0, cause: 'thirst', limits: [] }
  growPlant(before, after.sunHours, daylight, litres[before.id] ?? 0, poured[before.id] ?? 0, weather[week], diary)
  return diary
}

function followWeek(before: PlantState, after: PlantState, season: Season, week: number, setting: Setting): Week {
  const daylight = daySun(setting.latitude, setting.weather[week].dayOfYear).length
  const diary = keepDiary(before, after, season, week, setting)
  const { others, battered, cause } = diary
  const supply = diary.days.reduce((t, d) => t + d.share, 0) / 7
  const change = (share: number) => healthStep(before.health, Math.min(others, share)) - battered
  // The week was judged on its average, so the days have to add up to that.
  const off = change(supply) - diary.days.reduce((t, d) => t + change(d.share), 0) / 7
  const days: Day[] = [{ health: before.health, soil: before.soil }]
  for (const { soil, share } of diary.days) days.push({ soil, health: days.at(-1)!.health + (change(share) + off) / 7 })
  return { days, cause, daylight }
}

/** The point on the harm scale, 0 to 1, past which a plant goes downhill until it dies. Short of it, it only grows weaker. */
export const HARMFUL = 1 - DOWNHILL

export interface Danger { cause: Cause; /** 0 is harmless, 1 is as bad as it gets. */ harm: number }
export interface Risk {
  id: string
  /** Everything holding it back this week, worst first. */
  dangers: Danger[]
  /** Share of its health it loses this week. Zero or less means it is fine. */
  loses: number
}

/** What each living plant is up against in one week, the plant that loses the most health first. */
export function risksIn(season: Season, week: number, setting: Setting): Risk[] {
  return beforeWeek(season, week, setting.things).flatMap((before, i) => {
    if (!before.alive) return []
    const { limits, battered } = keepDiary(before, season.weeks[week].plants[i], season, week, setting)
    const held = limits.map(([cause, room]): Danger => ({ cause, harm: 1 - room }))
    // A storm takes health directly. This puts it on the same scale as the slow harms.
    if (battered > 0.005) held.push({ cause: 'storm', harm: Math.min(1, 1 - asBadAs(battered)) })
    const pace = Math.min(...limits.map(([, room]) => room))
    return [{ id: before.id, dangers: held.sort((a, b) => b.harm - a.harm), loses: battered - healthStep(before.health, pace) }]
  }).sort((a, b) => b.loses - a.loses)
}

/** The hour by which this much of a day's harm is done. Cold does its harm before dawn, everything else follows the sun. */
function hourOf(done: number, cause: Cause, daylight: number): number {
  if (cause === 'cold') return 1 + done * 5.5
  return 12 - daylight / 2 + (daylight * Math.acos(1 - 2 * done)) / Math.PI
}

/** When a plant that did not see the end of the week gave up, in days from the start of that week. */
function lastHour(week: Week, cause: Cause): number {
  for (let d = 0; d < 7; d++) {
    const [from, to] = [week.days[d].health, week.days[d + 1].health]
    if (to <= DEAD) return d + hourOf(Math.min(1, Math.max(0, (from - DEAD) / Math.max(1e-9, from - to))), cause, week.daylight) / 24
  }
  return 6.99
}

/** Goes back from the week it died to the last week it gained health, and blames whatever cost it the most on the way. */
function blame(season: Season, i: number, died: number, setting: Setting): Cause {
  const costs = new Map<Cause, number>()
  for (let week = died; week >= 0; week--) {
    const before = beforeWeek(season, week, setting.things)[i]
    const after = season.weeks[week].plants[i]
    if (after.health >= before.health) break
    const { cause } = followWeek(before, after, season, week, setting)
    costs.set(cause, (costs.get(cause) ?? 0) + before.health - after.health)
  }
  return [...costs].reduce((a, b) => (b[1] > a[1] ? b : a))[0]
}

/** Every plant that dies, soonest first. */
export function deathsIn(season: Season, setting: Setting): Death[] {
  return season.layout.flatMap(({ id }, i) => {
    const week = season.weeks.findIndex((w) => !w.plants[i].alive)
    if (week < 0) return []
    const followed = followWeek(beforeWeek(season, week, setting.things)[i], season.weeks[week].plants[i], season, week, setting)
    const cause = blame(season, i, week, setting)
    return [{ id, week, time: week * 7 + lastHour(followed, cause), cause }]
  }).sort((a, b) => a.time - b.time)
}

/** Every plant as it stands at one moment. What it drank and how much sun it got are still for the whole week. */
export function plantsAt(season: Season, time: number, deaths: Death[], setting: Setting): PlantState[] {
  const week = Math.min(season.weeks.length - 1, Math.floor(time / 7))
  const passed = Math.min(6.999, time - week * 7)
  const [day, part] = [Math.floor(passed), passed % 1]
  const before = beforeWeek(season, week, setting.things)
  return season.weeks[week].plants.map((after, i) => {
    const start = before[i]
    if (!start.alive) return after
    const { days } = followWeek(start, after, season, week, setting)
    const dies = deaths.find((d) => d.id === after.id)
    const alive = !dies || time < dies.time
    return {
      ...after, alive,
      health: alive ? Math.min(1, Math.max(DEAD + 0.01, between(days[day].health, days[day + 1].health, part))) : 0,
      soil: between(days[day].soil, days[day + 1].soil, part),
      size: between(start.size, after.size, passed / 7),
    }
  })
}
