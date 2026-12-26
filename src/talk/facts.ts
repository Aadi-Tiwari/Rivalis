import { soilCapacity } from '../sim/grow.ts'
import { SEASON } from '../sim/season.ts'
import { SPECIES } from '../sim/species.ts'
import { TROUBLES, isActive } from '../sim/trouble.ts'
import type { PlantState, Season, Trouble, WeatherWeek } from '../sim/types.ts'
import { litres, moodOf, waterNeed, whatHelps } from '../story.ts'
import { LAWN_ID } from '../sim/lawn.ts'

const percent = (v: number) => `${Math.round(Math.min(1, v) * 100)}%`

const short = (p: PlantState) => waterNeed(p).text.replace('Short', 'short')
const thirst = (p: PlantState) => ({ enough: 'not thirsty', short: `thirsty, ${short(p)}`, much: 'too wet, roots can’t breathe', dead: 'dead' })[waterNeed(p).state]

/** One plain sentence, because a model that has to do the sums itself gets them wrong. */
function drank(p: PlantState, got: number) {
  const need = waterNeed(p)
  const poured = got < 0.05 ? 'Nothing was poured on you' : `${litres(got)} was poured on you`
  if (need.state === 'much') return `${poured}. The soil is so wet your roots can’t breathe. You need less water, not more.`
  if (need.state === 'short') return `You wanted ${litres(need.need)}. ${poured}, and even with what was in the soil you ended up ${short(p)}. You are thirsty and want more water.`
  if (got >= need.need) return `You wanted ${litres(need.need)}. ${poured}, which was plenty. You are not thirsty and don’t need extra.`
  return `You wanted ${litres(need.need)} and drank all of it. ${poured} and the soil covered the rest. You are not thirsty and don’t need extra.`
}

/**
 * Everything a plant knows about itself this week, in plain lines.
 * Everything it says about today's garden has to come from here.
 */
export function factsOf(id: string, season: Season, week: number, names: Record<string, string>, weather: WeatherWeek, troubles: Trouble[] = []): string {
  const now = season.weeks[week]
  const plant = now.plants.find((p) => p.id === id)!
  const s = SPECIES[plant.species]
  const got = (now.litres[id] ?? 0) + (now.poured[id] ?? 0)
  const bid = now.bids[id]
  const swaps = (key: 'from' | 'to') => {
    const other = key === 'from' ? 'to' : 'from'
    return now.flows.filter((f) => f[key] === id).slice(0, 2).map((f) => `${names[f[other]]} (${litres(f.litres)})`).join(', ')
  }
  const others = now.plants.filter((p) => p.id !== id && p.alive)
  const near = others.toSorted((a, b) => Math.hypot(a.x - plant.x, a.z - plant.z) - Math.hypot(b.x - plant.x, b.z - plant.z))[0]
  const worst = others.map((p) => ({ p, need: waterNeed(p) })).filter((o) => o.need.state === 'short').sort((a, b) => a.need.met - b.need.met)[0]
  const trouble = troubles.filter((t) => isActive(t, week)).map((t) => TROUBLES[t.kind].name.toLowerCase())
  const lines = [
    `Health: ${percent(plant.health)}, ${moodOf(plant).toLowerCase()}`,
    `Size: ${plant.size > 0.95 ? 'full grown' : `${percent(plant.size)} grown`}`,
    `Water this week: ${drank(plant, got)}`,
    `Soil: ${percent(plant.soil / soilCapacity(plant))} full`,
    `Roots: ${plant.air > 0.9 ? 'breathing fine' : `can breathe ${percent(plant.air)} of the time`}`,
    `Sun: ${plant.sunHours.toFixed(0)} hours a day, likes ${s.sunMax ? `${s.sunMin} to ${s.sunMax}` : `${s.sunMin} or more`}`,
    `Air: ${weather.tMean.toFixed(0)}°C, likes ${s.coldest.toFixed(0)} to ${s.hottest.toFixed(0)}°C`,
    `Weather: ${trouble.join(' and ') || (weather.rain >= 5 ? 'rainy' : 'calm')}`,
  ]
  if (bid) lines.push(`Your own forecast: with no water at all for six weeks you would drop to about ${percent(bid.withNone)} of your best. With this week’s water you stay at ${percent(bid.withPlan)}.`)
  if (swaps('from')) lines.push(`Gave water to: ${swaps('from')}`)
  if (swaps('to')) lines.push(`Got extra from: ${swaps('to')}`)
  if (near) lines.push(`Closest neighbour: ${names[near.id]}`)
  lines.push(worst ? `Thirstiest of the others: ${names[worst.p.id]}` : 'Thirstiest of the others: nobody, they all had enough')
  lines.push(`What would help you: ${whatHelps(plant, weather) ?? 'nothing right now, you have what you need'}`)
  if (id === LAWN_ID) lines.push('You are the whole lawn around the beds, not one tuft. You have your own tap and don’t share the plants’ water. If you dry out you go brown and sleep, then green up again.')
  return lines.join('\n')
}

/** Its own facts, what its kind is like in general, and how everybody else is doing. */
export function notesOf(id: string, season: Season, week: number, names: Record<string, string>, weather: WeatherWeek, troubles: Trouble[] = []): string {
  const now = season.weeks[week]
  const plant = now.plants.find((p) => p.id === id)!
  const s = SPECIES[plant.species]
  const crowd = now.plants.map((p) => {
    if (!p.alive) return `${names[p.id]}: died`
    return `${names[p.id]}: ${percent(p.health)} healthy, got ${litres((now.litres[p.id] ?? 0) + (now.poured[p.id] ?? 0))}, ${thirst(p)}`
  })
  return [
    'About you today:', factsOf(id, season, week, names, weather, troubles), '',
    week < SEASON ? `Week ${week + 1} of ${SEASON} of the summer.` : `Week ${week + 1} of the year. The harvest was in week ${SEASON}.`, '',
    `About ${s.name.toLowerCase()} in general: grows to ${Math.round(s.maxHeight * 100)} cm tall and ${Math.round(s.maxRadius * 200)} cm wide, roots ${Math.round(s.rootDepth * 100)} cm deep, about ${s.canopyDays} days to full size.`, '',
    'Everyone in the garden this week:', ...crowd,
  ].join('\n')
}

/**
 * Litres, percentages and degrees in an answer that are not in the notes. Those are claims about this garden, so they have to be true.
 * Every litre in the notes is for a week, so litres a day are wrong whatever the number.
 */
export function madeUp(answer: string, notes: string): string[] {
  const known = new Set((notes.match(/\d+(\.\d+)?/g) ?? []).flatMap((n) => [n, String(Math.round(Number(n)))]))
  const daily = [...answer.matchAll(/\d+(?:\.\d+)?\s*(?:L|lit(?:re|er)s?)(?: of water)? (?:a|per|each|every) day\b/gi)].map((m) => m[0])
  const rest = daily.reduce((text, d) => text.replace(d, ''), answer)
  return [...daily, ...[...rest.matchAll(/(\d+(?:\.\d+)?)\s*(?:L\b|lit(?:re|er)s?\b|%|percent\b|°)/gi)].map((m) => m[1]).filter((n) => !known.has(n))]
}
