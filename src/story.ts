// Turns simulation numbers into plain sentences. Nothing here invents a fact:
// every line is read straight off the plant's state, the weather or the water split.
import type { Death } from './sim/days.ts'
import { easyDrinking, type Cause } from './sim/grow.ts'
import type { Idea } from './sim/advice.ts'
import type { Rivalry } from './sim/rivals.ts'
import { SPECIES } from './sim/species.ts'
import { SEASON, WET_WEEK } from './sim/season.ts'
import type { PlantSpec, PlantState, Season, ThingKind, WeatherWeek, WeekResult } from './sim/types.ts'

export function namesOf(plants: PlantSpec[]): Record<string, string> {
  const nameOf = (p: PlantSpec) => p.called ?? SPECIES[p.species].name
  const total = new Map<string, number>()
  for (const p of plants) total.set(nameOf(p), (total.get(nameOf(p)) ?? 0) + 1)
  const seen = new Map<string, number>()
  return Object.fromEntries(plants.map((p) => {
    const name = nameOf(p)
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    return [p.id, total.get(name)! > 1 ? `${name} ${n}` : name]
  }))
}

/** A plant we have no character for borrows the closest one's needs, and says so. */
export function borrows(p: PlantSpec): string {
  const name = SPECIES[p.species].name.toLowerCase()
  return !p.called || p.called.toLowerCase().includes(name) ? '' : `We use ${name}${name.endsWith('s') ? '’' : '’s'} needs for now.`
}

export type Mood = 'Thriving' | 'Coping' | 'Struggling' | 'Dying' | 'Dead'

export function moodOf(p: PlantState): Mood {
  if (!p.alive) return 'Dead'
  // Healthy so far, but this week is hurting it.
  if (p.health > 0.75) return p.air < 0.9 || p.waterStress > 0.25 ? 'Coping' : 'Thriving'
  if (p.health > 0.5) return 'Coping'
  return p.health > 0.25 ? 'Struggling' : 'Dying'
}

export const litres = (l: number) => `${l < 0.05 ? 0 : l < 10 ? l.toFixed(1) : l.toFixed(0)} L`
const degrees = (c: number) => `${c.toFixed(0)}°C`

export interface WaterNeed { state: 'enough' | 'short' | 'much' | 'dead'; text: string; need: number; met: number; why: string }

/** Did it get what it needed this week? Read from what its roots could really drink. */
export function waterNeed(p: PlantState): WaterNeed {
  const need = p.thirst ?? 0
  const met = 1 - p.waterStress
  if (!p.alive) return { state: 'dead', text: 'Dead', need: 0, met: 0, why: '' }
  if (p.air < 0.9) return { state: 'much', text: 'Too much', need, met, why: 'Its roots are too wet to breathe.' }
  const short = need * p.waterStress
  return short > 0.05 && p.waterStress > 0.04
    ? { state: 'short', text: `Short ${litres(short)}`, need, met, why: `It wanted ${litres(need)} and the soil couldn’t make up the rest.` }
    : { state: 'enough', text: 'Enough', need, met, why: `It drinks ${litres(need)} a week. The soil covers any gap.` }
}

/** What is hurting it most this week, in its own words. */
export function saying(p: PlantState, w: WeatherWeek): string {
  const s = SPECIES[p.species]
  if (!p.alive) return 'I didn’t make it.'
  if (p.air < 0.7) return 'My roots are under water. I can’t breathe down here.'
  if (w.hail) return 'Hail went straight through my leaves.'
  if (w.tMean > s.hottest + 1.5) return `It’s ${degrees(w.tMean)} on average. Above ${degrees(s.hottest)} I start to suffer.`
  if (w.tMean < s.coldest - 1.5) return `It’s ${degrees(w.tMean)} on average. Below ${degrees(s.coldest)} I start to suffer.`
  if (p.waterStress > 0.25) return `I could only drink ${Math.round((1 - p.waterStress) * 100)}% of what I need.`
  if (p.sunHours < s.sunMin) return `Only ${p.sunHours.toFixed(1)} hours of sun. I want at least ${s.sunMin}.`
  if (s.sunMax && p.sunHours > s.sunMax) return `${p.sunHours.toFixed(0)} hours of sun is scorching me.`
  if ((w.wind ?? 0) > 0.4 && s.maxHeight > 1) return 'I’m tall and this wind is hitting me hard.'
  return p.size > 0.95 ? 'I have what I need, and I’m full grown.' : 'I have what I need. Growing.'
}

/** Why it got the water it got. */
export function waterReason(id: string, w: WeekResult, weather: WeatherWeek): string {
  if (weather.rain >= WET_WEEK) return 'It’s pouring, so the hose stays off.'
  const bid = w.bids[id]
  if (!bid) return Object.values(w.runs).some((l) => l > 0) ? `Every sprinkler runs the same time. ${litres(w.litres[id] ?? 0)} of it lands on me.` : `Every plant gets the same ${litres(w.share)}.`
  const got = w.litres[id]
  const pct = (h: number) => `${Math.round(Math.min(1, h) * 100)}%`
  if (got < 0.05) {
    return bid.withNone > 0.95 * bid.withShare
      ? 'I have enough stored in the soil, so I asked for nothing.'
      : 'Other plants needed it more than I did.'
  }
  if (bid.withPlan - bid.withNone < 0.03) return 'I only need a little to stay topped up.'
  return `My six week outlook is ${pct(bid.withNone)} without water and ${pct(bid.withPlan)} with this.`
}

/** The one thing you could do about what is hurting it most. Nothing if it is fine. */
export function whatHelps(p: PlantState, w: WeatherWeek): string | null {
  const s = SPECIES[p.species]
  if (!p.alive) return null
  if (p.air < 0.9) return w.rain >= WET_WEEK ? (p.shelter?.drains ? 'Time. The pipe is carrying the water away.' : 'A drain pipe carries the water away from its roots.') : 'Less water for a week or two, so air can get back in.'
  if (w.hail) return 'A frost cover stops most hail.'
  if (p.waterStress > 0.04) return 'More water for the week, or straw mulch so less dries out of the soil.'
  if (w.tMean > s.hottest + 1.5) return 'Shade cloth, and keep the soil wet.'
  if (w.tMean < s.coldest - 1.5) return 'A frost cover keeps it 2°C warmer.'
  if (p.sunHours < s.sunMin) return 'Drag it out of its neighbour’s shade.'
  if (s.sunMax && p.sunHours > s.sunMax) return 'Shade cloth, or a spot behind something tall.'
  if ((w.wind ?? 0) > 0.4 && s.maxHeight > 1) return 'A windbreak halves the wind.'
  return null
}

const CAUSES = [
  ['short of water', (p) => p.waterStress > 0.25],
  ['roots under water', (p) => p.air < 0.9],
  ['too hot', (p, w) => w.tMean > SPECIES[p.species].hottest + 1.5],
  ['too cold', (p, w) => w.tMean < SPECIES[p.species].coldest - 1.5],
  ['too much shade', (p) => p.size > 0.2 && p.sunHours < SPECIES[p.species].sunMin * 0.85],
  ['too much sun', (p) => p.sunHours > (SPECIES[p.species].sunMax ?? 24)],
] as const satisfies readonly (readonly [string, (p: PlantState, w: WeatherWeek) => boolean])[]

/** What cost the garden its harvest: the plants that finish badly and what they spent the most weeks suffering from. */
export function whyLost(season: Season, weather: WeatherWeek[], names: Record<string, string>): string | null {
  const played = season.weeks.slice(0, SEASON)
  const poor = played.at(-1)!.plants.filter((p) => p.size * p.health < 0.75)
  if (!poor.length) return null
  const weeks = new Map<string, number>()
  for (const { id } of poor) {
    played.forEach((w, i) => {
      const p = w.plants.find((x) => x.id === id)!
      if (p.alive) for (const [name, hit] of CAUSES) if (hit(p, weather[i])) weeks.set(name, (weeks.get(name) ?? 0) + 1)
    })
  }
  const worst = [...weeks].sort((a, b) => b[1] - a[1])[0]?.[0]
  const who = poor.length > 3 ? `${poor.length} plants` : poor.map((p) => names[p.id]).join(', ').replace(/, ([^,]*)$/, ' and $1')
  return `Lost harvest: ${who}${worst ? `, mostly ${worst}` : ''}.`
}

export const DIED_OF: Record<Cause, string> = {
  thirst: 'It ran out of water', drowning: 'Its roots stood in water', shade: 'It got too little sun', glare: 'It got too much sun',
  heat: 'It got too hot', cold: 'It got too cold', storm: 'Wind or hail broke it',
}

const DANGER: Record<Exclude<Cause, 'storm'>, string> = { thirst: 'Thirst', drowning: 'Soaked roots', shade: 'Too little sun', glare: 'Too much sun', heat: 'Heat', cold: 'Cold' }
export const dangerName = (cause: Cause, w: WeatherWeek) => (cause === 'storm' ? (w.hail ? 'Hail' : 'Wind') : DANGER[cause])

/** The number behind a danger. `p` is the plant at the end of the week. */
export function dangerFact(cause: Cause, p: PlantState, w: WeatherWeek): string {
  const s = SPECIES[p.species]
  switch (cause) {
    case 'thirst': return `drinks ${Math.round((1 - p.waterStress) * 100)}% of what it needs`
    case 'drowning': return `roots can breathe ${Math.round(p.air * 100)}% of the time`
    case 'shade': return `${p.sunHours.toFixed(1)} hours, needs ${s.sunMin}`
    case 'glare': return `${p.sunHours.toFixed(0)} hours, likes ${s.sunMax} at most`
    case 'heat': return `${degrees(w.tMean)} on average, likes up to ${degrees(s.hottest)}`
    case 'cold': return `${degrees(w.tMean)} on average, likes ${degrees(s.coldest)} or more`
    case 'storm': return w.hail ? 'tears its leaves' : 'bends and breaks it'
  }
}

const at = (start: Date, time: number) => new Date(start.getTime() + time * 86_400_000)
const written = (d: Date, how: Intl.DateTimeFormatOptions) => d.toLocaleString('en-US', { ...how, timeZone: 'UTC' })
/** "Aug 13", from days since planting. */
export const dayName = (start: Date, time: number) => written(at(start, time), { month: 'short', day: 'numeric' })
export const hourName = (start: Date, time: number) => written(at(start, time), { hour: 'numeric' })

/** "Tue, Aug 13, about 9 AM". The simulation can't know the minute, so it never says one. */
export const momentOf = ({ time }: Pick<Death, 'time'>, start: Date) =>
  `${written(at(start, time), { weekday: 'short', month: 'short', day: 'numeric' })}, about ${hourName(start, time + 1 / 48)}`

/** Where a plant's water came from this week, litres. What it drank beyond that was already in the soil. */
export function waterSources(p: PlantState, w: WeekResult, weather: WeatherWeek) {
  const can = (w.cans[p.id] ?? 0) + (w.poured[p.id] ?? 0)
  const sprinklers = Math.max(0, (w.litres[p.id] ?? 0) - (w.cans[p.id] ?? 0))
  const rain = weather.rain * Math.PI * SPECIES[p.species].maxRadius ** 2
  const drank = p.thirst * (1 - p.waterStress)
  const short = Math.max(0, p.thirst - drank)
  // Roots in dry soil can't take everything that is there, so a rescue has to wet the soil as well as cover the thirst.
  const rescue = short + Math.max(0, easyDrinking(p) - p.soil)
  return { sprinklers, can, rain, soil: Math.max(0, drank - sprinklers - can - rain), drank, short, rescue }
}

export interface SunNeed { state: 'enough' | 'short' | 'much' | 'dead'; text: string; met: number }

/** Is it getting the light it likes? */
export function sunNeed(p: PlantState): SunNeed {
  const s = SPECIES[p.species]
  if (!p.alive) return { state: 'dead', text: '', met: 0 }
  const text = `${p.sunHours.toFixed(1)} h`
  if (s.sunMax && p.sunHours > s.sunMax + 0.3) return { state: 'much', text, met: 1 }
  return { state: p.sunHours < s.sunMin - 0.3 ? 'short' : 'enough', text, met: Math.min(1, p.sunHours / s.sunMin) }
}

const listed = (ids: string[], names: Record<string, string>, most = 3) => {
  const shown = ids.slice(0, ids.length === most + 1 ? most + 1 : most).map((id) => names[id].toLowerCase())
  const more = ids.length - shown.length
  return more ? `${shown.join(', ')} and ${more} more` : shown.join(', ').replace(/, ([^,]*)$/, ' and $1')
}

/** The same list by kind, for jobs that cover a whole patch: "the lettuce, carrots and basil". */
const kindsIn = (ids: string[], names: Record<string, string>) => {
  const kinds = [...new Set(ids.map((id) => names[id].toLowerCase().replace(/ \d+$/, '')))]
  return kinds.length > 3 ? `the ${kinds.slice(0, 2).join(', ')} and ${kinds.length - 2} other kinds` : `the ${kinds.join(', ').replace(/, ([^,]*)$/, ' and $1')}`
}

const PUT_DOWN: Partial<Record<ThingKind, [title: string, why: string]>> = {
  mulch: ['Spread straw around', 'Bare soil under straw dries half as fast.'],
  drain: ['Lay a drain pipe by', 'It carries water away, even when the ground is full. Roots can breathe again.'],
  shade: ['Hang shade cloth over', 'It takes the edge off the sun and the heat, and they drink less.'],
  cover: ['Put frost covers over', 'They keep plants 2°C warmer and stop most hail.'],
  windbreak: ['Put a windbreak by', 'It halves the wind for everyone close to it.'],
}

/** An idea as something you could tell a gardener to do. */
export function ideaText(idea: Idea, names: Record<string, string>, start: Date): { title: string; why: string } {
  const who = listed(idea.helps, names)
  const one = idea.helps.length === 1
  switch (idea.kind) {
    case 'sprinkler': return { title: `Add a spray head by ${who}`, why: `No sprinkler reaches ${one ? 'it, so all it gets' : 'them, so all they get'} is rain.` }
    case 'can': return { title: 'Water by hand as well', why: `Sprinklers give everyone in reach the same. ${one ? `${names[idea.helps[0]]} needs` : `${idea.helps.length} plants need`} a bit extra from a can.` }
    case 'move': return { title: `Move ${who} into more sun`, why: idea.from ? `${names[idea.from]} is standing in its light.` : 'It never gets the hours it wants where it is.' }
    case 'supply': return { title: `Raise the water to ${idea.change.weeklyWater} L a week`, why: `${one ? '1 plant runs' : `${idea.helps.length} plants run`} short with what there is now.` }
    case 'later': return { title: `Plant on ${dayName(start, idea.change.later! * 7)} instead`, why: `It’s too cold now for ${kindsIn(idea.helps, names)}. By then it’s warm enough.` }
    case 'barrel': return { title: 'Stand a rain barrel by the beds', why: 'It saves rain off a roof for the dry weeks.' }
    default: {
      const [title, why] = PUT_DOWN[idea.kind] ?? ['Try something for', '']
      return { title: `${title} ${kindsIn(idea.helps, names)}`, why }
    }
  }
}

/** Two plants after the same thing, in one line. */
export function rivalText(r: Rivalry, names: Record<string, string>): string {
  return r.over === 'sun'
    ? `${names[r.taker]} takes ${r.amount.toFixed(1)} hours of sun a day from ${names[r.loser].toLowerCase()}`
    : `${names[r.taker]} and ${names[r.loser].toLowerCase()} share ${Math.round(r.amount * 100)}% of the same soil`
}
