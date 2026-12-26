import type { GardenConfig, Trouble, TroubleKind, WeatherWeek } from './types.ts'

export const TROUBLES: Record<TroubleKind, {
  name: string
  /** What full strength means, in the unit shown to people. */
  most: number
  unit: string
  what: string
}> = {
  drought: { name: 'Drought', most: 80, unit: '% less water', what: 'Too little water.' },
  flood: { name: 'Flood', most: 300, unit: ' mm of rain a week', what: 'Too much water. Roots can’t breathe.' },
  heat: { name: 'Heat wave', most: 10, unit: '°C hotter', what: 'Plants overheat and get thirsty faster.' },
  cold: { name: 'Cold snap', most: 14, unit: '°C colder', what: 'Warm weather plants stop coping.' },
  smoke: { name: 'Smoke', most: 80, unit: '% less sun', what: 'Not enough light gets through.' },
  wind: { name: 'Strong wind', most: 100, unit: '% of a gale', what: 'Dries the soil and beats up tall plants.' },
  hail: { name: 'Hail', most: 100, unit: '% of a bad storm', what: 'Shreds leaves in minutes.' },
}

const WINDS: [number, string][] = [[62, 'a gale'], [50, 'nearly a gale'], [39, 'a strong breeze'], [29, 'a fresh breeze'], [20, 'a moderate breeze'], [0, 'a light breeze']]
/** The Beaufort scale puts a gale at 62 to 74 km/h. Full strength here is the top of it. */
const GALE = 75

/** How strong a trouble is, in words people use. */
export function howBad({ kind, strength }: Pick<Trouble, 'kind' | 'strength'>): string {
  if (kind === 'wind') {
    const speed = Math.round(strength * GALE)
    return `${speed} km/h, ${WINDS.find(([from]) => speed >= from)![1]}`
  }
  if (kind === 'hail') return strength < 0.35 ? 'A few stones' : strength < 0.7 ? 'Steady hail' : 'A bad storm'
  return `${Math.round(strength * TROUBLES[kind].most)}${TROUBLES[kind].unit}`
}

/** How much of a week a trouble lasts, 0 to 1. Troubles can start and stop on any day. */
export function shareOf(t: Trouble, week: number): number {
  const share = Math.min(week + 1, t.fromWeek + t.weeks) - Math.max(week, t.fromWeek)
  return share > 0.99 ? 1 : share < 0.01 ? 0 : share
}

export const isActive = (t: Trouble, week: number) => shareOf(t, week) > 0
/** On one day, counted from planting. */
export const isOn = (t: Trouble, day: number) => day + 0.01 >= t.fromWeek * 7 && day + 0.01 < (t.fromWeek + t.weeks) * 7

/** The troubles of a week, each as strong as the part of the week it covers. */
const during = (config: GardenConfig, week: number) =>
  (config.troubles ?? []).filter((t) => isActive(t, week)).map((t) => ({ ...t, strength: t.strength * shareOf(t, week) }))

const TWO_WEEKS = 14
/** How long, in words. */
export function lasting({ weeks }: Pick<Trouble, 'weeks'>): string {
  const days = Math.round(weeks * 7)
  if (days % 7 || days < TWO_WEEKS / 2) return days === 1 ? '1 day' : `${days} days`
  return days === 7 ? '1 week' : `${days / 7} weeks`
}

function hit(w: WeatherWeek, t: Trouble): WeatherWeek {
  const amount = t.strength * TROUBLES[t.kind].most
  switch (t.kind) {
    case 'drought':
      return w
    case 'flood':
      // The ground below is full too, so extra water has nowhere to sink.
      return { ...w, rain: w.rain + amount, soaked: true }
    case 'smoke':
      // About three quarters of evaporation is driven by sunlight.
      return { ...w, clear: (w.clear ?? 1) * (1 - amount / 100), et0: w.et0 * (1 - (0.75 * amount) / 100) }
    case 'wind':
      return { ...w, wind: amount / 100, et0: w.et0 * (1 + (0.4 * amount) / 100) }
    case 'hail':
      return { ...w, hail: amount / 100 }
    default: {
      // Evaporation follows temperature as in the Hargreaves equation, which scales with T + 17.8.
      const change = t.kind === 'heat' ? amount : -amount
      const et0 = w.et0 * Math.max(0.1, (w.tMean + change + 17.8) / (w.tMean + 17.8))
      return { ...w, tMean: w.tMean + change, tMax: w.tMax + change, et0 }
    }
  }
}

/** The weather after every trouble has had its say. */
export const troubledWeather = (config: GardenConfig): WeatherWeek[] =>
  config.weather.map((w, week) => during(config, week).reduce(hit, w))

/** One day of it, with whatever is going on that day at full force. */
export const weatherOn = (config: GardenConfig, day: number): WeatherWeek =>
  (config.troubles ?? []).filter((t) => isOn(t, Math.floor(day))).reduce(hit, config.weather[Math.min(config.weather.length - 1, Math.floor(day / 7))])

/** Litres the garden may use this week. */
export const waterAt = (week: number, config: GardenConfig): number =>
  during(config, week)
    .filter((t) => t.kind === 'drought')
    .reduce((l, t) => l * (1 - (t.strength * TROUBLES.drought.most) / 100), config.weeklyWater)
