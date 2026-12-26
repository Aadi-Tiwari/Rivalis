import type { PlantSpec, PlantType, SpeciesId } from '../sim/types.ts'

type Shown = SpeciesId | PlantType
/** Whose picture and model a plant gets: a red lettuce has its own, though it lives like any lettuce. */
export const lookOf = (p: Pick<PlantSpec, 'species' | 'type'>): Shown => p.type ?? p.species
export const modelUrl = (shown: Shown) => `/models/${shown}.glb`
export const thumbUrl = (shown: Shown) => `/thumbs/${shown}.webp`
