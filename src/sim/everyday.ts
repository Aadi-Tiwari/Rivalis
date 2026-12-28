// Litres and percentages in things you can picture: watering cans, and kilos of food.
import { foodOn } from './food.ts'
import { SEASON } from './season.ts'
import type { Season } from './types.ts'

/** Litres in one big watering can. */
export const CAN = 10
/** Litres in an Olympic pool: 50 by 25 metres and 2 metres deep. */
export const POOL = 2_500_000
export const LITRES_PER_GALLON = 3.78541

export const foodIn = (s: Season, end = SEASON) => foodOn(s.weeks[Math.min(end, s.weeks.length) - 1].plants)

export const kilos = (v: number) => (v < 10 ? `${v.toFixed(1)} kg` : v < 1000 ? `${Math.round(v)} kg` : `${round(v / 1000)} tonnes`)
/** Big amounts to the nearest thing you can say out loud. */
export const round = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} million` : v >= 1e4 ? (Math.round(v / 1000) * 1000).toLocaleString('en-US') : v >= 100 || v % 1 === 0 ? Math.round(v).toLocaleString('en-US') : v.toFixed(v < 10 ? 1 : 0))
export const cans = (litres: number) => {
  const n = Math.round(litres / CAN)
  return `${n.toLocaleString('en-US')} watering can${n === 1 ? '' : 's'}`
}
