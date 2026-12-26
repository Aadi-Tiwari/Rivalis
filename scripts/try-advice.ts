import { harvestOf, ideasFor } from '../src/sim/advice.ts'
import { rivalries } from '../src/sim/rivals.ts'
import { BEDS } from '../src/sim/beds.ts'
import { runSeason } from '../src/sim/season.ts'
import { SAMPLE_CONFIG, SAMPLE_GARDEN } from '../src/sim/sample.ts'
import { troubledWeather } from '../src/sim/trouble.ts'
import { judged, pouredIn, withChange } from '../src/sim/tryout.ts'
import type { GardenConfig, Sprinkler, TroubleKind } from '../src/sim/types.ts'
const sprinklers = BEDS.flatMap((b) => [0, 1, 2, 3].map((i): Sprinkler => ({ id: `spray-${(b.z > 0 ? 4 : 0) + i + 1}`, kind: 'spray', x: -1.35 + 0.9 * i, z: b.z, reach: 0.6, litres: 37 })))
const kind = (process.argv[2] ?? 'drought') as TroubleKind
const config: GardenConfig = { ...SAMPLE_CONFIG, weeklyWater: Number(process.argv[3] ?? 300), troubles: [{ kind, fromWeek: 8, weeks: kind === 'drought' ? 10 : 3, strength: 0.5 }], watering: { control: 'auto', byHand: false, sprinklers, cans: {} } }
const season = runSeason(SAMPLE_GARDEN, config, { hose: 'rehearsed', swaps: true })
const weather = troubledWeather(config)
const before = { harvest: harvestOf(season), litres: pouredIn(season) }
console.log(kind, before, 'swaps', season.swaps.length)
for (const r of rivalries(season.weeks[8].plants, weather[8], config.latitude).slice(0, 6)) console.log(`  ${r.taker} takes ${r.over} ${r.amount.toFixed(2)} from ${r.loser} ${r.hurts ? 'HURTS' : ''}`)
const t = performance.now()
const ideas = ideasFor({ layout: season.layout, beds: BEDS, config, season, weather, week: 8 })
console.log(`ideas in ${(performance.now() - t).toFixed(0)} ms`)
for (const idea of ideas) {
  const plot = withChange({ plants: season.layout, config }, idea.change)
  const tried = judged(idea, runSeason(plot.plants, plot.config, { hose: 'rehearsed', swaps: false }), before)
  console.log(`  ${idea.kind.padEnd(10)} +${tried.gain.toFixed(1)} harvest, saves ${tried.saves.toFixed(0)} L a week, for ${idea.helps.join(' ')}`)
}
