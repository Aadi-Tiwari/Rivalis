import { SPECIES } from '../sim/species.ts'
import { about, BARE, NETWORK, plantsIn, type Kind } from './kinds.ts'
import { colourWord, cutUp, describe, gather, measure, settle, shaded, shapeWord, split, spreads, tidy, tint, unlike, withEdges, type Clump, type Colour, type Patch, type Trait } from './looks.ts'
import type { Ask, Told } from './looker.ts'
import { openCloser } from './closer.ts'
import { groundOf, sizeUp, type Corners, type Lens, type Spot } from './perspective.ts'

export interface Guess extends Kind { sure: number }

/** How big the plant might be, as shares of the photo's longer side. We look at all three. */
const LOOKS = [0.16, 0.27, 0.42]

type Look = { p: Float32Array; seen: Float32Array }
interface Net { answers: Kind[]; side: number; ask: (pixels: Uint8ClampedArray<ArrayBuffer>, network?: ArrayBuffer) => Promise<Look> }
let ready: Promise<Net> | undefined

/** One thread can't be shared by the browser without special headers, so a few workers each load the network and take turns. */
const WORKERS = Math.max(1, Math.min(4, Math.floor((globalThis.navigator?.hardwareConcurrency ?? 2) / 2)))

/** Loads the network once. It runs on this device, so the photo never leaves it. */
function open() {
  ready ??= about().then(async ({ answers, side }) => {
    // Fetched once and copied. When every worker fetches it for itself at the same moment, the browser drops some of the downloads.
    const network = await fetch(`${NETWORK}.onnx`).then((r) => { if (!r.ok) throw new Error('The plant finder could not be fetched'); return r.arrayBuffer() })
    const waiting = new Map<number, { done: (l: Look) => void; failed: (e: Error) => void }>()
    const workers = Array.from({ length: WORKERS }, () => {
      const worker = new Worker(new URL('./looker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data: { id, p, seen, wrong } }: MessageEvent<Told>) => {
        const job = waiting.get(id)
        waiting.delete(id)
        if (p && seen) job?.done({ p, seen })
        else job?.failed(new Error(wrong))
      }
      worker.onerror = () => { waiting.forEach((j) => j.failed(new Error('The plant finder could not start'))); waiting.clear() }
      return worker
    })
    let count = 0
    const ask: Net['ask'] = (pixels, network) => new Promise((done, failed) => {
      const id = count++
      waiting.set(id, { done, failed })
      workers[id % WORKERS].postMessage({ id, network, side, pixels } satisfies Ask, network ? [pixels.buffer, network] : [pixels.buffer])
    })
    // A first look at nothing, so every worker has loaded the network before it is needed.
    await Promise.all(workers.map(() => ask(new Uint8ClampedArray(side * side * 4), network.slice(0))))
    return { answers, side, ask }
  })
  ready.catch(() => { ready = undefined })
  return ready
}
export const warmUp = () => { open().catch(() => {}); openCloser().catch(() => {}) }

/** The big network, if it is there within this many milliseconds. Otherwise the small one does the naming as well. */
const closer = (patience: number) => Promise.race([openCloser(), new Promise<null>((done) => setTimeout(() => done(null), patience))]).catch(() => null)

const brush = (side: number) => new OffscreenCanvas(side, side).getContext('2d', { willReadFrequently: true })!

/** What the network makes of one square of the photo: how sure it is of each kind, and what it saw. */
function look<T>({ ask, side }: { side: number; ask: (pixels: Uint8ClampedArray<ArrayBuffer>) => Promise<T> }, paint: OffscreenCanvasRenderingContext2D, photo: HTMLImageElement, left: number, top: number, box: number): Promise<T> {
  const [x, y] = [Math.max(0, Math.min(photo.naturalWidth - box, left)), Math.max(0, Math.min(photo.naturalHeight - box, top))]
  paint.drawImage(photo, x, y, box, box, 0, 0, side, side)
  return ask(paint.getImageData(0, 0, side, side).data)
}

/** Several looks at the same thing, each with a say. One look that rules a plant out can't silence the rest: nothing counts as less likely than a small share. */
export function vote(looks: { p: ArrayLike<number>; weight: number }[]): number[] {
  const least = 0.13 / looks[0].p.length
  const all = looks.reduce((t, l) => t + l.weight, 0) || 1
  const raw = Array.from(looks[0].p, (_, k) => Math.exp(looks.reduce((t, l) => t + l.weight * Math.log(Math.max(l.p[k], least)), 0) / all))
  const total = raw.reduce((t, v) => t + v, 0)
  return raw.map((v) => v / total)
}

/**
 * The best few plants, best first. Types of one plant stand together: half sure of cos and half sure of red lettuce is
 * quite sure of lettuce. It only names the type when that is clear too.
 */
export function best(answers: Kind[], p: number[], most = 3): Guess[] {
  const plants = new Map<string, { sure: number; top: number }>()
  answers.forEach((a, i) => {
    if (a.id === BARE) return
    const mine = plants.get(a.of ?? a.id) ?? { sure: 0, top: i }
    plants.set(a.of ?? a.id, { sure: mine.sure + p[i], top: p[i] > p[mine.top] ? i : mine.top })
  })
  const plain = new Map(plantsIn(answers).map((k) => [k.id, k]))
  return [...plants].sort((a, b) => b[1].sure - a[1].sure).slice(0, most)
    .map(([id, { sure, top }]) => ({ ...(p[top] > 0.55 * sure ? answers[top] : plain.get(id)!), sure }))
}

/** Below this it says it isn't sure. Set on photos of beds, see recogniser/score.ts. */
export const SURE = 0.5

/** What grows where this stem meets the soil. Best guess first. */
export async function nameIt(photo: HTMLImageElement, spot: Spot): Promise<Guess[]> {
  const net = await open()
  // Whoever taps a plant wants its name now.
  const eye: { side: number; ask: (pixels: Uint8ClampedArray<ArrayBuffer>) => Promise<{ p: Float32Array }> } = (await closer(0)) ?? net
  const paint = brush(eye.side)
  const [w, h] = [photo.naturalWidth, photo.naturalHeight]
  const looks = await Promise.all(LOOKS.map((share) => {
    const box = Math.min(share * Math.max(w, h), w, h)
    // The tap is at the foot of the plant, so most of the box goes above it.
    return look(eye, paint, photo, spot.u * w - box / 2, spot.v * h - box * 0.85, box)
  }))
  return best(net.answers, vote(looks.map(({ p }) => ({ p, weight: 1 }))))
}

export interface Found extends Spot {
  /** Which of the groups it belongs to. */
  group: number
  /** Metres across and metres high, if the bed is as big as we guessed. No height when the photo is taken from above. */
  wide: number
  tall: number | null
}
/** Plants that look the same in the photo, and what they might be. */
export interface Group {
  guesses: Guess[]
  sure: boolean
  /** What tells them from the others, in a word or two: "dark red", "frilly pale green". */
  look: string
}

/** The small copy we measure colours on is this many pixels on its longer side. */
const SMALL = 560
const PATCHES = 520
/** Chosen on the photos marked "tune" in recogniser/beds/labels.json. recogniser/score.html can try others. */
export const SETTINGS = {
  /** How many patches the network gets to see. */
  ask: 150,
  /** How much ground one look covers, in metres. About one grown lettuce and its surroundings. */
  view: 0.3,
  /** But never less than this share of the photo's longer side, or there is nothing left to see. */
  least: 0.13,
  /** Patches further apart than this look like different plants. */
  apart: 0.8,
  /** How much a different name sets two patches apart, next to their colour and shape. */
  names: 1,
  /** Like `apart`, for two looks that got the same name. */
  join: 0.75,
  /** A look with less than this share of all leaves joins the look it touches if they are closer than `stray`. */
  few: 0.03,
  stray: 0.9,
  /** The same for one marker it isn't sure of, if the only thing that sets it apart is this much more or less light. */
  alone: 1.3,
  shade: 8,
  /** If it stays apart but is smaller than this share of a plant beside it, it is dropped. */
  scrap: 0.8,
  /** Two plants that look different may stand this much closer than two of a kind. */
  beside: 0.6,
  /** Two zucchini never stand as close as two radishes: at least this many times half the width of a grown one, if it is sure what they are. */
  space: 1.2,
  /** This much soil may show between the leaves of one plant, in metres. */
  gap: 0.02,
  /** A patch that has the colour of soil has to look this much like a plant to the network. */
  doubt: 0.15,
}
/** A closer and a wider look, next to the first one. */
const ALSO = [0.62, 1.6]
/** How long a scan waits for the big network, in milliseconds. */
const PATIENCE = 25_000
/** Leaves further to the side of a marker than this, in metres, are not its own. */
const WIDEST = 0.5
/** Two markers are never closer than this, in metres. Less than most plants need. */
const ROOM = 0.17

/**
 * Finds the plants in a bed, or in the whole photo if there are no corners. It first works out what looks alike, then
 * asks the small network about every patch, and the big one what each look is. A look keeps its own name and its own doubt:
 * what the rest of the bed is has no say in it.
 */
export async function findPlants(photo: HTMLImageElement, corners: Corners | null, most: number, onProgress: (share: number) => void, lens: Lens = {}): Promise<{ plants: Found[]; groups: Group[] }> {
  const net = await open()
  const { answers: kinds } = net
  const paint = brush(net.side)
  const [w, h] = [photo.naturalWidth, photo.naturalHeight]
  const k = SMALL / Math.max(w, h)
  const [width, height] = [Math.round(w * k), Math.round(h * k)]
  const sheet = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
  sheet.drawImage(photo, 0, 0, width, height)

  const ground = groundOf(corners, w, h, lens)
  const inBed = (x: number, y: number) => ground.has({ u: x / width, v: y / height })
  const inside = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Plants stand up, so the leaves of the back row show above the back of the bed.
      const lift = ground.metre({ u: x / width, v: y / height }) * height * 0.28
      inside[y * width + x] = Number(inBed(x, y) || inBed(x, y + lift / 2) || inBed(x, y + lift))
    }
  }
  const small = measure(sheet.getImageData(0, 0, width, height).data, width, height, inside)
  const owner = cutUp(small, PATCHES)
  const patches = describe(small, owner)
  const edges = withEdges(patches, patches.flatMap((p, id) => (p.pixels > 12 && p.leafy > 0.3 ? [id] : [])))
  const green = [...edges.keys()].map((id) => ({ p: patches[id], id }))
  const boxAt = (p: Patch) => {
    const metre = ground.metre({ u: p.x / width, v: p.y / height }) * h
    return Math.max(SETTINGS.least * Math.max(w, h), Math.min(SETTINGS.view * metre, 0.34 * Math.max(w, h), w, h))
  }

  // Colour is cheap to measure and the network is slow, so it looks at a spread of the patches and the rest borrow the
  // answer of the nearest one of the same colour.
  const apart = (a: Patch, b: Patch) => Math.hypot(Math.hypot(a.x - b.x, a.y - b.y) / (boxAt(a) * k) * 2, tint(a.colour, b.colour) * 1.4)
  const asked: number[] = []
  const gap = green.map(() => Infinity), from = green.map(() => 0)
  for (let next = 0; next >= 0 && asked.length < SETTINGS.ask;) {
    asked.push(next)
    green.forEach(({ p }, i) => { const d = apart(p, green[next].p); if (d < gap[i]) { gap[i] = d; from[i] = asked.length - 1 } })
    const far = gap.indexOf(Math.max(...gap))
    next = gap[far] > 0.5 ? far : -1
  }
  const usual = <T extends { p: Float32Array }>(l: T): T => {
    if (!corners) return l
    const p = l.p.map((v, i) => v * (kinds[i].usual ?? 1))
    const all = p.reduce((t, v) => t + v, 0)
    return { ...l, p: p.map((v) => v / all) }
  }
  let done = 0
  const said = await Promise.all(asked.map(async (i) => {
    const { p } = green[i], box = boxAt(p)
    const told = await look(net, paint, photo, p.x / k - box / 2, p.y / k - box / 2, box)
    onProgress((0.8 * ++done) / asked.length)
    return usual(told)
  }))
  const seen = green.map(({ p, id }, i) => ({ p, id, box: boxAt(p), look: said[from[i]] }))
  const bare = kinds.findIndex((a) => a.id === BARE)
  const real = seen.filter((s) => bare < 0 || s.look.p[bare] < (s.p.doubt > 0.5 ? SETTINGS.doubt : 0.5))
  if (!real.length) return { plants: [], groups: [] }

  const leaves = (s: typeof real[number]) => s.p.pixels * s.p.leafy
  const place = new Map(real.map((s, i) => [s.id, i]))
  const near = real.map((s) => [...s.p.near].flatMap((id) => place.get(id) ?? []))
  const traits: Trait[] = settle(real.map((s) => ({ colour: s.p.colour, busy: s.p.busy, upright: s.p.upright, seen: s.look.seen, named: s.look.p.map(Math.sqrt) })), near)
  const first = gather(real.length, (a, b) => unlike(traits[a], traits[b], SETTINGS.names), (i) => leaves(real[i]), SETTINGS.apart)
  // Sun and shade cut one plant in two. Two looks with the same name may differ a little more and still be one. The name
  // alone never joins them: a red and a green lettuce stay apart.
  const parts = Array.from({ length: Math.max(...first) + 1 }, (_, g) => real.flatMap((_, i) => (first[i] === g ? [i] : [])))
  const names = parts.map((part) => best(kinds, vote(part.map((i) => ({ p: real[i].look.p, weight: leaves(real[i]) }))), 1)[0].id)
  const gapOf = (a: number[], b: number[]) => {
    let sum = 0, all = 0
    for (const i of a) for (const j of b) { const w = leaves(real[i]) * leaves(real[j]); sum += w * unlike(traits[i], traits[j], SETTINGS.names); all += w }
    return sum / all
  }
  const joined = gather(parts.length, (a, b) => (names[a] === names[b] ? gapOf(parts[a], parts[b]) : Infinity), (g) => parts[g].reduce((t, i) => t + leaves(real[i]), 0), SETTINGS.join)
  const weigh = (part: number[]) => part.reduce((t, i) => t + leaves(real[i]), 0)
  const all = weigh(real.map((_, i) => i))
  let groups = Array.from({ length: Math.max(...joined) + 1 }, (_, g) => real.flatMap((_, i) => (joined[first[i]] === g ? [i] : [])))
  /** Every patch of a look, with the leaf rims that belong to it. */
  const wide = (part: number[]) => part.flatMap((i) => [real[i].id, ...edges.get(real[i].id)!])
  /** The look it touches that is most like it. */
  const beside = (g: number, among: number[][]) => {
    const round = new Set(wide(among[g]).flatMap((id) => [...patches[id].near]))
    return among.flatMap((part, o) => (o !== g && part.length && wide(part).some((id) => round.has(id)) ? [{ o, gap: gapOf(among[g], part) }] : [])).sort((x, y) => x.gap - y.gap)[0]
  }
  const mean = (part: number[], of: (p: Patch) => number) => part.reduce((t, i) => t + of(real[i].p) * leaves(real[i]), 0) / weigh(part)
  const tone = (part: number[]): Colour => ({ light: mean(part, (q) => q.colour.light), red: mean(part, (q) => q.colour.red), yellow: mean(part, (q) => q.colour.yellow) })
  // A leaf or two next to a look that is nearly the same is part of it, whatever name those few leaves got.
  groups.forEach((part, g) => {
    if (!part.length || weigh(part) > SETTINGS.few * all) return
    const next = beside(g, groups)
    if (next?.gap < SETTINGS.stray) { groups[next.o].push(...part); groups[g] = [] }
  })
  groups = groups.filter((part) => weigh(part) >= 0.006 * all)

  const clumpsOf = (part: number[]) => {
    const ids = new Set(wide(part))
    const mask = Uint8Array.from(owner, (o, i) => Number(ids.has(o) && (small.leaf[i] > 0 || patches[o].leafy > 0.75)))
    const clean = tidy(mask, width, height, 2)
    return split(clean, width, height, 2.6).flatMap(({ x, y, reach }) => {
      const foot = { u: x / width, v: Math.min(0.995, (y + 0.7 * reach) / height) }
      const at = ground.has(foot) ? foot : { u: x / width, v: y / height }
      return ground.has(at) ? [{ ...at, x, y, reach }] : []
    })
  }
  let count = 0
  const big = await closer(PATIENCE)
  const bigPaint = big && brush(big.side)
  const named = (await Promise.all(groups.map(async (part) => {
    // Its biggest patches again, closer and wider. The big network has not seen them yet, so it also looks the same way.
    const main = [...part].sort((x, y) => leaves(real[y]) - leaves(real[x])).slice(0, 5).map((i) => real[i])
    const more = await Promise.all(main.flatMap((s) => (big ? [1, ...ALSO] : ALSO).map(async (by) => {
      const box = Math.min(s.box * by, w, h)
      const [x, y] = [s.p.x / k - box / 2, s.p.y / k - box / 2]
      const { p } = usual<{ p: Float32Array }>(await (big && bigPaint ? look(big, bigPaint, photo, x, y, box) : look(net, paint, photo, x, y, box)))
      return { p, weight: leaves(s) }
    })))
    onProgress(0.8 + (0.2 * ++count) / groups.length)
    const p = vote(big ? more : [...part.map((i) => ({ p: real[i].look.p, weight: leaves(real[i]) })), ...more])
    const words = [shapeWord({ busy: mean(part, (q) => q.busy), upright: mean(part, (q) => q.upright) }), colourWord(tone(part))]
    const guesses = best(kinds, p)
    return { part, clumps: clumpsOf(part), bare: bare >= 0 && p[bare] > 0.4, group: { guesses, sure: guesses[0].sure >= SURE, look: words.filter(Boolean).join(' ') } }
  }))).filter((n) => !n.bare && n.clumps.length)

  // The markers people get to see. Biggest first, so a stray leaf in front of a big plant gives way to it.
  const shown = () => {
    const kept: (Spot & Clump & { group: number })[] = []
    const every = named.flatMap(({ clumps }, group) => clumps.map((c) => ({ ...c, group }))).sort((a, b) => b.reach - a.reach)
    for (const c of every) {
      const room = ROOM * ground.metre(c) * h
      // Two that look different are two plants, so they may stand closer than two that could be one.
      if (kept.every((o) => Math.hypot((o.u - c.u) * w, (o.v - c.v) * h * 1.5) > (o.group === c.group ? Math.max(room, 0.55 * (c.reach + o.reach) / k) : Math.max(SETTINGS.beside * room, 0.55 * c.reach / k)))) kept.push(c)
    }
    // Too many for one garden: every look gives up the same share, and none disappears.
    const share = Math.min(1, most / kept.length)
    return named.flatMap((_, group) => {
      const mine = kept.filter((p) => p.group === group)
      return mine.slice(0, Math.max(1, Math.floor(mine.length * share)))
    })
  }
  // One marker it isn't sure of. If it has the colour of soil it is most likely a shadow. Right beside another look of the
  // same hue it is a shaded or sunlit end of that look, and if it is only a scrap next to those plants it is nothing. A
  // plant that stands there by itself, or has a colour of its own, stays, with its question mark.
  const area = named.map((n) => n.part)
  // Where a look gains or loses leaves its neighbours' markers move, so it goes round until nothing changes.
  for (let g = 0; g >= 0;) {
    const marks = named.map(() => 0)
    for (const m of shown()) marks[m.group]++
    g = named.findIndex((n, i) => {
      if (!area[i].length || n.group.sure || marks[i] > 1) return false
      const next = beside(i, area)
      if (mean(n.part, (q) => q.doubt) <= 0.5) {
        if (next && (next.gap < SETTINGS.stray || (next.gap < SETTINGS.alone && shaded(tone(n.part), tone(area[next.o]), SETTINGS.shade)))) {
          area[next.o].push(...n.part)
          named[next.o].clumps = clumpsOf(area[next.o])
        } else if (marks[i] && (!next || weigh(n.part) > (SETTINGS.scrap * weigh(area[next.o])) / Math.max(1, marks[next.o]))) return false
      }
      return true
    })
    if (g >= 0) { named[g].clumps = []; area[g] = [] }
  }
  // Nothing moves any more, so now one big plant with several markers keeps the first, its biggest.
  const plants: ReturnType<typeof shown> = []
  for (const p of shown()) {
    const { guesses, sure } = named[p.group].group, room = sure ? SETTINGS.space * SPECIES[guesses[0].like].maxRadius * ground.metre(p) * h : 0
    if (plants.length < most && plants.every((o) => o.group !== p.group || Math.hypot((o.u - p.u) * w, (o.v - p.v) * h * 1.5) > room)) plants.push(p)
  }
  // Measured last, so it has no say in what is found or what it is called.
  const lookOf = new Map(area.flatMap((part, g) => wide(part).map((id) => [id, g] as const)))
  const leafy = Int16Array.from(owner, (o, i) => (small.leaf[i] > 0 || patches[o]?.leafy > 0.75 ? lookOf.get(o) ?? -1 : -1))
  const sizes = spreads(leafy, width, plants.map((p) => {
    const metre = ground.metre(p) * height
    return { ...p, look: p.group, most: WIDEST * metre, gap: SETTINGS.gap * metre }
  }))
  return {
    plants: plants.map(({ u, v, group }, i) => ({ u, v, group, ...sizeUp(ground, { u, v }, sizes[i].wide / height, sizes[i].high / height) })),
    groups: named.map((n) => n.group),
  }
}
