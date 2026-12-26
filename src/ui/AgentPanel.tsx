import type { Death } from '../sim/days.ts'
import { soilCapacity } from '../sim/grow.ts'
import { SPECIES } from '../sim/species.ts'
import { inGoes } from '../sim/pour.ts'
import type { Rivalry } from '../sim/rivals.ts'
import type { GardenConfig, PlantState, Season, Trouble, WeatherWeek, WeekResult } from '../sim/types.ts'
import { borrows, DIED_OF, litres, momentOf, moodOf, rivalText, saying, waterNeed, waterReason, waterSources, whatHelps } from '../story.ts'
import { characterOf } from '../talk/character.ts'
import { traitsOf } from '../scene/build.ts'
import { notesOf } from '../talk/facts.ts'
import { Droplets, Trash2, X } from 'lucide-react'
import { Ask } from './Ask.tsx'
import { Face } from './Face.tsx'
import { InsideHead } from './InsideHead.tsx'
import { Slide } from './kit.tsx'
import { Meter } from './Meter.tsx'

interface Props {
  season: Season
  week: number
  id: string
  names: Record<string, string>
  weather: WeatherWeek
  troubles: Trouble[]
  onSay: (text: string) => void
  onRemove?: () => void
  onBack: () => void
  /** When it dies, if nothing changes. */
  death?: Death
  start: Date
  time: number
  onDeath: (d: Death) => void
  /** Set when the network is running the water, so there is something to look inside. */
  head?: { config: GardenConfig; season: Season }
  /** What you carry to it each week, when you decide. */
  can?: { litres: number; onLitres: (l: number) => void }
  /** No sprinkler reaches it and nobody brings it a can. */
  dryspot: boolean
  rivals: Rivalry[]
  /** Pours this much on it right now, this week only. */
  onPour?: (litres: number) => void
  /** Set when this is the grass, which has a tap of its own. */
  lawn?: { litres: number; onLitres: (l: number) => void; enough: number; area: number; garden: number; left: number }
}

const TEMP = (c: number) => (c + 5) / 45

const FROM = [['sprinklers', 'Sprinklers'], ['can', 'By hand'], ['rain', 'Rain'], ['soil', 'Already in the soil'], ['short', 'Missing']] as const

/** "Tall and restless." So two carrots are never the same carrot. */
function traitLine(id: string) {
  const [a, b] = traitsOf(id)
  const line = b.startsWith('with') ? `${a} ${b}` : `${a} and ${b}`
  return `${line[0].toUpperCase()}${line.slice(1)}.`
}

/** One bar for what it wanted, split by where the water came from. */
function Sources({ plant, now, weather }: { plant: PlantState; now: WeekResult; weather: WeatherWeek }) {
  const from = waterSources(plant, now, weather)
  const parts = FROM.map(([key, name]) => ({ key, name, l: from[key] })).filter((p) => p.l > 0.05)
  const all = parts.reduce((t, p) => t + p.l, 0) || 1
  return (
    <div className="intake">
      <p>Drank <b>{litres(from.drank)}</b> of the <b>{litres(plant.thirst)}</b> it wanted</p>
      <div className="split" aria-hidden="true">{parts.map((p) => <i key={p.key} data-from={p.key} style={{ width: `${(p.l / all) * 100}%` }} />)}</div>
      <ul>{parts.map((p) => <li key={p.key} data-from={p.key}>{p.name}<b>{litres(p.l)}</b></li>)}</ul>
    </div>
  )
}

export function AgentPanel({ season, week, id, names, weather, troubles, onSay, onRemove, onBack, death, start, time, onDeath, head, can, dryspot, rivals, onPour, lawn }: Props) {
  const now = season.weeks[week]
  const plant = now.plants.find((p) => p.id === id)!
  const s = SPECIES[plant.species]
  const need = waterNeed(plant)
  const wet = plant.soil / soilCapacity(plant)
  const bid = now.bids[id]
  const next = whatHelps(plant, weather)
  const swap = season.swaps.find((x) => x.a === id || x.b === id)
  const gave = now.flows.filter((f) => f.from === id)
  const took = now.flows.filter((f) => f.to === id)
  const rescue = Math.max(0.5, Math.ceil(waterSources(plant, now, weather).rescue * 2) / 2)
  const goes = inGoes(plant, rescue).length
  const list = (flows: typeof gave, key: 'from' | 'to') => flows.slice(0, 3).map((f) => `${names[f[key]]} (${litres(f.litres)})`).join(', ')

  return (
    <aside className="panel side" aria-label={names[id]}>
      <button type="button" className="icon close" aria-label="Back to everyone" onClick={onBack}><X size={19} /></button>
      <header className="who">
        <Face plant={plant} />
        <div>
          <h2>{names[id]}</h2>
          <span className="mood" data-mood={moodOf(plant)}>{lawn && moodOf(plant) === 'Dying' ? 'Brown and asleep' : moodOf(plant)}, {Math.round(plant.health * 100)}%</span>
        </div>
      </header>
      <p className="build">{traitLine(id)}</p>
      {(plant.unsure || borrows(plant)) && <p className="guess">{plant.unsure && 'The photo was not clear, so this plant is our best guess. '}{borrows(plant)}</p>}
      <p className="says">{saying(plant, weather)}</p>
      {death && (
        <div className="fate">
          <p>{time >= death.time ? 'It died' : 'If nothing changes it dies'} <b>{momentOf(death, start)}</b>. {DIED_OF[death.cause]}.</p>
          {time < death.time && <button type="button" className="quiet" onClick={() => onDeath(death)}>Go to that moment</button>}
        </div>
      )}
      {plant.alive && <Ask key={id} id={id} speaker={{ name: names[id], character: characterOf(id, plant.species), notes: notesOf(id, season, week, names, weather, troubles) }} plain={saying(plant, weather)} onSay={onSay} />}

      {head && plant.alive && <InsideHead {...{ id, names, week, ...head }} />}

      {plant.alive && (
        <section className="ask">
          <h3>Water this week</h3>
          <Sources plant={plant} now={now} weather={weather} />
          {need.state === 'much' && <p><b className="verdict" data-state="much">Too much.</b> {need.why}</p>}
          {dryspot && <p><b className="verdict" data-state="short">No sprinkler reaches it.</b> It lives on rain until you move one closer or pour some on by hand.</p>}
          {onPour && need.state === 'short' && (
            <button type="button" className="button pour-now" onClick={() => onPour(rescue)}><Droplets size={17} />Pour {litres(rescue)} on it now{goes > 1 && `, in ${goes} goes`}</button>
          )}
          {can
            ? <Slide label="From the can" text={`${can.litres.toFixed(1)} L a week`} min={0} max={40} step={0.5} value={can.litres} onChange={can.onLitres} />
            : lawn ? (
              <>
                <Slide label="Its own tap" text={`${lawn.litres.toFixed(0)} L a week`} min={0} max={Math.max(1000, Math.ceil(lawn.enough / 100) * 150)} step={10} value={lawn.litres} onChange={lawn.onLitres} />
                <button type="button" className="button" onClick={() => lawn.onLitres(lawn.enough)}>Just enough to stay green</button>
                <p>{lawn.area.toFixed(0)} square metres of grass. Staying green takes {(lawn.enough / lawn.garden).toFixed(1)} times the water all your plants share.{lawn.left < 0.995 && ` The drought leaves ${Math.round(lawn.left * 100)}% of this tap.`}</p>
              </>
            ) : !dryspot && <p>{waterReason(id, now, weather)}</p>}
          {next && <p className="next"><b>What helps:</b> {lawn && plant.waterStress > 0.04 ? 'More water, or let it go brown. Grass sleeps through a dry spell and greens up again.' : next}</p>}
          {bid && <h3>Its guess for six weeks from now</h3>}
          {bid && (
            <dl className="plans">
              {([['No water', bid.withNone], ['Equal share', bid.withShare], ['This plan', bid.withPlan]] as const).map(([label, v]) => (
                <div key={label}><dt>{label}</dt><dd><i style={{ width: `${Math.min(1, v) * 100}%` }} /></dd><span>{Math.round(Math.min(1, v) * 100)}%</span></div>
              ))}
            </dl>
          )}
          {gave.length > 0 && <p>Gave up water for {list(gave, 'to')}.</p>}
          {took.length > 0 && <p>Got extra from {list(took, 'from')}.</p>}
          {swap && <p>Traded spots with {names[swap.a === id ? swap.b : swap.a]} on planting day.</p>}
        </section>
      )}
      {plant.alive && rivals.length > 0 && (
        <section className="job">
          <h3>Neighbours</h3>
          <ul className="near">{rivals.map((r) => <li key={`${r.taker}${r.loser}${r.over}`} data-over={r.over} data-hurts={r.hurts && r.loser === id}>{rivalText(r, names)}</li>)}</ul>
        </section>
      )}
      <Meter label="Sun" text={`${plant.sunHours.toFixed(1)} hours a day`} value={plant.sunHours / 15} from={s.sunMin / 15} to={(s.sunMax ?? 15) / 15} />
      <Meter label="Air temperature" text={`${weather.tMean.toFixed(0)}°C average`} value={TEMP(weather.tMean)} from={TEMP(s.coldest)} to={TEMP(s.hottest)} />
      <Meter label="Water in the soil" text={`${Math.round(wet * 100)}% full`} value={wet / 2} from={(1 - s.dryLimit) / 2} to={0.6} note="100% is all it holds after draining. Past about 170% the water pushes the air out." />
      <Meter label="Air at the roots" text={plant.air > 0.98 ? 'plenty' : `${Math.round(plant.air * 100)}% of the time`} value={plant.air} from={0.8} to={1} />
      {onRemove && <button type="button" className="button" onClick={onRemove}><Trash2 size={16} />Remove {names[id]}</button>}
    </aside>
  )
}
