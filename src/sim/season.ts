import type {
  Bid, Flow, GardenConfig, Hose, Plan, PlantSpec, PlantState, Season, Swap, WaterSplit, WeekResult,
} from './types.ts'
import { settle, wishes, type Thought, type Wish } from './brain.ts'
import { KILOS } from './food.ts'
import { growPlant, growWeek, lightFor, seedling, soilCapacity, weatherAt } from './grow.ts'
import { pourAt } from './pour.ts'
import { SPECIES } from './species.ts'
import { coverage, type Coverage } from './sprinklers.ts'
import { daySun, radiusOf } from './sun.ts'
import { barrelCatch, barrelRoom } from './things.ts'
import { troubledWeather, waterAt } from './trouble.ts'

/** Weeks a plant looks ahead. */
const HORIZON = 6
/** Plants weigh the normal forecast equally with one where the water is cut this far. */
const DRY_SPELL = 0.6
/** The week's water is handed out in this many equal portions. */
const PORTIONS = 40
/** Being alive counts on top of being healthy, up to this health. */
const SAFE = 0.3
/** A portion has to add at least this much health somewhere, or it stays in the tap. */
const WORTH_POURING = 0.0005
/** Anyone turns the hose off in a week this wet, mm. */
export const WET_WEEK = 25
const MAX_SWAPS = 8
/** Weeks from planting to harvest. The network was trained on seasons this long. */
export const SEASON = 18
/** Moving two plants is work, so it has to add this much season health to the garden. */
const WORTH_MOVING = 0.05

type HandPoured = Pick<WaterSplit, 'poured' | 'missed'>

/** Where the season this week belongs to ends. A year is planned one season at a time. */
export const seasonEnd = (week: number, weeks: number) => Math.min(weeks, (Math.floor(week / SEASON) + 1) * SEASON)

/** The part of the year the plants can plan for this week. */
function inSeason(week: number, config: GardenConfig): GardenConfig {
  const end = seasonEnd(week, config.weather.length)
  return end === config.weather.length ? config : { ...config, weather: config.weather.slice(0, end), typical: config.typical.slice(0, end) }
}

/** What the plants know this week: today's water and weather, then a typical summer. */
const asKnown = (week: number, config: GardenConfig, supply = waterAt(week, config)): GardenConfig => ({
  ...config, weeklyWater: supply, troubles: undefined,
  typical: config.typical.with(week, config.weather[week]),
})

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

/** Hand watering happens first and comes out of the same supply. */
function handPoured(week: number, plants: PlantState[], config: GardenConfig): HandPoured & { left: number } {
  const poured: Record<string, number> = {}
  let missed = 0
  let left = waterAt(week, config)
  for (const pour of config.pours ?? []) {
    if (pour.week !== week) continue
    const amount = Math.min(pour.litres, left)
    const soak = pourAt(plants, pour, amount)
    for (const [id, l] of Object.entries(soak.to)) poured[id] = (poured[id] ?? 0) + l
    missed += soak.missed
    left -= amount
  }
  return { poured, missed, left }
}

export function simpleHose(kind: 'equal' | 'bySize', plants: PlantState[], total: number): Record<string, number> {
  const want = (p: PlantState) =>
    !p.alive ? 0 : kind === 'equal' ? 1 : radiusOf(p) ** 2 * SPECIES[p.species].kcMid
  const all = sum(plants.map(want))
  return Object.fromEntries(plants.map((p) => [p.id, all ? (total * want(p)) / all : 0]))
}

/** Sun hours for every plant in each coming week. */
type LightPlan = number[][]

/** Works out the shade once, so weighing many options does not redo the geometry. */
function lightAhead(start: PlantState[], from: number, weeks: number, config: GardenConfig): LightPlan {
  let state = start
  return Array.from({ length: weeks }, (_, i) => {
    const weather = weatherAt(from + i, config, true)
    const light = lightFor(state, weather, config.latitude)
    const water = { litres: simpleHose('bySize', state, config.weeklyWater), poured: {} }
    state = growWeek(state, water, weather, config.latitude, light).plants
    return light
  })
}

/** One plant's expected health if it gets this much hose water every week. */
type Outlook = (index: number, litres: number) => number

function outlookFor(
  week: number, plants: PlantState[], hand: HandPoured, config: GardenConfig,
): Outlook {
  const light = lightAhead(plants, week, HORIZON, config)
  const ahead = light.map((_, i) => {
    const weather = weatherAt(week + i, config, true)
    return { weather, day: daySun(config.latitude, weather.dayOfYear).length }
  })
  return (index, litres) => {
    let value = 0
    for (const later of [1, DRY_SPELL]) {
      let p = plants[index]
      let total = 0
      ahead.forEach(({ weather, day }, i) => {
        const poured = i ? 0 : (hand.poured[p.id] ?? 0)
        p = growPlant(p, light[i][index], day, litres * (i ? later : 1), poured, weather).next
        total += p.health / HORIZON
      })
      // Average health along the way, where it ends up, and whether it makes it at all.
      value += (total + p.health + Math.min(1, p.health / SAFE)) / 6
    }
    return value
  }
}

/** Every plant bids on every portion. The split with the most health across the garden wins. */
function takeBids(plants: PlantState[], total: number, outlook: Outlook): Record<string, number> {
  const portion = total / PORTIONS
  let best: number[] = Array(PORTIONS + 1).fill(0)
  const choices = plants.map((p, i) => {
    if (!p.alive || !portion) return Array<number>(PORTIONS + 1).fill(0)
    const worth = Array.from({ length: PORTIONS + 1 }, (_, k) => outlook(i, k * portion) - k * WORTH_POURING)
    const took: number[] = []
    best = best.map((_, have) => {
      let top = -Infinity
      for (let k = 0; k <= have; k++) {
        const value = best[have - k] + worth[k]
        if (value > top) { top = value; took[have] = k }
      }
      return top
    })
    return took
  })
  const litres: Record<string, number> = {}
  let have = PORTIONS
  for (let i = plants.length - 1; i >= 0; i--) {
    const k = choices[i][have]
    litres[plants[i].id] = k * portion
    have -= k
  }
  return litres
}

type Split = Pick<WaterSplit, 'litres' | 'cans' | 'runs'> & { missed: number; lost: number }
/** Everything that leaves the tap, whether or not it reaches a plant. */
const letOut = ({ cans, runs }: Pick<Split, 'cans' | 'runs'>) => sum(Object.values(cans)) + sum(Object.values(runs))

/** What reaches each plant when it gets this much from the can and every sprinkler lets out this much. */
function openTaps(plants: PlantState[], cans: Record<string, number>, runs: Record<string, number>, covers: Map<string, Coverage>): Split {
  const split: Split = { litres: Object.fromEntries(plants.map((p) => [p.id, cans[p.id] ?? 0])), cans, runs, missed: 0, lost: 0 }
  for (const [id, out] of Object.entries(runs)) {
    const c = covers.get(id)!
    for (const [plant, share] of Object.entries(c.to)) split.litres[plant] += out * share
    split.missed += out * c.missed
    split.lost += out * c.lost
  }
  return split
}

/**
 * A sprinkler waters several plants, so neighbours have to agree. Each portion of water goes through
 * whichever tap is worth the most across everyone it reaches, looking up to a quarter of the supply ahead.
 */
function shareTaps(plants: PlantState[], total: number, at: Outlook, worthPouring: number, byHand: boolean, covers: Map<string, Coverage>): Split {
  const portion = total / PORTIONS
  const index = new Map(plants.map((p, i) => [p.id, i]))
  const taps = [
    ...(byHand ? plants.filter((p) => p.alive).map((p) => ({ id: p.id, own: true, to: [[index.get(p.id)!, 1]] })) : []),
    ...[...covers].map(([id, c]) => ({ id, own: false, to: Object.entries(c.to).map(([plant, share]) => [index.get(plant)!, share]) })),
  ]
  const got = plants.map(() => 0)
  const cans: Record<string, number> = {}
  const runs = Object.fromEntries([...covers.keys()].map((id) => [id, 0]))
  for (let left = PORTIONS; left > 0 && portion > 0;) {
    let best = { gain: 0, tap: taps[0], lump: 0 }
    for (const tap of taps) {
      for (const lump of [1, 2, 4, 10]) {
        if (lump > left) break
        const gain = tap.to.reduce((t, [i, share]) => t + at(i, got[i] + lump * portion * share) - at(i, got[i]), 0) / lump - worthPouring
        if (gain > best.gain) best = { gain, tap, lump }
      }
    }
    if (!best.lump) break
    const litres = best.lump * portion
    for (const [i, share] of best.tap.to) got[i] += litres * share
    const book = best.tap.own ? cans : runs
    book[best.tap.id] = (book[best.tap.id] ?? 0) + litres
    left -= best.lump
  }
  return openTaps(plants, cans, runs, covers)
}

const TAP_ROUNDS = 2
const TAP_STEPS = 8
const reachOf = (c: Coverage) => sum(Object.values(c.to))
/** Litres that reach a plant for each litre let out, over the sprinklers that reach anyone. */
const arriving = (covers: Map<string, Coverage>) => {
  const reach = [...covers.values()].map(reachOf).filter((r) => r > 1e-6)
  return sum(reach) / Math.max(1, reach.length)
}

/**
 * Run times that bring every plant as close as they can to what it would get from its own tap. Each step turns a sprinkler up
 * when the plants under it are short and down when they have too much. If that takes more water than there is, everyone settles
 * for less and the sprinklers are set again. The same as open_taps() in brain/plant_brain.py, which the network was trained with.
 */
function setTaps(plants: PlantState[], all: Wish[], covers: Map<string, Coverage>, total: number): Split {
  const index = new Map(plants.map((p, i) => [p.id, i]))
  const taps = [...covers].map(([id, c]) => ({ id, reach: reachOf(c), to: Object.entries(c.to).map(([plant, share]) => [index.get(plant)!, share]) }))
  const useful = taps.filter((t) => t.reach > 1e-6)
  const runs = new Map(taps.map((t) => [t.id, t.reach > 1e-6 ? total / useful.length : 0]))
  const out = () => Math.max(1e-6, sum([...runs.values()]))
  let budget = total * arriving(covers)
  for (let round = 0; round < TAP_ROUNDS; round++) {
    const goal = settle(all, budget)
    for (let step = 0; step < TAP_STEPS; step++) {
      const got = plants.map(() => 0)
      for (const t of useful) for (const [i, share] of t.to) got[i] += runs.get(t.id)! * share
      for (const t of useful) runs.set(t.id, (runs.get(t.id)! * t.to.reduce((sum, [i, share]) => sum + (share * goal[i]) / Math.max(1e-6, got[i]), 0)) / t.reach)
    }
    if (round < TAP_ROUNDS - 1) budget *= Math.min(4, Math.max(0.25, total / out()))
  }
  const least = Math.min(1, total / out())
  return openTaps(plants, {}, Object.fromEntries([...runs].map(([id, litres]) => [id, litres * least])), covers)
}

/** Weighs each amount once, then reads between the points. */
function sampled(plants: PlantState[], total: number, outlook: Outlook): Outlook {
  const portion = total / PORTIONS
  const worth = plants.map((p, i) => (p.alive ? Array.from({ length: PORTIONS + 1 }, (_, k) => outlook(i, k * portion)) : [0, 0]))
  return (i, litres) => {
    const k = Math.min(PORTIONS, portion ? litres / portion : 0)
    const low = Math.floor(k)
    return worth[i][low] + (worth[i][Math.min(PORTIONS, low + 1)] - worth[i][low]) * (k - low)
  }
}

/** The same trade as settle(), written as a value for each amount: worth less and less, and nothing past the wish. */
const wished = (all: Wish[]): Outlook => (i, litres) => {
  const { want, worth } = all[i]
  const past = Math.max(0, litres - want)
  return worth * (Math.log(Math.min(litres, want) + 0.05) - past)
}

/** Compared with an equal split, who gave up water and who got it. Closest pairs first. */
function flowsFrom(plants: PlantState[], litres: Record<string, number>, share: number): Flow[] {
  const over = new Map(plants.filter((p) => p.alive).map((p) => [p, litres[p.id] - share]))
  const pairs = [...over.keys()].flatMap((from) =>
    [...over.keys()].filter((to) => over.get(from)! < 0 && over.get(to)! > 0)
      .map((to) => ({ from, to, far: Math.hypot(from.x - to.x, from.z - to.z) })))
  const flows: Flow[] = []
  for (const { from, to } of pairs.sort((a, b) => a.far - b.far)) {
    const amount = Math.min(-over.get(from)!, over.get(to)!)
    if (amount < 0.05) continue
    over.set(from, over.get(from)! + amount)
    over.set(to, over.get(to)! - amount)
    flows.push({ from: from.id, to: to.id, litres: amount })
  }
  return flows
}

/** Season-long health of every plant in a layout, averaged over a normal and a dry season. */
function layoutHealth(specs: PlantSpec[], config: GardenConfig): number[] {
  const weeks = config.weather.length
  const sprouts = () => specs.map((s) => seedling(s, config.things))
  const light = lightAhead(sprouts(), 0, weeks, config)
  const totals = specs.map(() => 0)
  for (const water of [config.weeklyWater, config.weeklyWater * DRY_SPELL]) {
    let plants = sprouts()
    for (let week = 0; week < weeks; week++) {
      const split = { litres: simpleHose('bySize', plants, water), poured: {} }
      plants = growWeek(plants, split, weatherAt(week, config, true), config.latitude, light[week]).plants
      plants.forEach((p, i) => { totals[i] += p.health / weeks / 2 })
    }
  }
  return totals
}

/** Planting day: keep making the trade that helps the garden most, until none is worth the work. */
export function swapSpots(specs: PlantSpec[], config: GardenConfig): { layout: PlantSpec[]; swaps: Swap[] } {
  let layout = specs
  const swaps: Swap[] = []
  while (swaps.length < MAX_SWAPS) {
    const now = layoutHealth(layout, config)
    let best: { swap: Swap; layout: PlantSpec[] } | null = null
    for (let i = 0; i < layout.length; i++) {
      for (let j = i + 1; j < layout.length; j++) {
        const [a, b] = [layout[i], layout[j]]
        if (a.species === b.species) continue
        const trial = layout.with(i, { ...a, x: b.x, z: b.z }).with(j, { ...b, x: a.x, z: a.z })
        const then = layoutHealth(trial, config)
        const gainAll = sum(then) - sum(now)
        if (gainAll < WORTH_MOVING || gainAll <= (best?.swap.gainAll ?? 0)) continue
        best = { swap: { a: a.id, b: b.id, gainA: then[i] - now[i], gainB: then[j] - now[j], gainAll }, layout: trial }
      }
    }
    if (!best) break
    swaps.push(best.swap)
    layout = best.layout
  }
  return { layout, swaps }
}

function think(plants: PlantState[], week: number, total: number, hand: HandPoured, config: GardenConfig): Thought[] {
  const now = config.weather[week]
  // They plan with what will reach them. Some of what a sprinkler lets out lands where nothing grows.
  const good = onlySprinklers(config) ? arriving(coversOf(plants, config, week)) : 1
  // Hand watering has already soaked in by the time they are asked.
  const wet = plants.map((p) => (hand.poured[p.id] ? { ...p, soil: Math.min(soilCapacity(p) * 2, p.soil + hand.poured[p.id]) } : p))
  return wishes(wet, lightFor(plants, now, config.latitude), daySun(config.latitude, now.dayOfYear).length, week, total * good, now, { ...config, weeklyWater: config.weeklyWater * good })
}

const onlySprinklers = ({ watering }: GardenConfig) => watering !== undefined && !watering.byHand

const coversOf = (plants: PlantState[], config: GardenConfig, week: number) =>
  new Map((config.watering?.sprinklers ?? []).map((s) => [s.id, coverage(s, plants, config.weather[week])]))

/** What the network's wishes come to with the sprinklers and cans this garden has. */
function askNetwork(plants: PlantState[], week: number, total: number, hand: HandPoured, config: GardenConfig): Split {
  const all = think(plants, week, total, hand, config)
  const { byHand = true, sprinklers = [] } = config.watering ?? {}
  if (!byHand) return setTaps(plants, all, coversOf(plants, config, week), total)
  if (sprinklers.length) return shareTaps(plants, total, wished(all), 0, byHand, coversOf(plants, config, week))
  const litres = settle(all, total)
  return openTaps(plants, Object.fromEntries(plants.map((p, i) => [p.id, litres[i]])), {}, new Map())
}

/** How much of the ending is counted in kilos. The rest counts every plant the same, so a lettuce still matters next to a pumpkin. */
const IN_KILOS = 0.5
/** What a whole season's water is worth, next to a full harvest. */
const WATER_PRICE = 0.1

/** How good an ending is: the harvest and everyone alive, less a little for the water it took. The network was trained on nearly the same sum. */
function ending(plants: PlantState[], used: number, supply: number): number {
  const count = plants.length || 1
  const ripe = plants.map((p) => p.size * p.health)
  const gives = plants.map((p) => KILOS[p.species] ?? 0)
  const harvest = sum(ripe) / count
  const food = sum(gives) > 0.05 ? sum(ripe.map((r, i) => r * gives[i])) / sum(gives) : harvest
  return (1 - IN_KILOS) * harvest + IN_KILOS * food + (0.1 * sum(plants.map((p) => Math.min(1, p.health / SAFE)))) / count - (WATER_PRICE * used) / Math.max(1, supply)
}

/**
 * Rehearses the rest of the season with this week's water split one way, the network running every week after it.
 * It only uses what the plants know: today's weather and supply, then a typical summer. Higher is a better ending.
 */
function rehearse(start: PlantState[], first: Split, hand: HandPoured, week: number, known: GardenConfig): number {
  let plants = growWeek(start, { litres: first.litres, ...hand }, known.typical[week], known.latitude).plants
  let used = letOut(first)
  const later = { ...known, weather: known.typical }
  const nothing = { poured: {}, missed: 0 }
  for (let w = week + 1; w < later.weather.length; w++) {
    const total = later.weather[w].rain >= WET_WEEK ? 0 : later.weeklyWater
    const next = askNetwork(plants, w, total, nothing, later)
    used += letOut(next)
    plants = growWeek(plants, { litres: next.litres, poured: {} }, later.weather[w], later.latitude).plants
  }
  return ending(plants, used, SEASON * known.weeklyWater)
}

/** Runs one week's thinking again from a finished season, to look inside the network. */
export function thoughtsAt(season: Season, setup: GardenConfig, week: number): { plants: PlantState[]; total: number; thoughts: Thought[] } {
  const config = inSeason(week, { ...setup, weather: troubledWeather(setup) })
  const plants = week ? season.weeks[week - 1].plants : season.layout.map((s) => seedling(s, config.things))
  const { left, ...hand } = handPoured(week, plants, asKnown(week, config, season.weeks[week].supply))
  const total = config.weather[week].rain >= WET_WEEK ? 0 : left
  return { plants, total, thoughts: think(plants, week, total, hand, config) }
}

/** What you carry to each plant until you say otherwise. With sprinklers running, that is nothing. */
export const usualCan = (config: Pick<GardenConfig, 'weeklyWater' | 'watering'>, plants: number) =>
  config.watering?.sprinklers.length ? 0 : config.weeklyWater / Math.max(1, plants)

/** Decides every tap for one week. */
function runTaps(
  hose: Hose, plants: PlantState[], total: number, outlook: Outlook, hand: HandPoured, config: GardenConfig, week: number,
): Split {
  const { byHand = true, sprinklers = [], cans = {} } = config.watering ?? {}
  const covers = coversOf(plants, config, week)
  const none = Object.fromEntries(sprinklers.map((s) => [s.id, 0]))
  const oneByOne = (litres: Record<string, number>) => openTaps(plants, litres, none, covers)

  if (hose === 'manual') {
    const own = byHand ? Object.fromEntries(plants.filter((p) => p.alive).map((p) => [p.id, cans[p.id] ?? usualCan(config, plants.length)])) : {}
    const asked = sum(Object.values(own)) + sum(sprinklers.map((s) => s.litres))
    // Every tap runs weaker when there is not enough to go round.
    const flow = asked > total ? total / asked : 1
    const weaker = (list: Record<string, number>) => Object.fromEntries(Object.entries(list).map(([id, l]) => [id, l * flow]))
    return openTaps(plants, weaker(own), weaker(Object.fromEntries(sprinklers.map((s) => [s.id, s.litres]))), covers)
  }
  const shared = sprinklers.length > 0 || !byHand
  const bidding = () => (shared
    ? shareTaps(plants, total, sampled(plants, total, outlook), WORTH_POURING, byHand, covers)
    : oneByOne(takeBids(plants, total, outlook)))
  if (hose === 'bids') return bidding()
  if (hose === 'brain' || hose === 'rehearsed') {
    const asked = askNetwork(plants, week, total, hand, config)
    if (hose === 'brain' || !total) return asked
    const careful = bidding()
    const half = (a: Record<string, number>, b: Record<string, number>) =>
      Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((id) => [id, ((a[id] ?? 0) + (b[id] ?? 0)) / 2]))
    const mixed = openTaps(plants, half(asked.cans, careful.cans), half(asked.runs, careful.runs), covers)
    const known = asKnown(week, config, total + sum(Object.values(hand.poured)) + hand.missed)
    const ends = [asked, mixed, careful].map((plan) => ({ plan, end: rehearse(plants, plan, hand, week, known) }))
    return ends.reduce((a, b) => (b.end > a.end ? b : a)).plan
  }
  if (!byHand) return openTaps(plants, {}, Object.fromEntries(sprinklers.map((s) => [s.id, total / sprinklers.length])), covers)
  const [equal, bySize] = [simpleHose('equal', plants, total), simpleHose('bySize', plants, total)]
  if (hose !== 'best') return oneByOne(hose === 'equal' ? equal : bySize)
  const worth = (litres: Record<string, number>) => sum(plants.map((p, i) => (p.alive ? outlook(i, litres[p.id]) : 0)))
  return oneByOne(worth(bySize) >= worth(equal) ? bySize : equal)
}

export function runSeason(specs: PlantSpec[], setup: GardenConfig, plan: Plan): Season {
  const year = { ...setup, weather: troubledWeather(setup) }
  const { layout, swaps } = plan.swaps ? swapSpots(specs, asKnown(0, inSeason(0, year))) : { layout: specs, swaps: [] }
  let plants = layout.map((s) => seedling(s, year.things))
  const weeks: WeekResult[] = []
  const room = barrelRoom(year)
  let barrel = 0

  for (let week = 0; week < year.weather.length; week++) {
    const config = inSeason(week, year)
    // With nothing left to harvest there is no ending to rehearse, so the network answers on its own.
    const hose = plan.hose === 'rehearsed' && week >= SEASON ? 'brain' : plan.hose
    const tap = waterAt(week, config)
    const topUp = Math.min(barrel, config.weeklyWater - tap)
    const known = asKnown(week, config, tap + topUp)
    const { left, ...hand } = handPoured(week, plants, known)
    const outlook = outlookFor(week, plants, hand, known)
    // You can leave your own taps on in the rain. Everyone else turns them off.
    const wet = plan.hose !== 'manual' && config.weather[week].rain >= WET_WEEK
    const split = runTaps(hose, plants, wet ? 0 : left, outlook, hand, config, week)
    const { litres } = split

    const living = plants.filter((p) => p.alive).length
    const share = living ? left / living : 0
    const bids: Record<string, Bid> = {}
    const agents = plan.hose === 'bids' || plan.hose === 'brain' || plan.hose === 'rehearsed'
    if (agents) {
      plants.forEach((p, i) => {
        if (p.alive) bids[p.id] = { withNone: outlook(i, 0), withShare: outlook(i, share), withPlan: outlook(i, litres[p.id]) }
      })
    }
    // A sprinkler waters whole patches, so there is no fair share to compare with.
    const flows = agents && !config.watering?.sprinklers.length ? flowsFrom(plants, litres, share) : []
    const grown = growWeek(plants, { litres, ...hand }, config.weather[week], config.latitude)
    const out = letOut(split)
    const spent = tap + topUp - left + out
    const kept = Math.max(0, barrel - Math.max(0, spent - tap))
    barrel = Math.min(room, kept + barrelCatch(config.weather[week].rain, room))
    plants = grown.plants
    weeks.push({
      week, plants, share, bids, flows, ...split, poured: hand.poured, missed: hand.missed + split.missed,
      saved: left - out, waterUsed: grown.used, supply: tap + topUp, barrel,
    })
  }
  return { layout, swaps, weeks }
}
