import { useRef } from 'react'
import { Droplet, Sun } from 'lucide-react'
import { hot } from '../scene/labels.tsx'
import { lookOf, thumbUrl } from '../scene/models.ts'
import { LAWN_ID } from '../sim/lawn.ts'
import type { PlantState, WeekResult } from '../sim/types.ts'
import { litres, sunNeed, waterNeed } from '../story.ts'
import { useReorder } from './moving.ts'

const BAD = { short: 2, much: 2, enough: 0, dead: 1 }
const share = (v: number) => ({ width: `${Math.round(v * 100)}%` })

function Row({ plant: p, name, note, onSelect }: { plant: PlantState; name: string; note?: string; onSelect: () => void }) {
  const [water, sun] = [waterNeed(p), sunNeed(p)]
  const wet = { enough: 'Enough', short: water.text, much: 'Too wet', dead: 'Died' }[water.state]
  const point = (on: boolean) => () => { hot.id = on ? p.id : '' }
  return (
    <button type="button" className="row" onClick={onSelect} onPointerEnter={point(true)} onPointerLeave={point(false)} onFocus={point(true)} onBlur={point(false)}>
      <img src={thumbUrl(lookOf(p))} alt="" />
      <span>{name}{note && <small>{note}</small>}</span>
      <span className="need" data-state={water.state} title={water.why}><b>{wet}</b><i><i style={share(water.met)} /></i></span>
      {p.alive && <span className="need sun" data-state={sun.state}><b>{sun.text}</b><i><i style={share(sun.met)} /></i></span>}
    </button>
  )
}

/** Everyone at a glance, kinds together, the ones in trouble first. */
export function Everyone({ result, names, lawn, onSelect }: { result: WeekResult; names: Record<string, string>; lawn: PlantState; onSelect: (id: string) => void }) {
  const trouble = (p: PlantState) => BAD[waterNeed(p).state] + (p.alive ? BAD[sunNeed(p).state] / 2 : 0)
  const kinds = [...new Set(result.plants.map((p) => p.species))].map((s) => result.plants.filter((p) => p.species === s))
    .sort((a, b) => Math.max(...b.map(trouble)) - Math.max(...a.map(trouble)) || names[a[0].id].localeCompare(names[b[0].id]))
  const list = useRef<HTMLUListElement>(null)
  useReorder(list, kinds.map((g) => g[0].species).join())
  const sank = result.plants.reduce((t, p) => t + p.drained, 0)
  const notes = ([
    ['Left in the tap', result.saved], ['Landed on bare soil', result.missed], ['Dried up in the air', result.lost],
    ['Sank below the roots', sank], ['Saved in rain barrels', result.barrel],
  ] as const).filter(([, l]) => l > 0.05)
  return (
    <>
      <div className="everyone">
        <p className="heads" aria-hidden="true"><span>Got what it needs?</span><span><Droplet size={13} />Water</span><span><Sun size={13} />Sun</span></p>
        <ul ref={list}>
          {kinds.map((g) => <li key={g[0].species} data-key={g[0].species}>{g.map((p) => <Row key={p.id} plant={p} name={names[p.id]} onSelect={() => onSelect(p.id)} />)}</li>)}
          <li><Row plant={lawn} name="Lawn" note="On its own tap" onSelect={() => onSelect(LAWN_ID)} /></li>
        </ul>
      </div>
      {notes.length > 0 && (
        <section className="job">
          <h3>Where the rest of the water went</h3>
          <dl className="totals">{notes.map(([what, l]) => <div key={what}><dt>{what}</dt><dd>{litres(l)}</dd></div>)}</dl>
        </section>
      )}
    </>
  )
}
