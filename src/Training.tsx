import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import benchmark from './data/benchmark.json'
import training from './data/training.json'
import { MOTION } from './motion.ts'
import { AGENTS } from './sim/agents.ts'
import { BRAIN_SIZE } from './sim/brain.ts'
import { useSeen } from './ui/moving.ts'

const [W, H] = [640, 260]
const DRAWS = 3200
const { curve, simple, seasons, studied } = training
const END = curve.at(-1)![0]
const [LOW, HIGH] = [0.64, 0.79]
const x = (at: number) => (at / END) * W
const y = (v: number) => H - ((v - LOW) / (HIGH - LOW)) * H
const count = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n.toLocaleString('en-US'))
const points = (v: number) => (v * 100).toFixed(1)
const place = ([a, v]: number[], i: number) => `${i ? 'L' : 'M'}${x(a).toFixed(1)} ${y(v).toFixed(1)}`
/** The last scored network at or before this many seasons. */
const scoredBy = (seasons: number) => curve.findLastIndex(([a]) => a <= seasons + 0.5)
function scoreAt(seasons: number) {
  const i = scoredBy(seasons)
  const [[a, v], [b, w]] = [curve[i], curve[Math.min(i + 1, curve.length - 1)]]
  return b > a ? v + ((w - v) * (seasons - a)) / (b - a) : v
}

const kinds = Object.values(benchmark.kinds)
const harvest = (arm: 'best simple' | 'rehearsed') => kinds.reduce((t, k) => t + k[arm].harvest, 0) / kinds.length
const TESTED = [['Plants with the network', harvest(AGENTS as 'rehearsed')], ['Best simple rule', harvest('best simple')]] as const

const STEPS = [
  ['It watched.', <>{count(studied)} recorded seasons of plants bidding by the book, until it could copy them.</>],
  ['It practised.', <>{count(seasons)} simulated seasons on its own, in the weather of eight cities from 2000 to 2019. With watering cans and with sprinklers. It scored for the harvest and for plants kept alive, and paid a little for water.</>],
  ['It was tested.', <>New gardens, and the weather of 2020 to 2025, which it had never seen.</>],
] as const

/** How the network learned, with its real learning curve. Drag along it, or step through how it was made. */
export function Training() {
  const chart = useRef<HTMLDivElement>(null)
  const seen = useSeen(chart, '-20%')
  const [step, setStep] = useState(1)
  const [head, setHead] = useState(MOTION ? 0 : END)
  const [run, setRun] = useState(1)
  const held = useRef(false)
  const at = scoredBy(head)

  // The line draws itself once, with a leaf riding on the end of it.
  useEffect(() => {
    if (!MOTION || !seen || !run) return
    const start = performance.now()
    let frame = requestAnimationFrame(function draw(now) {
      const t = Math.min(1, Math.max(0, now - start) / DRAWS)
      setHead((1 - (1 - t) ** 2) * END)
      if (t < 1) frame = requestAnimationFrame(draw)
      else setRun(0)
    })
    return () => cancelAnimationFrame(frame)
  }, [seen, run])

  const read = (to: number) => { setRun(0); setStep(1); setHead(curve[Math.max(0, Math.min(curve.length - 1, to))][0]) }
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const at = (((e.clientX - box.left) / box.width) * (W + 34) - 28) / W * END
    read(curve.reduce((near, [a], i) => (Math.abs(a - at) < Math.abs(curve[near][0] - at) ? i : near), 0))
  }
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (by) { e.preventDefault(); read(at + by) }
  }
  const go = (to: number) => {
    setStep(to)
    if (to === 0) { setRun(0); setHead(0) }
    if (to === 1) { setHead(MOTION ? 0 : END); setRun((r) => r + 1) }
  }
  // The leaf runs along the line. The words wait for the next network that was really scored.
  const [done, score] = curve[at]
  const tip = scoreAt(head)
  const line = [...curve.slice(0, at + 1), [head, tip]].map(place).join('')

  return (
    <div className="training">
      <div>
        <h3>Trained on 20 years of real weather</h3>
        <ol>
          {STEPS.map(([name, what], i) => <li key={name}><button type="button" aria-pressed={step === i} onClick={() => go(i)}><b>{name}</b> {what}</button></li>)}
        </ol>
        <p>{BRAIN_SIZE.toLocaleString('en-US')} numbers in all. Small enough to run in your browser, on your own machine.</p>
      </div>
      <figure ref={chart} data-step={step}>
        {step === 2 ? (
          <div className="tested">
            <p className="readout">Harvest in gardens and summers it had never seen</p>
            {TESTED.map(([name, v]) => <div key={name}><span>{name}</span><i style={{ '--to': v } as CSSProperties} /><b>{Math.round(v * 100)}%</b></div>)}
            <p>Averaged over all seven kinds of trouble, {benchmark.gardens} gardens each, watered plant by plant.</p>
          </div>
        ) : (
          <>
            <p className="readout" aria-live="polite">
              Score <strong>{points(score)}</strong> after {done ? <>{count(done)} seasons of practice</> : 'only copying'}
              <span>{Math.round((score / simple - 1) * 100)}% better than the simple rules</span>
            </p>
            <svg
              viewBox={`-28 0 ${W + 34} ${H + 26}`} role="slider" tabIndex={0} aria-label="Learning curve" aria-valuemin={0} aria-valuemax={END} aria-valuenow={done} aria-valuetext={`Score ${points(score)} after ${count(done)} seasons`}
              onPointerDown={(e) => { held.current = true; e.currentTarget.setPointerCapture(e.pointerId); point(e) }} onPointerUp={() => { held.current = false }}
              onPointerMove={(e) => { if (held.current || e.pointerType === 'mouse') point(e) }} onKeyDown={key}
            >
              {[66, 70, 74, 78].map((v) => <g key={v} className="grid"><line x1={0} x2={W} y1={y(v / 100)} y2={y(v / 100)} /><text x={-8} y={y(v / 100) + 4}>{v}</text></g>)}
              {[1, 2, 3, 4, 5].map((m) => <text key={m} className="tick" x={x(m * 1e6)} y={H + 20}>{m} million</text>)}
              <path className="ghost" d={curve.map(place).join('')} />
              <path className="under" d={`${line}V${y(simple)}H0Z`} />
              <line x1={0} x2={W} y1={y(simple)} y2={y(simple)} className="simple" />
              <text x={W} y={y(simple) + 18} className="simple-name">Simple rules, {points(simple)}</text>
              <path className="curve" d={line} />
              <line className="hair" x1={x(head)} x2={x(head)} y1={y(tip)} y2={H} />
              <g className="rider" style={{ transform: `translate(${x(head)}px, ${y(tip)}px)` }}>
                <path d="M0 0C-3 -11 -14 -12 -17 -20C-6 -21 1 -14 0 0Z" /><path d="M0 0C2 -13 13 -15 17 -24C5 -25 -2 -15 0 0Z" /><circle r={6} />
              </g>
            </svg>
            <div className="under-chart">
              <p>Every saved network sat the same exam, on gardens kept aside, half of them with sprinklers. It climbs at the end because that is when it started practising with sprinklers too.</p>
              <button type="button" className="button" onClick={() => go(1)}><RotateCcw size={16} />Replay</button>
            </div>
          </>
        )}
      </figure>
    </div>
  )
}
