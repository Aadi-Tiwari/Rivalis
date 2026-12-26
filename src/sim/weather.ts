import later from '../data/sacramento-rest.json' with { type: 'json' }
import data from '../data/sacramento-summers.json' with { type: 'json' }
import type { WeatherWeek } from './types.ts'

const summers = data.summers as Record<string, WeatherWeek[]>
const rest = later.years as Record<string, WeatherWeek[]>
export const YEARS = Object.keys(summers)
export const PLACE = data.place
export const LATITUDE = data.latitude

const DAY = 86_400_000

interface Weathers { weather: WeatherWeek[]; typical: WeatherWeek[] }

/** One real stretch of weather, plus the average of the same weeks in the other years for the plants to plan with. */
function against(from: Record<string, WeatherWeek[]>, year: string): Weathers {
  const weather = from[year]
  const others = YEARS.filter((y) => y !== year).map((y) => from[y])
  const mean = (week: number, key: 'tMax' | 'tMean' | 'et0' | 'rain') =>
    others.reduce((t, s) => t + s[week][key], 0) / others.length
  const typical = weather.map((w, i) => ({
    dayOfYear: w.dayOfYear, tMax: mean(i, 'tMax'), tMean: mean(i, 'tMean'), et0: mean(i, 'et0'), rain: mean(i, 'rain'),
  }))
  return { weather, typical }
}

/** The 18 weeks from planting to harvest. This is what the benchmark plays. */
export const summer = (year: string) => against(summers, year)

/** The 52 weeks after any day, as they usually go here: the average of all the years we have. */
export function usualYear(from: Date): WeatherWeek[] {
  const all = YEARS.map((y) => [...summers[y], ...rest[y]])
  return Array.from({ length: 52 }, (_, i) => {
    const day = new Date(from.getTime() + i * 7 * DAY)
    const dayOfYear = Math.round((day.getTime() - Date.UTC(day.getUTCFullYear(), 0, 0)) / DAY)
    // Our years start on May 1, day 121.
    const week = Math.round((dayOfYear - 121 + 365) / 7) % 52
    const mean = (key: 'tMax' | 'tMean' | 'et0' | 'rain') => all.reduce((t, y) => t + y[week][key], 0) / all.length
    return { dayOfYear, tMax: mean('tMax'), tMean: mean('tMean'), et0: mean('et0'), rain: mean('rain') }
  })
}

/** The summer and the 34 weeks after it. */
export const wholeYear = (year: string) => against(Object.fromEntries(YEARS.map((y) => [y, [...summers[y], ...rest[y]]])), year)
