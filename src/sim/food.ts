// How many kilos of food each plant gives.
import type { PlantState, SpeciesId } from './types.ts'

const KILOS_PER_POUND = 0.45359
/**
 * A usual home harvest. Pounds from 100 feet of row: Michigan State University Extension, Vegetable Production Chart, Table 4.
 * Inches between plants in that row: Rutgers Cooperative Extension, FS129. Garlic is not in FS129, so its spacing is Cornell's.
 * Corn is counted in kernels, 0.36 pounds an ear. Beans are bush beans and peas are shelled.
 */
const ROWS: Partial<Record<SpeciesId, [pounds: number, inches: number]>> = {
  tomato: [165, 24], pepper: [120, 15], eggplant: [115, 30], lettuce: [50, 8], cabbage: [120, 18], kale: [100, 15], chard: [85, 6],
  spinach: [50, 4], celery: [430, 6], broccoli: [40, 15], cauliflower: [90, 24], carrot: [120, 3], beet: [100, 3], radish: [10, 1],
  onion: [115, 4], garlic: [25, 6], turnip: [100, 3], potato: [150, 12], sweetpotato: [40, 12], beans: [60, 4], peas: [30, 2],
  cucumber: [200, 36], corn: [36, 12], parsley: [30, 6], squash: [300, 48], zucchini: [240, 24], watermelon: [100, 36], melon: [110, 36],
}
/** Pounds from one plant: North Carolina State Extension, Gardener Handbook, chapter 14. The blueberry is a bush in its third year. */
const BUSHES: Partial<Record<SpeciesId, number>> = { strawberry: 1 / 3, blueberry: 1 / 2 }

/** Kilos one healthy, full-grown plant gives. Herbs for flavour, flowers, ferns and grass are not counted as food. */
export const KILOS: Partial<Record<SpeciesId, number>> = Object.fromEntries([
  ...Object.entries(ROWS).map(([id, [pounds, inches]]) => [id, (pounds * inches * KILOS_PER_POUND) / 1200]),
  ...Object.entries(BUSHES).map(([id, pounds]) => [id, pounds * KILOS_PER_POUND]),
])

/** Kilos of food on these plants. A plant that got halfway gives half its usual harvest, the same rule as the harvest score. */
export const foodOn = (plants: PlantState[]) => plants.reduce((t, p) => t + (p.alive ? p.size * p.health * (KILOS[p.species] ?? 0) : 0), 0)
