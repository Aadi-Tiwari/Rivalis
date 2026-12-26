import { SPECIES } from '../sim/species.ts'
import type { PlantType, SpeciesId } from '../sim/types.ts'

/** A plant the recogniser can name. There are far more of these than characters, so each borrows the one closest to it. */
export interface Kind {
  id: string
  name: string
  /** Other names people type to find it. Never shown. */
  also?: string
  /** The character that stands in for it, with that plant's needs. */
  like: SpeciesId
  /** Set when this is one type of a plant, such as cos lettuce. */
  of?: string
  /** How likely it is in a bed somebody planted, next to a tomato: a mango tree is not. 1 if missing. */
  usual?: number
}

interface About { answers: Kind[]; side: number }
let loaded: Promise<About> | undefined
export const NETWORK = '/namer/plants-3'
/** The recogniser's name for soil, paths, wood and tools. */
export const BARE = 'nothing'

export function about() {
  loaded ??= fetch(`${NETWORK}.json`).then((r) => r.json() as Promise<About>)
  loaded.catch(() => { loaded = undefined })
  return loaded
}

/** Every plant we have a name for, once. Types come after the plant they are a type of. */
export function plantsIn(answers: Kind[]): Kind[] {
  const all = new Map<string, Kind>()
  for (const a of answers) {
    if (a.id === BARE) continue
    if (a.of && !all.has(a.of)) all.set(a.of, { id: a.of, name: PLAIN[a.of] ?? a.of, like: a.like })
    all.set(a.id, a)
  }
  return [...all.values()].sort((a, b) => a.name.localeCompare(b.name))
}
const PLAIN: Record<string, string> = { lettuce: 'Lettuce', cabbage: 'Cabbage', kale: 'Kale', parsley: 'Parsley', basil: 'Basil' }

/** Names that contain what was typed, those that start with it first. */
export function search(all: Kind[], typed: string, most = 8): Kind[] {
  const word = typed.trim().toLowerCase()
  if (!word) return []
  const names = (k: Kind) => ` ${k.name} ${k.also ?? ''}`.toLowerCase()
  const at = (k: Kind) => names(k).indexOf(` ${word}`)
  return all.filter((k) => names(k).includes(word)).sort((a, b) => Number(at(a) < 0) - Number(at(b) < 0) || a.name.length - b.name.length).slice(0, most)
}

/** Every character, as something to pick. */
export const PICK = Object.fromEntries((Object.keys(SPECIES) as SpeciesId[]).map((s) => [s, { id: s, name: SPECIES[s].name, like: s }])) as Record<SpeciesId, Kind>

/** Their many thin leaves look as busy as frilly ones, but nobody would call an onion frilly. */
const THIN: ReadonlySet<Kind['like']> = new Set(['onion', 'garlic', 'corn'])

/**
 * What each group is called in the garden. Two groups that look different keep different names, even when we can't say
 * which types they are: "Dark red lettuce" and "Frilly pale green lettuce".
 */
export function namesFor(seen: { kind: Kind; look: string }[]): string[] {
  const looks = seen.map(({ kind, look }) => ({ kind, look: THIN.has(kind.like) ? look.replace(/^frilly /, '') : look }))
  const colour = (look: string) => look.replace(/^(frilly|upright) /, '')
  const call = (kind: Kind, word: string) => `${word[0].toUpperCase()}${word.slice(1)} ${inside(kind.of ? PLAIN[kind.of] : kind.name)}`
  // The garden list has little room, so only as many words as it takes.
  const short = looks.map(({ kind, look }) => (look && looks.some((o) => o.kind.id === kind.id && o.look !== look) ? call(kind, colour(look)) : kind.name))
  return looks.map(({ kind, look }, i) => (look && short.some((name, o) => name === short[i] && looks[o].look !== look) ? call(kind, look) : short[i]))
}

/** Types with a picture and a model of their own. */
export const TYPES: PlantType[] = ['lettuce-cos', 'lettuce-red', 'lettuce-frilly', 'lettuce-head', 'cabbage-red']
const PICTURED: ReadonlySet<string> = new Set(TYPES)
const REDDISH = /red|purple|bronze/

/**
 * Which picture stands for these plants. A camera measures colour better than it knows types, so a dark red lettuce gets
 * the red one whatever type it was taken for, and a green one never does.
 */
export function typeOf(kind: Kind, look = ''): PlantType | undefined {
  const red = REDDISH.test(look), known = PICTURED.has(kind.id) ? (kind.id as PlantType) : undefined
  if ((kind.of ?? kind.id) !== 'lettuce') return known
  if (red) return 'lettuce-red'
  if (known && (known !== 'lettuce-red' || !look)) return known
  return look.startsWith('upright') ? 'lettuce-cos' : look.startsWith('frilly') ? 'lettuce-frilly' : undefined
}

/** What people grow these for is under the soil, so a photo only ever shows the leaves. */
export const BURIED: ReadonlySet<string> = new Set(['radish', 'turnip', 'beet', 'carrot', 'parsnip', 'potato', 'sweetpotato', 'onion', 'garlic', 'horseradish', 'sunchoke', 'cassava', 'taro', 'ginger'])

/** A plant's name inside a sentence. Places and people keep their capital. */
export const inside = (name: string) => (/^(English|Italian|Swiss|African|Brussels|Japanese|Chinese|Jerusalem|California|Virginia|Russian|New Zealand|Christmas|ZZ)/.test(name) ? name : name[0].toLowerCase() + name.slice(1))
export const whose = (name: string) => `${name}${name.endsWith('s') ? '’' : '’s'}`
