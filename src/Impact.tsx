import { useEffect, useRef, useState, type CSSProperties } from 'react'
import benchmark from './data/benchmark.json'
import { gsap, useGSAP } from './gsap.ts'
import { MOTION } from './motion.ts'
import { CAN, LITRES_PER_GALLON, POOL, kilos, round } from './sim/everyday.ts'
import { AGENTS } from './sim/agents.ts'
import { TROUBLES } from './sim/trouble.ts'
import type { TroubleKind } from './sim/types.ts'
import { Pick } from './ui/kit.tsx'
import { useCount, useSeen } from './ui/moving.ts'

const KINDS = Object.keys(TROUBLES) as TroubleKind[]
const OURS = AGENTS as 'rehearsed'
const average = (arm: 'best simple' | 'rehearsed', what: 'litres' | 'kilos', kind: TroubleKind | 'all') =>
  (kind === 'all' ? KINDS.reduce((t, k) => t + benchmark.kinds[k][arm][what], 0) / KINDS.length : benchmark.kinds[kind][arm][what])
/** The same average garden, this many times. */
const SIZES = { garden: 1, street: 20, town: 10_000 }
type Size = keyof typeof SIZES
/** From the EPA: nearly 8 billion gallons outdoors a day, and as much as half of it lost. */
const POOLS_A_DAY = (8e9 * LITRES_PER_GALLON) / POOL
const hundreds = (v: number) => (Math.round(v / 100) * 100).toLocaleString('en-US')

/** Why sharing water well matters: a summer of watering, one drop for every watering can. */
export function Impact() {
  const field = useRef<HTMLDivElement>(null)
  const seen = useSeen(field, '-30%')
  const [wide, setWide] = useState(1200)
  const [kind, setKind] = useState<TroubleKind | 'all'>('all')
  const [size, setSize] = useState<Size>('garden')
  const [smart, setSmart] = useState(!MOTION)
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWide(e.contentRect.width))
    watch.observe(field.current!)
    return () => watch.disconnect()
  }, [])
  // It shows the old habit first. A moment later the spare water leaves.
  useEffect(() => {
    if (!seen || !MOTION) return
    const turn = setTimeout(() => setSmart(true), 1300)
    return () => clearTimeout(turn)
  }, [seen])

  // The spare drops jump out of the row, one after the other. The row itself moves in the styles, and this adds the arc.
  useGSAP(() => {
    if (!MOTION || !seen || !smart) return
    const box = field.current!
    box.dataset.flying = ''
    gsap.fromTo('[data-spared="true"] svg', { y: 0, rotation: 0 }, {
      y: () => -gsap.utils.random(24, 52), rotation: () => gsap.utils.random(-16, 16), duration: 0.5, ease: 'sine.out', yoyo: true, repeat: 1, stagger: 0.026,
      onComplete: () => { delete box.dataset.flying; gsap.set('[data-spared="true"] svg', { clearProps: 'transform' }) },
    })
    return () => { delete box.dataset.flying }
  }, { scope: field, dependencies: [smart, seen], revertOnUpdate: true })

  const [simple, ours] = [average('best simple', 'litres', kind), average(OURS, 'litres', kind)]
  const drops = Math.round(simple / CAN)
  const spare = drops - Math.round(ours / CAN)
  const kept = drops - spare
  const narrow = wide < 700
  const drop = narrow ? wide / 16 : Math.min(46, wide / 29)
  const cols = narrow ? 16 : 19
  const aside = narrow ? { x: 0, y: (Math.ceil(kept / cols) + 1.6) * drop * 1.2 } : { x: (cols + 2.4) * drop, y: drop * 1.2 }
  const spareCols = narrow ? 16 : 6
  const times = SIZES[size]
  const poured = useCount(smart ? ours : simple, 1400) * times
  const saved = Math.round(useCount(smart ? spare : 0, 1400)) * times
  const food = useCount(average(smart ? OURS : 'best simple', 'kilos', kind), 1400) * times
  const high = Math.max(aside.y + Math.ceil(spare / spareCols) * drop * 1.2, narrow ? 0 : Math.ceil(drops / cols) * drop * 1.2)

  return (
    <section className="impact" id="impact">
      <div className="inner">
        <header>
          <h2>Up to half the water outdoors is wasted</h2>
          <p>
            Outdoor watering is more than 30% of what an American home uses, and as much as half of it is lost to wind, evaporation and runoff,
            says the <a href="https://www.epa.gov/watersense/statistics-and-facts">US EPA</a>. Below is one summer in {size === 'garden' ? 'a garden watered by hand' : size === 'street' ? `a street of ${times} gardens watered by hand` : `a town of ${times.toLocaleString('en-US')} gardens watered by hand`}. Every drop is {times === 1 ? `one big watering can, ${CAN} litres` : `${times.toLocaleString('en-US')} watering cans, one from each garden`}.
          </p>
        </header>
        <div className="impact-picks">
          <Pick label="Who waters" value={smart ? 'network' : 'habit'} onPick={(v) => setSmart(v === 'network')} options={[['habit', 'Best simple habit'], ['network', 'Plants with the network']]} />
          <Pick label="How many gardens" value={size} onPick={setSize} options={[['garden', 'One garden'], ['street', 'A street'], ['town', 'A town']]} />
          <label>Summer <select value={kind} onChange={(e) => setKind(e.target.value as TroubleKind | 'all')}><option value="all">All kinds, on average</option>{KINDS.map((k) => <option key={k} value={k}>{TROUBLES[k].name}</option>)}</select></label>
        </div>
        <div className="drops" ref={field} data-seen={seen} data-smart={smart} style={{ height: high, '--drop': `${drop}px` } as CSSProperties} role="img" aria-label={`${round(simple * times)} litres with a simple habit, ${round(ours * times)} with the network`}>
          {Array.from({ length: drops }, (_, i) => {
            const spared = i >= kept
            const k = i - kept
            const [col, row] = [i % cols, Math.floor(i / cols)]
            const at = spared && smart
              ? { x: aside.x + (k % spareCols) * drop, y: aside.y + Math.floor(k / spareCols) * drop * 1.2 }
              : { x: col * drop, y: row * drop * 1.2 }
            return (
              <i key={i} data-spared={spared} style={{ transform: `translate(${at.x}px, ${at.y}px)`, transitionDelay: `${spared ? k * 26 : 0}ms`, '--fall': `${(row * 60 + col * 14)}ms` } as CSSProperties}>
                <svg viewBox="0 0 24 30"><path d="M12 1C17 8.5 22 13.6 22 19.2A10 10 0 0 1 2 19.2C2 13.6 7 8.5 12 1Z" /><path className="glint" d="M6.4 19.5a5.8 5.8 0 0 0 4.4 5.4" /></svg>
              </i>
            )
          })}
          <p className="left-over" style={narrow ? { top: aside.y - drop * 1.5 } : { left: aside.x }}>Never left the tap</p>
        </div>
        <dl>
          <div><dt>Poured in one summer</dt><dd>{round(poured)} L</dd></div>
          <div><dt>Watering cans saved</dt><dd>{round(saved)}</dd></div>
          <div><dt>Food picked</dt><dd>{kilos(food)}</dd></div>
          <p>
            The average of {benchmark.gardens} simulated gardens, watered by hand, plant by plant{times > 1 && `, times ${times.toLocaleString('en-US')}`}. With sprinklers it saves more, as shown above. It has not been tried on a real garden yet.
          </p>
        </dl>
        <p className="country">
          Americans use nearly <a href="https://www.epa.gov/watersense/outdoors">8 billion gallons of water outdoors</a> every day. That fills about {hundreds(POOLS_A_DAY)} Olympic pools,
          and up to {hundreds(POOLS_A_DAY / 2)} of them never help a plant.
        </p>
      </div>
    </section>
  )
}
