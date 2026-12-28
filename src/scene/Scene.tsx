import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, useProgress } from '@react-three/drei'
import { MOUSE, NeutralToneMapping, PerspectiveCamera } from 'three'
import { grow } from '../growing.ts'
import type { Secret } from '../secrets.ts'
import { BEDS, type Bed } from '../sim/beds.ts'
import { LAWN_ID } from '../sim/lawn.ts'
import { pourAt } from '../sim/pour.ts'
import { SPRINKLERS, reaches } from '../sim/sprinklers.ts'
import type { Rivalry } from '../sim/rivals.ts'
import { heightOf } from '../sim/sun.ts'
import type { Flow, PlantState, Position, Sprinkler, Thing, WeatherWeek } from '../sim/types.ts'
import { litres as inLitres, moodOf, waterNeed } from '../story.ts'
import type { Tool } from '../ui/tools.ts'
import { useShape } from '../screen.ts'
import { Bursts, CanRounds, Fireflies, Sparks, Storm, Visitors, WateringCan } from './Effects.tsx'
import { stages } from './drought.ts'
import { Flyer } from './Flyer.tsx'
import { showPour } from './fx.ts'
import { Backdrop } from './Backdrop.tsx'
import { CameraRig, NEAREST } from './CameraRig.tsx'
import { Fence } from './Fence.tsx'
import { Forest, plantForest } from './Forest.tsx'
import { aimGaze } from './gaze.ts'
import { LabelMover, newBoard, pin } from './labels.tsx'
import { cutFor, type Cut } from './cut.ts'
import { Plant } from './Plant.tsx'
import { Sprinklers, Things } from './Props.tsx'
import { closeUp, eyesOf, framed, goBack, overhead, slideFor, type Covered, type Shot } from './shots.ts'
import { sheltersOf } from './roofs.ts'
import { Roofs } from './Shelters.tsx'
import { Safe } from './Safe.tsx'
import { GroundTool, NeedRings, PointedAt } from './Tools.tsx'
import { Arc, WetSoil } from './Water.tsx'
import { Weather } from './Weather.tsx'
import { Beds, Clouds, FloodWater, Lawn } from './Yard.tsx'
import './scene.css'

export type View = 'garden' | 'water' | 'plant' | 'above' | 'fly' | 'eye'
const LOST = { sun: '#ffb300', soil: '#b5703a' }
/** Where the bars end, so no name slides under them. */
const TAGS_FROM = { wide: 82, sideways: 58, upright: 176 }
const rivalKey = (r: Rivalry) => `${r.taker}!${r.loser}!${r.over}`

const DRAGS = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }

const KNOWN = 'rivalis-moved'
let knows = (() => { try { return localStorage.getItem(KNOWN) !== null } catch { return false } })()
const learnt = () => {
  if (knows) return
  knows = true
  try { localStorage.setItem(KNOWN, 'yes') } catch { /* shown again next time */ }
}

/** One line about getting around. It leaves by itself, and stays away once somebody has done it. */
function Hint() {
  const [show, setShow] = useState(!knows)
  useEffect(() => {
    const done = setTimeout(() => setShow(false), 9000)
    return () => clearTimeout(done)
  }, [])
  if (!show) return null
  return (
    <p className="viewing hint">
      {matchMedia('(pointer: coarse)').matches
        ? 'Pinch to zoom, two fingers to move, double-tap a plant'
        : 'Scroll to zoom to the pointer, right-drag to move, double-click a plant to visit it'}
    </p>
  )
}
const LOOK: Tool = { do: 'look' }
const NONE: Record<string, number> = {}
function Gaze() {
  useFrame(({ camera, gl }) => aimGaze(camera, gl.domElement), -1)
  return null
}

/** Lets the loading screen go once every model is in and the garden has been drawn. */
function Arrived() {
  const calm = useRef(0)
  useFrame(() => {
    if (calm.current < 0) return
    calm.current = useProgress.getState().active ? 0 : calm.current + 1
    if (calm.current > 8) { calm.current = -1; grow.done() }
  })
  return null
}

/** The front page has more under the garden. Once it has scrolled away there is no point in drawing it. */
function DrawnWhileSeen() {
  const canvas = useThree((s) => s.gl.domElement)
  const seen = useRef(true)
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting })
    watch.observe(canvas)
    return () => watch.disconnect()
  }, [canvas])
  // Any number above 0 hands the drawing over from the canvas to this.
  useFrame(({ gl, scene, camera }) => { if (seen.current) gl.render(scene, camera) }, 1)
  return null
}

/** Slides the picture over so the garden sits in the middle of the space the panels leave free. */
function Shift({ x, y }: { x: number; y: number }) {
  const now = useRef({ x, y })
  useFrame(({ camera, size }, delta) => {
    const ease = 1 - Math.exp(-delta * 7)
    now.current.x += (x - now.current.x) * ease
    now.current.y += (y - now.current.y) * ease
    if (camera instanceof PerspectiveCamera) camera.setViewOffset(size.width, size.height, now.current.x, now.current.y, size.width, size.height)
  })
  return null
}

export interface SceneProps {
  shot: View | 'hero'
  beds?: Bed[]
  plants: PlantState[]
  names: Record<string, string>
  litres: Record<string, number>
  flows: Flow[]
  weather: WeatherWeek
  /** How the grass is doing, if someone is looking after it. */
  lawn?: PlantState
  dry: boolean
  /** How dried out the yard is by now, 0 to 1. See `driedOut`. Without it, `dry` counts as the end of a long drought. */
  dryness?: number
  hour: number
  latitude: number
  selected: string | null
  asleep?: boolean
  dancing?: boolean
  shower?: boolean
  /** Weeks are ticking by, so the sun should too. */
  /** Weeks are flying by. */
  quick?: boolean
  /** Extra text over a plant, such as something it just said. */
  speech: { id: string; text: string } | null
  onSay: (id: string, text: string) => void
  onSelect: (id: string) => void
  /** Somebody asked for another view from inside the picture, such as by double-clicking a plant. */
  onView?: (view: View) => void
  onSecret: (secret: Secret) => void
  onMove?: (id: string, to: Position) => void
  tool?: Tool
  /** Show how far every sprinkler reaches and what each plant got. */
  showWater?: boolean
  /** Only the sprinklers' circles matter right now, so leave the plants' own rings out. */
  aiming?: boolean
  onUse?: (spot: Position) => void
  sprinklers?: Sprinkler[]
  runs?: Record<string, number>
  /** Litres carried to each plant by hand. Someone walks the can round while you watch. */
  cans?: Record<string, number>
  /** Neighbours after the same sun or soil, to draw between them. */
  rivals?: Rivalry[]
  things?: Thing[]
  onMoveProp?: (id: string, to: Position) => void
  /** Pixels of screen the panels cover on each side. */
  covered?: Covered
  children?: ReactNode
}

export function Scene(props: SceneProps) {
  const { shot, beds = BEDS, plants, names, litres, flows, weather, dry, hour, latitude, selected, speech, tool = LOOK, sprinklers = [], things = [], covered } = props
  const [board] = useState(newBoard)
  const turned = useShape()
  const [aim, setAim] = useState<Position | null>(null)
  const parched = dry && weather.rain < 20
  const thirst = props.dryness ?? (parched ? 1 : 0)
  const dried = stages(thirst)
  const byId = useMemo(() => new Map(plants.map((p) => [p.id, p])), [plants])
  const caught = aim && tool.do === 'pour' ? pourAt(plants, aim, tool.litres) : null
  const working = tool.do !== 'look'
  const wet = shot === 'water' || props.showWater || tool.do === 'pour' || tool.do === 'sprinkler'
  const close = shot === 'plant' || shot === 'above'
  const orbit: Shot | null = shot === 'fly' || shot === 'eye' ? null : close ? 'garden' : shot
  /** The thing that is being dragged, where it is right now. */
  const [held, setHeld] = useState<Position & { id: string } | null>(null)
  const standingThings = useMemo(() => (held ? things.map((t) => (t.id === held.id ? { ...t, ...held } : t)) : things), [things, held])
  // A roof fits the grown plants, so it only changes when someone moves, not every time they grow a little.
  const places = JSON.stringify(plants.map(({ id, species, x, z, tall, wide }) => ({ id, species, x, z, tall, wide })))
  const shelters = useMemo(() => sheltersOf(standingThings, JSON.parse(places), beds), [standingThings, places, beds])
  const cuts = useMemo(() => new Map((JSON.parse(places) as PlantState[]).flatMap((p): [string, Cut][] => { const cut = cutFor(p, shelters); return cut ? [[p.id, cut]] : [] })), [places, shelters])
  const standing = useMemo(() => plantForest(beds, innerWidth < 900), [beds])
  // Only move the seat when the view or the plant changes, not every week.
  const picked = shot === 'eye' || close ? (byId.get(selected ?? '') ?? plants.toSorted((a, b) => heightOf(b) - heightOf(a))[0]) : undefined
  const rider = shot === 'eye' ? picked : undefined
  const seat = useMemo(() => {
    if (!orbit) return eyesOf(picked, plants)
    if (orbit === 'water') return overhead(beds, covered)
    return close && picked ? closeUp(picked, plants, shot === 'above') : framed(orbit, beds)
  }, [shot, picked?.id, beds, turned]) // eslint-disable-line react-hooks/exhaustive-deps
  const [away, setAway] = useState(false)
  const goHome = () => { goBack(); props.onView?.('garden') }
  const visit = (id: string) => { props.onSelect(id); props.onView?.('plant') }
  const use = (spot: Position) => {
    if (tool.do === 'pour') showPour(spot.x, spot.z, tool.litres)
    props.onUse?.(spot)
  }
  const arcs = shot === 'garden' && !working ? flows.filter((f) => f.from === selected || f.to === selected).slice(0, 4) : []

  const dryspot = (p: PlantState) => sprinklers.length > 0 && !props.cans && !sprinklers.some((s) => reaches(s, p))
  const rivals = (props.rivals ?? []).filter((r) => byId.has(r.taker) && byId.has(r.loser) && !working)

  return (
    <div className="scene">
      <Canvas
        shadows="percentage" dpr={[1, 1.75]} gl={{ toneMapping: NeutralToneMapping, localClippingEnabled: true }}
        camera={{ position: framed(orbit ?? 'garden', beds).from, fov: 34 }}
      >
        <Gaze />
        <Arrived />
        {shot === 'hero' && <DrawnWhileSeen />}
        {covered && <Shift {...slideFor(shot, beds, covered)} />}
        {orbit ? (
          <>
            <OrbitControls
              makeDefault enabled={shot !== 'hero'} maxPolarAngle={orbit === 'water' ? 0.75 : 1.5} minDistance={NEAREST * 0.9}
              enableZoom={false} screenSpacePanning={false} mouseButtons={DRAGS}
            />
            <CameraRig seat={seat} beds={beds} plants={plants} still={shot === 'hero'} onAway={setAway} onMoved={learnt} onHome={goHome} />
          </>
        ) : <Flyer seat={seat} beds={beds} canMove={shot === 'fly'} />}
        <Weather weather={weather} beds={beds} standing={standing} shelters={shelters} dry={parched} hour={hour} latitude={latitude} shower={props.shower ?? false} night={props.asleep ?? false} quick={props.quick ?? false} />
        <Backdrop night={props.asleep ?? false} clear={weather.clear ?? 1} gloomy={weather.rain > 60 || Boolean(weather.hail)} />
        <Beds beds={beds} dry={dried.soil} />
        <Lawn beds={beds} standing={standing} weather={weather} dry={dried.lawn} night={props.asleep ?? false} state={props.lawn} board={board} onSelect={props.lawn && !working && orbit ? () => props.onSelect(LAWN_ID) : undefined} />
        <Fence beds={beds} />
        <Safe><Suspense fallback={null}><Forest beds={beds} standing={standing} weather={weather} thirst={thirst} night={props.asleep ?? false} shower={props.shower ?? false} /></Suspense></Safe>
        {!props.asleep && <Clouds weather={weather} dry={parched} />}
        <FloodWater beds={beds} weather={weather} />
        <WetSoil plants={plants} beds={beds} />
        <Suspense fallback={null}>
          <Sprinklers
            sprinklers={sprinklers} beds={beds} shelters={shelters} runs={props.runs ?? NONE} weather={weather} selected={selected} locked={working || !orbit}
            showReach={wet} board={board} onSelect={props.onSelect} onMove={(id, to) => props.onMoveProp?.(id, to)}
          />
          <Roofs shelters={shelters} />
          <Things
            things={standingThings} beds={beds} selected={selected} locked={working || !orbit} night={props.asleep ?? false}
            onSelect={props.onSelect} onMove={(id, to) => props.onMoveProp?.(id, to)} onHold={(id, at) => setHeld(at && { id, x: Math.round(at.x * 40) / 40, z: Math.round(at.z * 40) / 40 })}
          />
        </Suspense>
        {/* You can't see yourself through your own eyes. */}
        {plants.filter((p) => p !== rider).map((p) => (
          <Safe key={p.id}><Suspense fallback={null}>
            <Plant
              plant={p} cut={cuts.get(p.id) ?? null} beds={beds} selected={p.id === selected} board={board} wind={weather.wind ?? 0} dry={dried.soil}
              asleep={props.asleep ?? false} dancing={props.dancing ?? false} locked={working}
              onSelect={() => props.onSelect(p.id)} onVisit={orbit && shot !== 'hero' ? () => visit(p.id) : undefined} onSay={(t) => props.onSay(p.id, t)} onSecret={props.onSecret}
              onMove={props.onMove && orbit ? ((to) => props.onMove!(p.id, to)) : undefined}
            />
          </Suspense></Safe>
        ))}
        {arcs.map((f) => (
          <Arc key={`${f.from}>${f.to}`} id={`${f.from}>${f.to}`} from={byId.get(f.from)!} to={byId.get(f.to)!} board={board} />
        ))}
        {rivals.map((r) => <Arc key={rivalKey(r)} id={rivalKey(r)} from={byId.get(r.loser)!} to={byId.get(r.taker)!} board={board} color={LOST[r.over]} />)}
        {props.cans && !working && shot !== 'eye' && <CanRounds plants={plants} cans={props.cans} />}
        <PointedAt plants={plants} />
        {wet && !props.aiming && tool.do !== 'sprinkler' && <NeedRings plants={plants} />}
        {tool.do !== 'look' && <GroundTool tool={tool} beds={beds} plants={plants} things={things} weather={weather} onUse={use} onAim={setAim} />}
        {!props.asleep && <Visitors plants={plants} shelters={shelters} weather={weather} />}
        {(weather.clear ?? 1) < 0.85 && <Sparks />}
        {props.asleep && weather.rain < 40 && !weather.hail && <Fireflies plants={plants} />}
        <Bursts />
        <WateringCan plants={plants} shelters={shelters} />
        <Storm weather={weather} />
        <LabelMover board={board} top={shot === 'hero' ? 0 : TAGS_FROM[turned]} />
      </Canvas>

      <div className="labels">
        {plants.map((p) => (
          <div key={p.id} className="tag-spot" data-rank={p.id === selected || speech?.id === p.id ? 4 : p.health < 0.75 || !p.alive ? 2 : 1} ref={pin(board.tags, p.id)}>
            {speech?.id === p.id && p.alive && <p className="speech" role="status">{speech.text}</p>}
            {shot !== 'hero' && (
              <button
                type="button" className="tag" data-wet={wet} data-mood={moodOf(p)} aria-pressed={p.id === selected}
                onClick={() => props.onSelect(p.id)}
              >
                <span>{names[p.id]}</span>
                {wet && !caught && dryspot(p) ? <b data-state="short">No sprinkler here</b> : wet
                  ? <b data-off={caught ? !caught.to[p.id] : undefined} data-state={waterNeed(p).state}>{caught?.to[p.id] ? `+${inLitres(caught.to[p.id])}` : `${inLitres(litres[p.id] ?? 0)}${waterNeed(p).state === 'short' ? `, ${waterNeed(p).text.replace(/^S/, 's')}` : ''}`}</b>
                  : p.alive && p.health < 0.75 && <i><i style={{ width: `${Math.round(p.health * 100)}%` }} /></i>}
              </button>
            )}
          </div>
        ))}
        {props.lawn && shot !== 'hero' && (
          <div className="tag-spot" data-rank={selected === LAWN_ID || speech?.id === LAWN_ID ? 4 : 1} ref={pin(board.tags, LAWN_ID)}>
            {speech?.id === LAWN_ID && <p className="speech" role="status">{speech.text}</p>}
            <button type="button" className="tag" data-mood={moodOf(props.lawn)} aria-pressed={selected === LAWN_ID} onClick={() => props.onSelect(LAWN_ID)}><span>Lawn</span></button>
          </div>
        )}
        {wet && sprinklers.map((k) => (
          <div key={k.id} className="tag-spot" data-rank={3} ref={pin(board.tags, k.id)}>
            <button type="button" className="tag" data-from="sprinklers" aria-label={`${SPRINKLERS[k.kind].name}, ${inLitres(props.runs?.[k.id] ?? 0)} this week`} aria-pressed={k.id === selected} onClick={() => props.onSelect(k.id)}>
              <b>{inLitres(props.runs?.[k.id] ?? 0)}</b>
            </button>
          </div>
        ))}
        {arcs.map((f) => (
          <span key={`${f.from}>${f.to}`} className="tag-spot arc-litres" data-rank={3} ref={pin(board.tags, `${f.from}>${f.to}`)}>
            {inLitres(f.litres)}
          </span>
        ))}
        {rivals.map((r) => (
          <span key={rivalKey(r)} className="tag-spot rival" data-over={r.over} data-rank={5} ref={pin(board.tags, rivalKey(r))}>
            {r.over === 'sun' ? `${r.amount.toFixed(1)} h of sun` : 'Same soil'}
          </span>
        ))}
      </div>
      {close && picked && <p className="viewing">{shot === 'above' ? 'Looking down on' : 'Close to'} <b>{names[picked.id]}</b><button type="button" onClick={goHome}>Whole garden</button></p>}
      {!close && away && orbit && <p className="viewing"><button type="button" onClick={goHome}>Back to the whole garden</button></p>}
      {shot === 'garden' && !away && <Hint />}
      {rider && <p className="viewing">Through the eyes of <b>{names[rider.id]}</b>{!byId.has(selected ?? '') && '. Pick another plant to swap'}</p>}
      {props.children}
    </div>
  )
}
