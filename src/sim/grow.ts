import type { GardenConfig, PlantSpec, PlantState, Thing, WaterSplit, WeatherWeek } from './types.ts'
import { SPECIES } from './species.ts'
import { daySun, directSunHours, heightOf, radiusOf } from './sun.ts'
import { NO_SHELTER, shelterAt } from './things.ts'

// Loam, m3 of water per m3 of soil. Stored water is the middle of FAO-56 Table 19 (0.13 to 0.18).
const STORED = 0.155
/** Room between "drained" and "every pore full". Typical loam: 0.46 pore space, 0.25 held after draining. */
const PORE_ROOM = 0.21
/** Roots start to suffocate once less than a tenth of the soil is air. */
const AIR_NEEDED = 0.1
/** Share of the extra water that sinks below the roots each day. */
const DRAINS_PER_DAY = 0.5
const DRAINS_WHEN_SOAKED = 0.1

// How a week changes a plant's health. Fitted so that harvests shrink with less water the way FAO-56 Table 24 says they do,
// on beans, cabbage, onion, pepper and watermelon. scripts/check-harvest.ts compares all ten crops.
/** Health closes this much of the gap to how well the plant is doing. */
const FOLLOWS = 0.3
/** Doing worse than this it goes downhill until it dies, however little health it has left. */
export const DOWNHILL = 0.45
/** How steep that hill is. */
const SLIDE = 0.6
/** What a week of doing this well, 0 to 1, adds to a plant's health or takes from it. */
export const healthStep = (health: number, doing: number) => Math.min((doing - DOWNHILL) * SLIDE, (doing - health) * FOLLOWS)
/** How badly a plant would have to be doing to lose this much in a week. */
export const asBadAs = (loss: number) => DOWNHILL - loss / SLIDE
/** Below this there is nothing left to save. */
export const DEAD = 0.02
/** Degrees C past its limit at which a plant in full sun stops coping entirely. */
const TEMPERATURE_MARGIN = 8
/** Health lost in a week of gales by a plant as tall as a person, and in one bad hailstorm. */
const GALE_DAMAGE = 0.3
const HAIL_DAMAGE = 0.5

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))

/** Litres the root zone holds once extra water has drained. */
export function soilCapacity(p: PlantSpec): number {
  const s = SPECIES[p.species]
  return STORED * s.rootDepth * 1000 * Math.PI * s.maxRadius ** 2
}

export function seedling(spec: PlantSpec, things?: Thing[]): PlantState {
  const shelter = shelterAt(spec, things)
  return {
    ...spec, ...(shelter && { shelter }), size: spec.startSize ?? 0.08, health: 0.8, soil: soilCapacity(spec) * 0.8, alive: true,
    sunHours: 0, waterStress: 0, thirst: 0, air: 1, drained: 0,
  }
}

/** Litres a plant would use in a day with no shortage. */
export function dailyThirst(p: PlantState, et0: number, lightShare: number): number {
  const bare = p.shelter ? 0.5 * (1 - p.size) * (1 - p.shelter.evaporation) : 0
  const kc = 0.5 + (SPECIES[p.species].kcMid - 0.5) * p.size - bare
  // Shade lowers water demand but never to zero: diffuse light and dry air remain.
  return et0 * kc * Math.PI * radiusOf(p) ** 2 * (0.35 + 0.65 * lightShare)
}

/** Litres the soil has to hold before roots can drink as much as they like. */
export const easyDrinking = (p: PlantSpec) => soilCapacity(p) * (1 - SPECIES[p.species].dryLimit)

/** 0 when bone dry, 1 while the plant can drink freely (the FAO-56 stress coefficient). */
export const drinking = (p: PlantState, soil: number) => clamp(soil / easyDrinking(p))

/** 1 with enough air around the roots, 0 when every pore is full of water. */
export function breathing(p: PlantState, soil: number): number {
  const extra = Math.max(0, soil / soilCapacity(p) - 1) * STORED
  return clamp((PORE_ROOM - extra) / AIR_NEEDED)
}

/** What holds a plant back the most in a week. */
export type Cause = 'thirst' | 'drowning' | 'shade' | 'glare' | 'heat' | 'cold' | 'storm'

/** Fill this in to follow a week day by day. */
export interface Diary {
  days: { soil: number; share: number }[]
  /** How well it would do with plenty of water, 0 to 1, and the health that wind and hail took. */
  others: number
  battered: number
  cause: Cause
  /** Everything that could hold it back, 0 to 1. The lowest one sets the pace. */
  limits: [Cause, number][]
}

export interface PlantWeek {
  next: PlantState
  /** Litres taken up by the plant or evaporated around it. */
  used: number
  /** Litres that arrived from the hose, by hand and as rain. */
  added: number
}

export function growPlant(
  p: PlantState, sunHours: number, dayLength: number, litres: number, poured: number, weather: WeatherWeek, diary?: Diary,
): PlantWeek {
  if (!p.alive) return { next: p, used: 0, added: 0 }

  const s = SPECIES[p.species]
  const shelter = p.shelter ?? NO_SHELTER
  const lightShare = dayLength ? sunHours / dayLength : 0
  const capacity = soilCapacity(p)
  const full = capacity * (1 + PORE_ROOM / STORED)
  const demand = dailyThirst(p, weather.et0, lightShare)
  const rain = weather.rain * Math.PI * s.maxRadius ** 2

  const sinks = Math.max(shelter.drains, weather.soaked ? DRAINS_WHEN_SOAKED : DRAINS_PER_DAY)

  let soil = p.soil
  let used = 0
  let drained = 0
  let supply = 0
  let air = 0
  for (let day = 0; day < 7; day++) {
    soil += (litres + rain) / 7 + (day === 0 ? poured : 0)
    if (soil > full) {
      drained += soil - full
      soil = full
    }
    const breath = breathing(p, soil)
    // Roots without air cannot drink either.
    const share = drinking(p, soil) * breath
    const drawn = Math.min(soil, demand * share)
    soil -= drawn
    used += drawn
    supply += share / 7
    air += breath / 7
    const sinking = Math.max(0, soil - capacity) * sinks
    soil -= sinking
    drained += sinking
    diary?.days.push({ soil, share })
  }

  const sun = sunHours < s.sunMin
    ? sunHours / s.sunMin
    : 1 - clamp((sunHours - (s.sunMax ?? 24)) / 8)
  const tooHot = clamp((weather.tMean - s.hottest) / TEMPERATURE_MARGIN) * (0.3 + 0.7 * lightShare)
  const tooCold = clamp((s.coldest - weather.tMean - shelter.warm) / TEMPERATURE_MARGIN)
  const score = Math.min(clamp(sun), supply, 1 - tooHot, 1 - tooCold)

  const hail = (weather.hail ?? 0) * shelter.hail
  const battered = (weather.wind ?? 0) * shelter.wind * GALE_DAMAGE * Math.min(1, heightOf(p) / 1.7) + hail * HAIL_DAMAGE
  if (diary) {
    const limits: [Cause, number][] = [
      [air < 0.9 ? 'drowning' : 'thirst', supply], [sunHours < s.sunMin ? 'shade' : 'glare', clamp(sun)], ['heat', 1 - tooHot], ['cold', 1 - tooCold],
    ]
    diary.others = Math.min(...limits.slice(1).map(([, v]) => v))
    diary.battered = battered
    diary.limits = limits
    diary.cause = battered > -healthStep(p.health, score) ? 'storm' : limits.reduce((a, b) => (b[1] < a[1] ? b : a))[0]
  }
  const health = clamp(p.health + healthStep(p.health, score) - battered)
  const size = clamp(p.size * (1 - hail * 0.3) + (score * health * 7) / s.canopyDays)
  return {
    next: {
      ...p, soil, sunHours, size, health, air, drained,
      alive: health > DEAD, waterStress: 1 - supply, thirst: demand * 7,
    },
    used, added: litres + poured + rain,
  }
}

/** Hours of direct sun for each plant, in order. */
export function lightFor(plants: PlantState[], weather: WeatherWeek, latitude: number): number[] {
  const hours = daySun(latitude, weather.dayOfYear)
  return plants.map((p) => (p.alive ? directSunHours(p, plants, hours) * (weather.clear ?? 1) * (p.shelter?.light ?? 1) : 0))
}

export const weatherAt = (week: number, config: GardenConfig, forecast: boolean): WeatherWeek => {
  const summer = forecast ? config.typical : config.weather
  return summer[Math.min(week, summer.length - 1)]
}

export function growWeek(
  plants: PlantState[], water: Pick<WaterSplit, 'litres' | 'poured'>, weather: WeatherWeek, latitude: number,
  light = lightFor(plants, weather, latitude),
): { plants: PlantState[]; used: number } {
  const dayLength = daySun(latitude, weather.dayOfYear).length
  let used = 0
  const next = plants.map((p, i) => {
    const r = growPlant(p, light[i], dayLength, water.litres[p.id] ?? 0, water.poured[p.id] ?? 0, weather)
    used += r.used
    return r.next
  })
  return { plants: next, used }
}
