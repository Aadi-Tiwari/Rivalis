import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import {
  Color, CustomBlending, GreaterDepth, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, OneFactor, PlaneGeometry, ShaderMaterial, ZeroFactor, type BufferGeometry,
} from 'three'
import { MOTION } from '../motion.ts'
import type { Bed } from '../sim/beds.ts'
import type { WeatherWeek } from '../sim/types.ts'
import { leafy, woody } from './crown.ts'
import { GATE, LAWN, fenceOf, outside, type Fenced } from './ground.ts'
import { haze } from './haze.ts'
import { dialsOf, follow, newMood } from './mood.ts'
import { Drips, LostLeaves, Puddles } from './Shed.tsx'

const URL = '/models/trees.glb'
useGLTF.preload(URL)

const dummy = new Object3D()
const tint = new Color()
const roll = (n: number) => { const v = Math.sin(n * 91.7 + 4.1) * 43758.5453; return v - Math.floor(v) }
const KINDS = ['oak', 'linden', 'maple', 'birch'] as const
const SHRUBS = ['bush', 'shrub'] as const

export interface Spot { x: number; z: number; turn: number; size: number; tall: number; shade: string }
export interface Standing { trees: Spot[]; near: Record<string, Spot[]> }

/** Walks once round the yard, `past` metres outside the fence, and stops every `step` metres or so. */
function* round({ back, front, side }: Fenced, past: number, step: number, seed: number) {
  const deep = front - back, wide = side * 2, bend = (Math.PI / 2) * past
  const sides = [wide, bend, deep, bend, wide, bend, deep, bend]
  const all = sides.reduce((a, b) => a + b)
  const count = Math.round(all / step)
  for (let i = 0; i < count; i++) {
    let s = (((i + (roll(seed + i) - 0.5) * 0.55) / count) * all + all) % all
    let k = 0
    while (s > sides[k]) s -= sides[k++]
    const turn = Math.PI * 1.5 + Math.floor(k / 2) * Math.PI / 2
    const corner = [[side, back], [side, front], [-side, front], [-side, back]][Math.floor(k / 2)]
    const a = turn + (k % 2 ? s / past : 0)
    const out = past + (roll(seed + i + 0.4) - 0.5) * 0.9
    const [nx, nz] = [Math.cos(a), Math.sin(a)]
    // Along a straight side the normal stays put and the spot slides. Round a corner it is the other way about.
    const start = k % 2 ? corner : [[-side, back], [side, back], [side, front], [-side, front]][Math.floor(k / 2)]
    const slide = k % 2 ? 0 : s
    yield { i, x: start[0] - nz * slide + nx * out, z: start[1] + nx * slide + nz * out }
  }
}

const onPath = (fence: Fenced, x: number, z: number) => z > fence.front && Math.abs(x) < GATE && z < fence.front + 4.5

/** The leaf pictures are drawn a little dark, so the shaded side has somewhere to go. */
const SUNNY = new Color(1.5, 1.5, 1.12)

const LEAVES = ['#ffffff', '#e4f5d2', '#f7ffd9', '#cfe8c4', '#fff6cc', '#dcf2e4']

/** Every tree and bush: small ones with bushes at the fence, taller ones in rows behind them, so no gap shows the horizon. */
export function plantForest(beds: Bed[], small: boolean): Standing {
  const fence = fenceOf(beds)
  const trees: Spot[] = []
  const near: Record<string, Spot[]> = {}
  const put = (name: string, s: Spot) => { (near[name] ??= []).push(s) }
  const rows = small ? [[1.8, 2.0, 0.72, 1], [3.6, 2.1, 0.84, 0], [6.0, 2.5, 1.0, 0]] : [[1.8, 2.4, 0.7, 1], [3.4, 1.9, 0.8, 1], [5.3, 2.0, 0.92, 0], [7.8, 2.3, 1.08, 0]]
  rows.forEach(([past, step, size, close], r) => {
    for (const { i, x, z } of round(fence, past, step, r * 170 + 9)) {
      const n = r * 400 + i
      if (onPath(fence, x, z)) continue
      const kind = KINDS[Math.floor(roll(n + 0.2) * KINDS.length)]
      const s: Spot = {
        x, z, turn: roll(n + 0.6) * Math.PI * 2, size: size * (0.86 + roll(n + 0.8) * 0.3), tall: 0.92 + roll(n + 0.1) * 0.18,
        shade: LEAVES[Math.floor(roll(n + 0.3) * LEAVES.length)],
      }
      if (r === 0) trees.push(s)
      put(close ? kind : `${kind}_far`, s)
    }
  })
  const hedges = small ? [[1.2, 1.25], [2.8, 1.3]] : [[1.15, 0.95], [2.6, 1.1], [4.5, 1.15]]
  hedges.forEach(([past, step], r) => {
    for (const { i, x, z } of round(fence, past, step, r * 90 + 1000)) {
      const n = r * 300 + i + 5000
      if (onPath(fence, x, z)) continue
      put(SHRUBS[Math.floor(roll(n + 0.2) * 1.6)], {
        x, z, turn: roll(n + 0.6) * Math.PI * 2, size: 0.6 + r * 0.26 + roll(n + 0.8) * (r ? 0.36 : 0.2), tall: 0.85 + roll(n + 0.1) * 0.4,
        shade: LEAVES[Math.floor(roll(n + 0.3) * LEAVES.length)],
      })
    }
  })
  return { trees, near }
}

function Stand({ geometry, material, spots, leaves }: { geometry: BufferGeometry; material: MeshStandardMaterial; spots: Spot[]; leaves: boolean }) {
  const mesh = useRef<InstancedMesh>(null)
  useEffect(() => {
    const m = mesh.current
    if (!m) return
    spots.forEach((s, i) => {
      dummy.position.set(s.x, LAWN, s.z)
      dummy.rotation.set(0, s.turn, 0)
      dummy.scale.set(s.size, s.size * s.tall, s.size)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
      if (leaves) m.setColorAt(i, tint.set(s.shade))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [spots, leaves])
  return <instancedMesh ref={mesh} args={[geometry, material, spots.length]} raycast={() => {}} />
}

/**
 * Soft leaf edges leave the canvas a little see-through there, and the light page behind it would shine through as a pale rim.
 * This makes every spot that something solid has covered opaque again, and touches no colour.
 */
const everywhere = new PlaneGeometry(2, 2)
const seal = new ShaderMaterial({
  vertexShader: 'void main() { gl_Position = vec4(position.xy, .99999, 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.); }',
  transparent: true, depthWrite: false, depthFunc: GreaterDepth,
  blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: ZeroFactor,
})

/** Real trees all the way round the yard. */
export function Forest({ beds, standing, weather, thirst, night, shower }: {
  beds: Bed[]; standing: Standing; weather: WeatherWeek; thirst: number; night: boolean; shower: boolean
}) {
  const { scene } = useGLTF(URL)
  const mood = useMemo(newMood, [])
  const { leaf, bark, stands } = useMemo(() => {
    const meshOf = (name: string) => scene.getObjectByName(name) as Mesh | undefined
    const picture = (meshOf('oak_leaves')!.material as MeshStandardMaterial).map!
    picture.anisotropy = 4
    const leaf = leafy(picture, mood)
    const bark = woody(meshOf('oak_wood')!.material as MeshStandardMaterial, mood)
    const stands = Object.entries(standing.near).flatMap(([name, spots]) => (['leaves', 'wood'] as const).flatMap((part) => {
      const mesh = meshOf(`${name}_${part}`)
      return mesh ? [{ key: `${name}_${part}`, geometry: mesh.geometry, leaves: part === 'leaves', spots }] : []
    }))
    return { leaf, bark, stands }
  }, [scene, standing, mood])

  useFrame(({ clock, camera }, delta) => {
    const ease = 1 - Math.exp(-delta * 3)
    if (MOTION) mood.uTime.value = clock.elapsedTime
    mood.uEye.value.copy(camera.position)
    follow(mood, dialsOf(weather, thirst, night, shower), delta)
    haze.smoke.value = mood.uAsh.value
    haze.from.value = camera.position.length() + 1.5
    leaf.color.lerp(night ? tint.set('#9fb4d8') : SUNNY, ease)
    bark.color.lerp(tint.set(night ? '#9fb0d0' : '#ffffff'), ease)
  })

  return (
    <group>
      {stands.map((s) => <Stand key={s.key} geometry={s.geometry} material={s.leaves ? leaf : bark} spots={s.spots} leaves={s.leaves} />)}
      <Puddles beds={beds} mood={mood} />
      <LostLeaves trees={standing.trees} beds={beds} mood={mood} />
      <Drips trees={standing.trees} mood={mood} />
      <mesh geometry={everywhere} material={seal} frustumCulled={false} renderOrder={-20} raycast={() => {}} />
    </group>
  )
}

/** How bright the ground is, seen from above: soft patches in the lawn, a line under the fence, and shade below the trees. */
export function drawGround(standing: Standing, beds: Bed[], across: number) {
  const fence = fenceOf(beds)
  const SIZE = 1024
  const c = document.createElement('canvas')
  c.width = c.height = SIZE
  const g = c.getContext('2d')!
  const at = (v: number) => (v / across + 0.5) * SIZE
  const unit = SIZE / across
  g.fillStyle = '#4a5a34'
  g.fillRect(0, 0, SIZE, SIZE)
  g.filter = `blur(${unit * 0.9}px)`
  g.fillStyle = '#ffffff'
  g.fillRect(at(-fence.side - 1.1), at(fence.back - 1.1), (fence.side * 2 + 2.2) * unit, (fence.front - fence.back + 2.2) * unit)
  g.fillRect(at(-GATE * 0.8), at(fence.front), GATE * 1.6 * unit, 6 * unit)
  g.filter = 'none'
  const blob = (x: number, z: number, r: number, color: string, strength: number) => {
    const fade = g.createRadialGradient(at(x), at(z), 0, at(x), at(z), r * unit)
    fade.addColorStop(0, color)
    fade.addColorStop(1, `${color}00`)
    g.globalAlpha = strength
    g.fillStyle = fade
    g.fillRect(at(x - r), at(z - r), r * 2 * unit, r * 2 * unit)
  }
  for (let i = 0; i < 260; i++) {
    const [x, z] = [(roll(i + 0.1) - 0.5) * 20, fence.back + roll(i + 0.4) * (fence.front - fence.back)]
    if (outside(fence, x, z) < 0) blob(x, z, 0.35 + roll(i + 0.8) * 0.9, i % 2 ? '#8fb060' : '#ffffff', 0.22)
  }
  for (const spots of Object.values(standing.near)) for (const s of spots) blob(s.x, s.z, s.size * 0.95, '#26331c', 0.36)
  g.globalAlpha = 0.45
  g.strokeStyle = '#33431f'
  g.lineWidth = 0.09 * unit
  g.filter = `blur(${unit * 0.05}px)`
  g.strokeRect(at(-fence.side), at(fence.back), fence.side * 2 * unit, (fence.front - fence.back) * unit)
  return c
}
