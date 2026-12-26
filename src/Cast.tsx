import { useRef, useState, type CSSProperties } from 'react'
import { Droplets, Sprout, Sun, Thermometer, type LucideIcon } from 'lucide-react'
import { SPECIES } from './sim/species.ts'
import type { SpeciesId } from './sim/types.ts'
import { usePlayInView } from './ui/moving.ts'

const ALL = Object.values(SPECIES)
const degrees = (c: number) => `${Math.round(c)}°C`

function Moving({ id, dry, folder = 'faces' }: { id: SpeciesId; dry: boolean; folder?: 'faces' | 'portraits' }) {
  const well = useRef<HTMLVideoElement>(null)
  const thirsty = useRef<HTMLVideoElement>(null)
  usePlayInView(well, !dry)
  usePlayInView(thirsty, dry)
  return (
    <>
      <video ref={well} src={`/${folder}/${id}.mp4`} poster={`/${folder}/${id}.webp`} muted loop playsInline preload="none" />
      <video ref={thirsty} className="thirsty" src={`/${folder}/${id}-dry.mp4`} poster={`/${folder}/${id}-dry.webp`} muted loop playsInline preload="none" />
    </>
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
  return (
    <section className="cast">
      <h2>{ALL.length} plants, each with its own needs</h2>
      <div className="faces" data-dry={dry}>
        <figure className="portrait chosen">
          <Moving key={who.id} id={who.id} dry={dry} folder="portraits" />
          <figcaption>{who.name}</figcaption>
        </figure>
        {ALL.map((s, i) => (
          <button
            key={s.id} type="button" className="portrait" aria-pressed={who === s} aria-label={s.name} style={{ '--order': i % 10 + Math.floor(i / 10) } as CSSProperties}
            onClick={() => setWho(s)} onPointerEnter={() => setWho(s)} onFocus={() => setWho(s)}
          >
            <Moving id={s.id} dry={dry} />
          </button>
        ))}
        <button type="button" className="hose" aria-pressed={dry} onClick={() => setDry(!dry)}>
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
