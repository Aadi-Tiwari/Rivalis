import { useEffect, useRef, useState } from 'react'
import { MOTION } from '../motion.ts'
import { TROUBLES, isOn } from '../sim/trouble.ts'
import type { Trouble, TroubleKind } from '../sim/types.ts'

/** A short weather film that slides in on the day a new trouble starts. */
export function Arrival({ troubles, day }: { troubles: Trouble[]; day: number }) {
  const active = troubles.filter((t) => isOn(t, day)).map((t) => t.kind)
  const before = useRef(active)
  const [kind, setKind] = useState<TroubleKind | null>(null)
  const key = active.join()

  useEffect(() => {
    const now = key ? (key.split(',') as TroubleKind[]) : []
    const fresh = now.find((k) => !before.current.includes(k))
    before.current = now
    if (fresh) setKind(fresh)
    else setKind((k) => (k && now.includes(k) ? k : null))
  }, [key])
  useEffect(() => {
    if (!kind) return
    const done = setTimeout(() => setKind(null), 4600)
    return () => clearTimeout(done)
  }, [kind])

  if (!kind) return null
  return (
    <figure key={kind} className="arrival" role="status">
      <video src={`/films/${kind}.mp4`} poster={`/films/${kind}.webp`} autoPlay={MOTION} muted loop playsInline />
      <figcaption data-kind={kind}><strong>{TROUBLES[kind].name}</strong> {TROUBLES[kind].what}</figcaption>
    </figure>
  )
}
