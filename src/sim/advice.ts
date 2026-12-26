import { insideBeds, type Bed } from './beds.ts'
import { rivalries } from './rivals.ts'
import { SPECIES } from './species.ts'
import { SEASON, seasonEnd } from './season.ts'
import { bestSpot } from './spot.ts'
import { SPRINKLERS, reaches } from './sprinklers.ts'
import { NO_SHELTER, THINGS, clearOf } from './things.ts'
import { isActive } from './trouble.ts'
import type { GardenConfig, PlantSpec, PlantState, Position, Season, SpeciesId, Sprinkler, Thing, ThingKind, Watering, WeatherWeek } from './types.ts'

/** What an idea would change about the garden. */
export interface Change {
  plants?: PlantSpec[]; things?: Thing[]; watering?: Watering; weeklyWater?: number
  /** Plant everything this many weeks later. */
  later?: number
}
export type IdeaKind = 'sprinkler' | 'can' | 'move' | 'supply' | 'later' | ThingKind
export interface Idea {
  id: string
  kind: IdeaKind
  /** Plants it is meant to help. */
  helps: string[]
  /** For a move: whose shade it gets away from. */
  from?: string
  change: Change
}
/** An idea after the season was played again with it. */
export interface Tried extends Idea {
  /** Points of harvest it adds, out of 100. */
  gain: number
  /** Litres a week it saves. Negative if it uses more. */
  saves: number
}

interface Situation {
  layout: PlantSpec[]
  beds: Bed[]
  config: GardenConfig
  season: Season
  /** The weather with every trouble in it. */
  weather: WeatherWeek[]
  week: number
  /** A usual year from planting day on, if planting can still wait. */
  year?: WeatherWeek[]
}

/** Less than this a week, and nobody would notice. */
const THIRSTY = 0.12
const MOST_IDEAS = 9

/** Size times health at the end of a season, out of a garden where everything is full grown and well. */
export const harvestOf = (s: Season, end = s.weeks.length) => {
  const { plants } = s.weeks[end - 1]
  return (plants.reduce((t, p) => t + p.size * p.health, 0) / plants.length) * 100
}

/** Plants at least half as big and healthy as they could be when it is time to pick. */
export const pickedIn = (s: Season, end = s.weeks.length) => s.weeks[end - 1].plants.filter((p) => p.size * p.health >= 0.5).length

const middle = (spots: Position[]): Position => ({
  x: spots.reduce((t, s) => t + s.x, 0) / spots.length, z: spots.reduce((t, s) => t + s.z, 0) / spots.length,
})

const nextId = (kind: string, taken: { id: string }[]) =>
  `${kind}-${1 + Math.max(0, ...taken.filter((t) => t.id.startsWith(`${kind}-`)).map((t) => Number(t.id.split('-')[1])))}`

/** The fewest circles of this size that look after everyone on the list, biggest group first. */
function groups(plants: PlantState[], reach: number): PlantState[][] {
  let left = plants
  const found: PlantState[][] = []
  while (left.length) {
    const best = left.map((p) => left.filter((q) => Math.hypot(p.x - q.x, p.z - q.z) <= reach)).reduce((a, b) => (b.length > a.length ? b : a))
    found.push(best)
    left = left.filter((p) => !best.includes(p))
  }
  return found
}

/** Weeks to wait so the season holds as little weather as possible that is too cold or too hot for these plants. */
function bestStart(plants: PlantSpec[], year: WeatherWeek[]): number {
  const bad = year.map(({ tMean }) => plants.reduce((t, { species }) => t + Math.max(0, SPECIES[species].coldest - tMean, tMean - SPECIES[species].hottest), 0))
  const whole = year.map((_, from) => Array.from({ length: SEASON }, (_, w) => bad[(from + w) % year.length]).reduce((a, b) => a + b, 0))
  const least = Math.min(...whole)
  return least < whole[0] * 0.7 ? whole.findIndex((v) => v <= least * 1.1) : 0
}

/**
 * Looks at what holds each plant back from this week on, and comes up with things a gardener could do about it.
 * These are only guesses. Each one still has to earn its place by being played through the season.
 */
export function ideasFor({ layout, beds, config, season, weather, week, year }: Situation): Idea[] {
  const ahead = season.weeks.slice(week, seasonEnd(week, season.weeks.length))
  const now = season.weeks[week].plants
  const watering = config.watering ?? { control: 'auto', byHand: true, sprinklers: [], cans: {} }
  const things = config.things ?? []
  const spec = (p: PlantState) => SPECIES[p.species]
  /** Plants that suffer from something for at least `least` weeks between now and the end, worst first. */
  const suffering = (hurt: (p: PlantState, w: WeatherWeek) => number, least = 1) => now
    .map((p, i) => ({ p, bad: p.alive ? ahead.reduce((t, w, k) => t + (w.plants[i].alive ? hurt(w.plants[i], weather[week + k]) : 0), 0) : 0 }))
    .filter((x) => x.bad >= least).sort((a, b) => b.bad - a.bad).map((x) => x.p)
  const ideas: Idea[] = []
  const names = (list: PlantState[]) => list.map((p) => p.id)

  const freezing = suffering((p, w) => (w.tMean < spec(p).coldest - 1 ? 1 : 0))
  const later = year && freezing.length ? bestStart(layout, year) : 0
  if (later) ideas.push({ id: 'later', kind: 'later', helps: names(freezing), change: { later } })

  const thirsty = suffering((p) => (p.waterStress > THIRSTY ? 1 : 0))
  if (!watering.byHand) {
    const dry = thirsty.filter((p) => !watering.sprinklers.some((s) => reaches(s, p)))
    for (const group of groups(dry, SPRINKLERS.spray.reach).slice(0, 2)) {
      const id = nextId('spray', watering.sprinklers)
      const s: Sprinkler = { id, kind: 'spray', ...insideBeds(middle(group), beds), reach: Math.min(SPRINKLERS.spray.most, SPRINKLERS.spray.reach + 0.05), litres: SPRINKLERS.spray.start }
      ideas.push({ id: `sprinkler ${names(group)}`, kind: 'sprinkler', helps: names(group), change: { watering: { ...watering, sprinklers: [...watering.sprinklers, s] } } })
    }
    // On your own settings everyone starts at nothing from the can, so switching it on would change nothing.
    if (thirsty.length && watering.control === 'auto') ideas.push({ id: 'can', kind: 'can', helps: names(thirsty), change: { watering: { ...watering, byHand: true } } })
  }

  /** Puts down enough of one thing to look after a list of plants, but no more than a person would carry out in one go. */
  const shelter = (kind: ThingKind, list: PlantState[], most: number) => {
    const bare = list.filter((p) => {
      const has = p.shelter ?? NO_SHELTER
      return Object.entries(THINGS[kind].help ?? {}).every(([k, v]) => (k === 'light' ? true : has[k as keyof typeof has] !== v))
    })
    const chosen = groups(bare, THINGS[kind].reach!).slice(0, most)
    if (!chosen.length) return
    const added: Thing[] = []
    for (const g of chosen) {
      // It has to stay out of the plants and still reach everyone it is for.
      const at = clearOf(kind, middle(g), layout)
      added.push({ id: nextId(kind, [...things, ...added]), kind, ...(g.every((p) => Math.hypot(p.x - at.x, p.z - at.z) <= THINGS[kind].reach!) ? at : middle(g)) })
    }
    ideas.push({ id: `${kind} ${chosen.flat().map((p) => p.id)}`, kind, helps: names(chosen.flat()), change: { things: [...things, ...added] } })
  }
  if (thirsty.length) shelter('mulch', thirsty, 4)
  shelter('drain', suffering((p) => (p.air < 0.9 ? 1 : 0)), 4)
  shelter('shade', suffering((p, w) => (w.tMean > spec(p).hottest + 1 || p.sunHours > (spec(p).sunMax ?? 24) ? 1 : 0)), 3)
  shelter('cover', suffering((p, w) => (w.hail ? 1 : 0) + (w.tMean < spec(p).coldest - 1 ? 1 : 0)), 4)
  shelter('windbreak', suffering((p, w) => ((w.wind ?? 0) > 0.3 && spec(p).maxHeight > 0.8 ? 1 : 0)), 2)

  // Someone in the shade can move into the light. The three who lose the most sun get an offer.
  const dark = suffering((p) => (p.size > 0.15 && p.sunHours < spec(p).sunMin * 0.9 ? 1 : 0), 2).slice(0, 3)
  const fights = rivalries(ahead[Math.min(ahead.length - 1, 4)].plants, weather[Math.min(weather.length - 1, week + 4)], config.latitude)
  for (const p of dark) {
    const others = layout.filter((o) => o.id !== p.id)
    const to = bestSpot(p.species as SpeciesId, others, beds, config.latitude)
    if (Math.hypot(to.x - p.x, to.z - p.z) < 0.15) continue
    ideas.push({
      id: `move ${p.id}`, kind: 'move', helps: [p.id], from: fights.find((f) => f.loser === p.id && f.over === 'sun')?.taker,
      change: { plants: layout.map((o) => (o.id === p.id ? { ...o, ...to } : o)) },
    })
  }
  // More water only helps when the tap runs dry, not when it just lands in the wrong place. In a drought there is no more to have.
  const drought = config.troubles?.some((t) => t.kind === 'drought' && ahead.some((_, k) => isActive(t, week + k)))
  const dryTap = ahead.filter((w) => w.saved < w.supply * 0.03).length
  if (!drought && thirsty.length > layout.length / 3 && dryTap > ahead.length / 4) {
    ideas.push({ id: 'supply', kind: 'supply', helps: names(thirsty), change: { weeklyWater: Math.round((config.weeklyWater * 1.25) / 10) * 10 } })
  }
  if (thirsty.length && !things.some((t) => t.kind === 'barrel')) {
    const b = beds[0]
    ideas.push({ id: 'barrel', kind: 'barrel', helps: names(thirsty), change: { things: [...things, { id: nextId('barrel', things), kind: 'barrel', x: b.x + b.width / 2 + 0.7, z: b.z }] } })
  }
  return ideas.slice(0, MOST_IDEAS)
}
