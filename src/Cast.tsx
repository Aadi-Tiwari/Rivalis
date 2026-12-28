import { useRef, useState } from 'react'
import { Droplets, Sprout, Sun, Thermometer, type LucideIcon } from 'lucide-react'
import { ScrollTrigger, gsap, useGSAP } from './gsap.ts'
import { MOTION } from './motion.ts'
import { SPECIES } from './sim/species.ts'
import type { SpeciesId } from './sim/types.ts'
import { usePlayInView } from './ui/moving.ts'

const ALL = Object.values(SPECIES)
const degrees = (c: number) => `${Math.round(c)}°C`

function Moving({ id, dry, folder = 'faces', wait }: { id: SpeciesId; dry: boolean; folder?: 'faces' | 'portraits'; wait?: number }) {
  const well = useRef<HTMLVideoElement>(null)
  const thirsty = useRef<HTMLVideoElement>(null)
  usePlayInView(well, !dry, wait)
  usePlayInView(thirsty, dry, wait)
  return (
    <span className="soil">
      <video ref={well} src={`/${folder}/${id}.mp4`} poster={`/${folder}/${id}.webp`} muted loop playsInline preload="none" />
      <video ref={thirsty} className="thirsty" src={`/${folder}/${id}-dry.mp4`} poster={`/${folder}/${id}-dry.webp`} muted loop playsInline preload="none" />
    </span>
  )
}

/** One need: how much of it, and where that sits on the scale all 38 share. */
function Need({ icon: Icon, name, text, from, to }: { icon: LucideIcon; name: string; text: string; from: number; to: number }) {
  return (
    <li>
      <Icon size={30} strokeWidth={1.7} aria-hidden="true" />
      <span>{name}</span><b>{text}</b>
      <i><i style={{ left: `${from * 100}%`, right: `${(1 - to) * 100}%` }} /></i>
    </li>
  )
}

const DEEPEST = Math.max(...ALL.map((s) => s.rootDepth))
const DAYLIGHT = 15
const cold = (c: number) => (c + 5) / 45

/** Every plant, alive. Turn the hose off and see how they take it. */
export function Cast() {
  const [dry, setDry] = useState(false)
  const [who, setWho] = useState(SPECIES.tomato)
  const faces = useRef<HTMLDivElement>(null)

  // They come up out of the soil as their row comes into view.
  useGSAP(() => {
    if (!MOTION) return
    gsap.set('.portrait .soil', { yPercent: 103 })
    ScrollTrigger.batch('.portrait', {
      start: 'top 88%', once: true, interval: 0.05,
      onEnter: (row) => gsap.to(row.map((p) => p.querySelector('.soil')), { yPercent: 0, duration: 0.75, ease: 'power3.out', stagger: { amount: Math.min(0.45, row.length * 0.035) } }),
    })
  }, { scope: faces })

  // The one you pick takes its place the same way.
  const first = useRef(who)
  useGSAP(() => {
    if (!MOTION || first.current === who) return
    first.current = who
    gsap.fromTo('.chosen .soil', { yPercent: 16, scaleY: 0.9, transformOrigin: '50% 100%' }, { yPercent: 0, scaleY: 1, duration: 0.45, ease: 'back.out(1.8)' })
  }, { scope: faces, dependencies: [who] })

  /** The ones next to the hose notice first. */
  const turnHose = (e: { currentTarget: HTMLElement }) => {
    const middle = (el: Element) => { const b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2] }
    const [x, y] = middle(e.currentTarget)
    const size = e.currentTarget.offsetHeight
    faces.current?.querySelectorAll<HTMLElement>('.portrait').forEach((p) => { const [px, py] = middle(p); p.style.setProperty('--order', (Math.hypot(px - x, py - y) / size).toFixed(2)) })
    setDry(!dry)
  }
  return (
    <section className="cast">
      <h2>{ALL.length} plants, each with its own needs</h2>
      <div className="faces" data-dry={dry} ref={faces}>
        <figure className="portrait chosen">
          <Moving key={who.id} id={who.id} dry={dry} folder="portraits" />
          <figcaption>{who.name}</figcaption>
        </figure>
        {ALL.map((s, i) => (
          <button
            key={s.id} type="button" className="portrait" aria-pressed={who === s} aria-label={s.name}
            onClick={() => setWho(s)} onPointerEnter={() => setWho(s)} onFocus={() => setWho(s)}
          >
            {/* They come up as pictures first, and start to move one after the other. */}
            <Moving id={s.id} dry={dry} wait={700 + (i % 10) * 45 + Math.floor(i / 10) * 110} />
          </button>
        ))}
        <button type="button" className="hose" aria-pressed={dry} onClick={turnHose}>
          <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 2.5c4 5 6.5 8.3 6.5 11.7a6.5 6.5 0 0 1-13 0C5.5 10.8 8 7.5 12 2.5Z" fill="currentColor" /></svg>
          {dry ? 'Turn the hose back on' : 'Turn the hose off'}
        </button>
      </div>
      <ul className="needs" aria-live="polite">
        <Need icon={Sun} name="Sun every day" text={who.sunMax ? `${who.sunMin} to ${who.sunMax} hours` : `${who.sunMin} hours or more`} from={who.sunMin / DAYLIGHT} to={(who.sunMax ?? DAYLIGHT) / DAYLIGHT} />
        <Need icon={Thermometer} name="Happy between" text={`${degrees(who.coldest)} and ${degrees(who.hottest)}`} from={cold(who.coldest)} to={cold(who.hottest)} />
        <Need icon={Sprout} name="Roots reach down" text={`${Math.round(who.rootDepth * 100)} cm`} from={0} to={who.rootDepth / DEEPEST} />
        <Need icon={Droplets} name="Suffers once it has used" text={`${Math.round(who.dryLimit * 100)}% of the soil’s water`} from={0} to={who.dryLimit} />
      </ul>
    </section>
  )
}
