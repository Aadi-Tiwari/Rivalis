// The trained network inside every plant. Trained in brain/train.py; plant_brain.py is the same code in PyTorch.
import type { GardenConfig, PlantState, WeatherWeek } from './types.ts'
import saved from '../data/brain.json' with { type: 'json' }
import { dailyThirst, soilCapacity } from './grow.ts'
import { SPECIES } from './species.ts'

/** Litres a plant would like this week, and how much one litre is worth to it. */
export interface Wish { want: number; worth: number }
/** One plant's trip through the network, for showing what it did. */
export interface Thought extends Wish {
  /** What it sensed, in the order of look() in brain/plant_brain.py. */
  marks: number[]
  /** How strongly each of the 48 cells fires after seeing, after the first talk and after the second. */
  layers: number[][]
  /** How much it listened to each plant, adding to 1. */
  heard: number[]
}

const [WIDTH, HEADS, ROUNDS] = [48, 4, 2]
const AHEAD = [1, 2, 4]

type Layer = { rows: number; cols: number; w: Float32Array; b?: Float32Array }

const unpack = (text: string) => new Float32Array(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer)
const layers: Record<string, Layer> = Object.fromEntries(Object.entries(saved.layers).map(([name, l]) => [
  name, { rows: l.rows, cols: l.cols, w: unpack(l.w), b: 'b' in l && l.b ? unpack(l.b) : undefined },
]))

function linear(name: string, x: number[]): number[] {
  const { rows, cols, w, b } = layers[name]
  return Array.from({ length: rows }, (_, r) => {
    let t = b ? b[r] : 0
    for (let c = 0; c < cols; c++) t += w[r * cols + c] * x[c]
    return t
  })
}

function calm(name: string, x: number[]): number[] {
  const { w, b } = layers[name]
  const mean = x.reduce((a, v) => a + v, 0) / x.length
  const spread = Math.sqrt(x.reduce((a, v) => a + (v - mean) ** 2, 0) / x.length + 1e-5)
  return x.map((v, i) => ((v - mean) / spread) * w[i] + b![i])
}

const relu = (x: number[]) => x.map((v) => Math.max(0, v))
const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i])

/** Every plant listens to every living plant, then thinks about what it heard. */
function talk(round: number, all: number[][], alive: boolean[], heed: number[][]): number[][] {
  const at = (part: string) => `talk.${round}.${part}`
  const size = WIDTH / HEADS
  const rested = all.map((h) => calm(at('calm'), h))
  const [ask, offer, say] = ['ask', 'offer', 'say'].map((part) => rested.map((h) => linear(at(part), h)))
  return all.map((h, i) => {
    const heard = Array<number>(WIDTH).fill(0)
    for (let head = 0; head < HEADS; head++) {
      const from = head * size
      const score = offer.map((o, j) => {
        if (!alive[j]) return -Infinity
        let t = 0
        for (let k = from; k < from + size; k++) t += ask[i][k] * o[k]
        return t / Math.sqrt(size)
      })
      const top = Math.max(...score)
      const share = score.map((v) => Math.exp(v - top))
      const all = share.reduce((a, b) => a + b, 0)
      share.forEach((v, j) => { heed[i][j] += v / all / (HEADS * ROUNDS); for (let k = from; k < from + size; k++) heard[k] += (v / all) * say[j][k] })
    }
    const next = add(h, linear(at('mix'), heard))
    return add(next, linear(at('answer'), relu(linear(at('think'), calm(at('calm2'), next)))))
  })
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))

export const BRAIN_SIZE = saved.numbers

/** How much of the signal into the first layer comes from each group of senses. Adds up to 1. */
export function loudness(marks: number[], groups: { from: number; to: number }[]): number[] {
  const { rows, cols, w } = layers.see
  const each = marks.map((m, k) => { let t = 0; for (let j = 0; j < rows; j++) t += Math.abs(w[j * cols + k]); return Math.abs(m) * t })
  const all = each.reduce((a, b) => a + b, 0) || 1
  return groups.map(({ from, to }) => each.slice(from, to).reduce((a, b) => a + b, 0) / all)
}

/** The connections that carry the most from the senses into the first layer for these numbers. */
export function strongest(marks: number[], count: number): { from: number; to: number; share: number }[] {
  const { rows, cols, w } = layers.see
  const all = Array.from({ length: rows * cols }, (_, k) => ({ from: k % cols, to: Math.floor(k / cols), share: Math.abs(w[k] * (marks[k % cols] ?? 0)) }))
  const top = all.sort((a, b) => b.share - a.share).slice(0, count)
  return top.map((e) => ({ ...e, share: e.share / (top[0].share || 1) }))
}

/** What each plant asks for. `sun` is this week's sun hours, `left` the litres on offer. */
export function wishes(
  plants: PlantState[], sun: number[], day: number, week: number, left: number, now: WeatherWeek, config: GardenConfig,
): Thought[] {
  const alive = plants.map((p) => p.alive)
  if (!alive.some(Boolean)) return plants.map(() => ({ want: 0, worth: 0, marks: [], layers: [], heard: [] }))
  const last = config.weather.length - 1
  const caps = plants.map(soilCapacity)
  const need = plants.map((p, i) => (p.alive ? dailyThirst(p, now.et0, sun[i] / Math.max(1, day)) * 7 : 0))
  const room = plants.map((p, i) => (p.alive ? Math.max(0, caps[i] - p.soil) : 0))
  const allNeed = Math.max(0.1, need.reduce((a, b) => a + b, 0))
  const allRoom = room.reduce((a, b) => a + b, 0)
  const crowd = alive.filter(Boolean).length / 24

  // Same order as look() in brain/plant_brain.py.
  const sensed = plants.map((p, i) => {
    const s = SPECIES[p.species]
    const marks = [
      s.sunMin / 12, ((s.sunMax ?? 24) - 4) / 20, s.coldest / 40, s.hottest / 40, s.kcMid, s.rootDepth, s.dryLimit,
      s.canopyDays / 84, s.maxHeight / 2, s.maxRadius * 2,
      p.size, p.health, p.soil / caps[i], Math.min(1.5, p.soil / (caps[i] * (1 - s.dryLimit))), p.air,
      sun[i] / 15, Math.min(2, sun[i] / s.sunMin),
      now.et0 / 8, Math.min(100, now.rain) / 50, now.soaked ? 1 : 0, now.wind ?? 0, now.hail ?? 0, now.clear ?? 1,
      clamp(now.tMean - s.hottest, -16, 16) / 8, clamp(s.coldest - now.tMean, -16, 16) / 8,
      Math.log1p(need[i]), Math.log1p(room[i]), Math.log1p(caps[i]), need[i] / allNeed,
      Math.min(4, left / allNeed), Math.min(4, config.weeklyWater / allNeed), Math.min(4, left / (allNeed + allRoom)),
      (last + 1 - week) / 18, crowd,
    ]
    for (const k of AHEAD) {
      const w = config.typical[Math.min(week + k, last)]
      marks.push(w.et0 / 8, Math.min(100, w.rain) / 50, clamp(w.tMean - s.hottest, -16, 16) / 8, clamp(s.coldest - w.tMean, -16, 16) / 8)
    }
    return marks
  })
  const heard = plants.map(() => plants.map(() => 0))
  const steps = [sensed.map((marks) => relu(linear('see', marks)))]
  for (let round = 0; round < ROUNDS; round++) steps.push(talk(round, steps[round], alive, heard))
  const state = steps[ROUNDS]
  return state.map((h, i) => {
    const seen = { marks: sensed[i], layers: steps.map((s) => s[i]), heard: heard[i] }
    if (!alive[i]) return { want: 0, worth: 0, ...seen }
    const [want, worth] = linear('bid', calm('calm', h))
    return { want: (2 * (need[i] + room[i])) / (1 + Math.exp(-want)), worth: Math.exp(clamp(worth, -4, 4)), ...seen }
  })
}

/** One price per litre settles it. Everyone gets worth / price, but never more than they asked for. */
export function settle(all: Wish[], left: number): number[] {
  if (all.reduce((t, w) => t + w.want, 0) <= left) return all.map((w) => w.want)
  let [money, worth] = [left, all.reduce((t, w) => t + w.worth, 0)]
  const litres = all.map(() => 0)
  // Whoever is filled for the least money first, until the rest can only be part filled.
  const order = all.map((_, i) => i).filter((i) => all[i].worth > 0).sort((a, b) => all[a].want / all[a].worth - all[b].want / all[b].worth)
  for (const i of order) {
    litres[i] = Math.min(all[i].want, (money / worth) * all[i].worth)
    money -= litres[i]
    worth -= all[i].worth
  }
  return litres
}
