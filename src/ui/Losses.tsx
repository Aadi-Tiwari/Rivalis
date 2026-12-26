import { useState } from 'react'
import type { Death } from '../sim/days.ts'
import { SEASON } from '../sim/season.ts'
import type { PlantSpec } from '../sim/types.ts'
import { lookOf, thumbUrl } from '../scene/models.ts'
import { DIED_OF, dayName, momentOf } from '../story.ts'

const FIRST = 3

/** Who doesn't make it, to the hour. Clicking one goes to that moment. */
export function Losses({ deaths, plants, names, start, time, onGo }: {
  deaths: Death[]; plants: Pick<PlantSpec, 'id' | 'species' | 'type'>[]; names: Record<string, string>; start: Date; time: number; onGo: (d: Death) => void
}) {
  const [all, setAll] = useState(false)
  const early = deaths.filter((d) => d.week < SEASON)
  const late = deaths.filter((d) => d.week >= SEASON)
  const list = time < SEASON * 7 ? early : deaths
  const picture = (id: string) => thumbUrl(lookOf(plants.find((p) => p.id === id)!))
  return (
    <section className="job">
      <h3>{early.length ? `${early.length === 1 ? '1 plant dies' : `${early.length} plants die`} before the harvest` : 'Everyone makes it to the harvest'}</h3>
      {list.length > 0 && (
        <ul className="losses">
          {list.slice(0, all ? undefined : FIRST).map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => onGo(d)} data-past={time >= d.time}>
                <img src={picture(d.id)} alt="" />
                <span><b>{names[d.id]}</b><time>{momentOf(d, start)}</time><small>{DIED_OF[d.cause]}</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > FIRST && <button type="button" className="quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
      {time < SEASON * 7 && late.length > 0 && <p>{late.every((d) => d.cause === 'cold')
        ? `${late.length === 1 ? '1 summer plant finishes' : `${late.length} summer plants finish`} after the harvest, when the cold comes from ${dayName(start, late[0].time)}. That is how their year normally ends.`
        : `${late.length} more after the harvest, from ${dayName(start, late[0].time)}.`}</p>}
      {list.length > 0 && <p className="fine">These are estimates. The simulation works out water by the day and health by the week, and the hour comes from when that kind of harm happens.</p>}
    </section>
  )
}
