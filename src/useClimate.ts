import { useEffect, useState } from 'react'
import { fetchClimate, offlineClimate, type Climate } from './climate.ts'
import { wholeYear } from './sim/weather.ts'
import type { Garden } from './store.ts'

const DEMO_YEAR = wholeYear('2024')
const DEMO_CLIMATE: Climate = { ...DEMO_YEAR, now: -1, known: DEMO_YEAR.weather.length * 7 }

/** The demo summer, or real weather for a live garden. */
export function useClimate({ latitude, longitude, startedOn }: Garden): Climate | null {
  const [live, setLive] = useState<{ key: string; climate: Climate } | null>(null)
  const key = `${latitude},${longitude},${startedOn}`

  useEffect(() => {
    if (!startedOn) return
    let current = true
    const place = { latitude, longitude }
    const load = () => fetchClimate(place, startedOn).catch(() => offlineClimate(place, startedOn))
      .then((climate) => { if (current) setLive({ key, climate }) })
    void load()
    addEventListener('online', load)
    return () => { current = false; removeEventListener('online', load) }
  }, [key, latitude, longitude, startedOn])

  if (!startedOn) return DEMO_CLIMATE
  return live?.key === key ? live.climate : null
}
