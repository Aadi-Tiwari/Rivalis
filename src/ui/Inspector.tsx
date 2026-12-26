import { Trash2 } from 'lucide-react'
import { changeSprinkler, removeAny } from '../edit.ts'
import { SPRINKLERS, coverage } from '../sim/sprinklers.ts'
import { THINGS, shelterAt } from '../sim/things.ts'
import type { PlantSpec, Sprinkler, Thing, WeatherWeek, WeekResult } from '../sim/types.ts'
import type { Garden } from '../store.ts'
import { litres } from '../story.ts'
import { Slide } from './kit.tsx'

const share = (v: number) => `${Math.round(v * 100)}%`

const DEGREES = 180 / Math.PI

export function SprinklerPanel({ garden, sprinkler: s, result, weather, names, you, onGone }: {
  garden: Garden; sprinkler: Sprinkler; result: WeekResult; weather: WeatherWeek; names: Record<string, string>; you: boolean; onGone: () => void
}) {
  const info = SPRINKLERS[s.kind]
  const c = coverage(s, result.plants, weather)
  const ran = result.runs[s.id] ?? 0
  const reached = Object.entries(c.to).sort((a, b) => b[1] - a[1])
  const set = (change: Partial<Sprinkler>) => changeSprinkler(garden, s.id, change)
  return (
    <aside className="panel side" aria-label={info.name}>
      <header className="who">
        <img src={`/thumbs/${s.kind}.webp`} alt="" />
        <div><h2>{info.name}</h2><span>{litres(ran)} this week{info.perHour && ran > 0.05 ? `, ${Math.max(1, Math.round((ran / info.perHour) * 60))} minutes` : ''}</span></div>
      </header>
      <Slide
        label={s.kind === 'hose' ? 'Length' : 'Reach'} text={`${(s.kind === 'hose' ? s.reach * 2 : s.reach).toFixed(1)} m`}
        min={info.least} max={info.most} step={0.05} value={s.reach} onChange={(reach) => set({ reach })}
      />
      {s.kind === 'hose' && (
        <Slide label="Turn" text={`${Math.round((s.turn ?? 0) * DEGREES)}°`} min={0} max={180} step={5} value={(s.turn ?? 0) * DEGREES} onChange={(d) => set({ turn: d / DEGREES })} />
      )}
      {you
        ? <Slide label="Runs each week" text={`${s.litres} L`} min={0} max={200} step={1} value={s.litres} onChange={(l) => set({ litres: l })} />
        : <p>{ran < 0.05 && garden.watering.byHand ? 'The plants would rather have the can this week, because less of it misses them.' : 'The plants decide how long it runs.'} Pick “You decide” to set it yourself.</p>}
      <section className="ask">
        <h3>{reached.length ? `Reaches ${reached.length} ${reached.length === 1 ? 'plant' : 'plants'}` : 'Reaches nobody'}</h3>
        <dl>
          {reached.map(([id, v]) => (
            <div key={id}><dt>{names[id]}</dt><dd><i style={{ width: share(v / Math.max(...reached.map(([, x]) => x))) }} /></dd></div>
          ))}
        </dl>
        <p>
          Out of every 10 L, {((1 - c.missed - c.lost) * 10).toFixed(1)} L lands where something is planted
          {c.missed > 0.005 && <>, {(c.missed * 10).toFixed(1)} L lands on bare soil or the path</>}
          {c.lost > 0.005 && <> and {(c.lost * 10).toFixed(1)} L dries up or blows away</>}.
        </p>
      </section>
      <button type="button" className="button" onClick={() => { removeAny(garden, [], s.id); onGone() }}><Trash2 size={16} />Remove</button>
    </aside>
  )
}

export function ThingPanel({ garden, thing, layout, names, onGone }: {
  garden: Garden; thing: Thing; layout: PlantSpec[]; names: Record<string, string>; onGone: () => void
}) {
  const info = THINGS[thing.kind]
  const helped = info.reach ? layout.filter((p) => shelterAt(p, [thing])) : []
  return (
    <aside className="panel side" aria-label={info.name}>
      <header className="who"><img src={`/thumbs/${thing.kind}.webp`} alt="" /><div><h2>{info.name}</h2></div></header>
      <p>{info.what}</p>
      {info.reach && <p>{helped.length ? `Looking after ${helped.map((p) => names[p.id]).join(', ')}.` : 'Too far from any plant to help. Drag it closer.'}</p>}
      <button type="button" className="button" onClick={() => { removeAny(garden, layout, thing.id); onGone() }}><Trash2 size={16} />Remove</button>
    </aside>
  )
}
