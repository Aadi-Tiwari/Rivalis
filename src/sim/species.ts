import type { Species, SpeciesId } from './types.ts'

// Where the numbers come from:
//   kcMid, rootDepth, dryLimit, canopyDays: FAO Irrigation and Drainage Paper 56,
//     Tables 12, 22 (shallow end of each range) and 11 (nearest spring or summer planting).
//   coldest, hottest: average temperature limits, "Vegetable Characteristics",
//     UC Cooperative Extension, Placer and Nevada Counties, 31-043C-11 (after Knott's Handbook).
//   sunMin: Iowa State Extension (leafy greens 3 to 4 h, most vegetables at least 6 h).
//     Partial shade crops without a stated number use 4 h.
//   height, radius: sized to match the 3D models and trellises, not a published table.
//   Grass and clover are the "turf, cool season" and "clover hay" rows of the same tables.
// Crops missing from those tables borrow from a close relative and are listed in ESTIMATED.
const F = (fahrenheit: number) => ((fahrenheit - 32) * 5) / 9

const row = (
  id: SpeciesId, name: string, sunMin: number, [cold, hot]: [number, number], kcMid: number,
  [rootDepth, dryLimit]: [number, number], canopyDays: number, [maxHeight, maxRadius]: [number, number],
): Species => ({
  id, name, sunMin, coldest: F(cold), hottest: F(hot), kcMid, rootDepth, dryLimit, canopyDays,
  maxHeight, maxRadius,
})

const ALL: Species[] = [
  row('tomato', 'Tomato', 6, [65, 80], 1.15, [0.7, 0.4], 75, [1.6, 0.36]),
  row('pepper', 'Pepper', 6, [65, 80], 1.05, [0.5, 0.3], 65, [0.75, 0.22]),
  row('eggplant', 'Eggplant', 6, [65, 95], 1.05, [0.7, 0.45], 75, [0.95, 0.27]),
  row('lettuce', 'Lettuce', 3, [45, 75], 1.0, [0.3, 0.3], 50, [0.25, 0.14]),
  row('cabbage', 'Cabbage', 4, [40, 75], 1.05, [0.5, 0.45], 50, [0.35, 0.23]),
  row('kale', 'Kale', 3, [40, 75], 1.05, [0.5, 0.45], 50, [0.45, 0.22]),
  row('chard', 'Chard', 3, [40, 75], 1.05, [0.6, 0.5], 40, [0.45, 0.18]),
  row('spinach', 'Spinach', 3, [40, 75], 1.0, [0.3, 0.2], 40, [0.22, 0.12]),
  row('carrot', 'Carrot', 4, [45, 75], 1.05, [0.5, 0.35], 70, [0.45, 0.1]),
  row('beet', 'Beet', 4, [40, 75], 1.05, [0.6, 0.5], 40, [0.42, 0.12]),
  row('radish', 'Radish', 4, [40, 75], 0.9, [0.3, 0.3], 15, [0.25, 0.08]),
  row('onion', 'Onion', 6, [45, 85], 1.05, [0.3, 0.3], 40, [0.5, 0.1]),
  row('beans', 'Beans', 6, [50, 80], 1.05, [0.5, 0.45], 50, [1.8, 0.22]),
  row('peas', 'Peas', 4, [45, 75], 1.15, [0.6, 0.35], 50, [1.35, 0.2]),
  row('cucumber', 'Cucumber', 6, [60, 90], 1.0, [0.7, 0.5], 50, [1.6, 0.26]),
  row('basil', 'Basil', 6, [60, 85], 1.15, [0.4, 0.4], 56, [0.45, 0.18]),
  row('mint', 'Mint', 3, [45, 80], 1.15, [0.4, 0.4], 56, [0.4, 0.18]),
  row('squash', 'Pumpkin', 6, [50, 90], 1.0, [1.0, 0.35], 50, [0.6, 0.5]),
  row('zucchini', 'Zucchini', 6, [50, 90], 0.95, [0.6, 0.5], 50, [0.6, 0.42]),
  row('watermelon', 'Watermelon', 6, [65, 95], 1.0, [0.8, 0.4], 50, [0.45, 0.5]),
  row('strawberry', 'Strawberry', 6, [45, 80], 0.85, [0.2, 0.2], 63, [0.25, 0.16]),
  { ...row('fern', 'Fern', 1, [45, 75], 0.9, [0.3, 0.3], 84, [0.6, 0.3]), sunMax: 4 },
  row('corn', 'Sweet corn', 6, [50, 95], 1.15, [0.8, 0.5], 50, [1.9, 0.24]),
  row('potato', 'Potato', 6, [45, 75], 1.15, [0.4, 0.35], 55, [0.55, 0.22]),
  row('sweetpotato', 'Sweet potato', 6, [65, 95], 1.15, [1.0, 0.65], 50, [0.4, 0.3]),
  row('broccoli', 'Broccoli', 4, [40, 75], 1.05, [0.4, 0.45], 50, [0.5, 0.23]),
  row('cauliflower', 'Cauliflower', 4, [45, 75], 1.05, [0.4, 0.45], 50, [0.45, 0.24]),
  row('celery', 'Celery', 4, [45, 75], 1.05, [0.3, 0.2], 65, [0.5, 0.13]),
  row('garlic', 'Garlic', 6, [45, 85], 1.0, [0.3, 0.3], 40, [0.45, 0.08]),
  row('turnip', 'Turnip', 4, [40, 75], 1.1, [0.5, 0.5], 40, [0.38, 0.12]),
  row('melon', 'Cantaloupe', 6, [60, 90], 0.85, [0.9, 0.45], 75, [0.4, 0.45]),
  row('blueberry', 'Blueberry', 6, [45, 80], 1.05, [0.6, 0.5], 60, [0.8, 0.26]),
  row('parsley', 'Parsley', 4, [45, 75], 1.15, [0.4, 0.4], 56, [0.32, 0.14]),
  row('lavender', 'Lavender', 6, [45, 90], 0.6, [0.5, 0.6], 60, [0.5, 0.2]),
  row('sunflower', 'Sunflower', 6, [50, 90], 1.1, [0.8, 0.45], 60, [1.75, 0.2]),
  row('marigold', 'Marigold', 6, [50, 90], 0.9, [0.3, 0.4], 50, [0.35, 0.14]),
  row('clover', 'Clover', 4, [40, 85], 0.9, [0.6, 0.5], 40, [0.16, 0.18]),
  row('grass', 'Grass', 4, [40, 85], 0.95, [0.5, 0.4], 40, [0.16, 0.18]),
]

export const SPECIES = Object.fromEntries(ALL.map((s) => [s.id, s])) as Record<SpeciesId, Species>

/** Crops where at least one number above is borrowed or judged, not read from a table. */
export const ESTIMATED: SpeciesId[] = [
  'kale', 'chard', 'basil', 'mint', 'strawberry', 'fern', 'garlic', 'turnip', 'blueberry', 'parsley', 'lavender',
  'sunflower', 'marigold', 'clover', 'grass',
]
