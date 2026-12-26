import { useState, type ReactNode } from 'react'
import { Tabs } from 'radix-ui'
import { Aperture, ArrowDownToDot, Camera, Dices, Flower2, Minus, Plane, Plus, ShowerHead, Sparkles, Sprout, SquareDashed, X } from 'lucide-react'
import { MOODS, addBed, coverWithSprinklers, nextBed, plantMood, removeBed, water, type MoodSet } from '../edit.ts'
import { MOTION } from '../motion.ts'
import { thumbUrl } from '../scene/models.ts'
import { goBack } from '../scene/shots.ts'
import { MAX_PLANTS } from '../sim/beds.ts'
import { SPECIES } from '../sim/species.ts'
import { SPRINKLERS } from '../sim/sprinklers.ts'
import { THINGS } from '../sim/things.ts'
import { TROUBLES, howBad, lasting } from '../sim/trouble.ts'
import { dayName } from '../story.ts'
import type { PlantSpec, SpeciesId, SprinklerKind, ThingKind, Trouble, TroubleKind } from '../sim/types.ts'
import { updateGarden, type Garden } from '../store.ts'
import { Flip, IconButton, Pick, Slide } from './kit.tsx'
import type { Tool } from './tools.ts'

const GROUPS: Record<string, SpeciesId[]> = {
  Fruit: ['tomato', 'pepper', 'eggplant', 'strawberry', 'blueberry', 'melon', 'watermelon', 'cucumber', 'zucchini', 'squash', 'corn', 'beans', 'peas'],
  Leaves: ['lettuce', 'spinach', 'kale', 'chard', 'cabbage', 'broccoli', 'cauliflower', 'celery'],
  Roots: ['carrot', 'beet', 'radish', 'turnip', 'potato', 'sweetpotato', 'onion', 'garlic'],
  'Herbs and flowers': ['basil', 'mint', 'parsley', 'lavender', 'sunflower', 'marigold'],
  'Ground cover': ['grass', 'clover', 'fern'],
}
const READY = 'Whole gardens'

interface Common { garden: Garden; tool: Tool; onTool: (t: Tool) => void }

/** Every tool opens the same shape: a title, its settings, and a row of things to pick. */
function Tray({ title, hint, side, children }: { title: ReactNode; hint: ReactNode; side?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="tray-top">{title}{side && <div className="tray-side">{side}</div>}</div>
      <div className="tray-row">{children}</div>
      <p className="tray-hint">{hint}</p>
    </>
  )
}

function Card({ picture, name, on, disabled, wide, onPick, onHover }: {
  picture: ReactNode; name: string; on?: boolean; disabled?: boolean; wide?: boolean; onPick: () => void; onHover?: (over: boolean) => void
}) {
  return (
    <button
      type="button" className="card" data-wide={wide} aria-pressed={on} disabled={disabled} onClick={onPick}
      onPointerEnter={() => onHover?.(true)} onPointerLeave={() => onHover?.(false)} onFocus={() => onHover?.(true)} onBlur={() => onHover?.(false)}
    >
      <span className="art">{picture}</span>{name}
    </button>
  )
}

export function PlantTray({ garden, layout, tool, onTool, onBest, onNews }: Common & { layout: PlantSpec[]; onBest: (s: SpeciesId) => void; onNews: (text: string) => void }) {
  const [over, setOver] = useState<SpeciesId | null>(null)
  const [tab, setTab] = useState('Fruit')
  const full = layout.length >= MAX_PLANTS
  const chosen = tool.do === 'plant' ? tool.species : null
  const hint = full ? 'The garden is full. Remove a plant to make room.'
    : tab === READY ? 'Replants everything to suit your mood. Undo brings the old garden back.'
    : chosen ? <><b>Planting {SPECIES[chosen].name.toLowerCase()}.</b> Click the soil to put it in. Orange means it’s too close to a neighbour.</>
    : garden.beds.length > 2 ? 'Pick a plant, then click the soil. Drag the garden to turn it and scroll to zoom, so you can reach every bed.'
    : 'Pick a plant, then click the soil.'
  return (
    <Tabs.Root value={tab} onValueChange={(t) => { setTab(t); if (chosen && !GROUPS[t]?.includes(chosen)) onTool({ do: 'look' }) }}>
      <Tray
        hint={hint}
        title={<Tabs.List className="tabs" aria-label="Kinds of plants">{[READY, ...Object.keys(GROUPS)].map((g) => <Tabs.Trigger key={g} value={g}>{g}</Tabs.Trigger>)}</Tabs.List>}
        side={<>
          {chosen && !full && <button type="button" className="button strong" onClick={() => onBest(chosen)}><Sparkles size={17} />Plant in the best spot</button>}
          {!garden.photo && (
            <div className="stepper">
              <IconButton icon={Minus} label="Remove a bed" side="top" disabled={garden.beds.length < 2} onClick={() => removeBed(garden, layout)} />
              <span>{garden.beds.length} {garden.beds.length === 1 ? 'bed' : 'beds'}</span>
              <IconButton icon={Plus} label="Add a bed" side="top" disabled={!nextBed(garden.beds)} onClick={() => addBed(garden)} />
            </div>
          )}
        </>}
      >
        <Tabs.Content value={tab} className="cards">
          {tab === READY ? (
            <>
              {(Object.keys(MOODS) as MoodSet[]).map((m) => (
                <Card key={m} wide name={MOODS[m].name} onPick={() => { plantMood(garden, m); onNews(`${MOODS[m].name} garden planted. Undo brings your old one back.`) }} picture={Object.keys(MOODS[m].plants).slice(0, 3).map((s) => <img key={s} src={thumbUrl(s as SpeciesId)} alt="" />)} />
              ))}
              <Card wide name="Surprise me" onPick={() => { plantMood(garden, 'surprise'); onNews('A surprise garden. Undo brings your old one back.') }} picture={<Dices size={38} strokeWidth={1.6} />} />
            </>
          ) : GROUPS[tab].map((s) => (
            <Card
              key={s} name={SPECIES[s].name} on={chosen === s} disabled={full}
              onPick={() => onTool(chosen === s ? { do: 'look' } : { do: 'plant', species: s })} onHover={(on) => setOver(on ? s : null)}
              picture={MOTION && over === s
                ? <video src={`/faces/${s}.mp4`} poster={`/faces/${s}.webp`} autoPlay muted loop playsInline />
                : <img src={thumbUrl(s)} alt="" loading="lazy" />}
            />
          ))}
        </Tabs.Content>
      </Tray>
    </Tabs.Root>
  )
}

const AMOUNTS = ['1', '3', '5', '10'] as const

export function PourTray({ garden, tool, onTool }: Common) {
  const amount = tool.do === 'pour' ? tool.litres : 3
  return (
    <Tray title={<h2>Pour by hand</h2>} hint="Point at the soil to see whose roots would catch it, then click. It comes out of the same water as the sprinklers.">
      <div className="fields">
        <div className="field"><span>Each pour</span><Pick label="How much to pour" value={String(amount) as '3'} options={AMOUNTS.map((a) => [a, `${a} L`] as const)} onPick={(v) => onTool({ do: 'pour', litres: Number(v) })} /></div>
        <Slide
          label="Water for the whole week" text={`${garden.weeklyWater} L`} min={20} max={800} step={10} value={garden.weeklyWater}
          onChange={(weeklyWater) => updateGarden({ weeklyWater })}
        />
      </div>
    </Tray>
  )
}

export function SprinklerTray({ garden, tool, onTool }: Common) {
  const { byHand, sprinklers } = garden.watering
  const [over, setOver] = useState<SprinklerKind | null>(null)
  const chosen = tool.do === 'sprinkler' ? tool.kind : null
  const shown = over ?? chosen
  return (
    <Tray
      title={<h2>Sprinklers</h2>} side={<>
        <button type="button" className="button" onClick={() => coverWithSprinklers(garden)}><ShowerHead size={17} />Cover the beds</button>
        <Flip label="Also carry a can to each plant" on={byHand} onFlip={(on) => water(garden, { byHand: on })} />
      </>}
      hint={!byHand && !sprinklers.length ? 'Nothing is watering the garden right now. Put a sprinkler down.'
        : shown ? `${SPRINKLERS[shown].what}${chosen === shown ? ' Click the ground to put it down.' : ''}` : 'Pick one and click the ground. It only waters what is inside its circle. Drag it later to move it.'}
    >
      <div className="cards">
        {(Object.keys(SPRINKLERS) as SprinklerKind[]).map((k) => (
          <Card
            key={k} name={SPRINKLERS[k].name} on={chosen === k} onHover={(on) => setOver(on ? k : null)}
            onPick={() => onTool(chosen === k ? { do: 'look' } : { do: 'sprinkler', kind: k })} picture={<img src={`/thumbs/${k}.webp`} alt="" />}
          />
        ))}
      </div>
    </Tray>
  )
}

export function ThingTray({ tool, onTool }: Common) {
  const [over, setOver] = useState<ThingKind | null>(null)
  const chosen = tool.do === 'thing' ? tool.kind : null
  const shown = over ?? chosen
  return (
    <Tray title={<h2>Things for the garden</h2>} hint={shown ? `${THINGS[shown].what}${chosen === shown ? ' Click the ground to put it down. Orange means something is already there.' : ''}` : 'Pick one, then click the ground. The first six protect your plants. The rest are just nice to have.'}>
      <div className="cards">
        {(Object.keys(THINGS) as ThingKind[]).map((k) => (
          <Card
            key={k} name={THINGS[k].name} on={chosen === k} onHover={(on) => setOver(on ? k : null)}
            onPick={() => onTool(chosen === k ? { do: 'look' } : { do: 'thing', kind: k })} picture={<img src={`/thumbs/${k}.webp`} alt="" />}
          />
        ))}
      </div>
    </Tray>
  )
}

const lower = (text: string) => text[0].toLowerCase() + text.slice(1)
const hourName = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`

export function WeatherTray({ hour, onHour, onTrouble, troubles, start, onEdit }: {
  hour: number; onHour: (h: number) => void; onTrouble: (k: TroubleKind) => void
  troubles: Trouble[]; start: Date; onEdit: (i: number) => void
}) {
  const [over, setOver] = useState<TroubleKind | null>(null)
  return (
    <Tray
      title={<h2>What if the weather turns?</h2>} side={<Slide label="Time of day" text={hourName(hour)} min={0} max={23} value={hour} onChange={onHour} />}
      hint={over ? TROUBLES[over].what : 'It starts today. Drag it along the timeline to move it, drag its ends to stretch it, or click it to change how bad it gets.'}
    >
      <div className="cards">
        {(Object.keys(TROUBLES) as TroubleKind[]).map((k) => (
          <Card key={k} wide name={TROUBLES[k].name} onPick={() => onTrouble(k)} onHover={(on) => setOver(on ? k : null)} picture={<img className="film" src={`/films/${k}.webp`} alt="" />} />
        ))}
      </div>
      {troubles.length > 0 && (
        <ul className="planned" aria-label="What is coming">
          {troubles.map((t, i) => (
            <li key={`${t.kind}${i}`}>
              <button type="button" data-kind={t.kind} onClick={() => onEdit(i)}>
                <b>{TROUBLES[t.kind].name}</b> {dayName(start, t.fromWeek * 7)}, {lasting(t)}, {lower(howBad(t))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Tray>
  )
}

export type ViewName = 'garden' | 'water' | 'plant' | 'above' | 'eye' | 'fly' | 'photo'
const VIEWS: { id: ViewName; name: string; what: string; icon: typeof Plane }[] = [
  { id: 'garden', name: 'Garden', what: 'Drag to turn, scroll to zoom to the pointer, and right-drag or use the arrow keys to move.', icon: Sprout },
  { id: 'water', name: 'From above', what: 'A full ring means a plant drank all it wanted.', icon: SquareDashed },
  { id: 'plant', name: 'This plant', what: 'A close look at the plant you picked. With nothing picked you get the tallest one. Double-clicking a plant does the same.', icon: Flower2 },
  { id: 'above', name: 'This plant from above', what: 'Straight down on the plant you picked, so you can see how it moves.', icon: ArrowDownToDot },
  { id: 'fly', name: 'Fly', what: 'W A S D to move, drag to look, E and Q for up and down.', icon: Plane },
  { id: 'eye', name: 'Plant’s eye', what: 'Sit inside the plant you picked. With nothing picked you get the tallest one. Drag to look around.', icon: Aperture },
  { id: 'photo', name: 'Your photo', what: 'The picture you scanned, with every plant on it.', icon: Camera },
]

export function ViewTray({ view, onView, hasPhoto }: { view: ViewName; onView: (v: ViewName) => void; hasPhoto: boolean }) {
  const [over, setOver] = useState<ViewName | null>(null)
  return (
    <Tray title={<h2>Look at it from</h2>} hint={VIEWS.find((v) => v.id === (over ?? view))!.what}>
      <div className="cards">
        {VIEWS.filter((v) => v.id !== 'photo' || hasPhoto).map(({ id, name, icon: Icon }) => (
          <Card key={id} name={name} on={view === id} onPick={() => { goBack(); onView(id) }} onHover={(on) => setOver(on ? id : null)} picture={<Icon size={36} strokeWidth={1.6} />} />
        ))}
      </div>
    </Tray>
  )
}

export const CloseTray = ({ onClose }: { onClose: () => void }) => (
  <button type="button" className="icon close" aria-label="Close" onClick={onClose}><X size={19} /></button>
)
