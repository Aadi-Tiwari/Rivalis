import { RotateCcw, X } from 'lucide-react'
import type { Replay } from '../replay.ts'
import type { Death } from '../sim/days.ts'
import { CAN, foodIn, kilos } from '../sim/everyday.ts'
import { SEASON } from '../sim/season.ts'
import { pouredIn } from '../sim/tryout.ts'
import type { Season } from '../sim/types.ts'
import { dayName } from '../story.ts'
import { Pick } from './kit.tsx'

interface Props { replay: Replay; saved: Death[]; time: number; start: Date; onSide: (side: Replay['side']) => void; onAgain: () => void; onClose: () => void }

function line({ replay, saved, time, start }: Props): string {
  const day = dayName(start, replay.from)
  if (replay.stage === 'seek') return replay.back ? `Going back to ${day}, before anyone died` : `Going to ${day}, before the first one dies`
  if (replay.side === 'without') {
    const dead = replay.was.deaths.filter((d) => d.time <= time).length
    return dead ? `${dead} dead by now without the change` : 'Nobody has died yet'
  }
  const spared = saved.filter((d) => d.time <= time).length
  if (!spared) return 'The same days again, now with the change'
  return spared === saved.length ? `${spared === 1 ? 'The plant that died is' : `All ${spared} that died are`} still alive` : `${spared} had died by now. This time ${spared === 1 ? 'it lives' : 'they live'}`
}

/** Says that this is a replay, and of what. */
export function ReplayBar(props: Props) {
  const { replay, onSide, onAgain, onClose } = props
  return (
    <div className="replay">
      <span><b>Replay</b>{line(props)}</span>
      {replay.stage !== 'seek' && <>
        <Pick label="Which season to show" value={replay.side} onPick={onSide} options={[['without', 'Without'], ['with', 'With the change']]} />
        <button type="button" className="icon" aria-label="Watch again" title="Watch again" onClick={onAgain}><RotateCcw size={16} /></button>
        <button type="button" className="icon" aria-label="Close the replay" title="Close the replay" onClick={onClose}><X size={17} /></button>
      </>}
    </div>
  )
}

const lost = (s: Season) => s.weeks[Math.min(SEASON, s.weeks.length) - 1].plants.filter((p) => !p.alive).length

/** What the change did to the whole summer, in plants, food and watering cans. */
export function Difference({ was, now }: { was: Season; now: Season }) {
  const weekly = (s: Season) => Math.round(pouredIn(s, SEASON) / CAN)
  /** The last one says whether the change made it better. */
  const rows: [string, string, string, boolean][] = [
    ['Plants that die', String(lost(was)), String(lost(now)), lost(now) < lost(was)],
    ['Food', kilos(foodIn(was)), kilos(foodIn(now)), foodIn(now) > foodIn(was)],
    ['Watering cans a week', String(weekly(was)), String(weekly(now)), weekly(now) < weekly(was)],
  ]
  return (
    <section className="job difference">
      <h3>What the change did</h3>
      <table>
        <thead><tr><td /><th scope="col">Without</th><th scope="col">With</th></tr></thead>
        <tbody>{rows.map(([what, a, b, better]) => <tr key={what}><th scope="row">{what}</th><td>{a}</td><td data-better={better}>{b}</td></tr>)}</tbody>
      </table>
      <p className="fine">Nobody came back to life. It is the same summer and the same weather, played again with the change there from planting day.</p>
    </section>
  )
}
