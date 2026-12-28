import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { today, type Place } from '../climate.ts'
import { thumbUrl } from '../scene/models.ts'
import { grow as loading } from '../growing.ts'
import { Logo } from '../Logo.tsx'
import { BEDS, MAX_PLANTS, insideBeds } from '../sim/beds.ts'
import { LAWN_START, lawnArea } from '../sim/lawn.ts'
import { SPECIES } from '../sim/species.ts'
import type { SpeciesId, Trouble } from '../sim/types.ts'
import { DEMO, updateGarden, useGarden } from '../store.ts'
import { PlaceSearch } from '../ui/PlaceSearch.tsx'
import { BedSize } from './BedSize.tsx'
import { lensIn } from './exif.ts'
import { grownFrom, sizeWords, type Measured } from './size.ts'
import { LookCard, type Look } from './LookCard.tsx'
import { about, inside, namesFor, PICK, plantsIn, TYPES, typeOf, type Kind } from './kinds.ts'
import { findPlants, nameIt, SURE, warmUp } from './namer.ts'
import { insideBed, measureBed, openGround, photoToBed, type Corners, type Lens, type Spot } from './perspective.ts'
import { shrink, useCamera } from './useCamera.ts'

/** A plant in the photo. What it is belongs to its look, so one tap names every plant that looks the same. */
interface Tagged extends Spot { key: number; look: number; /** What somebody told us. Otherwise it is measured. */ told?: number; measured?: Measured }

/** The pictures on the pins, loaded before the scan and kept. Asked for right after it, they sometimes took ten seconds online. */
const held: HTMLImageElement[] = []
function holdPictures() {
  if (held.length) return
  for (const shown of [...(Object.keys(SPECIES) as SpeciesId[]), ...TYPES]) held.push(Object.assign(new Image(), { src: thumbUrl(shown) }))
}

/** The sample beds get a hard drought: about half the usual water for ten weeks. */
const HARD_DROUGHT: Trouble[] = [{ kind: 'drought', fromWeek: 8, weeks: 10, strength: 0.65 }]

/** For anyone without a garden at hand. Both were photographed in June, so they play a summer instead of today’s weather. */
const SAMPLES = [
  {
    ask: 'Try a sample garden', src: '/samples/bed.jpg', lens: { mm: 40 },
    corners: [{ u: 0.12, v: 0.2 }, { u: 0.63, v: 0.19 }, { u: 0.995, v: 0.7 }, { u: 0.235, v: 0.93 }] as Corners,
    by: 'Acabashi', licence: 'CC BY-SA 4.0', page: 'https://commons.wikimedia.org/wiki/File:Raised_vegetable_bed_at_Boreham,_Essex,_England.jpg',
  },
  {
    ask: 'Or a bed of mixed vegetables', src: '/samples/square-foot.jpg', lens: { mm: 29 },
    corners: [{ u: 0.115, v: 0.635 }, { u: 0.535, v: 0.417 }, { u: 0.93, v: 0.65 }, { u: 0.389, v: 1.176 }] as Corners,
    by: 'Brooke Edmunds, Oregon State University', licence: 'CC BY-SA 2.0', page: 'https://commons.wikimedia.org/wiki/File:Raised_bed_(30827889786).jpg',
  },
]
const START: Corners = [{ u: 0.2, v: 0.35 }, { u: 0.8, v: 0.35 }, { u: 0.92, v: 0.85 }, { u: 0.08, v: 0.85 }]
const CORNER_NAMES = ['Back left', 'Back right', 'Front right', 'Front left']
/** The usual advice of an inch of water a week, as litres on a square metre. */
const INCH = 25
/** Bare soil left around the outermost plants when nobody marked the edges, in metres. */
const EDGE = 0.3
const clamp = (v: number, over = 0) => Math.max(-over, Math.min(1 + over, v))
/** How far past the edge of the photo a corner may lie, for a bed that didn't quite fit in. */
const OVER = 0.2
const sane = (v: number) => Math.max(0.4, Math.min(8, Math.round(v * 10) / 10))
const weekly = (width: number, depth: number) => Math.max(20, Math.round((width * depth * INCH) / 10) * 10)

export default function ScanPage() {
  const garden = useGarden()
  const camera = useCamera()
  const stage = useRef<HTMLDivElement>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [shape, setShape] = useState({ width: 0, height: 0 })
  const [lens, setLens] = useState<Lens>({})
  const [corners, setCorners] = useState(START)
  /** No edges to mark: open ground, pots, or a bed with a shape of its own. */
  const [open, setOpen] = useState(false)
  /** What the person told us. Without it the size stays a guess. */
  const [told, setTold] = useState<{ width: number; depth?: number } | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const picture = useRef<HTMLImageElement>(null)
  const [plants, setPlants] = useState<Tagged[]>([])
  const [looks, setLooks] = useState<Look[]>([])
  const [names, setNames] = useState<Kind[]>([])
  const [looking, setLooking] = useState<number | null>(null)
  const [place, setPlace] = useState<Place>({ name: garden.place, latitude: garden.latitude, longitude: garden.longitude })
  const [note, setNote] = useState('')
  const [sample, setSample] = useState<(typeof SAMPLES)[number] | null>(null)

  useEffect(() => { holdPictures(); warmUp() }, [])
  useEffect(loading.done, [])
  useEffect(() => { about().then((a) => setNames(plantsIn(a.answers)), () => {}) }, [])

  /** Where a point in the photo lies on the ground, in metres, before anybody corrects the size. */
  const guessed = useMemo(() => {
    const { width: w, height: h } = shape
    if (!w) return null
    if (!open) return { ...measureBed(corners, w, h, lens), to: null }
    const to = openGround(w, h, lens)
    const all = plants.map(to), xs = all.map((p) => p.x), zs = all.map((p) => p.z)
    if (!all.length) return { width: 2, depth: 2, to, x: 0, z: to({ u: 0.5, v: 0.5 }).z }
    const [left, right, back, front] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
    return { width: right - left + 2 * EDGE, depth: front - back + 2 * EDGE, to, x: (left + right) / 2, z: (back + front) / 2 }
  }, [shape, corners, lens, open, plants])

  const bed = useMemo(() => {
    const { width, depth } = guessed ?? { width: 2.4, depth: 1.2 }
    const wide = told?.width ?? sane(width)
    return { x: 0, z: 0, width: wide, depth: told?.depth ?? sane((wide * depth) / width) }
  }, [guessed, told])
  const toBed = useMemo(() => {
    if (!guessed?.to) return photoToBed(corners, bed)
    const { to, x, z, width, depth } = guessed
    return (spot: Spot) => { const p = to(spot); return { x: ((p.x - x) / width) * bed.width, z: ((p.z - z) / depth) * bed.depth } }
  }, [guessed, corners, bed])

  const begin = (src: CanvasImageSource, width: number, height: number, from: Lens = {}) => {
    setPhoto(shrink(src, width, height))
    setShape({ width, height })
    setLens(from)
    setNote('')
  }
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const [picture, mm] = await Promise.all([createImageBitmap(file), lensIn(file)])
      begin(picture, picture.width, picture.height, { mm })
    } catch {
      setNote('Can’t read that file. Try a JPG or PNG photo.')
    }
  }
  const show = async (s: (typeof SAMPLES)[number]) => {
    const picture = await createImageBitmap(await (await fetch(s.src)).blob())
    begin(picture, picture.width, picture.height, s.lens)
    setCorners(s.corners)
    setSample(s)
    setPlace({ name: DEMO.place, latitude: DEMO.latitude, longitude: DEMO.longitude })
  }
  const find = async () => {
    setLooking(0)
    setNote('')
    setActive(null)
    try {
      const found = await findPlants(picture.current!, open ? null : corners, MAX_PLANTS, setLooking, lens)
      setLooks(found.groups.map((g, i) => ({ key: i + 1, guesses: g.guesses, sure: g.sure, look: g.look, kind: g.guesses[0], picked: false })))
      setPlants(found.plants.map((f, i) => ({ u: f.u, v: f.v, key: i + 1, look: f.group + 1, measured: { wide: f.wide, tall: f.tall } })))
      if (!found.plants.length) setNote(open ? 'Couldn’t pick out any plants. Tap them yourself.' : 'Couldn’t pick out any plants. Check the corners, or tap them yourself.')
    } catch { setNote('The plant finder couldn’t start. Tap the plants yourself.') }
    setLooking(null)
  }
  const snap = () => {
    const v = camera.video.current
    if (!v?.videoWidth) return
    begin(v, v.videoWidth, v.videoHeight)
    camera.stop()
  }
  const spotOf = (e: PointerEvent, over = 0): Spot => {
    const box = stage.current!.getBoundingClientRect()
    return { u: clamp((e.clientX - box.left) / box.width, over), v: clamp((e.clientY - box.top) / box.height, over) }
  }
  const setCorner = (i: number, s: Spot) => setCorners((c) => c.map((old, n) => (n === i ? s : old)) as Corners)
  const nudge = (i: number) => (e: KeyboardEvent) => {
    const [du, dv] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] ?? [0, 0]
    if (!du && !dv) return
    e.preventDefault()
    setCorner(i, { u: clamp(corners[i].u + du * 0.005, OVER), v: clamp(corners[i].v + dv * 0.005, OVER) })
  }
  const tag = (e: PointerEvent) => {
    if (e.target !== e.currentTarget) return
    const spot = spotOf(e)
    if (!open && !insideBed(toBed(spot), bed)) return setNote('That’s outside the bed. Tap where the stem meets the soil, or move the corners.')
    if (plants.length >= MAX_PLANTS) return setNote(`That’s the limit, ${MAX_PLANTS} plants.`)
    const next = (all: { key: number }[]) => Math.max(0, ...all.map((p) => p.key)) + 1
    const key = next(plants), look = next(looks)
    const kind = looks.at(-1)?.kind ?? PICK.tomato
    setPlants([...plants, { ...spot, key, look, told: 0.5 }])
    setLooks([...looks, { key: look, guesses: null, sure: false, look: '', kind, picked: false }])
    setActive(key)
    setNote('')
    nameIt(picture.current!, spot).then(
      (guesses) => changeLook(look, { guesses, kind: guesses[0], sure: guesses[0].sure >= SURE }),
      () => changeLook(look, { guesses: [] }),
    )
  }
  const chosen = plants.find((p) => p.key === active)
  const changeLook = (key: number, patch: Partial<Look>) => setLooks((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const shown = looks.filter((l) => plants.some((p) => p.look === l.key))
  const called = namesFor(shown)
  /** Takes one plant out of its look, for when it is not like the others after all. */
  const apart = (p: Tagged) => {
    const from = looks.find((l) => l.key === p.look)!
    const key = Math.max(...looks.map((l) => l.key)) + 1
    setLooks([...looks, { ...from, key, picked: false, sure: false }])
    setPlants(plants.map((o) => (o === p ? { ...o, look: key } : o)))
  }
  /** Everything was measured in a bed of the size we guessed. If the person says it is bigger, so are the plants. */
  const scale = guessed && !open ? bed.width / guessed.width : 1
  const sizesOf = (look: number) => plants.flatMap((p) => (p.look === look && p.measured ? [p.measured] : []))
  const summer = sample !== null && place.name === DEMO.place
  const grow = () => {
    const count: Partial<Record<SpeciesId, number>> = {}
    const named = plants.map((p) => {
      const at = shown.findIndex((l) => l.key === p.look)
      const { kind, look, sure, picked } = shown[at], { like } = kind
      return { ...p, species: like, type: typeOf(kind, look), unsure: sure || picked ? undefined : true, called: called[at] === SPECIES[like].name ? undefined : called[at], ...(p.told === undefined && p.measured ? grownFrom(like, p.measured, sizesOf(p.look), scale) : { startSize: p.told ?? 0.5 }), id: `${like}-${(count[like] = (count[like] ?? 0) + 1)}` }
    })
    updateGarden({
      place: place.name, latitude: place.latitude, longitude: place.longitude,
      startedOn: summer ? null : today(), beds: [bed], photo, troubles: summer ? HARD_DROUGHT : [], pours: [], things: [], watering: { control: 'auto', byHand: true, sprinklers: [], cans: {} }, canMove: false,
      lawn: Math.round((LAWN_START * lawnArea([bed])) / lawnArea(BEDS) / 10) * 10,
      weeklyWater: weekly(bed.width, bed.depth),
      plants: named.map((p) => ({ id: p.id, species: p.species, type: p.type, startSize: p.startSize, ...('wide' in p && { wide: p.wide, tall: p.tall }), called: p.called, unsure: p.unsure, ...insideBeds(toBed(p), [bed]) })),
      spots: Object.fromEntries(named.map((p) => [p.id, { u: p.u, v: p.v }])),
    })
    location.hash = '#garden'
  }

  if (!photo) {
    return (
      <main className="scan-start">
        <Logo />
        {camera.on ? (
          <>
            <video ref={camera.video} autoPlay muted playsInline />
            <button type="button" className="main" onClick={snap}>Take the photo</button>
          </>
        ) : (
          <>
            <h1>Show us your garden</h1>
            <p>Stand back so the whole bed is in view. Open ground and pots are fine too. Your photo stays on this device.</p>
            <div>
              <button type="button" className="main" onClick={camera.start}>Use the camera</button>
              <label className="file">Upload a photo<input type="file" accept="image/*" onChange={upload} /></label>
              <button type="button" className="file" onClick={() => void show(SAMPLES[0])}>{SAMPLES[0].ask}</button>
            </div>
            <button type="button" className="quiet" onClick={() => void show(SAMPLES[1])}>{SAMPLES[1].ask}</button>
            {(camera.problem || note) && <p role="alert">{camera.problem || note}</p>}
          </>
        )}
      </main>
    )
  }

  return (
    <main className="scan">
      <div className="picture" style={{ '--below': open ? 0 : Math.max(0, ...corners.map((c) => c.v - 1)) } as CSSProperties}>
        <div className="stage" ref={stage} data-over={!open && corners.some((c) => c.v < 0 || c.v > 1)}>
          <img ref={picture} src={photo} alt="Your garden" />
          {looking !== null && <i className="sweep" />}
          {!open && (
            <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
              <polygon points={corners.map((c) => `${c.u},${c.v}`).join(' ')} />
            </svg>
          )}
          <div className="taps" onPointerDown={tag} />
          {plants.map((p) => {
            const at = shown.findIndex((l) => l.key === p.look), look = shown[at]
            return (
              <button
                key={p.key} type="button" className="pinned" style={{ left: `${p.u * 100}%`, top: `${p.v * 100}%` }} data-tone={at % 8} data-many={plants.length > 14}
                aria-label={looks.some((l) => l.key === p.look && !l.sure && !l.picked) ? `Maybe ${inside(called[at])}` : called[at]} aria-pressed={p.key === active} data-with={chosen && chosen.look === p.look} data-looking={look.guesses === null}
                onClick={() => setActive(p.key)}
              >
                <img src={thumbUrl(typeOf(look.kind, look.look) ?? look.kind.like)} alt="" />
                <b>{at + 1}</b>
              </button>
            )
          })}
          {!open && corners.map((c, i) => (
            <button
              key={CORNER_NAMES[i]} type="button" className="corner" aria-label={`${CORNER_NAMES[i]} corner`}
              style={{ left: `${c.u * 100}%`, top: `${c.v * 100}%` }} onKeyDown={nudge(i)}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setCorner(i, spotOf(e, OVER)) }}
            />
          ))}
        </div>
      </div>

      <aside className="panel steps">
        <Logo />
        <section>
          <h2>Mark the bed</h2>
          <p>{open ? 'No edges to mark. We take the ground around your plants.' : 'Drag the four dots onto its corners. A dot can go past the edge if a corner is out of the picture.'}</p>
          <button type="button" className="quiet" onClick={() => { setOpen(!open); setTold(null) }}>{open ? 'It is a bed with four corners' : 'Open ground, pots or another shape? Skip the corners'}</button>
          <BedSize width={bed.width} depth={bed.depth} told={told !== null} litres={weekly(bed.width, bed.depth)} onTell={setTold} />
        </section>
        <section>
          <h2>Tap every plant</h2>
          <p>Let us look first, or tap where each stem meets the soil. You can fix anything we get wrong.</p>
          <button type="button" className="file" disabled={looking !== null} onClick={() => void find()}>
            {looking === null ? (plants.length ? 'Look again' : 'Find the plants for me') : `Looking, ${Math.round(looking * 100)}%`}
          </button>
          {shown.length > 0 && (
            <ol className="looks">
              {shown.map((l, i) => {
                const mine = plants.filter((p) => p.look === l.key)
                return (
                  <LookCard
                    key={l.key} look={l} name={called[i]} number={i + 1} names={names} photo={photo} shape={shape} spot={mine.find((p) => p === chosen) ?? mine[0]} count={mine.length} open={chosen?.look === l.key}
                    onOpen={() => setActive(chosen?.look === l.key ? null : mine[0].key)}
                    onPick={(kind) => changeLook(l.key, { kind, picked: true })}
                    size={mine[0].told ?? null} measured={sizeWords(sizesOf(l.key), scale)} onSize={(told) => setPlants(plants.map((p) => (p.look === l.key ? { ...p, told: told ?? undefined } : p)))}
                    onApart={mine.length > 1 && chosen ? () => apart(chosen) : undefined}
                    onRemove={() => { setPlants(plants.filter((p) => p !== chosen)); setActive(null) }}
                  />
                )
              })}
            </ol>
          )}
        </section>
        <section>
          <h2>Where is it?</h2>
          <p>{summer ? 'This photo is from June, so its garden gets a real Sacramento summer with a hard drought in it. Pick your own town to use today’s weather there.' : `Weather for ${place.name}.`}</p>
          <PlaceSearch onPick={setPlace} />
        </section>
        {sample && <p className="credit">Photo: <a href={sample.page}>{sample.by}</a>, {sample.licence}, resized</p>}
        {note && <p role="alert" className="note">{note}</p>}
        <footer data-ready={plants.length > 1}>
          <button type="button" className="main" disabled={plants.length < 2} onClick={grow}>
            {plants.length < 2 ? 'Tag at least two plants' : `Wake up ${plants.length} plants`}
          </button>
          <button type="button" className="quiet" onClick={() => { setPhoto(null); setPlants([]); setLooks([]); setActive(null); setCorners(START); setOpen(false); setTold(null); setSample(null) }}>Use another photo</button>
        </footer>
      </aside>
    </main>
  )
}
