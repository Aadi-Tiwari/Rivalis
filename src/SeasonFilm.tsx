import { useEffect, useRef, useState } from 'react'
import { film } from './films.ts'
import { gsap, useGSAP } from './gsap.ts'
import { MOTION } from './motion.ts'
import { TROUBLES } from './sim/trouble.ts'
import { Clip } from './ui/Clip.tsx'

/** Where in the film, 0 to 1, each line belongs. */
const LINES = [
  { at: 0.0, title: 'It starts with six seedlings', text: 'Tiny plants have tiny roots. They ask for very little.' },
  { at: 0.15, title: 'They grow, and so do the bids', text: 'Bigger leaves lose more water, and taller plants start to shade the short ones.' },
  { at: 0.36, title: 'Then the water runs short', text: 'Now there is not enough for everyone, so every plant has to say what a litre is worth to it.' },
  { at: 0.68, title: 'The water goes where it saves the most', text: 'The network plays the rest of the summer forward a few ways, then pours the one that ends best.' },
  { at: 0.9, title: 'The garden pulls through', text: 'In this film all six make it to the harvest. Now it is your turn.' },
]

const WEEKS = [
  ['clear', 'A good week'], ['drought', 'Drought'], ['flood', 'Flood'], ['heat', 'Heat wave'], ['cold', 'Cold snap'], ['smoke', 'Smoke'],
  ['wind', 'Strong wind'], ['hail', 'Hail'],
] as const
type Week = (typeof WEEKS)[number][0]

/** After the film ends, the picture stays put for this many screens of scrolling, so there is time to try the weather. */
const STAY = 1.2
/** On a phone the picture follows the plants to the right, then comes back to the middle. */
const pan = (at: number) => (at < 0.85 ? (at / 0.85) * 100 : 100 - ((at - 0.85) / 0.15) * 40)

/** One film of the whole season, with scrolling as the play head. It ends on the same garden, ready for you to throw weather at. */
export function SeasonFilm() {
  const section = useRef<HTMLElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [line, setLine] = useState(0)
  const [testing, setTesting] = useState(false)
  const [week, setWeek] = useState<Week | null>(null)
  /** The weather film on top, and the one it is fading in over. */
  const [shows, setShows] = useState<{ name: Week; turn: number; asked: boolean }[]>([])

  const show = (name: Week, asked: boolean) => setShows((s) => [...s.slice(-1), { name, asked, turn: (s.at(-1)?.turn ?? 0) + 1 }])

  useEffect(() => {
    const v = video.current
    const s = section.current
    if (!v || !s) return
    let frame = 0
    let shown = 0
    let ended = false
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const box = s.getBoundingClientRect()
      if (box.bottom < -200 || box.top > innerHeight + 200) return
      const goal = Math.min(1, Math.max(0, -box.top / (box.height - innerHeight * (1 + STAY))))
      shown = MOTION ? shown + (goal - shown) * 0.16 : goal
      setLine(Math.max(0, LINES.findLastIndex((l) => shown >= l.at)))
      screen.current?.style.setProperty('--pan', `${pan(shown)}%`)
      const time = shown * Math.max(0, v.duration - 0.05)
      if (v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - time) > 0.02) v.currentTime = time
      const end = goal === 1 && shown > 0.995
      if (end === ended) return
      ended = end
      setTesting(end)
      // With motion the films fade out first and are cleared after that.
      if (!end && !MOTION) setShows([])
      if (!end) return
      setWeek(null)
      // The good week starts on the frame the season ends on, so the garden just comes alive.
      if (MOTION) show('clear', false)
      for (const [name] of WEEKS) new Image().src = `/films/${name}.webp`
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  // It arrives as a picture on the page, and opens up until it is the whole page.
  useGSAP(() => {
    if (!MOTION) return
    gsap.fromTo(screen.current, { clipPath: 'inset(9% 9% 9% 9% round 28px)' }, {
      clipPath: 'inset(0% 0% 0% 0% round 0px)', ease: 'none', scrollTrigger: { trigger: section.current, start: 'top 85%', end: 'top top', scrub: true },
    })
  }, { scope: section })

  const pick = (name: Week) => {
    if (name !== week && !(name === 'clear' && shows.at(-1)?.name === 'clear')) show(name, true)
    setWeek(name)
  }

  return (
    <section ref={section} className="season">
      <div ref={screen} className="screen" data-testing={testing}>
        <video ref={video} src={film('season')} poster="/films/season.webp" muted playsInline preload="auto" />
        <div className="lines">
          {LINES.map((l, i) => (
            <div key={l.title} data-state={testing || i < line ? 'past' : i === line ? 'on' : 'next'}>
              <h2>{l.title}</h2>
              <p>{l.text}</p>
            </div>
          ))}
        </div>
        <div className="shows" onTransitionEnd={(e) => { if (e.target === e.currentTarget && !testing) setShows([]) }}>
          {shows.map((s) => (
            <div key={s.turn} onAnimationEnd={() => setShows((all) => all.filter((x) => x.turn >= s.turn))}>
              <Clip name={s.name} asked={s.asked} />
            </div>
          ))}
        </div>
        <div className="week-pick" inert={!testing}>
          <h2>Test out your natural disasters</h2>
          <p aria-live="polite">
            {week === null ? 'Same six plants. Pick one and see what it does.' : week === 'clear' ? 'Enough water, mild days. Everyone grows.' : TROUBLES[week].what}
          </p>
          <div role="group" aria-label="Pick the weather">
            {WEEKS.map(([name, label]) => <button key={name} type="button" aria-pressed={week === name} onClick={() => pick(name)}>{label}</button>)}
          </div>
          <p className="credit">The plants are ours, modelled and animated in Blender.</p>
        </div>
      </div>
    </section>
  )
}
