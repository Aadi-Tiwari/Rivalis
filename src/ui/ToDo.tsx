import { ArrowDownToLine, CalendarDays, CloudHail, Droplets, Loader, Move, ShowerHead, Sun, Umbrella, Waves, Wheat, Wind, type LucideIcon } from 'lucide-react'
import type { IdeaKind, Tried } from '../sim/advice.ts'
import type { Rivalry } from '../sim/rivals.ts'
import type { PlantSpec } from '../sim/types.ts'
import { lookOf, thumbUrl } from '../scene/models.ts'
import { ideaText, rivalText } from '../story.ts'
import { hot } from '../scene/labels.tsx'

const ICONS: Partial<Record<IdeaKind, LucideIcon>> = {
  sprinkler: ShowerHead, can: Droplets, move: Move, supply: Waves, later: CalendarDays, drain: ArrowDownToLine, mulch: Wheat, shade: Umbrella, cover: CloudHail, windbreak: Wind, barrel: Waves,
}
const SHOWN = 4
export function IdeaIcon({ kind }: { kind: IdeaKind }) {
  const Icon = ICONS[kind] ?? Sun
  return <Icon size={19} aria-hidden="true" />
}

/** The jobs worth doing next. Each one has already been played through the rest of the summer. */
export function NextSteps({ ideas, busy, harvest, names, start, onDo }: {
  ideas: Tried[]; busy: boolean; harvest: number; names: Record<string, string>; start: Date; onDo: (idea: Tried, title: string) => void
}) {
  return (
    <section className="job">
      <h3>{ideas.length || busy ? 'What to do next' : 'Nothing needs doing'}</h3>
      <p>{ideas.length ? 'Each idea was played through the rest of the summer first. These ones helped.' : busy ? 'Trying ideas in the simulation…' : 'We tried what we could think of, and nothing beat leaving it alone.'}</p>
      <ol className="ideas-list">
        {ideas.slice(0, SHOWN).map((idea) => {
          const { title, why } = ideaText(idea, names, start)
          return (
            <li key={idea.id}>
              <IdeaIcon kind={idea.kind} />
              <div>
                <b>{title}</b>
                <p>{why}</p>
                <p className="gain">Harvest {Math.round(harvest)}% to <strong>{Math.min(100, Math.round(harvest + idea.gain))}%</strong></p>
              </div>
              <button type="button" className="button" onClick={() => onDo(idea, title)}>Do it</button>
            </li>
          )
        })}
      </ol>
      {busy && ideas.length > 0 && <p className="busy"><Loader size={14} />Still trying more</p>}
    </section>
  )
}

/** Who is after the same light or soil, and who loses out. Pointing at one shows it in the garden. */
export function Rivals({ rivals, plants, names, shown, onShow, onSelect }: {
  rivals: Rivalry[]; plants: PlantSpec[]; names: Record<string, string>; shown: Rivalry | null; onShow: (r: Rivalry | null) => void; onSelect: (id: string) => void
}) {
  if (!rivals.length) return null
  const same = (r: Rivalry) => shown?.taker === r.taker && shown.loser === r.loser && shown.over === r.over
  const picture = (id: string) => thumbUrl(lookOf(plants.find((p) => p.id === id)!))
  const point = (r: Rivalry | null) => { onShow(r); hot.id = r?.loser ?? '' }
  return (
    <section className="job">
      <h3>Who’s in whose way</h3>
      <ul className="rivals">
        {rivals.slice(0, 5).map((r) => (
          <li key={`${r.taker}${r.loser}${r.over}`}>
            <button
              type="button" data-over={r.over} data-hurts={r.hurts} aria-pressed={same(r)} onClick={() => onSelect(r.loser)}
              onPointerEnter={() => point(r)} onPointerLeave={() => point(null)} onFocus={() => point(r)} onBlur={() => point(null)}
            >
              <span className="pair"><img src={picture(r.taker)} alt="" /><img src={picture(r.loser)} alt="" /></span>
              <span>{rivalText(r, names)}<small>{r.hurts ? (r.over === 'sun' ? 'It’s short of light' : 'It’s short of water') : 'It copes for now'}</small></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
