import { useEffect, useRef, useState, type CSSProperties } from 'react'
import benchmark from './data/benchmark.json'
import { MOTION } from './motion.ts'
import { AGENTS } from './sim/agents.ts'
import { TROUBLES } from './sim/trouble.ts'
import type { TroubleKind } from './sim/types.ts'
import { Pick } from './ui/kit.tsx'
import { useCount, useSeen } from './ui/moving.ts'

const KINDS = Object.keys(TROUBLES) as TroubleKind[]
const OURS = `${AGENTS} + swaps` as 'rehearsed + swaps'
const used = (arm: 'best simple' | 'rehearsed + swaps', kind: TroubleKind | 'all') =>
  (kind === 'all' ? KINDS.reduce((t, k) => t + benchmark.kinds[k][arm].litres, 0) / KINDS.length : benchmark.kinds[kind][arm].litres)
/** One drop is one big watering can. */
const DROP = 10

/** Why sharing water well matters: a summer of watering, one drop for every ten litres. */
export function Impact() {
  const field = useRef<HTMLDivElement>(null)
  const seen = useSeen(field, '-30%')
  const [wide, setWide] = useState(1200)
  const [kind, setKind] = useState<TroubleKind | 'all'>('all')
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

  const [simple, ours] = [used('best simple', kind), used(OURS, kind)]
  const drops = Math.round(simple / DROP)
  const spare = drops - Math.round(ours / DROP)
  const kept = drops - spare
  const narrow = wide < 700
  const size = narrow ? wide / 16 : Math.min(46, wide / 29)
  const cols = narrow ? 16 : 19
  const aside = narrow ? { x: 0, y: (Math.ceil(kept / cols) + 1.6) * size * 1.2 } : { x: (cols + 2.4) * size, y: size * 1.2 }
  const spareCols = narrow ? 16 : 6
  const [poured, saved] = [useCount(smart ? ours : simple, 1400), useCount(smart ? simple - ours : 0, 1400)]
  const high = narrow ? aside.y + Math.ceil(spare / spareCols) * size * 1.2 : Math.ceil(drops / cols) * size * 1.2

  return (
    <section className="impact" id="impact">
      <div className="inner">
        <header>
          <h2>Up to half the water outdoors is wasted</h2>
          <p>
            Outdoor watering is more than 30% of what an American home uses, and as much as half of it is lost to wind, evaporation and runoff,
            says the <a href="https://www.epa.gov/watersense/statistics-and-facts">US EPA</a>. Here is one simulated garden over one summer. Every drop is {DROP} litres, about one big watering can.
          </p>
        </header>
        <div className="impact-picks">
          <Pick label="Who waters" value={smart ? 'network' : 'habit'} onPick={(v) => setSmart(v === 'network')} options={[['habit', 'Best simple habit'], ['network', 'Plants with the network']]} />
          <label>Summer <select value={kind} onChange={(e) => setKind(e.target.value as TroubleKind | 'all')}><option value="all">All kinds, on average</option>{KINDS.map((k) => <option key={k} value={k}>{TROUBLES[k].name}</option>)}</select></label>
        </div>
        <div className="drops" ref={field} data-seen={seen} data-smart={smart} style={{ height: high, '--drop': `${size}px` } as CSSProperties} role="img" aria-label={`${Math.round(simple)} litres with a simple habit, ${Math.round(ours)} with the network`}>
          {Array.from({ length: drops }, (_, i) => {
            const spared = i >= kept
            const k = i - kept
            const [col, row] = [i % cols, Math.floor(i / cols)]
            const at = spared && smart
              ? { x: aside.x + (k % spareCols) * size, y: aside.y + Math.floor(k / spareCols) * size * 1.2 }
              : { x: col * size, y: row * size * 1.2 }
            return (
              <i key={i} data-spared={spared} style={{ transform: `translate(${at.x}px, ${at.y}px)`, transitionDelay: `${spared ? k * 26 : 0}ms`, '--fall': `${(row * 60 + col * 14)}ms` } as CSSProperties}>
                <svg viewBox="0 0 24 30"><path d="M12 1C17 8.5 22 13.6 22 19.2A10 10 0 0 1 2 19.2C2 13.6 7 8.5 12 1Z" /><path className="glint" d="M6.4 19.5a5.8 5.8 0 0 0 4.4 5.4" /></svg>
              </i>
            )
          })}
          <p className="left-over" style={narrow ? { top: aside.y - size * 1.5 } : { left: aside.x }}>Never left the tap</p>
        </div>
        <dl>
          <div><dt>Poured on the garden</dt><dd>{Math.round(poured).toLocaleString('en-US')} L</dd></div>
          <div><dt>Saved</dt><dd>{Math.round(saved).toLocaleString('en-US')} L</dd></div>
          <p>{benchmark.gardens} simulated gardens, watered plant by plant. It has not been tried on a real garden yet.</p>
        </dl>
      </div>
    </section>
  )
}
