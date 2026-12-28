import { useState } from 'react'
import { CalendarDays, CloudSun, Droplets, HeartPulse, Sprout, Sun } from 'lucide-react'
import { Mind, SENSES, type Inside } from './Mind.tsx'
import { lookOf } from './scene/models.ts'
import { loudness } from './sim/brain.ts'
import { HARMFUL, type Risk } from './sim/days.ts'
import { dangerFact, dangerName, litres } from './story.ts'
import { Pick } from './ui/kit.tsx'
import { useCount } from './ui/moving.ts'

const ICONS = [Sprout, HeartPulse, Sun, CloudSun, Droplets, CalendarDays]
const ROW = 72
const HIGH = SENSES.length * ROW
const percent = (v: number) => `${Math.round(v * 100)}%`

/** The same thought in one look: what it notices, what puts it in danger, what it gets. Every width is a real number. */
function Glance({ index, plants, names, thoughts, total, got, weather, weeksLeft, risks, after }: Inside) {
  const plant = plants[index]
  const t = thoughts[index]
  const loud = loudness(t.marks, SENSES)
  const most = Math.max(...loud)
  const risk = risks.find((r) => r.id === plant.id)
  const inDanger = (r?: Risk) => r !== undefined && r.loses > 0 && r.dangers[0].harm > HARMFUL
  const bad = inDanger(risk)
  const slips = risk && risk.loses > 0.01 ? `loses ${percent(risk.loses)} of its health this week` : ''
  const alive = (id: string) => after.find((p) => p.id === id)?.alive
  const dangers = risk?.dangers.filter((d) => d.harm > 0.08).slice(0, 3) ?? []
  const others = risks.filter((r) => r.id !== plant.id && inDanger(r))
  const [want, gets] = [useCount(t.want), useCount(got)]
  return (
    <div className="glance">
      <ol>
        <li className="cap">What it notices</li>
        {SENSES.map((s, i) => {
          const Icon = ICONS[i]
          return (
            <li key={s.name}>
              <Icon size={24} strokeWidth={1.8} aria-hidden="true" />
              <span><b>{s.name}</b>{s.say(plant, weather, total, weeksLeft)}</span>
              <em title="How much of the signal into the network comes from this">{percent(loud[i])}</em>
            </li>
          )
        })}
      </ol>
      <svg className="flow" viewBox={`0 0 110 ${HIGH}`} preserveAspectRatio="none" aria-hidden="true">
        {loud.map((v, i) => {
          const y = i * ROW + ROW / 2
          const d = `M0 ${y}C60 ${y} 50 ${HIGH / 2} 110 ${HIGH / 2}`
          return <g key={i}><path d={d} style={{ strokeWidth: 1.5 + (v / most) * 15 }} /><path className="pulse" d={d} style={{ animationDuration: `${2.6 - (v / most) * 1.5}s` }} /></g>
        })}
      </svg>
      <figure>
        <img src={`/portraits/${lookOf(plant)}${bad ? '-dry' : ''}.webp`} alt="" />
        <figcaption>
          <b>{names[plant.id]}</b>
          <span data-danger={bad}>{!alive(plant.id) ? 'Dies this week' : bad ? `In danger: ${slips || 'going downhill'}` : slips ? `Not at its best: ${slips}` : 'Safe this week'}</span>
          {dangers.length > 0 && (
            <ul className="dangers">
              {dangers.map((d) => (
                <li key={d.cause} data-bad={d.harm > HARMFUL}>
                  <b>{dangerName(d.cause, weather)}</b><span>{dangerFact(d.cause, after[index], weather)}</span>
                  <i title="Past the mark it goes downhill until it dies"><i style={{ width: percent(d.harm) }} /><s style={{ left: percent(HARMFUL) }} /></i>
                </li>
              ))}
            </ul>
          )}
        </figcaption>
      </figure>
      <svg className="flow out" viewBox={`0 0 70 ${HIGH}`} preserveAspectRatio="none" aria-hidden="true">
        <g><path d={`M0 ${HIGH / 2}H70`} style={{ strokeWidth: 12 }} /><path className="pulse" d={`M0 ${HIGH / 2}H70`} style={{ animationDuration: '1.2s' }} /></g>
      </svg>
      <dl>
        <div><dt>It asks for</dt><dd>{litres(want)}</dd></div>
        <div className="gets"><dt>It gets</dt><dd>{litres(gets)}</dd></div>
        <p>{t.want < 0.05 ? 'It has enough stored in the soil.' : got >= t.want * 0.95 ? 'It gets everything it asked for.' : got < 0.05 ? 'Someone else needed it more this week.' : 'The others needed the rest more.'}</p>
      </dl>
      <p className="also">
        {others.length ? <b>Also in danger</b> : bad ? 'Nobody else is in danger this week.' : 'Nobody in this garden is in danger this week. Try some weather.'}
        {others.slice(0, 6).map((r) => {
          const p = plants.find((x) => x.id === r.id)!
          return <span key={r.id}><img src={`/faces/${lookOf(p)}-dry.webp`} alt="" />{names[r.id]}, {dangerName(r.dangers[0].cause, weather).toLowerCase()}{!alive(r.id) && ', dies'}</span>
        })}
        {others.length > 6 && <span>and {others.length - 6} more</span>}
      </p>
    </div>
  )
}

/** One plant's thinking: the short version first, every number for whoever wants it. */
export function Head(inside: Inside) {
  const [view, setView] = useState<'glance' | 'all'>('glance')
  return (
    <div className="head-view">
      <Pick label="How much to show" value={view} onPick={setView} options={[['glance', 'At a glance'], ['all', 'Every number']]} />
      {view === 'glance' ? <Glance {...inside} /> : <Mind {...inside} />}
    </div>
  )
}
