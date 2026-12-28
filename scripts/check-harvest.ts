// Compares what thirst costs a crop here with what the FAO says it costs.
// node scripts/check-harvest.ts [src/data/harvest-check.json]
import { writeFileSync } from 'node:fs'
import { SPECIES } from '../src/sim/species.ts'
import { CHECKED, FITTED, gap, table } from '../src/sim/thirst-check.ts'
import { YEARS } from '../src/sim/weather.ts'

const points = (v: number) => (v * 100).toFixed(0).padStart(3)
const [fitted, checked] = [table(FITTED), table(CHECKED)]
console.log('each cell: water use lost -> harvest lost in the simulation (FAO says)')
for (const { id, cells } of [...fitted, ...checked]) console.log(SPECIES[id].name.padEnd(11), cells.map((c) => `${points(c.water)}->${points(c.harvest)} (${points(c.book)})`).join('  '))
console.log(`typical gap: ${(gap(fitted) * 100).toFixed(1)} points on the five crops it was fitted on, ${(gap(checked) * 100).toFixed(1)} on the five it was not`)
if (process.argv[2]) {
  const round = (v: number) => Math.round(v * 1000) / 1000
  writeFileSync(process.argv[2], `${JSON.stringify({ seasons: YEARS.length, fitted: round(gap(fitted)), checked: round(gap(checked)), tomato: checked.at(-1)!.cells.map((c) => [c.water, c.harvest, c.book].map(round)) })}\n`)
}
