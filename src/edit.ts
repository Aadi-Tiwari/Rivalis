// Everything you can do to the garden with a tool.
import { MORE_BEDS, inBed, type Bed } from './sim/beds.ts'
import { SPECIES } from './sim/species.ts'
import { bestSpot } from './sim/spot.ts'
import { SPRINKLERS, coverBeds } from './sim/sprinklers.ts'
import { clearOf } from './sim/things.ts'
import type { PlantSpec, Position, Sprinkler, SpeciesId, SprinklerKind, Thing, ThingKind, Watering } from './sim/types.ts'
import type { Garden } from './store.ts'
import { updateGarden } from './store.ts'

const nextId = (kind: string, taken: { id: string }[]) =>
  `${kind}-${1 + Math.max(0, ...taken.filter((t) => t.id.startsWith(`${kind}-`)).map((t) => Number(t.id.split('-')[1])))}`

/** `layout` is where the plants stand now, which may differ from where they were first put. */
export function plantHere(garden: Garden, layout: PlantSpec[], species: SpeciesId, spot?: Position): string {
  const id = nextId(species, layout)
  const at = spot ?? bestSpot(species, layout, garden.beds, garden.latitude)
  updateGarden({ plants: [...layout, { id, species, ...at }], canMove: false })
  return id
}

export const movePlant = (layout: PlantSpec[], id: string, to: Position) =>
  updateGarden({ plants: layout.map((p) => (p.id === id ? { ...p, ...to } : p)), canMove: false })

export const water = (garden: Garden, change: Partial<Watering>) => updateGarden({ watering: { ...garden.watering, ...change } })

export function addSprinkler(garden: Garden, kind: SprinklerKind, spot: Position): string {
  const { sprinklers } = garden.watering
  const s: Sprinkler = { id: nextId(kind, sprinklers), kind, ...spot, reach: SPRINKLERS[kind].reach, litres: SPRINKLERS[kind].start }
  water(garden, { sprinklers: [...sprinklers, s] })
  return s.id
}
/** Swaps whatever sprinklers there are for an even row in every bed. */
export const coverWithSprinklers = (garden: Garden) => water(garden, { sprinklers: coverBeds(garden.beds, garden.weeklyWater) })
export const changeSprinkler = (garden: Garden, id: string, change: Partial<Sprinkler>) =>
  water(garden, { sprinklers: garden.watering.sprinklers.map((s) => (s.id === id ? { ...s, ...change } : s)) })

export function addThing(garden: Garden, layout: PlantSpec[], kind: ThingKind, spot: Position): string {
  const thing: Thing = { id: nextId(kind, garden.things), kind, ...clearOf(kind, spot, layout) }
  updateGarden({ things: [...garden.things, thing] })
  return thing.id
}
export const moveThing = (garden: Garden, layout: PlantSpec[], id: string, to: Position) =>
  updateGarden({ things: garden.things.map((t) => (t.id === id ? { ...t, ...clearOf(t.kind, to, layout) } : t)) })

export function removeAny(garden: Garden, layout: PlantSpec[], id: string) {
  if (garden.things.some((t) => t.id === id)) updateGarden({ things: garden.things.filter((t) => t.id !== id) })
  else if (garden.watering.sprinklers.some((s) => s.id === id)) water(garden, { sprinklers: garden.watering.sprinklers.filter((s) => s.id !== id) })
  else if (layout.length > 1) updateGarden({ plants: layout.filter((p) => p.id !== id) })
}

export const nextBed = (beds: Bed[]) => MORE_BEDS.find((b) => !beds.some((o) => o.z === b.z))
export const addBed = (garden: Garden) => {
  const bed = nextBed(garden.beds)
  if (bed) updateGarden({ beds: [...garden.beds, bed] })
}
/** Takes away the last bed that was added, with whatever grows in it. */
export function removeBed(garden: Garden, layout: PlantSpec[]) {
  const beds = garden.beds.slice(0, -1)
  const gone = garden.beds.slice(-1)
  updateGarden({
    beds, plants: layout.filter((p) => inBed(p, beds)),
    watering: { ...garden.watering, sprinklers: garden.watering.sprinklers.filter((s) => !inBed(s, gone)) },
  })
}

export const MOODS = {
  salad: { name: 'Salad', plants: { cucumber: 2, tomato: 2, lettuce: 3, spinach: 2, radish: 3, carrot: 2, parsley: 1 } },
  pizza: { name: 'Pizza', plants: { tomato: 4, pepper: 3, basil: 3, garlic: 3, onion: 3 } },
  flowers: { name: 'Flowers', plants: { sunflower: 3, lavender: 4, marigold: 5, clover: 2 } },
  soup: { name: 'Winter soup', plants: { potato: 3, celery: 2, kale: 2, carrot: 3, onion: 2, garlic: 2, cabbage: 1 } },
  sweet: { name: 'Something sweet', plants: { strawberry: 5, blueberry: 2, melon: 1, watermelon: 1, corn: 3 } },
} satisfies Record<string, { name: string; plants: Partial<Record<SpeciesId, number>> }>
export type MoodSet = keyof typeof MOODS

/** Clears the beds and plants a whole garden, tallest first so everyone else can fit around them. */
export function plantMood(garden: Garden, mood: MoodSet | 'surprise') {
  // Shade lovers would burn in an open bed, so they don't come as a surprise.
  const all = Object.values(SPECIES).filter((s) => !s.sunMax).map((s) => s.id).sort(() => Math.random() - 0.5)
  const list = mood === 'surprise'
    ? all.slice(0, 7).flatMap((s) => [s, s])
    : Object.entries(MOODS[mood].plants).flatMap(([s, n]) => Array<SpeciesId>(n).fill(s as SpeciesId))
  const plants: PlantSpec[] = []
  for (const species of list.sort((a, b) => SPECIES[b].maxHeight - SPECIES[a].maxHeight)) {
    plants.push({ id: nextId(species, plants), species, ...bestSpot(species, plants, garden.beds, garden.latitude) })
  }
  updateGarden({ plants, canMove: false, pours: [], watering: { ...garden.watering, cans: {} } })
}
