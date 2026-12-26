import { water } from '../edit.ts'
import { SPECIES } from '../sim/species.ts'
import { SPRINKLERS } from '../sim/sprinklers.ts'
import type { PlantSpec } from '../sim/types.ts'
import type { Garden } from '../store.ts'
import { hot } from '../scene/labels.tsx'
import { Flip, Slide } from './kit.tsx'

/** Everything that is yours to decide once you run the water, in one place. */
export function YourTaps({ garden, layout, usual, asked, supply }: {
  garden: Garden; layout: PlantSpec[]
  /** Litres a plant gets from the can until you change it. */
  usual: number
  asked: number
  supply: number
}) {
  const { byHand, sprinklers, cans } = garden.watering
  const kinds = [...new Set(layout.map((p) => p.species))].map((s) => layout.filter((p) => p.species === s))
  const out = sprinklers.reduce((t, s) => t + s.litres, 0) / Math.max(1, sprinklers.length)
  const point = (id: string) => ({ onPointerEnter: () => { hot.id = id }, onPointerLeave: () => { hot.id = '' } })
  return (
    <section className="job your-taps">
      <h3>You run the water</h3>
      <p>The plants have stopped choosing. Set how much comes out every week, then watch your harvest at the top.</p>
      <div className="budget" data-over={asked > supply + 0.5}>
        <p><b>{asked.toFixed(0)} L</b> of the {supply.toFixed(0)} L you have this week</p>
        <i><i style={{ width: `${Math.min(100, (asked / Math.max(1, supply)) * 100)}%` }} /></i>
      </div>
      {sprinklers.length > 0 && (
        <Slide
          label={sprinklers.length > 1 ? `All ${sprinklers.length} sprinklers` : SPRINKLERS[sprinklers[0].kind].name} text={`${out.toFixed(0)} L${sprinklers.length > 1 ? ' each' : ' a week'}`} min={0} max={200} value={out}
          onChange={(litres) => water(garden, { sprinklers: sprinklers.map((s) => ({ ...s, litres })) })}
        />
      )}
      <Flip label="Also carry a can to each plant" on={byHand} onFlip={(on) => water(garden, { byHand: on })} />
      {byHand && kinds.map((group) => {
        const each = group.reduce((t, p) => t + (cans[p.id] ?? usual), 0) / group.length
        const name = SPECIES[group[0].species].name
        return (
          <div key={group[0].species} {...point(group[0].id)}>
            <Slide
              label={group.length > 1 ? `${name}, ${group.length} of them` : name} text={`${each.toFixed(1)} L${group.length > 1 ? ' each' : ' a week'}`} min={0} max={40} step={0.5} value={each}
              onChange={(l) => water(garden, { cans: { ...cans, ...Object.fromEntries(group.map((p) => [p.id, l])) } })}
            />
          </div>
        )
      })}
      <p>Click a plant or a sprinkler in the garden to change just that one, or use Pour to water a spot once.</p>
    </section>
  )
}
