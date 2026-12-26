import { Logo } from '../Logo.tsx'
import { DropdownMenu, Popover, ToggleGroup } from 'radix-ui'
import { CircleQuestionMark, Crown, Ellipsis, House, Info, Redo2, RotateCcw, ScanLine, Undo2 } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Climate } from '../climate.ts'
import { harvestOf, pickedIn } from '../sim/advice.ts'
import { foodIn, kilos } from '../sim/everyday.ts'
import { SEASON } from '../sim/season.ts'
import { pouredIn } from '../sim/tryout.ts'
import type { Season } from '../sim/types.ts'
import type { Outcome } from '../sim/worker.ts'
import { redo, undo, useUndo, type Garden } from '../store.ts'
import { IconButton } from './kit.tsx'
import { CAN_SIGN_IN } from '../account.ts'
import { LiveSetup } from './LiveSetup.tsx'
import { SignIn } from './SignIn.tsx'
import { useCount } from './moving.ts'

export type Mode = 'plants' | 'you' | 'same'
const MODES: { id: Mode; name: string; more: string; what: string }[] = [
  { id: 'plants', name: 'Plants', more: ' decide', what: 'Every plant asks for the water it wants, once a week. Its neural network does the asking, and what’s in the tap gets shared out between them.' },
  { id: 'you', name: 'You', more: ' decide', what: 'You set how many litres each sprinkler and each plant gets. The plants stop asking. Your controls show up on the right.' },
  { id: 'same', name: 'Same', more: ' for all', what: 'Every sprinkler runs the same time, like a hose on a timer. With a can, every plant gets the same. This is the one to beat.' },
]

const harvest = (s: Season) => Math.round(harvestOf(s, SEASON))
const Score = ({ season }: { season: Season }) => <b>{Math.round(useCount(harvest(season)))}%</b>
const water = (s: Season) => Math.round(pouredIn(s, SEASON))
const picked = (s: Season) => `${pickedIn(s, SEASON)} of ${s.layout.length} picked`
/** A bed of flowers has no kilos to show. */
const brings = (s: Season) => (foodIn(s) > 0.05 ? `${kilos(foodIn(s))} of food` : picked(s))

/** Which way of watering wins: the bigger harvest, or the same harvest on clearly less water. */
function winner(outcome: Outcome): Mode | null {
  const [best, next] = MODES.map(({ id }) => ({ id, harvest: harvest(outcome[id]), water: water(outcome[id]) }))
    .sort((a, b) => b.harvest - a.harvest || a.water - b.water)
  if (!best.harvest) return null
  return best.harvest > next.harvest || best.water < next.water * 0.9 ? best.id : null
}

/** What letting the plants decide changes, in one line. */
export function difference({ plants, same }: Outcome): string {
  const [more, a, b] = [harvest(plants) - harvest(same), water(plants), water(same)]
  if (more > 1) return `Letting the plants decide brings in ${more} points more than sharing equally.`
  if (more < -1) return `Sharing equally brings in ${-more} points more this time.`
  if (a < b * 0.9) return `The harvest is the same either way, but the plants use ${a} L a week and equal sharing uses ${b} L.`
  return 'Rain and soil cover what they need, so it makes no difference who decides.'
}

export function TopBar({ garden, climate, outcome, mode, busy, why, onMode, onReset }: {
  garden: Garden; climate: Climate; outcome: Outcome; mode: Mode; busy: boolean; why: ReactNode; onMode: (m: Mode) => void; onReset: () => void
}) {
  const { canUndo, canRedo } = useUndo()
  const best = winner(outcome)
  return (
    <header className="bar">
      <Logo />
      <div className="modes panel">
        <span>Harvest if</span>
        <ToggleGroup.Root type="single" aria-label="Who runs the water" value={mode} onValueChange={(v) => { if (v) onMode(v as Mode) }}>
          {MODES.map((m) => (
            <ToggleGroup.Item key={m.id} value={m.id} title={picked(outcome[m.id])}>
              <span>{m.name}<span>{m.more}</span></span><Score season={outcome[m.id]} />
              {best === m.id && <Crown size={14} aria-label="Best" />}
              <small><span>{brings(outcome[m.id])}, </span>{water(outcome[m.id])} L a week</small>
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        <Popover.Root>
          <Popover.Trigger className="icon" aria-label="What do these mean?"><CircleQuestionMark size={19} /></Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="panel edit explain" sideOffset={14} collisionPadding={16}>
              <h2>Who runs the water?</h2>
              <dl>{MODES.map((m) => <div key={m.id}><dt>{m.name}{m.more}</dt><dd>{m.what}</dd></div>)}</dl>
              <p>It’s the same garden, weather and tap each time. The number is the harvest after {SEASON} weeks: how big and how healthy every plant is. 100% means all of them are full grown and well. A plant counts as picked if it gets at least halfway there. The kilos are a usual home harvest for each kind, scaled the same way. Until you change something yourself, “You decide” runs every sprinkler the same and carries no cans. In a garden without sprinklers, every plant gets the same can.</p>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <div className="why" role="status">{busy ? 'Working out the season…' : why}</div>
      </div>
      <div className="actions panel">
        <IconButton icon={Undo2} label="Undo" onClick={undo} disabled={!canUndo} />
        <IconButton icon={Redo2} label="Redo" onClick={redo} disabled={!canRedo} />
        <i />
        <a href="#scan" className="button" title="Scan"><ScanLine size={18} /><span>Scan</span></a>
        <LiveSetup garden={garden} climate={climate} />
        {CAN_SIGN_IN && <SignIn />}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger className="icon" aria-label="More"><Ellipsis size={20} /></DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="menu" align="end" sideOffset={14}>
              <DropdownMenu.Item onSelect={onReset}><RotateCcw size={17} />Start over</DropdownMenu.Item>
              <DropdownMenu.Item asChild><a href="#"><House size={17} />Front page</a></DropdownMenu.Item>
              <DropdownMenu.Item asChild><a href="#limits"><Info size={17} />What’s real, what’s a guess</a></DropdownMenu.Item>
              <DropdownMenu.Separator />
              <dl>
                {[['1 to 7', 'Tools'], ['Space', 'Play or pause'], ['Esc', 'Put the tool down'], ['Delete', 'Remove what’s selected'], ['Ctrl Z', 'Undo']].map(([k, what]) => (
                  <div key={k}><dt>{k}</dt><dd>{what}</dd></div>
                ))}
              </dl>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
  )
}
