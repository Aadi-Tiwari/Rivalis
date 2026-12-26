import { Box3, Color, MathUtils, Mesh, MeshStandardMaterial, Object3D, Vector3, type Material } from 'three'

/** What sets one plant apart from the next of its kind. */
export interface Build {
  /** -1 swaps left and right, so the same model has two outlines. */
  flip: 1 | -1
  /** How tall it looks next to others of its kind and age. Only a matter of looks: the simulation keeps its own height for shade and thirst. */
  tall: number
  /** How broad and how deep it is for its height. */
  wide: number
  deep: number
  /** How long the leaves of a root crop are for the root under them. */
  tops: number
  /** Radians it stands turned, and leans to the side and to the front. */
  turn: number
  lean: number
  nod: number
  spread: number
  eyes: number
  mouth: number
  /** Where the lids rest, in radians: some are wide awake, some are always half asleep. */
  lids: number
  /** How high the brows sit, in eye sizes, and which way they tip, in radians. */
  brow: number
  tip: number
  /** How quickly it sways, and seconds between blinks. */
  pace: number
  blink: number
  leaf: number
  fruit: number
}

function numberFrom(id: string) {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return h >>> 0
}

const known = new Map<string, Build>()
/** The same id always gives the same build, on every page and after every reload. */
export function buildOf(id: string): Build {
  let build = known.get(id)
  if (!build) known.set(id, build = make(id))
  return build
}

/** A plant measured in a photo looks the way it was measured. Its face and its leaves are still its own. */
export function buildFrom(p: { id: string; tall?: number; wide?: number }): Build {
  const own = buildOf(p.id)
  if (p.wide === undefined) return own
  return { ...own, tall: p.tall === undefined ? own.tall : 1, wide: p.wide * (own.flip > 0 ? 1.02 : 0.98), deep: p.wide }
}

function make(id: string): Build {
  let seed = numberFrom(id)
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  /** From `low` to `high`, with fewer of them near the middle, so neighbours rarely come out alike. */
  const between = (low: number, high: number) => { const v = next() * 2 - 1; return low + ((Math.sign(v) * Math.abs(v) ** 0.7 + 1) / 2) * (high - low) }
  const broad = between(0.86, 1.18)
  return {
    flip: next() < 0.5 ? 1 : -1, tall: between(0.8, 1.2), wide: broad * between(0.97, 1.03), deep: broad * between(0.97, 1.03),
    turn: between(-0.38, 0.38), lean: between(-0.1, 0.1), nod: between(-0.04, 0.04),
    tops: between(0.76, 1.24), spread: between(0.93, 1.08), eyes: between(0.84, 1.18), mouth: between(0.82, 1.2),
    lids: MathUtils.degToRad(between(-64, -22)), brow: between(-0.18, 0.34), tip: between(-0.24, 0.24),
    pace: between(0.7, 1.35), blink: between(3.1, 6.2),
    leaf: Math.floor(next() * LEAF.length), fruit: Math.floor(next() * FRUIT.length),
  }
}

/** The two things you would notice first about it, from the same numbers that shape it. */
export function traitsOf(id: string): string[] {
  const b = buildOf(id)
  const far = (v: number, low: number, high: number) => (v - (low + high) / 2) / ((high - low) / 2)
  const open = far(MathUtils.radToDeg(b.lids), -64, -22)
  const seen: [number, string, string][] = [
    [far(b.tall, 0.8, 1.2), 'short', 'tall'], [far((b.wide + b.deep) / 2, 0.86, 1.18), 'slim', 'broad'],
    [far(b.eyes, 0.84, 1.18), 'with small eyes', 'with big eyes'], [open, 'wide awake', 'half asleep'],
    [far(b.pace, 0.7, 1.35), 'calm', 'restless'],
  ]
  return seen.sort((x, y) => Math.abs(y[0]) - Math.abs(x[0])).slice(0, 2).map(([v, low, high]) => (v < 0 ? low : high))
    .sort((x, y) => Number(x.startsWith('with')) - Number(y.startsWith('with')))
}

/** Shades a plant's own colours are multiplied by: yellower, bluer, paler, deeper. */
const LEAF = ['#ffffff', '#fff0b4', '#cbe6d8', '#fffdd0', '#ccd8b6', '#e2f7c6', '#b9d3b4']
const FRUIT = ['#ffffff', '#ffefdc', '#eedada', '#fff7ea', '#ffe9e2']

const dyed = new Map<string, Material>()
function dye(source: Material, kind: 'leaf' | 'fruit', which: number) {
  const shade = (kind === 'leaf' ? LEAF : FRUIT)[which]
  if (shade === '#ffffff' || !(source instanceof MeshStandardMaterial)) return source
  const key = `${source.uuid}${shade}`
  const done = dyed.get(key)
  if (done) return done
  const made = source.clone()
  made.color.multiply(new Color(shade))
  dyed.set(key, made)
  return made
}

/** The leaves of a root crop, which move in the wind while the root stays put. */
export interface Tops { crown: number; parts: Object3D[] }

/** Leans the leaves about the top of the root, by so many radians. */
export function blow({ crown, parts }: Tops, build: Build, angle: number) {
  for (const o of parts) {
    o.rotation.z = angle * build.flip
    o.position.x = crown * build.tops * Math.sin(o.rotation.z)
    o.position.y = crown * (1 - build.tops * Math.cos(o.rotation.z))
  }
}

/** Gives a fresh copy of a model its own colours and features. Eyes grow about their middle, so they stay in the head. */
export function shape(copy: Object3D, build: Build): Tops | null {
  let foliage: Material | null = null
  copy.traverse((o) => { if (o instanceof Mesh && o.name.endsWith('_leaves')) foliage = o.material as Material })
  const head = copy.children.find((o) => o.name.endsWith('_head'))
  // The crown of a root crop, where its leaves start.
  const crown = head && copy.children.some((o) => o.name.endsWith('_root') || o.name.startsWith('carrot')) ? new Box3().setFromObject(head).max.y : null
  const tops: Object3D[] = []
  const eye = copy.children.find((o) => o.name.includes('_eye_'))
  const size = eye ? new Box3().setFromObject(eye).getSize(new Vector3()).y / 2 : 0
  copy.traverse((o) => {
    // A broad body would stretch its eyes, so they shrink back to round.
    if (/_(eye|lid)_/.test(o.name)) o.scale.multiply(new Vector3(build.eyes / build.wide, build.eyes, build.eyes / build.deep))
    if (!(o instanceof Mesh)) return
    if (crown !== null && /_(leaves|stems)$/.test(o.name)) {
      o.scale.set(build.spread, build.tops, build.spread)
      tops.push(o)
    }
    if (o.name.includes('_brow_')) {
      const middle = new Box3().setFromBufferAttribute(o.geometry.getAttribute('position')).getCenter(new Vector3())
      o.rotation.z = build.tip * (o.name.endsWith('_L') ? 1 : -1)
      o.position.add(middle.clone().sub(middle.clone().applyEuler(o.rotation)))
      o.position.y += size * (build.brow + (build.eyes - 1))
    }
    const part = /_(leaves|stems|head|fruit|petals|disc)$/.exec(o.name)?.[1]
    if (part) {
      const green = part === 'leaves' || part === 'stems' || o.material === foliage
      o.material = dye(o.material as Material, green ? 'leaf' : 'fruit', green ? build.leaf : build.fruit)
      if (part === 'leaves' && crown === null) o.scale.set(build.spread, 1, build.spread)
    }
    if (/_mouth_/.test(o.name)) {
      const middle = new Box3().setFromBufferAttribute(o.geometry.getAttribute('position')).getCenter(new Vector3())
      o.scale.multiplyScalar(build.mouth)
      o.position.add(middle.multiplyScalar(1 - build.mouth))
    }
  })
  if (crown === null) return null
  blow({ crown, parts: tops }, build, 0)
  return { crown, parts: tops }
}
