/**
 * Finds what looks alike in a photo, without knowing any plant names. Leaves are told from soil by colour, the photo is
 * cut into small patches that follow edges, and patches that share a colour, a texture and what the network saw become
 * one look: "the dark red ones", "the tall pale ones". Each look is then split into separate plants or clumps.
 */

/** Colour as the eye sees it (CIELAB): how light, green to red, blue to yellow. */
export interface Colour { light: number; red: number; yellow: number }

/** A small copy of the photo to measure on. */
export interface Small {
  width: number
  height: number
  light: Float32Array
  red: Float32Array
  yellow: Float32Array
  /** 1 where a pixel could be a leaf or a petal, 2 where it is a dark leaf or just soil or shadow. */
  leaf: Uint8Array
  /** 1 inside the part we are looking at. */
  inside: Uint8Array
}

/** A patch of the photo that sits inside one plant, or one bit of path. */
export interface Patch {
  x: number
  y: number
  pixels: number
  /** Share of its pixels that could be leaf. */
  leafy: number
  /** Share of those that could just as well be soil or wood. */
  doubt: number
  colour: Colour
  /** How busy the surface is. Frilly leaves score high, smooth ones low. */
  busy: number
  /** Which way its edges run. 1 for blades standing up, 0 for no direction, -1 for lying flat. */
  upright: number
  near: Set<number>
  /** It has no heart, only the edge of a leaf mixed with what lies behind it. */
  rim: boolean
}

const curve = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const CURVE = Float32Array.from({ length: 256 }, (_, i) => curve(i / 255))
const root = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)

export function lab(r: number, g: number, b: number): Colour {
  const [R, G, B] = [CURVE[r], CURVE[g], CURVE[b]]
  const x = root((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), y = root(0.2126 * R + 0.7152 * G + 0.0722 * B), z = root((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883)
  return { light: 116 * y - 16, red: 500 * (x - y), yellow: 200 * (y - z) }
}

/**
 * Green leaves, the maroon of red lettuce and beet, blue-purple cabbage, and bright petals. Soil and wood are brown,
 * which is red and yellow in about equal parts. Red leaves have hardly any yellow in them.
 */
export function leafColour({ light, red, yellow }: Colour): boolean {
  if (light < 11 || light > 97) return false
  if (red < -7 && yellow > 2) return true
  if (red < -4 && light > 25 && yellow > -12) return true
  if (red > 8 && yellow < red * 1.25 && light < 62) return true
  if (red > 9 && yellow < -4 && light > 18 && light < 68) return true
  return Math.hypot(red, yellow) > 58
}

/**
 * Dark red lettuce and beet have nearly the colour of wet soil and old wood, and purple cabbage that of a shadow. Colour
 * alone can't tell, so such a patch only counts if the network says it is a plant.
 */
const maybeLeaf = ({ light, red, yellow }: Colour) => (red > 5 && yellow < red * 2 && light > 6 && light < 55) || (red > 3 && yellow < -4 && light > 18 && light < 68)

/** data is RGBA. `inside` says which pixels to look at. */
export function measure(data: Uint8ClampedArray, width: number, height: number, inside: Uint8Array): Small {
  const n = width * height
  const raw = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]
  for (let i = 0; i < n; i++) {
    const c = lab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
    raw[0][i] = c.light; raw[1][i] = c.red; raw[2][i] = c.yellow
  }
  // The colour of a leaf, not of one pixel. A camera stores colour at half the detail anyway.
  const [light, red, yellow] = raw.map((c, k) => (k ? blur(c, width, height, 2) : blur(c, width, height, 1)))
  const leaf = Uint8Array.from({ length: n }, (_, i) => {
    const c = { light: light[i], red: red[i], yellow: yellow[i] }
    return leafColour(c) ? 1 : maybeLeaf(c) ? 2 : 0
  })
  return { width, height, light: raw[0], red, yellow, leaf, inside }
}

function blur(from: Float32Array, width: number, height: number, by: number): Float32Array {
  let now = from
  for (const [step, lines, along] of [[1, height, width], [width, width, height]]) {
    const next = new Float32Array(now.length)
    const jump = step === 1 ? width : 1
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < along; i++) {
        let total = 0, n = 0
        for (let k = Math.max(0, i - by); k <= Math.min(along - 1, i + by); k++) { total += now[l * jump + k * step]; n++ }
        next[l * jump + i * step] = total / n
      }
    }
    now = next
  }
  return now
}

/**
 * Cuts the photo into about `count` patches that follow the edges in it (SLIC, Achanta et al. 2012).
 * Gives each pixel its patch, or -1 outside.
 */
export function cutUp({ width, height, light, red, yellow, inside }: Small, count: number): Int32Array {
  let area = 0
  for (const v of inside) area += v
  const step = Math.max(4, Math.sqrt(area / count))
  const middles: number[][] = []
  for (let y = step / 2; y < height; y += step) {
    for (let x = step / 2; x < width; x += step) {
      const i = Math.round(y) * width + Math.round(x)
      if (inside[i]) middles.push([x, y, light[i], red[i], yellow[i]])
    }
  }
  const owner = new Int32Array(width * height).fill(-1)
  const far = new Float32Array(width * height)
  // How much a step sideways costs against a step in colour.
  const stiff = (9 / step) ** 2
  for (let round = 0; round < 6; round++) {
    far.fill(Infinity)
    middles.forEach(([mx, my, ml, mr, mw], k) => {
      for (let y = Math.max(0, Math.floor(my - step)); y < Math.min(height, my + step); y++) {
        for (let x = Math.max(0, Math.floor(mx - step)); x < Math.min(width, mx + step); x++) {
          const i = y * width + x
          if (!inside[i]) continue
          const d = 0.35 * (light[i] - ml) ** 2 + (red[i] - mr) ** 2 + (yellow[i] - mw) ** 2 + stiff * ((x - mx) ** 2 + (y - my) ** 2)
          if (d < far[i]) { far[i] = d; owner[i] = k }
        }
      }
    })
    const sums = middles.map(() => [0, 0, 0, 0, 0, 0])
    owner.forEach((k, i) => {
      if (k < 0) return
      const s = sums[k]
      s[0] += i % width; s[1] += Math.floor(i / width); s[2] += light[i]; s[3] += red[i]; s[4] += yellow[i]; s[5]++
    })
    sums.forEach((s, k) => { if (s[5]) middles[k] = s.slice(0, 5).map((v) => v / s[5]) })
  }
  return owner
}

/** What each patch looks like, measured on its leaves only where it has any. */
export function describe(small: Small, owner: Int32Array): Patch[] {
  const { width, height, light, red, yellow, leaf } = small
  const count = owner.reduce((m, k) => Math.max(m, k), -1) + 1
  const all = Array.from({ length: count }, () => ({ x: 0, y: 0, n: 0, leaves: 0, maybe: 0, inner: 0, rim: [0, 0, 0], heart: [0, 0, 0], edge: 0, across: 0, up: 0, near: new Set<number>() }))
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * width + x
      const k = owner[i]
      if (k < 0) continue
      const p = all[k]
      p.x += x; p.y += y; p.n++
      for (const o of [owner[i + 1], owner[i + width]]) if (o >= 0 && o !== k) { p.near.add(o); all[o].near.add(k) }
      if (!leaf[i]) continue
      p.leaves++
      if (leaf[i] === 2) p.maybe++
      // The rim of a leaf is half soil in colour, and its edge says nothing about how frilly the leaf is.
      const inner = [i - 2, i + 2, i - 2 * width, i + 2 * width].every((o) => leaf[o] === leaf[i])
      const c = inner ? p.heart : p.rim
      c[0] += light[i]; c[1] += red[i]; c[2] += yellow[i]
      if (inner) {
        const gx = light[i + 1] - light[i - 1], gy = light[i + width] - light[i - width]
        p.inner++; p.edge += Math.hypot(gx, gy); p.across += gx * gx; p.up += gy * gy
      }
    }
  }
  return all.map((p) => {
    const [c, n] = p.inner > 5 ? [p.heart, p.inner] : [p.heart.map((v, k) => v + p.rim[k]), p.leaves || 1]
    const colour = { light: c[0] / n, red: c[1] / n, yellow: c[2] / n }
    return {
      x: p.x / (p.n || 1), y: p.y / (p.n || 1), pixels: p.n, leafy: p.leaves / (p.n || 1), doubt: p.maybe / (p.leaves || 1), colour,
      busy: p.edge / (p.inner || 1) / (colour.light + 12), upright: (p.across - p.up) / (p.across + p.up || 1), near: p.near, rim: p.inner < 6,
    }
  })
}

/** How different two colours are. Sun and shade change how light a leaf is far more than its hue. */
export const tint = (a: Colour, b: Colour) => Math.hypot((a.light - b.light) * 0.35, a.red - b.red, (a.yellow - b.yellow) * 0.7) / 16

/** Everything we compare two patches on. */
export interface Trait { colour: Colour; busy: number; upright: number; /** What the network saw, as a direction. */ seen: Float32Array; /** What it would call it: the root of every share, which is a direction too. */ named: Float32Array }

const dot = (a: Float32Array, b: Float32Array) => a.reduce((t, v, i) => t + v * b[i], 0)
/**
 * How different two patches look, where 1 is about where a person starts calling them different plants. `names` is how
 * much it counts that the network calls them different plants.
 */
export function unlike(a: Trait, b: Trait, names = 1): number {
  const colour = tint(a.colour, b.colour)
  const surface = Math.abs(a.busy - b.busy) / 0.16
  const lie = Math.abs(a.upright - b.upright) / 1.1
  const shape = (1 - dot(a.seen, b.seen)) / 0.5
  const name = 1 - dot(a.named, b.named)
  return Math.sqrt((colour ** 2 + 0.35 * surface ** 2 + 0.3 * lie ** 2 + 1.2 * shape ** 2 + names * name ** 2) / 2)
}

/** Evens out each patch with the neighbours that look like it, so one dark leaf does not become a kind of its own. */
export function settle(traits: Trait[], near: number[][]): Trait[] {
  return traits.map((t, i) => {
    const close = [{ t, w: 1 }, ...near[i].map((n) => ({ t: traits[n], w: 0.8 * Math.exp(-((unlike(t, traits[n]) / 0.9) ** 2)) }))]
    const all = close.reduce((s, { w }) => s + w, 0)
    const mean = (of: (t: Trait) => number) => close.reduce((s, { t: o, w }) => s + w * of(o), 0) / all
    const mix = (of: (t: Trait) => Float32Array) => {
      const sum = of(t).map((_, k) => close.reduce((s, { t: o, w }) => s + w * of(o)[k], 0))
      const long = Math.hypot(...sum) || 1
      return sum.map((v) => v / long)
    }
    return { colour: { light: mean((o) => o.colour.light), red: mean((o) => o.colour.red), yellow: mean((o) => o.colour.yellow) }, busy: mean((o) => o.busy), upright: mean((o) => o.upright), seen: mix((o) => o.seen), named: mix((o) => o.named) }
  })
}

/** Soil behind a leaf makes it darker and duller but leaves its hue about where it was. In radians. */
const hueGap = (a: Colour, b: Colour) => { const d = Math.abs(Math.atan2(a.yellow, a.red) - Math.atan2(b.yellow, b.red)); return Math.min(d, 2 * Math.PI - d) }

/** Whether two leaves differ in light alone, by at least `by`: more likely one plant half in the shade than two plants. */
export const shaded = (a: Colour, b: Colour, by: number) => Math.abs(a.light - b.light) > by && hueGap(a, b) < 0.35

/** The patches worth comparing, and for each the edge patches that go wherever it goes. Edges with nothing like them beside them stand on their own. */
export function withEdges(patches: Patch[], ids: number[]): Map<number, number[]> {
  const all = new Set(ids)
  const own = new Map<number, number[]>()
  const loose: [number, number][] = []
  for (const id of ids) {
    const solid = patches[id].rim ? [...patches[id].near].filter((n) => all.has(n) && !patches[n].rim && hueGap(patches[id].colour, patches[n].colour) < 0.8) : []
    if (!solid.length) own.set(id, [])
    else loose.push([id, solid.reduce((a, b) => (tint(patches[id].colour, patches[a].colour) < tint(patches[id].colour, patches[b].colour) ? a : b))])
  }
  for (const [id, to] of loose) own.get(to)!.push(id)
  return own
}

/** Joins the two most alike groups, again and again, until every pair left is further apart than `apart`. Gives each item its group. */
export function gather(count: number, distance: (a: number, b: number) => number, weight: (i: number) => number, apart: number): number[] {
  const d = Array.from({ length: count }, (_, a) => Float32Array.from({ length: count }, (_, b) => (a === b ? Infinity : distance(a, b))))
  const w = Array.from({ length: count }, (_, i) => weight(i))
  const alive = new Set(w.keys())
  const group = [...w.keys()]
  for (;;) {
    let best = apart, one = -1, two = -1
    for (const a of alive) for (const b of alive) if (a < b && d[a][b] < best) { best = d[a][b]; one = a; two = b }
    if (one < 0) break
    // The new group's distance to the rest is the average of what its members had.
    for (const o of alive) if (o !== one && o !== two) d[one][o] = d[o][one] = (d[one][o] * w[one] + d[two][o] * w[two]) / (w[one] + w[two])
    w[one] += w[two]
    alive.delete(two)
    group.forEach((g, i) => { if (g === two) group[i] = one })
  }
  const order = [...new Set(group)]
  return group.map((g) => order.indexOf(g))
}

export interface Clump { x: number; y: number; /** Half its width, in pixels. */ reach: number }

/**
 * Splits one look into plants. `mask` is 1 where that look is. Every clump is as wide as the leaf area is there, so a
 * lone lettuce gives one, and a long row gives one for each stretch as long as the row is wide.
 */
export function split(mask: Uint8Array, width: number, height: number, least: number): Clump[] {
  const depth = inward(mask, width, height)
  const order: number[] = []
  depth.forEach((d, i) => { if (d >= least) order.push(i) })
  order.sort((a, b) => depth[b] - depth[a])
  const kept: Clump[] = []
  for (const i of order) {
    const [x, y, reach] = [i % width, Math.floor(i / width), depth[i]]
    if (kept.every((k) => Math.hypot(k.x - x, k.y - y) > 0.95 * (k.reach + reach))) kept.push({ x, y, reach })
  }
  return kept
}

/**
 * How wide and how high the leaves of each marked plant look, in pixels. `look` says which look every leaf pixel has, or
 * -1. Every plant grows from its middle over the leaves of its look, a big one faster than a small one, until it meets the
 * next one or bare soil wider than `gap`. The size comes from how its leaves are spread and not from the outermost ones,
 * so one long shoot barely counts.
 */
export function spreads(look: Int16Array, width: number, marks: (Clump & { look: number; most: number; gap: number })[]): { wide: number; high: number }[] {
  const height = look.length / width, STEP = 0.05
  const reached = new Float32Array(look.length).fill(Infinity), mine = new Int16Array(look.length).fill(-1), bare = new Uint8Array(look.length), done = new Uint8Array(look.length)
  const queue: number[][] = []
  const reach = (i: number, far: number, k: number, soil: number) => {
    if (done[i] || Math.fround(far) >= reached[i]) return
    reached[i] = far; mine[i] = k; bare[i] = soil;
    (queue[Math.floor(far / STEP)] ??= []).push(i)
  }
  marks.forEach((m, k) => reach(Math.round(m.y) * width + Math.round(m.x), 0, k, 0))
  for (let q = 0; q < queue.length; q++) {
    for (const i of queue[q] ?? []) {
      if (done[i]) continue
      done[i] = 1
      const k = mine[i], m = marks[k], x = i % width, y = (i - x) / width
      for (const [dx, dy, long] of ROUND) {
        const u = x + dx, v = y + dy, j = v * width + u
        if (u < 0 || u >= width || v < 0 || v >= height || Math.abs(u - m.x) > m.most) continue
        // Another look is another plant. Soil may show between the leaves of one plant, but only so much.
        const soil = look[j] === m.look ? 0 : bare[i] + 1
        if (look[j] >= 0 ? look[j] === m.look : soil <= m.gap) reach(j, reached[i] + long / m.reach, k, soil)
      }
    }
  }
  const sums = marks.map(() => [0, 0, 0, 0, 0])
  mine.forEach((k, i) => {
    if (k < 0 || look[i] !== marks[k].look) return
    const x = i % width, y = (i - x) / width
    ;[1, x, x * x, y, y * y].forEach((v, n) => { sums[k][n] += v })
  })
  // An even disc is four times as wide as its leaves are spread, an even square three and a half.
  const across = (n: number, sum: number, squares: number) => 3.7 * Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2))
  return sums.map(([n, x, xx, y, yy]) => (n ? { wide: across(n, x, xx), high: across(n, y, yy) } : { wide: 0, high: 0 }))
}
const ROUND = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]] as const

/** Distance to the nearest pixel outside the mask. The photo's own edge does not count as outside. */
function inward(mask: Uint8Array, width: number, height: number): Float32Array {
  const d = Float32Array.from(mask, (m) => (m ? 1e6 : 0))
  const pass = (from: number, to: number, by: number) => {
    for (let y = from; y !== to; y += by) {
      for (let x = by > 0 ? 0 : width - 1; x >= 0 && x < width; x += by) {
        const i = y * width + x
        if (!d[i]) continue
        const back = x - by >= 0 && x - by < width, up = y - by >= 0 && y - by < height
        if (back) d[i] = Math.min(d[i], d[i - by] + 1)
        if (up) d[i] = Math.min(d[i], d[i - by * width] + 1)
        if (up && back) d[i] = Math.min(d[i], d[i - by * width - by] + 1.414)
        if (up && x + by >= 0 && x + by < width) d[i] = Math.min(d[i], d[i - by * width + by] + 1.414)
      }
    }
  }
  pass(0, height, 1)
  pass(height - 1, -1, -1)
  return d
}

/** Fills pinholes and drops specks, so one leaf's shadow does not cut a plant in two. */
export function tidy(mask: Uint8Array, width: number, height: number, by: number): Uint8Array {
  const share = blur(Float32Array.from(mask), width, height, by)
  return Uint8Array.from(share, (s) => Number(s > 0.5))
}

/** The colour in words a gardener would use. */
export function colourWord({ light, red, yellow }: Colour): string {
  const strong = Math.hypot(red, yellow)
  if (red > 12 && yellow > 30) return red > yellow ? 'orange' : 'yellow'
  if (red > 5 || (red > 0.5 && yellow < 2)) return yellow < -3 ? 'purple' : light < 46 ? 'dark red' : 'red'
  if (yellow < 4 || (yellow < 9 && red > -9)) return light > 62 ? 'silver green' : 'blue green'
  if (red > -4) return 'bronze'
  if (light < 38) return 'dark green'
  if (light > 64 && strong > 40) return 'pale green'
  return light > 72 ? 'pale green' : 'green'
}

/** One word for its shape, if anything stands out. */
export function shapeWord(p: Pick<Patch, 'busy' | 'upright'>): string {
  if (p.upright > 0.42) return 'upright'
  return p.busy > 0.3 ? 'frilly' : ''
}
