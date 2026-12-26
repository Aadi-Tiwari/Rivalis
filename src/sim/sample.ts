import type { GardenConfig, PlantSpec, SpeciesId } from './types.ts'
import { LATITUDE, summer } from './weather.ts'

const row = (species: SpeciesId, z: number, ...xs: number[]): PlantSpec[] =>
  xs.map((x, i) => ({ id: `${species}-${i + 1}`, species, x, z }))

/** A family garden planted the easy way: one kind per block, tall things wherever they fit. */
export const SAMPLE_GARDEN: PlantSpec[] = [
  ...row('lettuce', -1.1, -1.5, -1.15, -0.8),
  ...row('carrot', -0.6, -1.5, -1.2, -0.9),
  ...row('basil', -0.8, -0.25, 0.2),
  ...row('zucchini', -0.85, 1.15),
  ...row('tomato', 0.8, -1.35, -0.6, 0.15),
  ...row('pepper', 0.85, 0.75, 1.15, 1.55),
]

export const SAMPLE_CONFIG: GardenConfig = {
  latitude: LATITUDE,
  ...summer('2024'),
  weeklyWater: 90,
  troubles: [{ kind: 'drought', fromWeek: 8, weeks: 10, strength: 0.5 }],
}
