// Prints one season of the sample garden. node scripts/inspect-season.ts [litres a week]
import { runSeason } from '../src/sim/season.ts'
import { SAMPLE_CONFIG, SAMPLE_GARDEN } from '../src/sim/sample.ts'
import type { Plan } from '../src/sim/types.ts'

const config = { ...SAMPLE_CONFIG, weeklyWater: Number(process.argv[2] ?? SAMPLE_CONFIG.weeklyWater) }
const plans: Plan[] = [{ hose: 'equal', swaps: false }, { hose: 'best', swaps: false }, { hose: 'bids', swaps: true }]
for (const plan of plans) {
  const start = performance.now()
  const season = runSeason(SAMPLE_GARDEN, config, plan)
  const last = season.weeks.at(-1)!
  const poured = season.weeks.reduce((t, w) => t + Object.values(w.litres).reduce((a, b) => a + b, 0), 0)
  console.log(`\n${plan.hose}: ${last.plants.filter((p) => p.alive).length} of ${last.plants.length} alive, ${poured.toFixed(0)} L poured, ${(performance.now() - start).toFixed(0)} ms`)
  console.log('  ' + last.plants.map((p) => `${p.id} ${p.health.toFixed(2)}`).join('  '))
  for (const s of season.swaps) console.log(`  swap ${s.a} and ${s.b} (+${s.gainA.toFixed(2)} / +${s.gainB.toFixed(2)}, garden +${s.gainAll.toFixed(2)})`)
}
