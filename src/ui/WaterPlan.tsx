import type { Bed } from '../sim/beds.ts'
import { WET_WEEK } from '../sim/season.ts'
import { SPECIES } from '../sim/species.ts'
import { SPRINKLERS } from '../sim/sprinklers.ts'
import type { Sprinkler, PlantState, WeatherWeek, WeekResult } from '../sim/types.ts'
import { lookOf, thumbUrl } from '../scene/models.ts'
import { litres } from '../story.ts'

/** A soaker or clay pot has no clock, and a few seconds of spray is not worth walking out for. */
function howLong(s: Sprinkler, out: number): string {
  const { perHour } = SPRINKLERS[s.kind]
  if (!perHour) return litres(out)
  const minutes = Math.round((out / perHour) * 60)
  return minutes ? `${minutes} min` : 'off'
}

const reachUp = (s: Sprinkler) => (s.kind === 'hose' ? 0.14 : s.reach)

function each(amounts: number[]): string {
  if (amounts.length === 1) return litres(amounts[0])
  const [low, high] = [Math.min(...amounts), Math.max(...amounts)]
  return high - low < 0.1 * high ? `${litres(high)} each` : `${low.toFixed(0)} to ${litres(high)}`
}

const called = (p: PlantState) => p.called ?? SPECIES[p.species].name

/** The week's watering as a map of the beds: how long to run each sprinkler, and who gets a can. */
export function WaterPlan({ beds, sprinklers, byHand, result, weather, names, selected, onSelect }: {
  beds: Bed[]; sprinklers: Sprinkler[]; byHand: boolean; result: WeekResult; weather: WeatherWeek; names: Record<string, string>; selected: string | null; onSelect: (id: string) => void
}) {
  const total = Object.values(result.runs).reduce((a, b) => a + b, 0) + Object.values(result.cans).reduce((a, b) => a + b, 0)
  const cans = result.plants.filter((p) => (result.cans[p.id] ?? 0) > 0.3).sort((a, b) => result.cans[b.id] - result.cans[a.id])
  const kinds = [...new Set(cans.map(called))].map((name) => cans.filter((p) => called(p) === name))
  const pad = 0.12
  const left = Math.min(...beds.map((b) => b.x - b.width / 2), ...sprinklers.map((s) => s.x - 0.2)) - pad
  const right = Math.max(...beds.map((b) => b.x + b.width / 2), ...sprinklers.map((s) => s.x + 0.2)) + pad
  // Letters stay one size on screen whatever the size of the beds. The times stand above each circle.
  const letter = ((right - left) / 300) * 13
  const top = Math.min(...beds.map((b) => b.z - b.depth / 2), ...sprinklers.map((s) => s.z - reachUp(s))) - letter * 1.5
  const bottom = Math.max(...beds.map((b) => b.z + b.depth / 2)) + pad
  const most = Math.max(1, ...Object.values(result.runs))
  const picture = letter * 2

  return (
    <section className="job">
      <h3>This week’s watering</h3>
      <p>
        {weather.rain >= WET_WEEK ? 'It’s raining enough. Leave everything off.'
          : total < 0.5 ? (sprinklers.length || byHand ? 'The soil is still wet. Nobody needs any.' : 'Nothing is watering this garden yet. Put a sprinkler down, or pour by hand.')
          : `${litres(total)} in all${sprinklers.length ? '. Run each sprinkler this long, spread over two or three mornings' : ''}.`}
      </p>
      {sprinklers.length > 0 && (
        <svg className="map" viewBox={`${left} ${top} ${right - left} ${bottom - top}`} role="group" aria-label="How long to run each sprinkler">
          {beds.map((b) => <rect key={b.z} className="soil" x={b.x - b.width / 2} y={b.z - b.depth / 2} width={b.width} height={b.depth} rx={0.05} />)}
          {sprinklers.map((s) => {
            const out = result.runs[s.id] ?? 0
            return (
              <g key={s.id} role="button" tabIndex={0} aria-pressed={s.id === selected} aria-label={`${SPRINKLERS[s.kind].name}, ${howLong(s, out)}, ${litres(out)}`} onClick={() => onSelect(s.id)} onKeyDown={(e) => { if (e.key === 'Enter') onSelect(s.id) }}>
                {s.kind === 'hose'
                  ? <rect x={s.x - s.reach} y={s.z - 0.14} width={s.reach * 2} height={0.28} rx={0.14} transform={`rotate(${(-(s.turn ?? 0) * 180) / Math.PI} ${s.x} ${s.z})`} style={{ fillOpacity: 0.16 + (out / most) * 0.6 }} />
                  : <circle cx={s.x} cy={s.z} r={s.reach - 0.02} style={{ fillOpacity: 0.16 + (out / most) * 0.6 }} />}
                <text x={s.x} y={s.z - reachUp(s) - letter * 0.35} fontSize={letter}>{howLong(s, out)}</text>
              </g>
            )
          })}
          {result.plants.filter((p) => p.alive).map((p) => <image key={p.id} href={thumbUrl(lookOf(p))} x={p.x - picture / 2} y={p.z - picture / 2} width={picture} height={picture} />)}
        </svg>
      )}
      {cans.length > 0 && (
        <>
          <p>{sprinklers.length ? 'Then take the can to' : 'Take the can to'}</p>
          <ul className="cans">
            {kinds.map((g) => (
              <li key={called(g[0])}>
                <button type="button" onClick={() => onSelect(g[0].id)}><img src={thumbUrl(lookOf(g[0]))} alt="" /><span>{g.length === 1 ? names[g[0].id] : `${called(g[0])}, ${g.length} of them`}</span><b>{each(g.map((p) => result.cans[p.id]))}</b></button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
