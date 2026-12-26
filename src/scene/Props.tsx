import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { CatmullRomCurve3, Group, InstancedMesh, MathUtils, Mesh, MeshStandardMaterial, Object3D, TubeGeometry, Vector3 } from 'three'
import { MOTION } from '../motion.ts'
import type { Bed } from '../sim/beds.ts'
import type { Position, Sprinkler, SprinklerKind, Thing, ThingKind, WeatherWeek } from '../sim/types.ts'
import { LAWN, groundAt } from './ground.ts'
import { pin, type LabelBoard } from './labels.tsx'
import { cutFor, cutting, type Cut } from './cut.ts'
import type { Shelters } from './roofs.ts'
import { Movable } from './Movable.tsx'

const URL = '/models/props.glb'
const WATER = '#1677d2'
const dummy = new Object3D()

function useProp(name: string) {
  const { scene } = useGLTF(URL)
  return useMemo(() => {
    const source = scene.getObjectByName(name)
    if (!source) throw new Error(`No model for ${name}`)
    const copy = source.clone(true)
    copy.position.set(0, 0, 0)
    copy.traverse((o) => {
      if (!(o instanceof Mesh)) return
      o.castShadow = o.receiveShadow = true
      o.raycast = () => {}
    })
    return copy
  }, [scene, name])
}

const SIZES: Record<Exclude<SprinklerKind, 'hose'> | ThingKind, [number, number, number]> = {
  rotor: [0.24, 0.34, 0.24], spray: [0.16, 0.18, 0.16], olla: [0.18, 0.14, 0.18],
  mulch: [0.8, 0.06, 0.8], drain: [1, 0.06, 0.24], shade: [1.1, 0.1, 1.1], cover: [1.1, 0.1, 0.9], windbreak: [1.2, 0.9, 0.14], barrel: [0.6, 0.95, 0.6],
  gnome: [0.22, 0.38, 0.22], lamp: [0.22, 0.58, 0.22], stones: [0.9, 0.08, 0.35], bath: [0.46, 0.72, 0.46],
}

function Model({ name, lit }: { name: string; lit?: boolean }) {
  const model = useProp(name)
  const glow = useMemo(() => {
    const part = model.getObjectByName(`${name}_glow`)
    const mesh = part instanceof Mesh ? part : part?.children.find((c) => c instanceof Mesh) as Mesh | undefined
    if (mesh) mesh.material = (mesh.material as MeshStandardMaterial).clone()
    return mesh?.material as MeshStandardMaterial | undefined
  }, [model, name])
  useFrame((_, delta) => {
    if (glow) glow.emissiveIntensity = MathUtils.lerp(glow.emissiveIntensity, lit ? 6 : 0.15, 1 - Math.exp(-delta * 3))
  })
  return (
    <>
      <primitive object={model} />
      {lit && name === 'lamp' && <pointLight position={[0, 0.45, 0]} color="#ffc777" intensity={1.6} distance={3} decay={1.8} />}
    </>
  )
}

export function Things({ things, beds, selected, locked, night, onSelect, onMove, onHold }: {
  things: Thing[]; beds: Bed[]; selected: string | null; locked: boolean; night: boolean
  onSelect: (id: string) => void; onMove: (id: string, to: Position) => void; onHold: (id: string, at: Position | null) => void
}) {
  return things.map((t) => (
    <Movable key={t.id} at={t} beds={beds} size={SIZES[t.kind]} locked={locked} onSelect={() => onSelect(t.id)} onMove={(to) => onMove(t.id, to)} onHold={(at) => onHold(t.id, at)}>
      {/* Covers and sails that touch are one roof, so those are drawn together in Shelters.tsx. */}
      {t.kind !== 'cover' && t.kind !== 'shade' && <Model name={t.kind} lit={night} />}
      {t.id === selected && <Ring radius={Math.max(SIZES[t.kind][0], SIZES[t.kind][2]) / 2 + 0.06} />}
    </Movable>
  ))
}

export function Ring({ radius, color = '#ffffff' }: { radius: number; color?: string }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.03}>
      <ringGeometry args={[radius, radius + 0.028, 72]} />
      <meshBasicMaterial color={color} />
    </mesh>
  )
}

/** The ground a sprinkler wets, drawn over everything so it is easy to aim. */
export function Reach({ kind, reach, strong }: { kind: SprinklerKind; reach: number; strong: boolean }) {
  const looks = { color: WATER, transparent: true, depthTest: false, depthWrite: false } as const
  if (kind === 'hose') {
    return (
      <mesh rotation-x={-Math.PI / 2} position-y={0.035} renderOrder={2}>
        <planeGeometry args={[reach * 2 + 0.14, 0.28]} />
        <meshBasicMaterial {...looks} opacity={strong ? 0.4 : 0.16} />
      </mesh>
    )
  }
  return (
    <group rotation-x={-Math.PI / 2} position-y={0.035}>
      <mesh renderOrder={2}><circleGeometry args={[reach, 72]} /><meshBasicMaterial {...looks} opacity={strong ? 0.24 : 0.1} /></mesh>
      <mesh renderOrder={2}><ringGeometry args={[reach - 0.018, reach, 96]} /><meshBasicMaterial {...looks} opacity={strong ? 0.95 : 0.45} /></mesh>
    </group>
  )
}

/** A soaker hose lying across the soil in lazy curves. */
function Hose({ reach }: { reach: number }) {
  const tube = useMemo(() => {
    const points = Array.from({ length: 13 }, (_, i) => new Vector3((i / 6 - 1) * reach, 0.018, Math.sin(i * 1.9) * 0.035))
    return new TubeGeometry(new CatmullRomCurve3(points), 90, 0.016, 8)
  }, [reach])
  return (
    <group>
      <mesh geometry={tube} castShadow receiveShadow><meshStandardMaterial color="#23262a" roughness={0.95} /></mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * reach, 0.018, Math.sin((s < 0 ? 0 : 12) * 1.9) * 0.035]} rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.023, 0.023, 0.05, 14]} /><meshStandardMaterial color="#c8963e" metalness={0.8} roughness={0.35} />
        </mesh>
      ))}
    </group>
  )
}

const DROPS = 280
const lens = new Vector3()
const UP = new Vector3(0, 1, 0)
const heading = new Vector3()
const before = new Vector3()
const roll = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
/** How long a drop shows as a streak, in shares of its flight. */
const BLUR = 0.055
const HEAD: Record<SprinklerKind, number> = { rotor: 0.27, spray: 0.12, hose: 0.03, olla: 0.02 }

/** Drops in the air. They fly as far as the sprinkler reaches, so what you see is what the garden gets. */
function Spray({ sprinkler: s, ran, wind, spin, drop, cut }: {
  sprinkler: Sprinkler; ran: number; wind: number; spin: React.RefObject<Object3D | undefined>; drop: number; cut: Cut | null
}) {
  const drops = useRef<InstancedMesh>(null)
  const count = MOTION && ran > 0.05 ? Math.round(MathUtils.clamp(60 + ran * 6, 60, DROPS)) : 0
  useFrame(({ clock, camera }) => {
    if (!drops.current) return
    const t = clock.elapsedTime
    drops.current.worldToLocal(lens.copy(camera.position))
    const turn = t * 1.7
    if (spin.current && count) spin.current.rotation.y = -turn
    for (let i = 0; i < count; i++) {
      const lasts = s.kind === 'hose' ? 0.9 : 0.45 + s.reach * 0.28
      const age = ((t + roll(i) * lasts) % lasts) / lasts
      const shot = Math.floor((t + roll(i) * lasts) / lasts)
      const r = Math.sqrt(roll(i * 7 + shot)) * s.reach
      if (s.kind === 'hose') {
        const along = (roll(i * 3 + shot) * 2 - 1) * s.reach
        const side = (roll(i * 5 + shot) - 0.5) * 0.26 * age
        dummy.position.set(along, 0.03 + Math.sin(age * Math.PI) * 0.035, side)
      } else {
        // The rotor throws two jets that sweep round. The spray head goes every way at once.
        const born = turn - age * lasts * 1.7
        const a = s.kind === 'rotor' ? born + (i % 2) * Math.PI + (roll(i * 11 + shot) - 0.5) * 0.35 : roll(i * 13 + shot) * Math.PI * 2
        const place = (v: Vector3, when: number) => v.set(
          Math.cos(a) * r * when + wind * when * when * 0.7,
          HEAD[s.kind] * (1 - when) + Math.sin(when * Math.PI) * (0.12 + r * 0.32) - drop * when,
          Math.sin(a) * r * when,
        )
        place(dummy.position, age)
        heading.subVectors(place(before, age + BLUR), dummy.position)
      }
      const thick = (s.kind === 'hose' ? 0.006 : 0.0034) * (0.7 + roll(i + 3) * 0.7)
      if (s.kind === 'hose') dummy.scale.setScalar(thick)
      else {
        const long = heading.length()
        dummy.quaternion.setFromUnitVectors(UP, heading.divideScalar(long || 1))
        dummy.scale.set(thick, Math.max(thick, long * 0.6), thick)
      }
      // One that flies past a plant's eye would fill the picture.
      dummy.scale.multiplyScalar(MathUtils.smoothstep(dummy.position.distanceTo(lens), 0.2, 1.1))
      dummy.updateMatrix()
      drops.current.setMatrixAt(i, dummy.matrix)
    }
    drops.current.count = count
    drops.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={drops} args={[undefined, undefined, DROPS]} frustumCulled={false}>
      <sphereGeometry args={[1, 8, 6]} />
      <meshStandardMaterial
        key={cut?.key} color="#f2faff" emissive="#9fd0f5" emissiveIntensity={0.5} roughness={0.05} transparent opacity={0.72} depthWrite={false}
        {...(cut && { onBeforeCompile: (shader) => cutting(shader, cut), customProgramCacheKey: () => 'spray cut' })}
      />
    </instancedMesh>
  )
}

function SprinklerModel({ sprinkler: s, ran, wind, onBed, cut }: { sprinkler: Sprinkler; ran: number; wind: number; onBed: boolean; cut: Cut | null }) {
  const spin = useRef<Object3D | undefined>(undefined)
  return (
    <group rotation-y={s.turn ?? 0}>
      {s.kind === 'hose' ? <Hose reach={s.reach} /> : <Head kind={s.kind} spin={spin} />}
      {s.kind !== 'olla' && <Spray sprinkler={s} ran={ran} wind={wind} spin={spin} drop={onBed ? 0 : LAWN} cut={cut} />}
    </group>
  )
}

function Head({ kind, spin }: { kind: SprinklerKind; spin: React.RefObject<Object3D | undefined> }) {
  const model = useProp(kind)
  return <primitive object={model} ref={(g: Group | null) => { spin.current = g?.getObjectByName(`${kind}_spin`) }} />
}

export function Sprinklers({ sprinklers, beds, shelters, runs, weather, selected, locked, showReach, board, onSelect, onMove }: {
  sprinklers: Sprinkler[]; beds: Bed[]; shelters: Shelters; runs: Record<string, number>; weather: WeatherWeek; selected: string | null; locked: boolean; showReach: boolean; board: LabelBoard
  onSelect: (id: string) => void; onMove: (id: string, to: Position) => void
}) {
  return sprinklers.map((s) => (
    <Movable
      key={s.id} at={s} beds={beds} locked={locked} size={s.kind === 'hose' ? [Math.min(0.6, s.reach), 0.09, 0.2] : SIZES[s.kind]}
      onSelect={() => onSelect(s.id)} onMove={(to) => onMove(s.id, to)}
    >
      <SprinklerModel sprinkler={s} ran={runs[s.id] ?? 0} wind={weather.wind ?? 0} onBed={groundAt(s, beds) === 0} cut={cutFor(s, shelters)} />
      <object3D ref={pin(board.points, s.id)} position-y={0.36} />
      {(showReach || s.id === selected) && <group rotation-y={s.turn ?? 0}><Reach kind={s.kind} reach={s.reach} strong={s.id === selected} /></group>}
    </Movable>
  ))
}

/** What is about to be put down, following the pointer. */
export function PropGhost({ name }: { name: string }) {
  return name === 'hose' ? <Hose reach={0.8} /> : <Model name={name} />
}
