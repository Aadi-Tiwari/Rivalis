import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Cast } from './Cast.tsx'
import { ScrollTrigger, SplitText, gsap, useGSAP } from './gsap.ts'
import { grow } from './growing.ts'
import { How } from './How.tsx'
import { Impact } from './Impact.tsx'
import { Logo } from './Logo.tsx'
import { Head } from './Glance.tsx'
import { Proof } from './Proof.tsx'
import { SeasonFilm } from './SeasonFilm.tsx'
import { opening } from './scene/opening.ts'
import { Scene } from './scene/Scene.tsx'
import { lookOf, thumbUrl } from './scene/models.ts'
import { MOTION } from './motion.ts'
import { Training } from './Training.tsx'
import { WeatherPick } from './WeatherPick.tsx'
import { SAMPLE_CONFIG } from './sim/sample.ts'
import { thoughtsAt } from './sim/season.ts'
import { risksIn } from './sim/days.ts'
import { troubledWeather, waterAt } from './sim/trouble.ts'
import type { GardenConfig, PlantSpec, PlantState, TroubleKind, WeatherWeek } from './sim/types.ts'
import { litres, namesOf, saying } from './story.ts'
import { Clip } from './ui/Clip.tsx'
import { useCount, useReorder } from './ui/moving.ts'
import { useSeasons } from './useSeasons.ts'

const HERO: PlantSpec[] = [
  { id: 'eggplant-1', species: 'eggplant', x: -0.75, z: 0.4 },
  { id: 'carrot-1', species: 'carrot', x: -0.3, z: 1.1 },
  { id: 'lettuce-1', species: 'lettuce', x: 0.18, z: 1.0 },
  { id: 'tomato-1', species: 'tomato', x: 0.72, z: -0.6 },
  { id: 'pepper-1', species: 'pepper', x: 1.45, z: -0.35 },
  { id: 'watermelon-1', species: 'watermelon', x: 0.98, z: 0.95 },
]
const WEEK = 10
const share = (v: number) => ({ '--share': v }) as CSSProperties

function Row({ plant, got, most, name, weather, on, onPick }: { plant: PlantState; got: number; most: number; name: string; weather: WeatherWeek; on: boolean; onPick: () => void }) {
  const shown = useCount(got)
  return (
    <li data-key={plant.id} data-alive={plant.alive}>
      <button type="button" aria-pressed={on} onClick={onPick}>
        <img src={thumbUrl(lookOf(plant))} alt="" width={56} height={56} />
        <span><b>{name}</b>{saying(plant, weather)}</span>
        <strong>{litres(shown)}</strong>
        <i className="pour" style={share(most > 0 ? got / most : 0)} />
      </button>
    </li>
  )
}

/** Sections are not pages, so the address stays. It opens from where you clicked, like the pages do, instead of racing past everything between. */
function jump(id: string) {
  const go = () => { document.getElementById(id)?.scrollIntoView({ behavior: 'instant' }); ScrollTrigger.update() }
  if (MOTION && document.startViewTransition) document.startViewTransition(go)
  else go()
}

/** The same garden, from day to night, while you scroll the last bit. */
function Night() {
  const section = useRef<HTMLElement>(null)
  useGSAP(() => {
    if (!MOTION) return
    gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: section.current, start: 'top 60%', end: 'bottom bottom', scrub: true } })
      .fromTo('.day', { opacity: 1 }, { opacity: 0, duration: 0.7 }, 0)
      .fromTo('.good-night > *', { y: 36, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.2, stagger: 0.06 }, 0.55)
  }, { scope: section })
  return (
    <section ref={section} className="night">
      <Clip name="night" />
      {MOTION && <img className="clip day" src="/films/clear.webp" alt="" />}
      <div className="good-night">
        <h2>Good night, garden</h2>
        <p>They go to sleep if you leave them alone long enough. Tomorrow they bid again.</p>
        <a href="#garden" className="main">Open the garden</a>
      </div>
    </section>
  )
}

export default function Landing() {
  const [kind, setKind] = useState<TroubleKind | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [speech, setSpeech] = useState<{ id: string; text: string } | null>(null)
  const [thinker, setThinker] = useState('tomato-1')
  const config = useMemo<GardenConfig>(() => ({
    ...SAMPLE_CONFIG, weeklyWater: 60,
    troubles: kind ? [{ kind, fromWeek: kind === 'hail' ? WEEK : WEEK - 3, weeks: 6, strength: 1 }] : [],
  }), [kind])
  const { outcome } = useSeasons(HERO, config, false)
  const now = outcome?.plants.weeks[WEEK]
  const all = useMemo(() => troubledWeather(config), [config])
  const weather = all[WEEK]
  const names = useMemo(() => namesOf(HERO), [])

  useEffect(() => {
    if (!speech) return
    const done = setTimeout(() => setSpeech(null), 3800)
    return () => clearTimeout(done)
  }, [speech])

  const rows = now?.plants.map((p) => ({ plant: p, got: now.litres[p.id] ?? 0 })).sort((a, b) => b.got - a.got)
  const total = rows?.reduce((t, r) => t + r.got, 0) ?? 0
  const inside = useMemo(() => outcome && thoughtsAt(outcome.plants, config, WEEK), [outcome, config])
  const risks = useMemo(() => outcome && risksIn(outcome.plants, WEEK, { latitude: config.latitude, weather: all }), [outcome, config, all])
  const page = useRef<HTMLElement>(null)
  const ready = Boolean(rows && inside && risks)
  // The opening. The camera comes up from the soil while the plants sprout, and the words come up with them.
  useGSAP((_, contextSafe) => {
    if (!MOTION || !grow.up) return
    opening.low = 1
    const open = contextSafe!(() => {
      const title = SplitText.create('.pitch h1', { type: 'lines', mask: 'lines', linesClass: 'line' })
      gsap.timeline({ defaults: { ease: 'power3.out' } })
        .to(opening, { low: 0, duration: 2.6, ease: 'power2.inOut' }, 0)
        .from(title.lines, { yPercent: 115, duration: 1, stagger: 0.13, ease: 'power4.out', onComplete: () => title.revert() }, 0.1)
        .from('.pitch > p, .pitch > .go', { y: 22, autoAlpha: 0, duration: 0.7, stagger: 0.1 }, 0.55)
        .from('.hero > .weather > *', { y: 26, autoAlpha: 0, duration: 0.7, stagger: 0.1 }, 1.3)
    })
    addEventListener('grown', open, { once: true })
    return () => { removeEventListener('grown', open); opening.low = 0 }
  }, { scope: page })

  // Things arrive late and open up, and then everything below them moves.
  useEffect(() => {
    if (!MOTION) return
    let wait = 0
    const watch = new ResizeObserver(() => { clearTimeout(wait); wait = window.setTimeout(() => ScrollTrigger.refresh(), 160) })
    watch.observe(page.current!)
    return () => { watch.disconnect(); clearTimeout(wait) }
  }, [])

  // What it notices flows in, then its answer flows out.
  useGSAP(() => {
    if (!MOTION || !ready) return
    gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.5 }, scrollTrigger: { trigger: '.glance', start: 'top 66%', once: true } })
      .from('.glance > ol > li', { x: -24, autoAlpha: 0, stagger: 0.07 })
      .fromTo('.flow:not(.out)', { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9, ease: 'power2.inOut', clearProps: 'clipPath' }, '-=0.4')
      .from('.glance figure > img', { scale: 0.7, autoAlpha: 0, duration: 0.7, ease: 'back.out(1.7)' }, '-=0.3')
      .from('.glance figcaption', { y: 14, autoAlpha: 0 }, '<0.2')
      .fromTo('.flow.out', { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', ease: 'power2.inOut', clearProps: 'clipPath' }, '<0.1')
      .from('.glance dl > *', { x: -16, autoAlpha: 0, stagger: 0.09 }, '-=0.15')
  }, { scope: page, dependencies: [ready] })

  // Somebody else's turn to think.
  const turns = useRef(thinker)
  useGSAP(() => {
    if (!MOTION || turns.current === thinker) return
    turns.current = thinker
    gsap.timeline({ defaults: { ease: 'power2.inOut', overwrite: 'auto' } })
      .fromTo('.flow:not(.out)', { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.5, clearProps: 'clipPath' }, 0)
      .fromTo('.glance figure > img', { scale: 0.86 }, { scale: 1, duration: 0.5, ease: 'back.out(2.4)' }, 0.25)
      .fromTo('.flow.out', { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.35, clearProps: 'clipPath' }, 0.4)
  }, { scope: page, dependencies: [thinker] })

  const bidders = useRef<HTMLUListElement>(null)
  useReorder(bidders, rows?.map((r) => r.plant.id).join() ?? '')

  return (
    <main className="landing" ref={page}>
      <section className="hero">
        {now && (
          <Scene
            shot="hero" plants={now.plants} names={names} litres={now.litres} cans={now.cans} flows={[]} weather={weather}
            dry={waterAt(WEEK, config) < config.weeklyWater} hour={10} latitude={config.latitude}
            selected={selected} speech={speech} onSelect={setSelected} onSecret={() => {}}
            onSay={(id, text) => setSpeech({ id, text })}
          />
        )}
        <header>
          <Logo />
          <nav>
            <button type="button" onClick={() => jump('think')}>How it thinks</button>
            <button type="button" onClick={() => jump('proof')}>Results</button>
            <a href="#scan">Scan your garden</a>
          </nav>
        </header>
        <div className="pitch">
          <h1>Your plants tell you what they need</h1>
          <p>Take a photo of your garden and every plant gets its own AI. It works out how much water and sun it’s getting, warns you before it’s in trouble, and tells you what to do.</p>
          <div className="go">
            <a href="#garden" className="main">Open the garden</a>
            <button type="button" className="main plain" onClick={() => jump('how')}>See how it works</button>
          </div>
        </div>
        <WeatherPick kind={kind} onPick={setKind} />
      </section>

      <How />

      <section className="think" id="think">
        <div className="inner">
        <header>
          <h2>Look inside a plant’s head</h2>
          <p>
            This is the real network, running on this page. Each plant senses 46 things about itself, the weather and the water left.
            It listens to its neighbours twice, then says how much water it wants and what a litre is worth to it.
            Before anything is poured, it plays the rest of the summer forward a few ways and keeps the one that ends best.
          </p>
        </header>
        {rows && inside && risks && now && (
          <div className="lab">
            <div>
              <h3>Pick a plant</h3>
              <ul ref={bidders}>
                {rows.map((r) => <Row key={r.plant.id} {...r} most={rows[0].got} name={names[r.plant.id]} weather={weather} on={thinker === r.plant.id} onPick={() => setThinker(r.plant.id)} />)}
              </ul>
              <p className="sum"><span>Poured, out of {litres(waterAt(WEEK, config))} available this week</span><strong>{litres(total)}</strong></p>
            </div>
            <Head
              index={Math.max(0, inside.plants.findIndex((p) => p.id === thinker))} plants={inside.plants} names={names} thoughts={inside.thoughts} total={inside.total}
              got={now.litres[thinker] ?? 0} risks={risks} after={now.plants} weather={weather} weeksLeft={config.weather.length - WEEK}
            />
          </div>
        )}
        <WeatherPick kind={kind} onPick={setKind} />
        <Training />
        </div>
      </section>

      <SeasonFilm />

      <Proof />

      <Impact />

      <Cast />

      <Night />
    </main>
  )
}
