import { Box3, Color, Mesh, MeshStandardMaterial, Object3D, Vector3, type Material } from 'three'

/** What sets one plant apart from the next of its kind. */
export interface Build {
  /** -1 swaps left and right, so the same model has two outlines. */
  flip: 1 | -1
  /** How broad and how deep it is for its height. The height itself belongs to the simulation. */
  wide: number
  deep: number
  /** Radians it stands turned, and leans to the side and to the front. */
  turn: number
  lean: number
  nod: number
  spread: number
  eyes: number
  mouth: number
  leaf: number
  fruit: number
}

function numberFrom(id: string) {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return h >>> 0
}

/** The same id always gives the same build, on every page and after every reload. */
export function buildOf(id: string): Build {
  let seed = numberFrom(id)
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  /** From `low` to `high`, with fewer of them near the middle, so neighbours rarely come out alike. */
  const between = (low: number, high: number) => { const v = next() * 2 - 1; return low + ((Math.sign(v) * Math.abs(v) ** 0.7 + 1) / 2) * (high - low) }
  const broad = between(0.88, 1.13)
  return {
    flip: next() < 0.5 ? 1 : -1, wide: broad * between(0.97, 1.03), deep: broad * between(0.97, 1.03),
    turn: between(-0.34, 0.34), lean: between(-0.055, 0.055), nod: between(-0.035, 0.035),
    spread: between(0.95, 1.06), eyes: between(0.92, 1.1), mouth: between(0.9, 1.12),
    leaf: Math.floor(next() * LEAF.length), fruit: Math.floor(next() * FRUIT.length),
  }
}

/** Shades a plant's own colours are multiplied by: yellower, bluer, paler, deeper. */
const LEAF = ['#ffffff', '#fff6d2', '#dcefe4', '#ffffe6', '#dfe6d2', '#eefadd']
const FRUIT = ['#ffffff', '#fff0dc', '#eedcdc', '#fff8ee']

const dyed = new Map<string, Material>()
function dye(source: Material, kind: 'leaf' | 'fruit', which: number) {
  const shade = (kind === 'leaf' ? LEAF : FRUIT)[which]
  if (shade === '#ffffff' || !(source instanceof MeshStandardMaterial)) return source
  const key = `${source.uuid}${shade}`
  const known = dyed.get(key)
  if (known) return known
  const made = source.clone()
  made.color.multiply(new Color(shade))
  dyed.set(key, made)
  return made
}

/** Gives a fresh copy of a model its own colours and features. Eyes grow about their middle, so they stay in the head. */
export function shape(copy: Object3D, build: Build) {
  let foliage: Material | null = null
  copy.traverse((o) => { if (o instanceof Mesh && o.name.endsWith('_leaves')) foliage = o.material as Material })
  copy.traverse((o) => {
    if (/_(eye|lid)_/.test(o.name)) o.scale.multiplyScalar(build.eyes)
    if (!(o instanceof Mesh)) return
    const part = /_(leaves|stems|head|fruit|petals|disc)$/.exec(o.name)?.[1]
    if (part) {
      const green = part === 'leaves' || part === 'stems' || o.material === foliage
      o.material = dye(o.material as Material, green ? 'leaf' : 'fruit', green ? build.leaf : build.fruit)
      if (part === 'leaves') o.scale.set(build.spread, 1, build.spread)
    }
    if (/_mouth_/.test(o.name)) {
      const middle = new Box3().setFromBufferAttribute(o.geometry.getAttribute('position')).getCenter(new Vector3())
      o.scale.multiplyScalar(build.mouth)
      o.position.add(middle.multiplyScalar(1 - build.mouth))
    }
  })
}
