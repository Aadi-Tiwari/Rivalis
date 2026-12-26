import { CloudFog, CloudHail, Droplet, Snowflake, Sun, ThermometerSun, Waves, Wind, type LucideIcon } from 'lucide-react'
import { TROUBLES } from './sim/trouble.ts'
import type { TroubleKind } from './sim/types.ts'

const ICONS: Record<TroubleKind, LucideIcon> = { drought: Droplet, flood: Waves, heat: ThermometerSun, cold: Snowflake, smoke: CloudFog, wind: Wind, hail: CloudHail }
const KINDS = Object.keys(TROUBLES) as TroubleKind[]

/** The weather, straight on the picture: an icon, a word, and what it does. */
export function WeatherPick({ kind, onPick }: { kind: TroubleKind | null; onPick: (kind: TroubleKind | null) => void }) {
  return (
    <div className="weather" role="group" aria-label="Try the weather">
      <p><b>Try the weather</b><span key={kind}>{kind ? TROUBLES[kind].what : 'A normal summer week, no trouble added.'}</span></p>
      <div>
        <button type="button" aria-pressed={kind === null} onClick={() => onPick(null)}><Sun size={26} strokeWidth={1.9} />Clear</button>
        {KINDS.map((k) => {
          const Icon = ICONS[k]
          return <button key={k} type="button" aria-pressed={kind === k} onClick={() => onPick(k)}><Icon size={26} strokeWidth={1.9} />{TROUBLES[k].name}</button>
        })}
      </div>
    </div>
  )
}
