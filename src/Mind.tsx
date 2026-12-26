import type { CSSProperties } from 'react'
import './mind.css'
import { lookOf, thumbUrl } from './scene/models.ts'
import { strongest, type Thought } from './sim/brain.ts'
import { soilCapacity } from './sim/grow.ts'
import type { Risk } from './sim/days.ts'
import { SPECIES } from './sim/species.ts'
import type { PlantState, WeatherWeek } from './sim/types.ts'
import { litres } from './story.ts'

/** The 46 numbers a plant senses, in the order the network reads them. */
export const SENSES: { name: string; from: number; to: number; say: (p: PlantState, w: WeatherWeek, total: number, weeksLeft: number) => string }[] = [
  { name: 'What it is', from: 0, to: 10, say: (p) => `${SPECIES[p.species].name}, roots ${Math.round(SPECIES[p.species].rootDepth * 100)} cm` },
  { name: 'How it feels', from: 10, to: 15, say: (p) => `${Math.round(p.health * 100)}% healthy, soil ${p.soil > soilCapacity(p) * 1.15 ? 'soaked' : `${Math.round(Math.min(1, p.soil / soilCapacity(p)) * 100)}% full`}` },
  { name: 'Its light', from: 15, to: 17, say: (p) => `${p.sunHours.toFixed(1)} hours of sun last week` },
  { name: 'The weather', from: 17, to: 25, say: (_, w) => `${w.tMean.toFixed(0)}°C, ${w.rain < 1 ? 'no rain' : `${w.rain.toFixed(0)} mm of rain`}` },
  { name: 'The water', from: 25, to: 34, say: (_p, _w, total, left) => `${litres(total)} to share, ${left} weeks to go` },
  { name: 'What’s coming', from: 34, to: 46, say: () => 'The next month in a usual year' },
]
const [ROW, CELL, COLS, ROWS] = [76, 17, 4, 12]
const HIGH = SENSES.length * ROW
const LAYER_X = [190, 330, 470]
const cell = (layer: number, i: number) => ({ x: LAYER_X[layer] + (i % COLS) * CELL, y: (HIGH - (ROWS - 1) * CELL * 2) / 2 + Math.floor(i / COLS) * CELL * 2 })
const mark = (i: number) => {
  const group = SENSES.findIndex((s) => i < s.to)
  const { from, to } = SENSES[group]
  const across = Math.ceil((to - from) / 4)
  return { x: 12 + Math.floor((i - from) / 4) * 14, y: group * ROW + ROW / 2 + ((i - from) % 4 - (Math.min(4, to - from) - 1) / 2) * 14, across }
}
const fires = (v: number, most: number) => ({ '--on': Math.min(1, Math.max(0, v) / most).toFixed(2) }) as CSSProperties

export interface Inside { index: number; plants: PlantState[]; names: Record<string, string>; thoughts: Thought[]; total: number; got: number; weather: WeatherWeek; weeksLeft: number; /** This week, for every living plant, the worst off first. */ risks: Risk[]; /** The plants as the week leaves them. */ after: PlantState[] }

/** One plant's network on one real week: what goes in, how strongly every cell fires, who it listened to and what it bid. */
export function Mind({ index, plants, names, thoughts, total, got, weather, weeksLeft }: Inside) {
  const plant = plants[index]
  const t = thoughts[index]
  const heard = t.heard.map((share, i) => ({ share, i })).filter((h) => plants[h.i].alive).sort((a, b) => b.share - a.share).slice(0, 6)
  const tops = t.layers.map((l) => Math.max(1e-6, ...l.map(Math.abs)))
  const loudest = Math.max(1e-6, ...t.marks.map(Math.abs))
  const place = (k: number) => ({ x: 176 + k * 66, y: HIGH + 62 })
  return (
    <div className="mind">
      <ol className="senses">
        {SENSES.map((s) => <li key={s.name}><b>{s.name}</b><span>{s.say(plant, weather, total, weeksLeft)}</span></li>)}
      </ol>
      <svg viewBox={`0 0 600 ${HIGH + 100}`} role="img" aria-label={`Inside the network of ${names[plant.id]}`}>
        {strongest(t.marks, 70).map((e) => {
          const [a, b] = [mark(e.from), cell(0, e.to)]
          return <path key={`${e.from}-${e.to}`} className="wire" style={{ opacity: 0.12 + e.share * 0.5 }} d={`M${a.x} ${a.y}C${a.x + 80} ${a.y} ${b.x - 70} ${b.y} ${b.x} ${b.y}`} />
        })}
        {[0, 1].map((l) => Array.from({ length: ROWS }, (_, r) => {
          const [a, b] = [cell(l, r * COLS + COLS - 1), cell(l + 1, r * COLS)]
          return <line key={`${l}-${r}`} className="wire" x1={a.x + 9} y1={a.y} x2={b.x - 9} y2={b.y} style={{ opacity: 0.35 }} />
        }))}
        {heard.map((h, k) => [1, 2].map((l) => {
          const [a, b] = [place(k), { x: LAYER_X[l] - 26, y: HIGH - 26 }]
          return <path key={`${h.i}-${l}`} className="hears" style={{ strokeWidth: 0.6 + h.share * 16 }} d={`M${a.x} ${a.y - 24}C${a.x} ${a.y - 60} ${b.x} ${b.y + 50} ${b.x} ${b.y}`} />
        }))}
        {t.marks.map((v, i) => { const p = mark(i); return <circle key={i} className="cell" cx={p.x} cy={p.y} r={5} style={fires(Math.abs(v), loudest)} /> })}
        {t.layers.map((layer, l) => layer.map((v, i) => { const p = cell(l, i); return <circle key={`${l}-${i}`} className="cell" cx={p.x} cy={p.y} r={6.4} style={fires(Math.abs(v), tops[l])} /> }))}
        {[0, 1].map((k) => {
          const y = HIGH / 2 + (k ? 60 : -60)
          return Array.from({ length: ROWS }, (_, r) => { const a = cell(2, r * COLS + COLS - 1); return <path key={`${k}${r}`} className="wire" style={{ opacity: 0.22 }} d={`M${a.x + 9} ${a.y}C${a.x + 40} ${a.y} ${560} ${y} ${590} ${y}`} /> })
        })}
        <text x={20} y={HIGH + 62} className="who">Who it listened to</text>
        {heard.map((h, k) => {
          const { x, y } = place(k)
          return (
            <g key={h.i}>
              <image href={thumbUrl(lookOf(plants[h.i]))} x={x - 22} y={y - 24} width={44} height={44} />
              <text x={x} y={y + 34}>{Math.round(h.share * 100)}%</text>
            </g>
          )
        })}
      </svg>
      <dl className="bid">
        <div><dt>It asks for</dt><dd>{litres(t.want)}</dd></div>
        <div><dt>A litre is worth</dt><dd>{t.worth.toFixed(1)}<small> points</small></dd></div>
        <div className="gets"><dt>It gets</dt><dd>{litres(got)}</dd></div>
      </dl>
    </div>
  )
}
