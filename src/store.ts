import { useSyncExternalStore } from 'react'
import { SAMPLE_CONFIG, SAMPLE_GARDEN } from './sim/sample.ts'
import { BEDS, type Bed } from './sim/beds.ts'
import { LAWN_START } from './sim/lawn.ts'
import { coverBeds } from './sim/sprinklers.ts'
import type { PlantSpec, Pour, Thing, Trouble, Watering } from './sim/types.ts'
import { LATITUDE } from './sim/weather.ts'

export interface Garden {
  place: string
  latitude: number
  longitude: number
  /** The day the live garden started, as YYYY-MM-DD. Null plays the demo summer. */
  startedOn: string | null
  beds: Bed[]
  plants: PlantSpec[]
  /** Plants may trade spots on planting day. Off once you have placed one yourself. */
  canMove: boolean
  /** The scanned photo, and where each plant is in it as fractions of its width and height. */
  photo: string | null
  spots: Record<string, { u: number; v: number }>
  /** Litres a week for the whole garden. */
  weeklyWater: number
  /** Litres a week for the grass, from its own tap. */
  lawn: number
  watering: Watering
  things: Thing[]
  troubles: Trouble[]
  pours: Pour[]
}

const KEY = 'rivalis'
const REMEMBERED = 60

/** Sprinklers wet the bare soil too, so this garden needs far more than one watered plant by plant. */
const DEMO_WATER = 300

export const DEMO: Garden = {
  place: 'Sacramento, California',
  latitude: LATITUDE,
  longitude: -121.49,
  startedOn: null,
  beds: BEDS,
  plants: SAMPLE_GARDEN,
  canMove: true,
  photo: null,
  spots: {},
  weeklyWater: DEMO_WATER,
  lawn: LAWN_START,
  watering: { control: 'auto', byHand: false, sprinklers: coverBeds(BEDS, DEMO_WATER), cans: {} },
  things: [],
  troubles: SAMPLE_CONFIG.troubles ?? [],
  pours: [],
}

/** Fills in whatever an older save is missing. Gardens saved when every plant had a pipe get today's sprinklers. */
export function revive(saved: Partial<Garden> | null): Garden {
  const old = saved?.watering && !('byHand' in saved.watering)
  return { ...DEMO, ...saved, ...(old && { watering: DEMO.watering, weeklyWater: DEMO.weeklyWater }) }
}

/** What this browser saved under a key. Saves from before the project had its name move over to it. */
export function recall(key: string, ending: string): string | null {
  const older = Object.keys(localStorage).find((k) => k !== key && k.endsWith(ending))
  if (older) {
    const saved = localStorage.getItem(older)!
    localStorage.removeItem(older)
    if (localStorage.getItem(key) === null) localStorage.setItem(key, saved)
  }
  return localStorage.getItem(key)
}

function load(): Garden {
  try {
    return revive(JSON.parse(recall(KEY, '-garden') ?? 'null') as Partial<Garden> | null)
  } catch {
    return DEMO
  }
}

let garden = load()
let past: Garden[] = []
let future: Garden[] = []
let lastTouch = { what: '', at: 0 }
const listeners = new Set<() => void>()

function show(next: Garden) {
  garden = next
  // A full or blocked store only means the garden is not remembered next time.
  try { localStorage.setItem(KEY, JSON.stringify(garden)) } catch { /* keep going */ }
  listeners.forEach((l) => l())
}

export function updateGarden(change: Partial<Garden>) {
  // One drag of a slider is one step to undo, not fifty.
  const what = Object.keys(change).join()
  const same = what === lastTouch.what && performance.now() - lastTouch.at < 700
  lastTouch = { what, at: performance.now() }
  if (!same) past = [...past, garden].slice(-REMEMBERED)
  future = []
  show({ ...garden, ...change })
}

export function undo() {
  const back = past.at(-1)
  if (!back) return
  past = past.slice(0, -1)
  future = [garden, ...future]
  lastTouch = { what: '', at: 0 }
  show(back)
}

export function redo() {
  const [next, ...rest] = future
  if (!next) return
  past = [...past, garden]
  future = rest
  show(next)
}

const listen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
export const currentGarden = () => garden
export const onGarden = listen
export const useGarden = () => useSyncExternalStore(listen, () => garden)
export const useUndo = () => ({
  canUndo: useSyncExternalStore(listen, () => past.length > 0),
  canRedo: useSyncExternalStore(listen, () => future.length > 0),
})
