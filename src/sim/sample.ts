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

/**
 * The garden the app opens on: the same fifteen plants, tall ones at the back, set out so the result is a usual one.
 * Of 200 random gardens in this summer and drought, the average harvest was 57% with the network and 33% with a timer.
 * This one gets 53% and 34%.
 */
export const DEMO_GARDEN: PlantSpec[] = [
  ...row('tomato', -1.12, -1.35, -0.81, -0.28),
  ...row('pepper', -1.12, 0.15, 0.49, 0.83),
  ...row('zucchini', -1.12, 1.31),
  ...row('lettuce', -0.58, -0.89, -0.2, 0.5),
  ...row('carrot', 0.58, -1.31, -0.67, -0.03),
  ...row('basil', 0.58, 0.67, 1.42),
]

export const SAMPLE_CONFIG: GardenConfig = {
  latitude: LATITUDE,
  ...summer('2024'),
  weeklyWater: 90,
  troubles: [{ kind: 'drought', fromWeek: 8, weeks: 10, strength: 0.5 }],
}
