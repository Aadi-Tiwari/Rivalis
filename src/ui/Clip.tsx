import { useEffect, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { film } from '../films.ts'
import { MOTION } from '../motion.ts'

/** A film that fills its section and plays while you can see it. With reduced motion on, it waits until you ask. */
export function Clip({ name, asked = false }: { name: string; asked?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  const [on, setOn] = useState(MOTION || asked)
  useEffect(() => {
    const v = video.current
    if (!v || !on) return
    const watch = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause() })
    watch.observe(v)
    return () => { watch.disconnect(); v.pause() }
  }, [on, name])
  return (
    <>
      <video ref={video} key={name} className="clip" src={film(name)} poster={`/films/${name}.webp`} muted loop playsInline preload={on ? 'auto' : 'none'} />
      {!on && <button type="button" className="clip-play" onClick={() => setOn(true)}><Play size={22} fill="currentColor" />Play</button>}
    </>
  )
}
