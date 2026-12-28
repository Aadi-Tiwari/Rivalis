import { useRef, useState, type CSSProperties } from 'react'
import benchmark from './data/benchmark.json'
import water from './data/water-check.json'
import thirst from './data/harvest-check.json'
import sprinkled from './data/benchmark-sprinklers.json'
import { gsap, useGSAP } from './gsap.ts'
import { MOTION } from './motion.ts'
import { Sources } from './Sources.tsx'
import { AGENTS } from './sim/agents.ts'
import { CAN, kilos } from './sim/everyday.ts'
import { TROUBLES } from './sim/trouble.ts'
import type { TroubleKind } from './sim/types.ts'
import { Pick } from './ui/kit.tsx'
import { useCount } from './ui/moving.ts'

type Metric = 'harvest' | 'kilos' | 'litres' | 'alive'
type Way = 'hand' | 'sprinklers'
type Score = Record<Metric, number>

const KINDS = Object.keys(TROUBLES) as TroubleKind[]
/** The rows of the two benchmarks that match what the app ships, next to the best simple habit. */
const RESULTS: Record<Way, Record<TroubleKind, { ours: Score; simple: Score }>> = {
  hand: Object.fromEntries(KINDS.map((k) => [k, { ours: benchmark.kinds[k][AGENTS as 'rehearsed'], simple: benchmark.kinds[k]['best simple'] }])) as never,
  sprinklers: Object.fromEntries(KINDS.map((k) => [k, { ours: sprinkled.kinds[k][AGENTS as 'rehearsed'], simple: sprinkled.kinds[k]['best simple'] }])) as never,
}
const RULE: Record<Way, string> = { hand: 'Best simple rule', sprinklers: 'A timer, same minutes for all' }
const NAMES: Record<Metric, string> = { kilos: 'Food', harvest: 'Harvest', litres: 'Water used', alive: 'Plants alive' }
const say = (metric: Metric, v: number) => (metric === 'kilos' ? kilos(v) : metric === 'litres' ? `${Math.round(v).toLocaleString('en-US')} L` : `${Math.round(v * 100)}%`)
const average = (way: Way, who: 'ours' | 'simple', metric: Metric) => KINDS.reduce((t, k) => t + RESULTS[way][k][who][metric], 0) / KINDS.length
/** How far the network is ahead of the simple rule over all troubles, in per cent. */
const change = (way: Way, metric: Metric) => Math.round((average(way, 'ours', metric) / average(way, 'simple', metric) - 1) * 100)
const cansLess = (way: Way) => Math.round((average(way, 'simple', 'litres') - average(way, 'ours', 'litres')) / CAN)

function Bar({ metric, value, most }: { metric: Metric; value: number; most: number }) {
  const shown = useCount(value)
  return <span className="bar-row"><i style={{ '--share': value / most } as CSSProperties} /><b>{say(metric, shown)}</b></span>
}

/** One trouble in a sentence, with nothing in it that is not in the chart. */
function verdict(kind: TroubleKind, way: Way, metric: Metric): string {
  const { ours, simple } = RESULTS[way][kind]
  const [less, saved] = [Math.round(simple.litres - ours.litres), Math.round((ours.alive - simple.alive) * 100)]
  const points = Math.round(ours.harvest * 100) - Math.round(simple.harvest * 100)
  const food = Math.round(ours.kilos * 10) - Math.round(simple.kilos * 10)
  const [more, unit] = metric === 'harvest' ? [points, (v: number) => `${v} ${v === 1 ? 'point' : 'points'}`] as const : [food, (v: number) => kilos(v / 10)] as const
  const what = metric === 'harvest' ? 'harvest' : 'food'
  const harvest = more ? `${unit(Math.abs(more))} ${more > 0 ? 'more' : 'less'} ${what}` : metric === 'harvest' ? 'the same harvest' : 'the same amount of food'
  return `The network got ${harvest} with ${less.toLocaleString('en-US')} L less water${saved > 0 ? `, and kept ${saved} more plants in every 100 alive` : saved < 0 ? `, but lost ${-saved} more ${saved === -1 ? 'plant' : 'plants'} in every 100` : ''}.`
}

export function Proof() {
  const [metric, setMetric] = useState<Metric>('kilos')
  const [way, setWay] = useState<Way>('sprinklers')
  const [kind, setKind] = useState<TroubleKind>('drought')
  const chart = useRef<HTMLDivElement>(null)
  // The simple rule runs first. Then the network passes it, or stops short of it when less is better.
  useGSAP(() => {
    if (!MOTION) return
    const tl = gsap.timeline({ defaults: { duration: 0.8, ease: 'power2.out', stagger: 0.05 }, scrollTrigger: { trigger: chart.current, start: 'top 72%', once: true } })
    for (const [who, when] of [[2, 0], [1, 0.75]]) {
      const row = `.bar-row:nth-child(${who})`
      // The number rides on the end of its bar.
      tl.from(`${row} i`, { scaleX: 0 }, when)
        .from(`${row} b`, { x: (_, b: HTMLElement) => -(b.previousElementSibling as HTMLElement).offsetWidth }, when)
        .from(`${row} b`, { autoAlpha: 0, duration: 0.2 }, when)
    }
  }, { scope: chart })
  const results = RESULTS[way]
  const most = metric === 'litres' || metric === 'kilos' ? Math.max(...KINDS.flatMap((k) => [results[k].simple[metric], results[k].ours[metric]])) : 1
  const [grew, used] = [change(way, 'kilos'), change(way, 'litres')]
  return (
    <section className="proof" id="proof">
      <div className="inner">
        <div className="proof-top">
          <h2>Does it work?</h2>
          <p>
            We grew {benchmark.gardens} random gardens through real Sacramento summers it had never seen, and hit each one with every kind of trouble.
            {way === 'hand'
              ? ' Here somebody waters each plant by hand. The simple rule is the better of two habits: the same for every plant, or more for bigger plants.'
              : ' With sprinklers nobody can water just one plant, so the network sets how long each one runs. The rule to beat is a timer that gives them all the same minutes.'}
          </p>
          <p className="headline"><strong>{grew}% more food</strong> with <strong>{-used}% less water</strong></p>
          <p>In an average garden that is {kilos(average(way, 'ours', 'kilos'))} instead of {kilos(average(way, 'simple', 'kilos'))}, and {cansLess(way)} fewer watering cans over the summer. {way === 'hand'
            ? `With sprinklers it saves ${cansLess('sprinklers')}, because they also water the bare soil.`
            : `Sprinklers also water the bare soil, so there is more to save than by hand, where it is ${cansLess('hand')}.`}</p>
        </div>
        <div className="proof-picks">
          <Pick label="What to compare" value={metric} onPick={setMetric} options={[['kilos', NAMES.kilos], ['harvest', NAMES.harvest], ['litres', NAMES.litres], ['alive', NAMES.alive]]} />
          <Pick label="How the garden is watered" value={way} onPick={setWay} options={[['hand', 'Watered by hand'], ['sprinklers', 'With sprinklers']]} />
          <p className="key"><span><i />Plants with the network</span><span><i />{RULE[way]}</span></p>
        </div>
        <div className="proof-body">
          <div className="proof-rows" ref={chart}>
            {KINDS.map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setKind(k) }} onFocus={() => setKind(k)}>
                <span>{TROUBLES[k].name}</span>
                <span className="pair-bars"><Bar metric={metric} value={results[k].ours[metric]} most={most} /><Bar metric={metric} value={results[k].simple[metric]} most={most} /></span>
              </button>
            ))}
            <p>{metric === 'litres' ? 'Litres in one season. Shorter is better.' : metric === 'kilos' ? 'Kilos of food from an average garden. Longer is better.' : metric === 'harvest' ? '100% is every plant full grown and healthy. Longer is better.' : 'Plants still alive at the end. Longer is better.'}</p>
          </div>
          <figure aria-live="polite">
            <img key={kind} src={`/films/${kind}.webp`} alt="" />
            <figcaption><b>{TROUBLES[kind].name}</b>{verdict(kind, way, metric)}</figcaption>
          </figure>
        </div>
        <details>
          <summary>All the numbers in a table</summary>
          <p>Dark: plants with the network. Light: {RULE[way][0].toLowerCase() + RULE[way].slice(1)}.</p>
          <div className="wide" tabIndex={0} role="region" aria-label="All the numbers">
            <table>
              <thead><tr><th scope="col">Trouble</th>{(Object.keys(NAMES) as Metric[]).map((m) => <th key={m} scope="col">{NAMES[m]}</th>)}</tr></thead>
              <tbody>
                {KINDS.map((k) => (
                  <tr key={k}><th scope="row">{TROUBLES[k].name}</th>{(Object.keys(NAMES) as Metric[]).map((m) => <td key={m}>{say(m, results[k].ours[m])}<small>{say(m, results[k].simple[m])}</small></td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <Sources />
        <p className="estimate">
          These are simulated gardens. It has not been tried on a real one yet. Two things we could check. Our tomato drinks {water.inches} inches of water
          a season, and real fields in California <a href="https://ipm.ucanr.edu/PMG/r783900811.html">were measured</a> at {water.measured.low} to {water.measured.high}. And when water runs short,
          five crops we didn’t tune on lose about as much harvest as <a href="https://www.fao.org/4/x0490e/x0490e0e.htm">the UN’s food agency says</a>, typically within {Math.round(thirst.checked * 100)} points. Weather data by <a href="https://open-meteo.com/">Open-Meteo</a>.
        </p>
      </div>
    </section>
  )
}
