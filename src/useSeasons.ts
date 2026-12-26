import { useEffect, useRef, useState } from 'react'
import type { GardenConfig, PlantSpec } from './sim/types.ts'
import type { Job, Outcome } from './sim/worker.ts'

/** Runs the season both ways off the main thread and keeps the last result while the next one cooks. */
export function useSeasons(plants: PlantSpec[], config: GardenConfig | null, canMove: boolean) {
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [busy, setBusy] = useState(true)
  const worker = useRef<Worker | null>(null)
  const latest = useRef(0)

  useEffect(() => {
    const w = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = ({ data }: MessageEvent<Outcome>) => {
      if (data.id !== latest.current) return
      setOutcome(data)
      setBusy(false)
    }
    worker.current = w
    return () => w.terminate()
  }, [])

  useEffect(() => {
    if (!config) return
    const wait = setTimeout(() => {
      latest.current += 1
      setBusy(true)
      worker.current?.postMessage({ id: latest.current, plants, config, canMove } satisfies Job)
    }, 90)
    return () => clearTimeout(wait)
  }, [plants, config, canMove])

  return { outcome, busy }
}
