import { useRef, useState } from 'react'
import { ROOM_FOR_STEPS, ScrollTrigger, gsap, useGSAP } from './gsap.ts'
import { MOTION } from './motion.ts'

const STEPS = [
  ['photo', 'Take a photo', 'The app finds your plants and works out where each one stands. No garden? Open ours and play with that.'],
  ['garden', 'Every plant gets its own AI', 'It looks at its soil, its sun, its neighbours and the real weather where you live, and plays the coming months forward.'],
  ['todo', 'You get a short list of what to do', 'Who needs water, who is in danger and on which day, and what fixes it. Every job on the list was tried in the simulation first.'],
] as const

/** Where the green button sits in the first picture. The garden opens from there. */
const BUTTON = '80.5% 88%'
/** The third picture is the second one, this much closer, measured from this corner. */
const CLOSER = 1.74
const CORNER = '100% 18.5%'

/** The whole project in three steps, with pictures of the real app. With room, it holds still and scrolling takes the steps. */
export function How() {
  const section = useRef<HTMLElement>(null)
  const steps = useRef<ScrollTrigger | null>(null)
  const [at, setAt] = useState(0)

  useGSAP(() => {
    if (!MOTION) return
    const media = gsap.matchMedia()
    media.add(ROOM_FOR_STEPS, () => {
      const [photo, garden, todo] = gsap.utils.toArray<HTMLElement>('.how-shots img')
      const tl = gsap.timeline({
        defaults: { ease: 'power2.inOut' },
        onUpdate: () => setAt(tl.time() < 1 ? 0 : tl.time() < 2.05 ? 1 : 2),
        scrollTrigger: { trigger: section.current, start: 'top top', end: 'bottom bottom', scrub: 0.4 },
      })
      // Unpacked now, because doing it while the garden opens makes the circle stutter.
      for (const picture of [photo, garden, todo]) (picture as HTMLImageElement).decode().catch(() => {})
      gsap.set([photo, garden, todo], { transition: 'none', scale: 1, transformOrigin: CORNER })
      tl.set(photo, { opacity: 1 }, 0)
        .fromTo(garden, { opacity: 1, clipPath: `circle(0% at ${BUTTON})` }, { clipPath: `circle(125% at ${BUTTON})`, duration: 0.6 }, 0.7)
        .to(garden, { scale: CLOSER, duration: 0.7 }, 1.7)
        .fromTo(todo, { scale: 1 / CLOSER }, { scale: 1, duration: 0.7 }, 1.7)
        .fromTo(todo, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'none' }, 2.12)
        .to({}, { duration: 0.6 }, 2.4)
      steps.current = tl.scrollTrigger!
      return () => { steps.current = null }
    })
    // On a phone the picture stays up while the steps go by under it.
    media.add('(max-width: 900px)', () => {
      gsap.utils.toArray<HTMLElement>('.how li').forEach((step, i) => {
        ScrollTrigger.create({ trigger: step, start: 'top 52%', end: 'bottom 52%', onToggle: ({ isActive }) => { if (isActive) setAt(i) } })
      })
    })
  }, { scope: section })

  /** While scrolling takes the steps, picking one scrolls to it. */
  const go = (i: number) => {
    const s = steps.current
    if (!s) return setAt(i)
    scrollTo({ top: s.start + (s.end - s.start) * [0.1, 0.5, 0.95][i], behavior: 'smooth' })
  }

  return (
    <section ref={section} className="how" id="how">
      <div className="inner">
        <div>
          <h2>How it works</h2>
          <ol>
            {STEPS.map(([id, title, text], i) => (
              <li key={id}><button type="button" aria-pressed={at === i} onClick={() => go(i)} onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !steps.current) setAt(i) }}><b>{i + 1}</b><span><strong>{title}</strong>{text}</span></button></li>
            ))}
          </ol>
        </div>
        <div className="how-shots">
          {STEPS.map(([id, title], i) => <img key={id} src={`/how/${id}.webp`} alt={`${title}, in the app`} data-on={at === i} width={1440} height={960} />)}
        </div>
      </div>
    </section>
  )
}
