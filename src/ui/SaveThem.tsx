import { Loader } from 'lucide-react'
import { CAN, kilos } from '../sim/everyday.ts'
import type { Rescue } from '../sim/rescue.ts'
import { ideaText } from '../story.ts'
import { IdeaIcon } from './ToDo.tsx'

const plants = (n: number) => (n === 1 ? '1 plant' : `${n} plants`)
const whole = (n: number, all: number) => (n === all ? (n === 1 ? 'it' : `all ${n}`) : `${n} of ${all}`)
export const savedBy = ({ before, after }: Rescue) => before.dies - after.dies

/** One line under the score that says who is in danger, with the button that does something about it. */
export function Alarm({ dies, rescue, onSave }: { dies: number; rescue: Rescue | null | undefined; onSave: () => void }) {
  const saves = rescue ? savedBy(rescue) : 0
  return (
    <>
      <span>{plants(dies)} will die before the harvest.{rescue === undefined ? ' Looking for a way to save them…' : rescue ? '' : ' Nothing we tried saves them.'}</span>
      {rescue && <button type="button" onClick={onSave}>{saves > 0 ? `Save ${whole(saves, rescue.before.dies)}` : 'Help the rest'}</button>}
    </>
  )
}

/** Everything it takes to keep them alive, already played through the season. */
export function SaveThem({ rescue, names, start, onSave }: { rescue: Rescue | null | undefined; names: Record<string, string>; start: Date; onSave: () => void }) {
  if (rescue === undefined) return <section className="job"><h3>How to save them</h3><p className="busy"><Loader size={14} />Trying fixes in the simulation</p></section>
  if (!rescue) return (
    <section className="job">
      <h3>How to save them</h3>
      <p>We tried every fix that fits this weather. None of it was enough. Try milder weather, or other plants.</p>
    </section>
  )
  const { steps, before, after } = rescue
  const saves = savedBy(rescue)
  const [was, now] = [before, after].map((s) => Math.round(s.litres / CAN))
  return (
    <section className="job">
      <h3>How to save them</h3>
      <ol className="ideas-list">
        {steps.map((idea) => {
          const { title, why } = ideaText(idea, names, start)
          return <li key={idea.id}><IdeaIcon kind={idea.kind} /><div><b>{title}</b><p>{why}</p></div></li>
        })}
      </ol>
      <p className="gain">
        {before.dies} die to <strong>{after.dies}</strong>, harvest {Math.round(before.harvest)}% to <strong>{Math.round(after.harvest)}%</strong>, water {Math.round(before.litres)} L to {Math.round(after.litres)} L a week.
        {after.food > 0.05 && ` That’s ${kilos(before.food)} of food to ${kilos(after.food)}, with ${was === now ? `the same ${now} watering cans a week` : `${was} watering cans a week to ${now}`}.`}
      </p>
      <button type="button" className="button strong" onClick={onSave}>{saves > 0 ? `Save ${saves === before.dies ? plants(saves) : whole(saves, before.dies)}` : 'Do it'}</button>
      {after.dies > 0 && <p>We found nothing that saves the other {after.dies === 1 ? 'one' : after.dies}.</p>}
      <p className="fine">Every fix was played through the season first, together with the others.</p>
    </section>
  )
}
