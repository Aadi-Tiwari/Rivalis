// Real weather for any place: what happened, the 16 day forecast, then a typical year.
// Open-Meteo, CC BY 4.0. No key and no account.
import type { WeatherWeek } from './sim/types.ts'
import { PLACE, usualYear } from './sim/weather.ts'

export const WEEKS = 52
const DAY = 86_400_000
const YEARS_BACK = 5
const PATIENCE = 15_000

export interface Climate {
  weather: WeatherWeek[]
  typical: WeatherWeek[]
  /** Days since planting. -1 for the demo, where today means nothing, and for a garden that isn’t planted yet. */
  now: number
  /** Days from here on are typical weather, not a forecast. */
  known: number
  /** When the weather was downloaded, in milliseconds. */
  fetched?: number
  /** What we are showing instead, when the weather service can’t be reached. */
  note?: string
}

export interface Place { name: string; latitude: number; longitude: number }

interface Daily {
  time: string[]
  temperature_2m_max: (number | null)[]
  temperature_2m_mean: (number | null)[]
  et0_fao_evapotranspiration: (number | null)[]
  precipitation_sum: (number | null)[]
}
type Day = [tMax: number, tMean: number, et0: number, rain: number]

const FIELDS = 'daily=temperature_2m_max,temperature_2m_mean,et0_fao_evapotranspiration,precipitation_sum&timezone=auto'
const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
export const today = () => new Date().toLocaleDateString('en-CA')

async function get<T>(url: string): Promise<T> {
  const answer = await fetch(url, { signal: AbortSignal.timeout(PATIENCE) })
  if (!answer.ok) throw new Error(`Weather service answered ${answer.status}`)
  return answer.json() as Promise<T>
}

function byDate(daily: Daily): Map<string, Day> {
  const days = new Map<string, Day>()
  daily.time.forEach((t, i) => {
    const day = [
      daily.temperature_2m_max[i], daily.temperature_2m_mean[i],
      daily.et0_fao_evapotranspiration[i], daily.precipitation_sum[i],
    ]
    if (day.every((v) => v !== null)) days.set(t, day as Day)
  })
  return days
}

function toWeeks(start: number, days: Day[]): WeatherWeek[] {
  return Array.from({ length: WEEKS }, (_, w) => {
    const week = days.slice(w * 7, w * 7 + 7)
    const mean = (k: number) => week.reduce((t, d) => t + d[k], 0) / 7
    const date = new Date(start + w * 7 * DAY)
    return {
      dayOfYear: Math.round((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 0)) / DAY),
      tMax: mean(0), tMean: mean(1), et0: mean(2), rain: mean(3) * 7,
    }
  })
}

type Spot = Omit<Place, 'name'>
const savedAs = (place: Spot, startedOn: string) => `climate-year:${place.latitude},${place.longitude},${startedOn},`
const daysSince = (start: number) => Math.max(-1, Math.min(WEEKS * 7 - 1, Math.round((Date.parse(today()) - start) / DAY)))

/** With no connection: the last weather we saved for this garden, or else what Sacramento usually gets. */
export function offlineClimate(place: Spot, startedOn: string): Climate {
  const start = Date.parse(startedOn)
  const now = daysSince(start)
  const last = Object.keys(localStorage).filter((k) => k.startsWith(savedAs(place, startedOn))).sort().at(-1)
  if (last) {
    const saved = JSON.parse(localStorage.getItem(last)!) as Climate
    const when = new Date(saved.fetched!).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
    return { ...saved, now, note: `Can’t reach the weather service, so this is the weather saved on ${when}.` }
  }
  const usual = usualYear(new Date(start))
  return { weather: usual, typical: usual, now, known: 0, note: `Can’t reach the weather service, so this is ${PLACE.split(',')[0]}’s usual weather, not a forecast.` }
}

export async function fetchClimate(place: Spot, startedOn: string): Promise<Climate> {
  const key = savedAs(place, startedOn) + today()
  const saved = localStorage.getItem(key)
  if (saved) return JSON.parse(saved) as Climate

  const at = `latitude=${place.latitude}&longitude=${place.longitude}&${FIELDS}`
  const start = Date.parse(startedOn)
  const [recent, past] = await Promise.all([
    get<{ daily: Daily }>(`https://api.open-meteo.com/v1/forecast?${at}&past_days=92&forecast_days=16`),
    get<{ daily: Daily }>(`https://archive-api.open-meteo.com/v1/archive?${at}&start_date=${iso(start - YEARS_BACK * 365.25 * DAY)}&end_date=${iso(Date.parse(today()) - 7 * DAY)}`),
  ])
  const real = byDate(recent.daily)
  const history = byDate(past.daily)

  const typicalDay = (t: number): Day => {
    const seen: Day[] = []
    for (let y = 1; y <= YEARS_BACK; y++) {
      const d = new Date(t)
      d.setUTCFullYear(d.getUTCFullYear() - y)
      const day = history.get(iso(d.getTime()))
      if (day) seen.push(day)
    }
    return [0, 1, 2, 3].map((k) => seen.reduce((s, d) => s + d[k], 0) / seen.length) as Day
  }
  const dates = Array.from({ length: WEEKS * 7 }, (_, i) => start + i * DAY)
  const typical = dates.map(typicalDay)
  const actual = dates.map((t, i) => real.get(iso(t)) ?? typical[i])
  const lastKnown = dates.findLastIndex((t) => real.has(iso(t)))

  const climate: Climate = {
    weather: toWeeks(start, actual),
    typical: toWeeks(start, typical),
    now: daysSince(start),
    known: lastKnown + 1,
    fetched: Date.now(),
  }
  try { localStorage.setItem(key, JSON.stringify(climate)) } catch { /* fetched again next time */ }
  return climate
}

export async function findPlaces(name: string): Promise<Place[]> {
  const found = await get<{ results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[] }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=5`,
  )
  return (found.results ?? []).map((r) => ({
    name: [r.name, r.admin1 ?? r.country].filter(Boolean).join(', '), latitude: r.latitude, longitude: r.longitude,
  }))
}
