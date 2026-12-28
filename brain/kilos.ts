// The food each kind gives, for the trainer. node brain/kilos.ts
import { writeFileSync } from 'node:fs'
import { KILOS } from '../src/sim/food.ts'
import { SPECIES } from '../src/sim/species.ts'
import type { SpeciesId } from '../src/sim/types.ts'

const kilos = (Object.keys(SPECIES) as SpeciesId[]).map((id) => KILOS[id] ?? 0)
writeFileSync(new URL('./data/kilos.json', import.meta.url), JSON.stringify(kilos))
