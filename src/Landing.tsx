import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Cast } from './Cast.tsx'
import { How } from './How.tsx'
import { Impact } from './Impact.tsx'
import { Logo } from './Logo.tsx'
import { Head } from './Glance.tsx'
import { Proof } from './Proof.tsx'
import { SeasonFilm } from './SeasonFilm.tsx'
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

/** Sections are not pages, so they scroll instead of changing the address. */
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: MOTION ? 'smooth' : 'auto' })

function Night() {
  return (
    <section className="night">
      <Clip name="night" />
      <div>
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
  const bidders = useRef<HTMLUListElement>(null)
  useReorder(bidders, rows?.map((r) => r.plant.id).join() ?? '')

  return (
    <main className="landing">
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
