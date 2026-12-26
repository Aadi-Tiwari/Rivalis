import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Box3, Mesh, Vector3, type Group, type Material, type Object3D } from 'three'
import type { Bed } from '../sim/beds.ts'
import { pourAt, puddleRadius, rootRadius } from '../sim/pour.ts'
import { SPECIES } from '../sim/species.ts'
import { gapAt } from '../sim/spot.ts'
import { SPRINKLERS, coverage } from '../sim/sprinklers.ts'
import { radiusOf } from '../sim/sun.ts'
import { THINGS, clearOf } from '../sim/things.ts'
import type { PlantState, Position, SpeciesId, Thing, WeatherWeek } from '../sim/types.ts'
import { waterNeed } from '../story.ts'
import type { Tool } from '../ui/tools.ts'
import { LAWN, groundAt, insideYard, yardOf } from './ground.ts'
import { hot } from './labels.tsx'
import { modelUrl } from './models.ts'
import { PropGhost, Reach, Ring } from './Props.tsx'
import { sheltersOf } from './roofs.ts'
import { Safe } from './Safe.tsx'
import { Roofs } from './Shelters.tsx'

const GOOD = '#ffffff'
const TIGHT = '#ff5a36'
const WATER = '#1677d2'

/** Half see-through, so nobody mistakes a preview for something already planted. */
function ghostly(root: Object3D) {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    o.raycast = () => {}
    const fade = (m: Material) => Object.assign(m.clone(), { transparent: true, opacity: 0.5 })
    o.material = Array.isArray(o.material) ? o.material.map(fade) : fade(o.material)
  })
}

function Ghostly({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null)
  useLayoutEffect(() => { if (group.current) ghostly(group.current) }, [])
  return <group ref={group}>{children}</group>
}

/** The full-grown plant, so you can see how much room it will take. */
function GhostPlant({ species }: { species: SpeciesId }) {
  const { scene } = useGLTF(modelUrl(species))
  const model = useMemo(() => {
    const copy = scene.getObjectByName(`${species}_s3`)!.clone(true)
    copy.position.set(0, 0, 0)
    ghostly(copy)
    copy.scale.multiplyScalar(SPECIES[species].maxHeight / new Box3().setFromObject(copy).getSize(new Vector3()).y)
    return copy
  }, [scene, species])
  return <primitive object={model} />
}

/** Turns a pointer over the ground into a spot, shows what would happen there, and does it on click. */
export function GroundTool({ tool, beds, plants, things, weather, onUse, onAim }: {
  tool: Exclude<Tool, { do: 'look' }>; beds: Bed[]; plants: PlantState[]; things: Thing[]; weather: WeatherWeek
  onUse: (spot: Position) => void; onAim: (spot: Position | null) => void
}) {
  const [spot, setSpot] = useState<Position | null>(null)
  const aim = (s: Position | null) => { setSpot(s); onAim(s) }
  useEffect(() => () => onAim(null), [onAim])
  const onSoil = tool.do === 'plant' || tool.do === 'pour'
  const { back, front, side } = yardOf(beds)

  const reached = !spot ? {} : tool.do === 'pour' ? pourAt(plants, spot, tool.litres).to
    : tool.do === 'sprinkler' ? coverage({ id: '?', kind: tool.kind, reach: SPRINKLERS[tool.kind].reach, litres: 0, ...spot }, plants, weather).to : {}
  const roof = spot && tool.do === 'thing' && (tool.kind === 'cover' || tool.kind === 'shade') ? sheltersOf([...things, { id: '?', kind: tool.kind, ...spot }], plants, beds) : null
  const helps = tool.do === 'thing' ? THINGS[tool.kind].reach : undefined
  const taken = spot && tool.do === 'thing' && things.some((t) => Math.hypot(t.x - spot.x, t.z - spot.z) < 0.35)
  const lit = plants.filter((p) => (reached[p.id] ?? 0) > 0.005 || (spot && helps && Math.hypot(p.x - spot.x, p.z - spot.z) <= helps))

  const plane = (key: string, x: number, y: number, z: number, w: number, d: number) => (
    <mesh
      key={key} rotation-x={-Math.PI / 2} position={[x, y, z]}
      onPointerMove={(e) => {
        e.stopPropagation()
        const at = insideYard({ x: Math.round(e.point.x * 50) / 50, z: Math.round(e.point.z * 50) / 50 }, beds)
        aim(tool.do === 'thing' ? clearOf(tool.kind, at, plants) : at)
      }}
      onPointerOut={() => aim(null)}
      onClick={(e) => { e.stopPropagation(); if (e.delta < 6) onUse(insideYard({ x: e.point.x, z: e.point.z }, beds)) }}
    >
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial visible={false} />
    </mesh>
  )

  return (
    <group>
      {beds.map((b) => plane(`bed${b.z}`, b.x, 0.02, b.z, b.width, b.depth))}
      {!onSoil && plane('lawn', 0, LAWN, (back + front) / 2, side * 2, front - back)}
      {spot && (
        <group position={[spot.x, groundAt(spot, beds), spot.z]}>
          <Safe key={tool.do === 'plant' ? tool.species : tool.do}><Suspense fallback={null}>
            {tool.do === 'plant' && <GhostPlant species={tool.species} />}
            {(tool.do === 'sprinkler' || (tool.do === 'thing' && !roof)) && <Ghostly key={tool.kind}><PropGhost name={tool.kind} /></Ghostly>}
          </Suspense></Safe>
          {tool.do === 'plant' && <Ring radius={SPECIES[tool.species].maxRadius} color={gapAt(spot, tool.species, plants) < 0 ? TIGHT : GOOD} />}
          {tool.do === 'pour' && (
            <mesh rotation-x={-Math.PI / 2} position-y={0.03}>
              <circleGeometry args={[puddleRadius(tool.litres), 48]} />
              <meshBasicMaterial color={WATER} transparent opacity={0.55} depthTest={false} />
            </mesh>
          )}
          {tool.do === 'sprinkler' && <Reach kind={tool.kind} reach={SPRINKLERS[tool.kind].reach} strong />}
          {helps && <Ring radius={helps} color="#ffd23f" />}
          {taken && <Ring radius={0.3} color={TIGHT} />}
        </group>
      )}
      {roof && <Safe><Suspense fallback={null}><Ghostly><Roofs shelters={roof} only="?" /></Ghostly></Suspense></Safe>}
      {lit.map((p) => (
        <mesh key={p.id} rotation-x={-Math.PI / 2} position={[p.x, 0.04, p.z]} renderOrder={3}>
          <ringGeometry args={[Math.max(0.1, rootRadius(p)), Math.max(0.1, rootRadius(p)) + 0.035, 40]} />
          <meshBasicMaterial color={tool.do === 'thing' ? '#ffd23f' : WATER} depthTest={false} />
        </mesh>
      ))}
    </group>
  )
}

/** Rings the plant that is pointed at anywhere on the page, so a row in a list can be found in the garden. */
export function PointedAt({ plants }: { plants: PlantState[] }) {
  const ring = useRef<Group>(null)
  useFrame(({ clock }) => {
    const p = hot.id ? plants.find((x) => x.id === hot.id) : undefined
    if (!ring.current) return
    ring.current.visible = p !== undefined
    if (!p) return
    ring.current.position.set(p.x, 0.05, p.z)
    ring.current.scale.setScalar(Math.max(0.16, radiusOf(p) * 1.05) * (1 + Math.sin(clock.elapsedTime * 5) * 0.03))
  })
  return (
    <group ref={ring} visible={false}>
      <mesh rotation-x={-Math.PI / 2} renderOrder={5}><ringGeometry args={[1, 1.14, 64]} /><meshBasicMaterial color="#ffffff" depthTest={false} transparent opacity={0.95} /></mesh>
    </group>
  )
}

const NEED_COLORS = { enough: '#2f9be8', short: '#ff5a36', much: '#7a4fd0', dead: '#8b8f90' }

/** A dial round every plant: a full circle means it drank all it wanted. */
export function NeedRings({ plants }: { plants: PlantState[] }) {
  return plants.filter((p) => p.alive).map((p) => {
    const { state, met } = waterNeed(p)
    const r = Math.max(0.12, rootRadius(p))
    return (
      <group key={p.id} position={[p.x, 0.045, p.z]} rotation-x={-Math.PI / 2}>
        <mesh renderOrder={3}><ringGeometry args={[r, r + 0.045, 56]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.55} depthTest={false} /></mesh>
        <mesh renderOrder={4}>
          <ringGeometry args={[r, r + 0.045, 56, 1, Math.PI / 2 - met * Math.PI * 2, met * Math.PI * 2]} />
          <meshBasicMaterial color={NEED_COLORS[state]} depthTest={false} />
        </mesh>
      </group>
    )
  })
}
