import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react'
import { harvestOf, type Change } from './sim/advice.ts'
import { deathsIn, plantsAt, type Death } from './sim/days.ts'
import { rivalries, type Rivalry } from './sim/rivals.ts'
import { SEASON, seasonEnd, usualCan } from './sim/season.ts'
import { inGoes } from './sim/pour.ts'
import { reaches } from './sim/sprinklers.ts'
import { useAdvice, useRescue } from './useAdvice.ts'
import { Tooltip } from 'radix-ui'
import { ArrowUp } from 'lucide-react'
import { WEEKS } from './climate.ts'
import { addSprinkler, addThing, changeSprinkler, movePlant, moveThing, plantHere, removeAny, water } from './edit.ts'
import { CameraView } from './scan/CameraView.tsx'
import { driedOut } from './scene/drought.ts'
import { push } from './scene/Flyer.tsx'
import { showPour } from './scene/fx.ts'
import { hot } from './scene/labels.tsx'
import { Scene } from './scene/Scene.tsx'
import { AGENTS } from './sim/agents.ts'
import { MAX_PLANTS } from './sim/beds.ts'
import { LAWN_ID, growLawn, justEnough, lawnArea, withLawn } from './sim/lawn.ts'
import { sunAt } from './sim/sun.ts'
import { troubledWeather, waterAt, weatherOn } from './sim/trouble.ts'
import type { GardenConfig, Hose, Position, TroubleKind } from './sim/types.ts'
import { DEMO, redo, undo, updateGarden, useGarden } from './store.ts'
import { dayName, hourName, namesOf, whyLost } from './story.ts'
import { AgentPanel } from './ui/AgentPanel.tsx'
import { Arrival } from './ui/Arrival.tsx'
import { SprinklerPanel, ThingPanel } from './ui/Inspector.tsx'
import { Losses } from './ui/Losses.tsx'
import { Everyone } from './ui/Everyone.tsx'
import { Overview } from './ui/Overview.tsx'
import { Alarm, SaveThem, savedBy } from './ui/SaveThem.tsx'
import { NextSteps, Rivals } from './ui/ToDo.tsx'
import { WaterPlan } from './ui/WaterPlan.tsx'
import { Timeline, newTrouble, type Speed } from './ui/Timeline.tsx'
import { RAIL, type DrawerName, type Tool } from './ui/tools.ts'
import { TopBar, difference, type Mode } from './ui/TopBar.tsx'
import { WhatIf } from './ui/WhatIf.tsx'
import { YourTaps } from './ui/YourTaps.tsx'
import { CloseTray, PlantTray, PourTray, SprinklerTray, ThingTray, ViewTray, WeatherTray, type ViewName } from './ui/Trays.tsx'
import { useClimate } from './useClimate.ts'
import { useSeasons } from './useSeasons.ts'
import { useSecrets } from './useSecrets.ts'

const DEMO_START = '2024-05-01'
/** The demo opens at the end of June, a week before its drought. */
const OPENS = 56
const MORNING = 10 / 24
/** The sun is this far below the horizon, in radians, when the plants fall asleep. */
const DUSK = -0.06
const LAST = WEEKS * 7 - 1 / 24
/** The clock moves this often while it plays, in milliseconds. */
const TICK = 250
const LOOK: Tool = { do: 'look' }
const HOSES: Record<Mode, Hose> = { plants: AGENTS, you: 'manual', same: 'equal' }
/** What the panels take up, in pixels. */
const [SIDE_WIDE, TRAY_HIGH] = [364, 214]
const wide = () => innerWidth > 900

export default function GardenPage() {
  const garden = useGarden()
  const climate = useClimate(garden)
  const [picked, setTime] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>(1)
  const [comparing, setComparing] = useState(false)
  const [view, setView] = useState<ViewName>('garden')
  const [tool, setTool] = useState<Tool>(LOOK)
  const [drawer, setDrawer] = useState<DrawerName | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [speech, setSpeech] = useState<{ id: string; text: string } | null>(null)
  const [news, setNews] = useState<string | null>(null)
  const [read, setRead] = useState<string | null>(null)
  const [rival, setRival] = useState<Rivalry | null>(null)
  const { asleep, party, toast, discover } = useSecrets()

  const config = useMemo<GardenConfig | null>(() => climate && {
    latitude: garden.latitude, weather: climate.weather, typical: climate.typical,
    weeklyWater: garden.weeklyWater, troubles: garden.troubles, pours: garden.pours, watering: garden.watering, things: garden.things,
  }, [climate, garden.latitude, garden.weeklyWater, garden.troubles, garden.pours, garden.watering, garden.things])
  const { outcome, busy } = useSeasons(garden.plants, config, garden.canMove && garden.startedOn === null)
  const weather = useMemo(() => config && troubledWeather(config), [config])
  const lawn = useMemo(() => {
    if (!weather || !config) return null
    // A drought cuts every tap in the garden, this one too.
    const left = weather.map((_, w) => waterAt(w, config) / config.weeklyWater)
    const tap = left.map((share) => share * garden.lawn)
    return { left, tap, weeks: growLawn(weather, garden.latitude, garden.beds, tap), enough: justEnough(weather, garden.latitude, garden.beds), area: lawnArea(garden.beds) }
  }, [weather, config, garden.latitude, garden.beds, garden.lawn])

  const time = picked ?? (garden.startedOn === null ? OPENS : Math.max(0, climate?.now ?? 0)) + MORNING
  const [day, hour] = [Math.floor(time), (time % 1) * 24]
  const week = Math.floor(day / 7)
  const running = playing && time < LAST
  /** Too quick to see each night, so the sun just sweeps over. */
  const quick = running && speed >= 1
  useEffect(() => {
    if (!running) return
    const tick = setTimeout(() => setTime(Math.min(LAST, time + (speed * TICK) / 1000)), TICK)
    return () => clearTimeout(tick)
  }, [running, time, speed])
  useEffect(() => {
    if (!speech) return
    const done = setTimeout(() => setSpeech(null), 3800)
    return () => clearTimeout(done)
  }, [speech])

  useEffect(() => {
    if (!news) return
    const done = setTimeout(() => setNews(null), 9000)
    return () => clearTimeout(done)
  }, [news])

  const mode: Mode = comparing ? 'same' : garden.watering.control === 'manual' ? 'you' : 'plants'
  const layout = outcome?.[mode].layout ?? garden.plants
  const season = outcome?.[mode]
  const asked = useMemo(() => (season && config && weather ? { season, config, weather, beds: garden.beds, week, hose: HOSES[mode], canWait: garden.startedOn !== null && !garden.troubles.length } : null), [season, config, weather, garden.beds, week, mode, garden.startedOn, garden.troubles])
  const rescue = useRescue(asked, !busy)
  const setting = useMemo(() => weather && { latitude: garden.latitude, weather, things: garden.things }, [weather, garden.latitude, garden.things])
  const deaths = useMemo(() => (season && setting ? deathsIn(season, setting) : []), [season, setting])
  const dying = deaths.filter((d) => d.week < SEASON).length
  /** Saving plants comes first. Other ideas wait until nobody is dying, or the harvest is in. */
  const saving = dying > 0 && week < SEASON
  const advice = useAdvice(asked, !running && !busy && !saving)
  const sky = useMemo(() => config && weatherOn(config, day), [config, day])
  const rivals = useMemo(() => (season && weather ? rivalries(season.weeks[week].plants, weather[week], garden.latitude) : []), [season, weather, week, garden.latitude])

  const openDrawer = (id: DrawerName | 'look') => {
    const next = id === 'look' || id === drawer ? null : id
    setDrawer(next)
    setTool(next === 'water' ? { do: 'pour', litres: 3 } : LOOK)
    if (next && view !== 'garden' && view !== 'water') setView('garden')
  }
  const drop = () => { setTool(LOOK); setDrawer(null) }
  const play = () => { if (!running && time >= LAST) setTime(0); setPlaying(!running) }
  const remove = (id: string) => { removeAny(garden, layout, id); setSelected(null); setNews('Removed.') }

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return
    const mod = e.ctrlKey || e.metaKey
    const onButton = e.target instanceof HTMLElement && e.target.closest('button, a, [role=slider]')
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
    else if (mod || e.altKey) return
    else if (e.key === 'Escape') drop()
    else if (e.key === 'Delete' && selected && selected !== LAWN_ID) remove(selected)
    else if (e.code === 'Space' && view !== 'fly' && !onButton) { e.preventDefault(); play() }
    else {
      const item = RAIL.find((r) => r.key === e.key)
      if (item) openDrawer(item.id)
    }
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e)
    addEventListener('keydown', listen)
    return () => removeEventListener('keydown', listen)
  }, [])
  const pick = useCallback((id: string) => { hot.id = ''; setSelected((s) => (s === id ? s : id)) }, [])

  if (!outcome || !season || !config || !climate || !weather || !setting || !sky || !lawn) return null

  // Decisions are made once a week. Where the plants stand is worked out for the hour on the clock.
  const result = { ...season.weeks[week], plants: plantsAt(season, time, deaths, setting) }
  const names = { ...namesOf(season.layout), [LAWN_ID]: 'Lawn' }
  const dark = asleep || (!quick && sunAt(garden.latitude, weather[week].dayOfYear, hour).altitude < DUSK)
  const everyone = withLawn({ ...season, weeks: season.weeks.with(week, result) }, lawn.weeks, lawn.tap)
  const { sprinklers, byHand, cans } = garden.watering
  const usual = usualCan(garden, layout.length)
  const plant = everyone.weeks[week].plants.find((p) => p.id === selected)
  const sprinkler = sprinklers.find((s) => s.id === selected)
  const thing = garden.things.find((t) => t.id === selected)
  const you = mode === 'you'
  const start = garden.startedOn ?? DEMO_START
  const began = new Date(start)
  const goTo = (to: number) => { setPlaying(false); setTime(to) }
  const showDeath = (d: Death) => { goTo(Math.min(LAST, d.time + 1 / 24)); setSelected(d.id) }

  // Planting something does not water it. Say so when no sprinkler gets there.
  const warnIfDry = (spot: Position) => {
    if (!byHand && !sprinklers.some((s) => reaches(s, spot))) setNews('No sprinkler reaches that spot. Move one closer, or water it by hand.')
  }
  const use = (spot: Position) => {
    if (tool.do === 'pour') updateGarden({ pours: [...garden.pours, { week, litres: tool.litres, ...spot }] })
    else if (tool.do === 'plant' && layout.length < MAX_PLANTS) {
      setSelected(plantHere(garden, layout, tool.species, spot))
      warnIfDry(spot)
    }
    else if (tool.do === 'sprinkler') { setSelected(addSprinkler(garden, tool.kind, spot)); setTool(LOOK) }
    else if (tool.do === 'thing') { setSelected(addThing(garden, tool.kind, spot)); setTool(LOOK) }
  }
  const setMode = (m: Mode) => {
    setComparing(m === 'same')
    if (m === 'same') return
    const control = m === 'you' ? 'manual' : 'auto'
    if (control === garden.watering.control) return
    // Everyone stays where they are, so you and the plants play the same garden.
    if (m === 'you') updateGarden({ plants: outcome.plants.layout, canMove: false, watering: { ...garden.watering, control } })
    else water(garden, { control })
  }
  const trouble = (kind: TroubleKind) => {
    updateGarden({ troubles: [...garden.troubles, newTrouble(kind, day, climate.now, WEEKS)] })
    setEditing(garden.troubles.length)
    setPlaying(false)
  }
  const common = { garden, tool, onTool: setTool }

  const set = you ? (byHand ? layout.reduce((t, p) => t + (cans[p.id] ?? usual), 0) : 0) + sprinklers.reduce((t, s) => t + s.litres, 0) : 0
  const apply = ({ later, ...change }: Change) => {
    const startedOn = later && garden.startedOn ? new Date(began.getTime() + later * 7 * 86_400_000).toISOString().slice(0, 10) : garden.startedOn
    updateGarden({ plants: layout, canMove: false, startedOn, ...change })
    if (later) setTime(null)
  }
  const save = () => {
    if (!rescue) return
    apply(rescue.change)
    setSelected(null)
    const { after } = rescue, saved = savedBy(rescue)
    setNews(after.dies ? `Saved ${saved} plants. ${after.dies} still won’t make it.` : 'Done. Everyone makes it to the harvest now.')
  }

  return (
    <Tooltip.Provider delayDuration={250}>
      <main className="garden" data-busy={busy} data-night={dark} data-tray={drawer !== null}>
        {view === 'photo' && garden.photo ? (
          <CameraView photo={garden.photo} spots={garden.spots} result={result} names={names} selected={plant?.id ?? null} onSelect={pick} />
        ) : <Scene
          shot={view === 'photo' ? 'garden' : view} beds={garden.beds} plants={result.plants} names={names} litres={result.litres} flows={result.flows}
          weather={sky} lawn={lawn.weeks[week]} dry={result.supply < config.weeklyWater * 0.8} dryness={driedOut(season.weeks, weather, config.weeklyWater, time)} hour={hour} latitude={garden.latitude}
          selected={selected} speech={speech} asleep={dark} quick={quick} dancing={party === 'dance'} shower={party === 'rain'}
          onSelect={pick} onView={setView} onSay={(id, text) => setSpeech({ id, text })} onSecret={discover}
          onMove={(id, to) => { movePlant(layout, id, to); warnIfDry(to) }}
          tool={tool} showWater={drawer === 'sprinklers' || drawer === 'water'} aiming={drawer === 'sprinklers'} onUse={use} sprinklers={sprinklers} runs={result.runs} cans={byHand ? result.cans : undefined} rivals={rival ? [rival] : plant ? rivals.filter((r) => r.hurts && (r.loser === plant.id || r.taker === plant.id)).slice(0, 3) : []} things={garden.things}
          onMoveProp={(id, to) => (garden.things.some((t) => t.id === id) ? moveThing(garden, id, to) : changeSprinkler(garden, id, to))}
          covered={{ left: 0, right: wide() ? SIDE_WIDE : 0, bottom: drawer ? TRAY_HIGH : 0 }}
        />}

        <TopBar
          garden={garden} climate={climate} outcome={outcome} mode={mode} busy={busy} why={dying ? <Alarm dies={dying} rescue={rescue} onSave={save} /> : whyLost(season, weather, names) ?? difference(outcome)} onMode={setMode}
          onReset={() => { updateGarden(DEMO); setSelected(null); setTime(null); setComparing(false); setView('garden'); drop(); setNews('Back to the demo garden.') }}
        />

        {drawer && (
          <section className="panel tray" key={drawer} aria-label={RAIL.find((r) => r.id === drawer)!.name}>
            <CloseTray onClose={drop} />
            {drawer === 'plant' && <PlantTray {...common} layout={layout} onBest={(s) => setSelected(plantHere(garden, layout, s))} onNews={(text) => { setNews(text); setSelected(null) }} />}
            {drawer === 'water' && <PourTray {...common} />}
            {drawer === 'sprinklers' && <SprinklerTray {...common} />}
            {drawer === 'things' && <ThingTray {...common} />}
            {drawer === 'weather' && <WeatherTray hour={Math.min(23, Math.round(hour))} onHour={(h) => goTo(day + h / 24)} onTrouble={trouble} troubles={garden.troubles} start={began} onEdit={setEditing} />}
            {drawer === 'views' && <ViewTray view={view} hasPhoto={garden.photo !== null} onView={setView} />}
          </section>
        )}

        <nav className="panel dock" aria-label="Tools">
          {RAIL.map(({ id, name, icon: Icon, key }) => (
            <button key={id} type="button" aria-keyshortcuts={key} aria-pressed={id === 'look' ? drawer === null : drawer === id} onClick={() => openDrawer(id)}>
              <Icon size={22} strokeWidth={1.9} />{name}
            </button>
          ))}
        </nav>

        {plant ? (
          <AgentPanel
            season={everyone} week={week} id={plant.id} names={names} weather={weather[week]} troubles={garden.troubles} onSay={(text) => setSpeech({ id: plant.id, text })} onBack={() => setSelected(null)}
            death={deaths.find((d) => d.id === plant.id)} start={began} time={time} onDeath={showDeath}
            head={mode === 'plants' && AGENTS !== 'bids' && plant.id !== LAWN_ID ? { config, season } : undefined}
            lawn={plant.id === LAWN_ID ? { litres: garden.lawn, onLitres: (l) => updateGarden({ lawn: l }), enough: lawn.enough, area: lawn.area, garden: garden.weeklyWater, left: lawn.left[week] } : undefined}
            onRemove={layout.length > 1 && plant.id !== LAWN_ID ? () => remove(plant.id) : undefined}
            can={you && byHand && plant.id !== LAWN_ID ? {
              litres: cans[plant.id] ?? usual,
              onLitres: (l) => water(garden, { cans: { ...cans, [plant.id]: l } }),
            } : undefined}
            dryspot={!byHand && plant.id !== LAWN_ID && !sprinklers.some((s) => reaches(s, plant))}
            rivals={rivals.filter((r) => r.loser === plant.id || r.taker === plant.id).slice(0, 3)}
            onPour={plant.id === LAWN_ID ? undefined : (l) => { showPour(plant.x, plant.z, l); updateGarden({ pours: [...garden.pours, ...inGoes(plant, l).map((litres) => ({ week, litres, x: plant.x, z: plant.z }))] }) }}
          />
        ) : sprinkler ? (
          <SprinklerPanel garden={garden} sprinkler={sprinkler} result={result} weather={weather[week]} names={names} you={you} onGone={() => setSelected(null)} />
        ) : thing ? (
          <ThingPanel garden={garden} thing={thing} layout={layout} names={names} onGone={() => setSelected(null)} />
        ) : (
          <Overview
            result={result} date={`${dayName(began, time)}, ${hourName(began, time)}`} planted={garden.startedOn ? dayName(began, 0) : undefined}
            todo={<>
              {you && <YourTaps garden={garden} layout={layout} usual={usual} asked={set} supply={result.supply} />}
              <Losses deaths={deaths} plants={season.layout} names={names} start={began} time={time} onGo={showDeath} />
              {saving
                ? <SaveThem rescue={rescue} names={names} start={began} onSave={save} />
                : <NextSteps
                    ideas={advice.ideas} busy={advice.busy} harvest={harvestOf(season, seasonEnd(week, WEEKS))} names={names} start={began}
                    onDo={({ change }, title) => { apply(change); setNews(`Done: ${title[0].toLowerCase()}${title.slice(1)}.`) }}
                  />}
              <WaterPlan beds={garden.beds} sprinklers={sprinklers} byHand={byHand} result={result} weather={weather[week]} names={names} selected={selected} onSelect={pick} />
              <Rivals rivals={rivals} plants={season.layout} names={names} shown={rival} onShow={setRival} onSelect={(id) => { setRival(null); pick(id) }} />
            </>}
            everyone={<Everyone result={result} names={names} lawn={lawn.weeks[week]} onSelect={pick} />}
          />
        )}

        {set > result.supply + 0.5 && (
          <p className="notice" role="status">You asked for {set.toFixed(0)} L but there’s only {result.supply.toFixed(0)} L, so everyone gets {Math.round((result.supply / set) * 100)}% of it.</p>
        )}
        {view === 'fly' && (
          <button
            type="button" className="thrust" aria-label="Fly forward"
            onPointerDown={() => { push.forward = 1 }} onPointerUp={() => { push.forward = 0 }} onPointerLeave={() => { push.forward = 0 }}
          ><ArrowUp size={26} /></button>
        )}
        <Arrival troubles={garden.troubles} day={day} />

        <Timeline
          start={began} time={time} onTime={goTo} playing={running} onPlay={play}
          speed={speed} onSpeed={setSpeed} now={climate.now} known={climate.known} weather={weather} shown={season} same={outcome.same}
          deaths={deaths} names={names} onDeath={showDeath}
          troubles={garden.troubles} onTroubles={(troubles) => updateGarden({ troubles })} open={editing} onOpen={setEditing}
        />
        {garden.startedOn && garden.troubles.length > 0 && <WhatIf place={garden.place.split(',')[0]} troubles={garden.troubles} onRemove={() => updateGarden({ troubles: [] })} />}
        {news ? <p className="news" role="status">{news}<button type="button" onClick={() => { undo(); setNews(null) }}>Undo</button></p>
          : climate.note && climate.note !== read && <p className="news" role="status">{climate.note}<button type="button" onClick={() => setRead(climate.note!)}>OK</button></p>}
        {toast && <p className="toast" role="status">{toast}</p>}
      </main>
    </Tooltip.Provider>
  )
}
