import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { DropdownMenu, Popover } from 'radix-ui'
import { Check, ChevronLeft, ChevronRight, Pause, Play, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { Death } from '../sim/days.ts'
import { SEASON } from '../sim/season.ts'
import { TROUBLES, howBad, isOn, lasting } from '../sim/trouble.ts'
import type { Season, Trouble, TroubleKind, WeatherWeek } from '../sim/types.ts'
import { dayName, hourName, momentOf } from '../story.ts'
import { IconButton, Slide } from './kit.tsx'

const LASTS: Record<TroubleKind, number> = { drought: 10, flood: 2, heat: 3, cold: 2, smoke: 3, wind: 2, hail: 1 }
const H = 40
const HARVEST = SEASON * 7
/** Days that fit on screen at each zoom. */
const ZOOMS = [364, 126, 28, 7]
const ZOOM_NAMES = ['the whole year', 'one season', 'one month', 'one week']
/** Days that go by in a second. */
export type Speed = 0.25 | 1 | 3 | 7
const SPEEDS: [Speed, string, string][] = [[0.25, 'Slow', '6 hours a second'], [1, 'Normal', '1 day a second'], [3, 'Fast', '3 days a second'], [7, 'Fastest', '1 week a second']]
const toHour = (time: number) => Math.round(time * 24) / 24

interface Props {
  start: Date
  /** Days since planting, with the hour as a fraction. */
  time: number
  onTime: (time: number) => void
  playing: boolean
  onPlay: () => void
  speed: Speed
  onSpeed: (s: Speed) => void
  /** Today for a live garden, in days, or -1. */
  now: number
  known: number
  weather: WeatherWeek[]
  shown: Season
  same: Season
  deaths: Death[]
  /** Plants that died here before the last change, and don’t any more. */
  saved: Death[]
  names: Record<string, string>
  onDeath: (d: Death) => void
  troubles: Trouble[]
  onTroubles: (list: Trouble[]) => void
  /** Which trouble is being changed. */
  open: number | null
  onOpen: (i: number | null) => void
}

/** A new trouble, starting today or on the day on screen, whichever is later. */
export function newTrouble(kind: TroubleKind, day: number, now: number, weeks: number): Trouble {
  const fromWeek = Math.max(Math.floor(day), now) / 7
  return { kind, fromWeek, weeks: Math.min(LASTS[kind], weeks - fromWeek), strength: 0.6 }
}

/** What two troubles do when they land on the same days. */
function togetherWith(t: Trouble, others: Trouble[]) {
  const warms = (x: Trouble) => (x.kind === 'heat' ? 1 : x.kind === 'cold' ? -1 : 0) * x.strength * TROUBLES[x.kind].most
  const names = others.map((o) => TROUBLES[o.kind].name.toLowerCase()).join(' and ')
  if (!warms(t) || !others.some(warms)) return `Overlaps with ${names}. The garden gets both at once.`
  const total = Math.round(warms(t) + others.reduce((s, o) => s + warms(o), 0))
  return `Overlaps with ${names}. The degrees add up, so those days are ${Math.abs(total)}°C ${total < 0 ? 'colder' : 'hotter'} than normal.`
}

/** The names of months, and of days once there is room for them. */
const Dates = memo(function Dates({ start, days, span, wide }: { start: number; days: number; span: number; wide: number }) {
  const date = (d: number) => new Date(start + d * 86_400_000)
  const say = (d: number, how: Intl.DateTimeFormatOptions) => date(d).toLocaleDateString('en-US', { ...how, timeZone: 'UTC' })
  const marks = Array.from({ length: days }, (_, d) => {
    const first = date(d).getUTCDate() === 1
    if (span > 60) return first || d === 0 ? { d, name: say(d, { month: 'short' }), strong: true } : null
    if (span > 10) return date(d).getUTCDate() % 2 ? { d, name: say(d, first ? { month: 'short', day: 'numeric' } : { day: 'numeric' }), strong: first } : null
    return { d, name: say(d, { weekday: 'short', month: 'short', day: 'numeric' }), strong: true }
  }).filter((m) => m !== null)
  // Names that would sit on top of each other: the month that starts wins, then whoever comes first.
  const width = (m: { name: string }) => (m.name.length * 6.6 + 10) * (span / wide)
  const shown: typeof marks = []
  for (const m of marks) {
    const last = shown.at(-1)
    if (!last || m.d - last.d >= width(last)) shown.push(m)
    else if (m.strong && !last.strong) shown[shown.length - 1] = m
  }
  if (shown.length > 1 && span > 60 && shown[1].d < 12) shown.shift()
  return <div className="dates">{shown.map((m) => <span key={m.d} data-strong={m.strong} style={{ left: `${(m.d / days) * 100}%` }}>{m.name}</span>)}</div>
})

const Graph = memo(function Graph({ shown, same, weather, now, known }: Pick<Props, 'shown' | 'same' | 'weather' | 'now' | 'known'>) {
  const weeks = weather.length
  const line = (s: Season) => [0.8, ...s.weeks.map((w) => w.plants.reduce((t, p) => t + p.health, 0) / w.plants.length)]
    .map((h, i) => `${i ? 'L' : 'M'}${(i / weeks) * 1000} ${H - 3 - h * (H - 6)}`).join('')
  return (
    <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <rect x={(SEASON / weeks) * 1000} width={1000 - (SEASON / weeks) * 1000} height={H} className="after" />
      {now >= 0 && <rect x={(known / 7 / weeks) * 1000} width={1000 - (known / 7 / weeks) * 1000} height={H} className="unknown" />}
      {weather.map((w, i) => w.rain > 1 && <rect key={i} className="wet" x={(i / weeks) * 1000} width={960 / weeks} y={H - Math.min(18, w.rain / 4)} height={18} />)}
      <path d={line(same)} className="same" /><path d={line(shown)} className="shown" />
    </svg>
  )
})

/** One trouble. Drag the middle to move it, an end to stretch it, or click it to change how bad it gets. */
function Strip({ trouble, lane, days, live, open, start, onChange, onOpen }: {
  trouble: Trouble; lane: number; days: number; live: boolean; open: boolean; start: Date; onChange: (t: Trouble) => void; onOpen: () => void
}) {
  const [held, setHeld] = useState<Trouble | null>(null)
  const grab = useRef<{ x: number; part: string; perDay: number } | null>(null)
  const moved = useRef(false)
  const t = held ?? trouble
  const [from, long] = [Math.round(trouble.fromWeek * 7), Math.max(1, Math.round(trouble.weeks * 7))]

  const shifted = (by: number, part: string): Trouble => {
    if (part === 'start') {
      const to = Math.min(from + long - 1, Math.max(0, from + by))
      return { ...trouble, fromWeek: to / 7, weeks: (from + long - to) / 7 }
    }
    if (part === 'end') return { ...trouble, fromWeek: from / 7, weeks: Math.min(days - from, Math.max(1, long + by)) / 7 }
    return { ...trouble, fromWeek: Math.min(days - long, Math.max(0, from + by)) / 7, weeks: long / 7 }
  }
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    moved.current = false
    grab.current = { x: e.clientX, part: (e.target as HTMLElement).dataset.end ?? 'all', perDay: e.currentTarget.parentElement!.clientWidth / days }
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g || (!moved.current && Math.abs(e.clientX - g.x) < 4)) return
    moved.current = true
    setHeld(shifted(Math.round((e.clientX - g.x) / g.perDay), g.part))
  }
  const up = () => {
    grab.current = null
    if (held) onChange(held)
    setHeld(null)
  }
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!by) return
    e.preventDefault()
    onChange(shifted(by, e.shiftKey ? 'end' : 'all'))
  }
  const [first, last] = [dayName(start, t.fromWeek * 7), dayName(start, (t.fromWeek + t.weeks) * 7 - 1)]
  const name = TROUBLES[t.kind].name
  return (
    <button
      type="button" className="trouble" data-kind={t.kind} data-live={live} data-state={open ? 'open' : 'closed'} data-held={held !== null}
      style={{ left: `${((t.fromWeek * 7) / days) * 100}%`, width: `${((t.weeks * 7) / days) * 100}%`, top: lane * 22 }}
      title={`${name}, ${first} to ${last}. Drag to move it, drag an end to make it longer, click to change it.`}
      aria-label={`${name}, ${first} to ${last}. Arrow keys move it, Shift and arrow keys change how long it lasts.`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = null; setHeld(null) }} onKeyDown={key}
      onClick={() => { if (!moved.current) onOpen(); moved.current = false }}
    >
      <i data-end="start" /><span>{held ? `${first} to ${last}` : name}</span><i data-end="end" />
    </button>
  )
}

/** Deaths too close together to point at share one mark. */
function clusters(deaths: Death[], room: number): Death[][] {
  const groups: Death[][] = []
  for (const d of deaths) {
    const last = groups.at(-1)
    if (last && d.time - last[0].time < room) last.push(d)
    else groups.push([d])
  }
  return groups
}

export function Timeline(props: Props) {
  const { start, time, onTime, playing, onPlay, speed, onSpeed, now, known, weather, shown, same, deaths, saved, names, onDeath, troubles, onTroubles, open, onOpen } = props
  const days = weather.length * 7
  const last = days - 1 / 24
  const [zoom, setZoom] = useState(0)
  const [wide, setWide] = useState(800)
  const view = useRef<HTMLDivElement>(null)
  const year = useRef<HTMLDivElement>(null)
  const pointer = useRef<number | null>(null)
  const span = Math.min(days, ZOOMS[zoom])
  const perDay = wide / span
  const day = Math.floor(time)

  useLayoutEffect(() => {
    const el = view.current!
    const watch = new ResizeObserver(() => setWide(el.clientWidth))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  // The playhead stays on screen, unless your finger is what is moving it.
  useLayoutEffect(() => {
    const el = view.current!
    if (pointer.current !== null) return
    const x = time * perDay
    if (x < el.scrollLeft + 20 || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = x - el.clientWidth * (playing ? 0.15 : 0.5)
  }, [time, perDay, playing])

  const go = (to: number) => onTime(Math.min(last, Math.max(0, to)))
  const follow = () => {
    const box = year.current!.getBoundingClientRect()
    go(toHour(((pointer.current! - box.left) / box.width) * days))
  }
  // Holding the playhead near an edge scrolls on.
  const edge = useEffectEvent(() => {
    const el = view.current
    if (!el || pointer.current === null) return
    const box = el.getBoundingClientRect()
    const over = pointer.current > box.right - 24 ? pointer.current - box.right + 24 : pointer.current < box.left + 24 ? pointer.current - box.left - 24 : 0
    if (!over) return
    const before = el.scrollLeft
    el.scrollLeft += over * 0.4
    if (el.scrollLeft !== before) follow()
  })
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    if (!dragging) return
    let frame = requestAnimationFrame(function loop() { edge(); frame = requestAnimationFrame(loop) })
    return () => cancelAnimationFrame(frame)
  }, [dragging])
  const letGo = () => { pointer.current = null; setDragging(false) }
  const zoomBy = (by: number) => setZoom((z) => Math.min(ZOOMS.length - 1, Math.max(0, z + by)))
  const onWheel = useEffectEvent((e: WheelEvent) => {
    if (e.ctrlKey) { e.preventDefault(); if (Math.abs(e.deltaY) > 4) zoomBy(e.deltaY < 0 ? 1 : -1) }
  })
  useEffect(() => {
    const el = view.current!
    const listen = (e: WheelEvent) => onWheel(e)
    el.addEventListener('wheel', listen, { passive: false })
    return () => el.removeEventListener('wheel', listen)
  }, [])
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -7, PageUp: 7 }[e.key]
    if (step) go(e.shiftKey ? toHour(time + step / 24) : time + step)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(last)
    else return
    e.preventDefault()
  }

  const w = weather[Math.floor(time / 7)]
  const when = now < 0 ? (day < HARVEST ? `Day ${day + 1}` : 'After harvest') : day < now ? 'Past' : day === now ? 'Today' : day < known ? 'Forecast' : 'Could be'
  const change = (i: number, patch: Partial<Trouble>) => onTroubles(troubles.map((t, k) => (k === i ? { ...t, ...patch } : t)))
  const edited = open === null ? undefined : troubles[open]
  const also = edited ? troubles.filter((t) => t !== edited && t.fromWeek < edited.fromWeek + edited.weeks && edited.fromWeek < t.fromWeek + t.weeks) : []

  // Troubles that overlap, or whose names would, go on separate lines.
  const ends: number[] = []
  const lanes = troubles.map((t) => {
    const from = t.fromWeek * 7
    const free = ends.findIndex((end) => end <= from + 0.01)
    const lane = free < 0 ? ends.length : free
    ends[lane] = from + Math.max(t.weeks * 7, (TROUBLES[t.kind].name.length * 7 + 20) / perDay)
    return lane
  })
  const left = (d: number) => `${(d / days) * 100}%`

  return (
    <section className="panel timeline" aria-label="Timeline">
      <button type="button" className="play" onClick={onPlay} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
      </button>
      <div className="when">
        <span>{when}</span><strong>{dayName(start, time)}</strong>
        <span>{hourName(start, time)}, {w.tMean.toFixed(0)}°C</span>
      </div>
      <div className="step">
        <IconButton icon={ChevronLeft} label="One day back" side="top" onClick={() => go(time - 1)} disabled={time < 1} />
        <IconButton icon={ChevronRight} label="One day on" side="top" onClick={() => go(time + 1)} disabled={time > days - 1} />
      </div>
      <div className="view" ref={view}>
        <div className="year" ref={year} style={{ width: `${(days / span) * 100}%`, height: 66 + Math.max(1, ends.length) * 22 }}>
          <Graph {...{ shown, same, weather, now, known }} />
          <p className="harvest" title="Harvest" style={{ left: left(HARVEST) }}>{wide > 320 && <span>Harvest</span>}</p>
          {now >= 0 && <i className="today" style={{ left: left(now + 0.5) }} />}
          <div
            className="scrub" title="The garden’s average health. Dashed is the same garden if everyone got the same water. Blue is rain."
            onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); pointer.current = e.clientX; setDragging(true); follow() }}
            onPointerMove={(e) => { if (pointer.current !== null) { pointer.current = e.clientX; follow() } }} onPointerUp={letGo} onPointerCancel={letGo}
          >
            <span
              role="slider" tabIndex={0} aria-label="Day and hour" aria-valuemin={0} aria-valuemax={days} aria-valuenow={Math.round(time)} aria-valuetext={`${dayName(start, time)}, ${hourName(start, time)}`}
              data-playing={playing} style={{ left: left(time) }} onKeyDown={key}
            />
          </div>
          {clusters(deaths, 13 / perDay).map((group) => (
            <button
              key={group[0].id} type="button" className="death" style={{ left: left(group[0].time) }} data-past={time >= group[0].time} data-late={group[0].time >= HARVEST} onClick={() => onDeath(group[0])}
              title={`${group.slice(0, 6).map((d) => `${names[d.id]} dies ${momentOf(d, start)}`).join('\n')}${group.length > 6 ? `\nand ${group.length - 6} more` : ''}`}
              aria-label={`${group.length > 1 ? `${group.length} plants die, first ${names[group[0].id]}` : `${names[group[0].id]} dies`}, ${momentOf(group[0], start)}. Go there.`}
            >{group.length > 1 ? group.length : <X size={11} strokeWidth={3.5} />}</button>
          ))}
          {clusters(saved, 13 / perDay).map((group) => (
            <button
              key={group[0].id} type="button" className="death" data-saved="true" style={{ left: left(group[0].time) }} onClick={() => go(group[0].time)}
              title={`${group.slice(0, 6).map((d) => `${names[d.id]} died ${momentOf(d, start)}. Not any more.`).join('\n')}${group.length > 6 ? `\nand ${group.length - 6} more` : ''}`}
              aria-label={`${group.length > 1 ? `${group.length} plants` : names[group[0].id]} saved here, ${momentOf(group[0], start)}. Go there.`}
            >{group.length > 1 ? group.length : <Check size={11} strokeWidth={3.5} />}</button>
          ))}
          <div className="troubles">
            {troubles.map((t, i) => (
              <Strip
                key={`${t.kind}${i}`} trouble={t} lane={lanes[i]} days={days} live={isOn(t, day)} open={open === i} start={start}
                onChange={(next) => onTroubles(troubles.with(i, next))} onOpen={() => onOpen(open === i ? null : i)}
              />
            ))}
          </div>
          <Dates start={start.getTime()} days={days} span={span} wide={wide} />
        </div>
      </div>
      {/* Held by the whole panel, so it stays put while you drag its start. */}
      <Popover.Root open={edited !== undefined} onOpenChange={(on) => { if (!on) onOpen(null) }}>
        <Popover.Anchor className="hold" />
        <Popover.Portal>
          {edited && open !== null && (
            <Popover.Content
              className="panel edit" side="top" sideOffset={16} collisionPadding={{ top: 20, bottom: 20, left: 20, right: innerWidth > 900 ? 340 : 20 }}
              onOpenAutoFocus={(e) => e.preventDefault()} onInteractOutside={(e) => { if ((e.target as Element).closest('.trouble')) e.preventDefault() }}
            >
              <h2>{TROUBLES[edited.kind].name}</h2>
              <Slide label="How bad" text={howBad(edited)} min={0.1} max={1} step={0.1} value={edited.strength} onChange={(strength) => change(open, { strength })} />
              <Slide
                label="Starts" text={dayName(start, edited.fromWeek * 7)} min={0} max={days - 1} value={Math.round(edited.fromWeek * 7)}
                onChange={(d) => change(open, { fromWeek: d / 7, weeks: Math.min(edited.weeks, (days - d) / 7) })}
              />
              <Slide
                label="Lasts" text={lasting(edited)} min={1} max={Math.max(2, Math.min(140, days - Math.round(edited.fromWeek * 7)))} value={Math.round(edited.weeks * 7)}
                onChange={(n) => change(open, { weeks: n / 7 })}
              />
              {also.length > 0 && <p>{togetherWith(edited, also)}</p>}
              <button type="button" className="button" onClick={() => { onTroubles(troubles.filter((_, k) => k !== open)); onOpen(null) }}><Trash2 size={16} />Remove it</button>
            </Popover.Content>
          )}
        </Popover.Portal>
      </Popover.Root>
      <div className="zoom">
        <IconButton icon={ZoomIn} label={`Zoom in to ${ZOOM_NAMES[Math.min(ZOOMS.length - 1, zoom + 1)]}`} side="top" onClick={() => zoomBy(1)} disabled={zoom === ZOOMS.length - 1} />
        <IconButton icon={ZoomOut} label={`Zoom out to ${ZOOM_NAMES[Math.max(0, zoom - 1)]}`} side="top" onClick={() => zoomBy(-1)} disabled={zoom === 0} />
      </div>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className="button speed" aria-label="Playback speed">{SPEEDS.find(([v]) => v === speed)![1]}</DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className="menu speeds" side="top" align="end" sideOffset={18}>
            <DropdownMenu.RadioGroup value={String(speed)} onValueChange={(v) => onSpeed(Number(v) as Speed)}>
              {SPEEDS.map(([v, name, what]) => <DropdownMenu.RadioItem key={v} value={String(v)}><b>{name}</b>{what}</DropdownMenu.RadioItem>)}
            </DropdownMenu.RadioGroup>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {now >= 0 && day !== now && <button type="button" className="button" onClick={() => go(now + 0.5)}>Today</button>}
    </section>
  )
}
