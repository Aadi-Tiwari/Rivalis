// A few workers that play seasons off the main thread, shared by everything on the page that wants to try something.
import type { PlayJob } from './sim/tryout.ts'
import type { Season } from './sim/types.ts'

/** Leaves room for the page itself and for the season worker. */
const HANDS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2))

interface Task { job: PlayJob; wanted: () => boolean; done: (season: Season | null) => void }
const queue: Task[] = []
const free: Worker[] = []
let hired = 0

function hire(): Worker {
  hired += 1
  return new Worker(new URL('./sim/tryout.worker.ts', import.meta.url), { type: 'module' })
}

function next() {
  while (queue.length && (free.length || hired < HANDS)) {
    const task = queue.shift()!
    if (!task.wanted()) { task.done(null); continue }
    const worker = free.pop() ?? hire()
    const finish = (season: Season | null) => { free.push(worker); task.done(season); next() }
    worker.onmessage = ({ data }: MessageEvent<Season>) => finish(data)
    worker.onerror = () => finish(null)
    worker.postMessage(task.job)
  }
}

/** Plays one season. Gives null if nobody wants it any more by the time its turn comes. */
export const play = (job: PlayJob, wanted: () => boolean) =>
  new Promise<Season | null>((done) => { queue.push({ job, wanted, done }); next() })
