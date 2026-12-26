// Does a plant in the simulation drink what a real one was measured to drink?
// node scripts/check-water.ts
// UC measured processing tomatoes in California: 21 to 30 inches over a season, 25 on average, and 0.30 to 0.35 inches a
// day in midseason. https://ipm.ucanr.edu/PMG/r783900811.html
import { writeFileSync } from 'node:fs'
import { growPlant, seedling, dailyThirst, soilCapacity } from '../src/sim/grow.ts'
import { SPECIES } from '../src/sim/species.ts'
import { daySun } from '../src/sim/sun.ts'
import { LATITUDE, YEARS, summer } from '../src/sim/weather.ts'

const INCH = 25.4
const MEASURED = { low: 21, usual: 25, high: 30, day: [0.30, 0.35] as const }
const area = Math.PI * SPECIES.tomato.maxRadius ** 2

const seasons = YEARS.map((year) => {
  let p = seedling({ id: 'a', species: 'tomato', x: 0, z: 0 })
  let used = 0, peak = 0
  for (const weather of summer(year).weather) {
    const sun = daySun(LATITUDE, weather.dayOfYear).length
    // As in the measured fields, it gets all the water it wants. No rain, so every litre is counted.
    const litres = 7 * dailyThirst(p, weather.et0, 1) + Math.max(0, soilCapacity(p) - p.soil)
    const r = growPlant(p, sun, sun, litres, 0, { ...weather, rain: 0 })
    used += r.used
    peak = Math.max(peak, r.used / 7)
    p = r.next
  }
  return { year, inches: used / area / INCH, day: peak / area / INCH, size: p.size }
})
const mean = (of: (s: typeof seasons[number]) => number) => seasons.reduce((t, s) => t + of(s), 0) / seasons.length
for (const s of seasons) console.log(`${s.year}  ${s.inches.toFixed(1)} inches in ${summer(s.year).weather.length} weeks, ${s.day.toFixed(2)} a day at its peak, grown ${Math.round(s.size * 100)}%`)
const round = (v: number, by: number) => Math.round(v * by) / by
writeFileSync('src/data/water-check.json', JSON.stringify({ seasons: seasons.length, inches: round(mean((s) => s.inches), 10), day: round(mean((s) => s.day), 100), measured: MEASURED }, null, 2) + '\n')
console.log(`Simulated ${mean((s) => s.inches).toFixed(1)} inches a season (measured ${MEASURED.low} to ${MEASURED.high}, usually ${MEASURED.usual})`)
console.log(`Simulated ${mean((s) => s.day).toFixed(2)} inches a day at its peak (measured ${MEASURED.day.join(' to ')})`)
