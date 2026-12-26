import { hasGraphicsCard } from '../gpu.ts'
import type { Ask, Told } from './looker.ts'

/**
 * The big network that names the plants once the small one has found them: Pl@ntNet's, taught our plants. It has 90
 * million numbers instead of 4, so it needs a graphics card. Without one the small network names them too.
 */
export interface Closer { side: number; ask: (pixels: Uint8ClampedArray<ArrayBuffer>) => Promise<{ p: Float32Array }> }

const NAMES = '/namer/names-1'
/** A scan takes about 120 looks. If one takes longer than this, in milliseconds, nobody wants to wait for it. */
const SLOW = 200
/** A card that is busy for a moment is not a slow card, so it gets this many tries. */
const TRIES = 6
let ready: Promise<Closer> | undefined

const get = async (file: string) => {
  const r = await fetch(file)
  if (!r.ok) throw new Error(`${file} could not be fetched`)
  return r
}

/** Loads it once. It runs on this device, so the photo never leaves it. */
export function openCloser(): Promise<Closer> {
  ready ??= (async () => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) throw new Error('This phone is saving data')
    if (!(await hasGraphicsCard())) throw new Error('No graphics card to run it on')
    const { side, parts } = await (await get(`${NAMES}.json`)).json() as { side: number; parts: number }
    const network = await new Blob(await Promise.all(Array.from({ length: parts }, async (_, i) => (await get(`${NAMES}.${i}`)).arrayBuffer()))).arrayBuffer()

    const worker = new Worker(new URL('./closer.worker.ts', import.meta.url), { type: 'module' })
    const waiting = new Map<number, { done: (l: { p: Float32Array }) => void; failed: (e: Error) => void }>()
    worker.onmessage = ({ data: { id, p, wrong } }: MessageEvent<Told>) => {
      const job = waiting.get(id)
      waiting.delete(id)
      if (p) job?.done({ p })
      else job?.failed(new Error(wrong))
    }
    worker.onerror = () => { waiting.forEach((j) => j.failed(new Error('The big network could not start'))); waiting.clear() }
    let count = 0
    const ask = (pixels: Uint8ClampedArray<ArrayBuffer>, first?: ArrayBuffer) => new Promise<{ p: Float32Array }>((done, failed) => {
      const id = count++
      waiting.set(id, { done, failed })
      worker.postMessage({ id, network: first, side, pixels } satisfies Ask, first ? [pixels.buffer, first] : [pixels.buffer])
    })
    const blank = () => new Uint8ClampedArray(side * side * 4)
    try {
      // The first look also builds everything on the graphics card, so only the ones after it say how fast it is.
      await ask(blank(), network)
      for (let i = 1; ; i++) {
        const began = performance.now()
        await ask(blank())
        if (performance.now() - began <= SLOW) break
        if (i === TRIES) throw new Error('Too slow on this device')
      }
    } catch (e) {
      worker.terminate()
      throw e
    }
    return { side, ask }
  })()
  ready.catch(() => {})
  return ready
}
