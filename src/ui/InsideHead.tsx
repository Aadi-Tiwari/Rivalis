import { useMemo } from 'react'
import { Dialog } from 'radix-ui'
import { BrainCircuit, X } from 'lucide-react'
import { Head } from '../Glance.tsx'
import { BRAIN_SIZE } from '../sim/brain.ts'
import { risksIn } from '../sim/days.ts'
import { seasonEnd, thoughtsAt } from '../sim/season.ts'
import { troubledWeather } from '../sim/trouble.ts'
import type { GardenConfig, Season } from '../sim/types.ts'

/** Opens one plant's network for the week on screen. */
export function InsideHead({ id, names, season, config, week }: { id: string; names: Record<string, string>; season: Season; config: GardenConfig; week: number }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="button inside"><BrainCircuit size={18} />See inside its head</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content className="head" aria-describedby={undefined}>
          <Dialog.Title>What {names[id]} is thinking</Dialog.Title>
          <Dialog.Close className="icon" aria-label="Close"><X size={20} /></Dialog.Close>
          <Thinking {...{ id, names, season, config, week }} />
          <p>The real network for this week, {BRAIN_SIZE.toLocaleString('en-US')} trained numbers. In the full view darker dots fire harder, and green lines show whose messages it paid attention to.</p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Thinking({ id, names, season, config, week }: { id: string; names: Record<string, string>; season: Season; config: GardenConfig; week: number }) {
  const inside = useMemo(() => thoughtsAt(season, config, week), [season, config, week])
  const weather = useMemo(() => troubledWeather(config), [config])
  const risks = useMemo(() => risksIn(season, week, { latitude: config.latitude, weather, things: config.things }), [season, week, weather, config])
  const index = inside.plants.findIndex((p) => p.id === id)
  if (!inside.plants[index]?.alive) return <p>It died before this week. Go back in time to see it think.</p>
  return (
    <Head
      index={index} plants={inside.plants} names={names} thoughts={inside.thoughts} total={inside.total}
      got={season.weeks[week].litres[id] ?? 0} weather={weather[week]} risks={risks} after={season.weeks[week].plants} weeksLeft={seasonEnd(week, config.weather.length) - week}
    />
  )
}
