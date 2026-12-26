import { Suspense, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  AdditiveBlending, CanvasTexture, Color, Group, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial, Object3D,
  PointLight, Vector3,
} from 'three'
import { MOTION } from '../motion.ts'
import { puddleRadius } from '../sim/pour.ts'
import { clearOver, under, type Shelters } from './roofs.ts'
import type { PlantState, WeatherWeek } from '../sim/types.ts'
import { heightOf } from '../sim/sun.ts'
import { useCreature, type Visitor } from './Creatures.tsx'
import { POUR_LASTS, burst, fx, now, shake, showPour } from './fx.ts'
import { Safe } from './Safe.tsx'

const dummy = new Object3D()
const tint = new Color()
const BITS = 14
const TONES = { leaf: ['#5fae3a', '#8ccf4d', '#3f8a2c'], splash: ['#4aa3ea', '#9fd2fa', '#1677d2'], puff: ['#a88a68', '#cbb395', '#8b6d4c'], spark: ['#ffd23f', '#fff2a8', '#ff9f43'] }
const roll = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }

/** Leaves, drops, dust and sparks that fly out and fall. */
export function Bursts() {
  const mesh = useRef<InstancedMesh>(null)
  useFrame(() => {
    if (!mesh.current) return
    const t0 = now()
    let n = 0
    for (const b of fx.bursts) {
      const t = (t0 - b.at) / 1.1
      if (t > 1) continue
      for (let i = 0; i < BITS; i++) {
        const seed = b.at * 10 + i
        const turn = (i / BITS) * Math.PI * 2 + roll(seed)
        const out = (0.12 + roll(seed + 3) * 0.3) * (1 - (1 - t) ** 2)
        const up = (b.kind === 'puff' ? 0.16 : 0.5) * (0.5 + roll(seed + 7)) * t - (b.kind === 'puff' ? 0.05 : 0.95) * t * t
        dummy.position.set(b.x + Math.cos(turn) * out, Math.max(0.01, b.y + up), b.z + Math.sin(turn) * out)
        dummy.rotation.set(seed + t * 9, turn, t * 7)
        const size = (b.kind === 'puff' ? 0.03 + t * 0.05 : 0.02) * (1 - t) ** 0.6
        if (b.kind === 'leaf') dummy.scale.set(size * 1.7, size * 0.18, size)
        else dummy.scale.setScalar(size * (b.kind === 'puff' ? 1 : 0.75))
        dummy.updateMatrix()
        mesh.current.setMatrixAt(n, dummy.matrix)
        mesh.current.setColorAt(n, tint.set(TONES[b.kind][i % 3]))
        n++
      }
    }
    mesh.current.count = n
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, 24 * BITS]} frustumCulled={false}>
      <icosahedronGeometry args={[1, 1]} />
      <meshStandardMaterial roughness={0.5} />
    </instancedMesh>
  )
}

const STREAM = 46
const ROSE = new Vector3(-0.375, 0.155, 0)

/** A watering can that flies in, tips over the spot you picked and leaves a spreading puddle. */
export function WateringCan({ plants, shelters }: { plants: PlantState[]; shelters: Shelters }) {
  const hang = useRef({ at: 0, side: 1, high: 0.95 })
  const can = useRef<Group>(null)
  const drops = useRef<InstancedMesh>(null)
  const rings = useRef<Group>(null)
  const lastSplash = useRef(0)
  const rose = useMemo(() => new Vector3(), [])

  useFrame(() => {
    const p = fx.pour
    const t = p ? now() - p.at : 99
    const live = p !== null && t < POUR_LASTS
    if (can.current) can.current.visible = live
    if (drops.current) drops.current.visible = live
    if (rings.current) rings.current.visible = p !== null && t < POUR_LASTS + 0.7
    if (!p || !can.current || !drops.current || !rings.current) return

    if (hang.current.at !== p.at) {
      // It comes down on the side with the lower plants, and stays above them and above any roof.
      const over = (side: number) => clearOver(shelters, plants, p.x + Math.min(-0.05, side * 0.8), p.x + Math.max(0.05, side * 0.8), p.z)
      const [right, left] = [over(1), over(-1)]
      hang.current = { at: p.at, side: left < right - 0.05 ? -1 : 1, high: Math.max(0.95, Math.min(left < right - 0.05 ? left : right, 4) + 0.24) }
    }
    const { side, high } = hang.current
    const arrive = MathUtils.smoothstep(t, 0, 0.45)
    const leave = MathUtils.smoothstep(t, POUR_LASTS - 0.45, POUR_LASTS)
    const tip = MathUtils.smoothstep(t, 0.35, 0.75) * (1 - MathUtils.smoothstep(t, POUR_LASTS - 0.75, POUR_LASTS - 0.4))
    if (live) {
      can.current.position.set(p.x + side * 0.52, high + (1 - arrive) * 0.9 + leave * 0.9 + Math.sin(t * 7) * 0.012, p.z)
      can.current.rotation.y = side < 0 ? Math.PI : 0
      can.current.rotation.z = tip * 0.85
      can.current.scale.setScalar(Math.min(arrive, 1 - leave) ** 0.5)
      can.current.updateMatrixWorld()
      rose.copy(ROSE).applyMatrix4(can.current.matrixWorld)
      const flowing = tip > 0.6
      const reach = puddleRadius(p.litres) * 0.7
      for (let i = 0; i < STREAM; i++) {
        const fall = (t * 2.1 + i / STREAM) % 1
        const a = roll(i) * Math.PI * 2
        const r = Math.sqrt(roll(i + 50)) * reach
        dummy.position.set(
          MathUtils.lerp(rose.x, p.x + Math.cos(a) * r, fall),
          MathUtils.lerp(rose.y, 0.02, fall * fall),
          MathUtils.lerp(rose.z, p.z + Math.sin(a) * r, fall),
        )
        dummy.scale.set(0.008, 0.026, 0.008).multiplyScalar(flowing ? 1 : 0)
        dummy.updateMatrix()
        drops.current.setMatrixAt(i, dummy.matrix)
      }
      drops.current.instanceMatrix.needsUpdate = true
      if (flowing && now() - lastSplash.current > 0.3) {
        lastSplash.current = now()
        burst('splash', p.x + (roll(t) - 0.5) * reach, 0.03, p.z + (roll(t + 9) - 0.5) * reach)
      }
    }
    rings.current.position.set(p.x, 0.035, p.z)
    rings.current.children.forEach((ring, i) => {
      const wave = Math.max(0, t - 0.7 - i * 0.45) % 1.35 / 1.35
      ring.scale.setScalar(puddleRadius(p.litres) * (0.25 + wave * 1.25))
      const material = (ring as Mesh).material as MeshBasicMaterial
      material.opacity = t > 0.7 + i * 0.45 ? (1 - wave) * 0.75 * Math.min(1, Math.max(0, POUR_LASTS + 0.7 - t)) : 0
    })
  })

  return (
    <group>
      <group ref={can} visible={false}>
        <mesh castShadow position-y={0.02}><cylinderGeometry args={[0.12, 0.14, 0.24, 28]} /><meshStandardMaterial color="#e5391f" roughness={0.35} metalness={0.15} /></mesh>
        <mesh castShadow position={[0, 0.145, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[0.12, 0.012, 10, 28]} /><meshStandardMaterial color="#f7f3ea" roughness={0.4} /></mesh>
        <mesh castShadow position={[0.15, 0.05, 0]}><torusGeometry args={[0.1, 0.014, 10, 24, Math.PI * 1.25]} /><meshStandardMaterial color="#f7f3ea" roughness={0.4} /></mesh>
        <mesh castShadow position={[-0.235, 0.05, 0]} rotation-z={0.93}><cylinderGeometry args={[0.02, 0.032, 0.3, 14]} /><meshStandardMaterial color="#e5391f" roughness={0.35} metalness={0.15} /></mesh>
        <mesh castShadow position={ROSE} rotation-z={0.93}><cylinderGeometry args={[0.055, 0.02, 0.05, 20]} /><meshStandardMaterial color="#f7f3ea" roughness={0.4} /></mesh>
      </group>
      <instancedMesh ref={drops} args={[undefined, undefined, STREAM]} frustumCulled={false} visible={false}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial color="#5db0f0" roughness={0.05} emissive="#1677d2" emissiveIntensity={0.3} />
      </instancedMesh>
      <group ref={rings} visible={false}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.92, 1, 56]} />
            <meshBasicMaterial color="#bfe2ff" transparent opacity={0} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

/** Walks the can from plant to plant, thirstiest first, the way you would. */
export function CanRounds({ plants, cans }: { plants: PlantState[]; cans: Record<string, number> }) {
  const next = useRef(0)
  const stop = useRef(0)
  const round = useMemo(() => plants.filter((p) => (cans[p.id] ?? 0) > 0.3).sort((a, b) => cans[b.id] - cans[a.id]), [plants, cans])
  useFrame(({ clock }) => {
    if (!MOTION || !round.length || clock.elapsedTime < next.current) return
    // Someone just poured by hand, so let that finish first.
    if (fx.pour && now() - fx.pour.at < POUR_LASTS) return
    next.current = clock.elapsedTime + POUR_LASTS + 1.4
    const p = round[stop.current++ % round.length]
    showPour(p.x, p.z, Math.min(3, cans[p.id]))
  })
  return null
}

/** How long each one stays with a plant, in seconds, and how quickly it gets there. */
const HABITS = { bee: { stay: 3.2, speed: 2.6 }, white: { stay: 5, speed: 1.3 }, swallowtail: { stay: 5, speed: 1.3 } }

function Flyer({ kind, seed, stops }: { kind: Visitor; seed: number; stops: Vector3[] }) {
  const body = useRef<Group>(null)
  const goal = useMemo(() => new Vector3(), [])
  const { model, flap } = useCreature(kind)
  const bee = kind === 'bee'
  const { stay, speed } = HABITS[kind]
  useFrame(({ clock }, delta) => {
    if (!body.current || !stops.length) return
    const t = clock.elapsedTime + seed * 17
    const stop = stops[Math.floor(roll(Math.floor(t / stay) + seed * 31) * stops.length)]
    const resting = (t % stay) / stay > 0.55
    goal.copy(stop)
    goal.x += Math.sin(t * (bee ? 5 : 2.1)) * (resting ? 0.03 : 0.3)
    goal.y += 0.1 + Math.sin(t * (bee ? 7 : 3.3)) * (resting ? 0.02 : 0.14)
    goal.z += 0.14 + Math.cos(t * 3.7) * (resting ? 0.02 : 0.2)
    const from = body.current.position
    body.current.rotation.y = MathUtils.lerp(body.current.rotation.y, goal.x > from.x ? 0 : Math.PI, 1 - Math.exp(-delta * 5))
    from.lerp(goal, 1 - Math.exp(-delta * speed))
    if (bee) flap(0.15 + Math.sin(t * 70) * 0.5, 0.12 + Math.sin(t * 70) * 0.5)
    // A resting butterfly opens and closes its wings above its back. In flight the hind pair trails the front pair.
    else if (resting) flap(0.75 + Math.sin(t * 5) * 0.65, 0.7 + Math.sin(t * 5) * 0.6)
    else flap(0.25 + Math.sin(t * 17) * 0.95, 0.2 + Math.sin(t * 17 - 0.5) * 0.8)
  })
  return (
    <group ref={body} position={[seed - 2, 1.6, 1]}>
      <primitive object={model} rotation-y={Math.PI / 2} />
    </group>
  )
}

/** Bees and butterflies visit in good weather, and go home when it turns. */
export function Visitors({ plants, shelters, weather }: { plants: PlantState[]; shelters: Shelters; weather: WeatherWeek }) {
  const stops = useMemo(() => plants
    // They can't get to a flower under a cloth.
    .filter((p) => p.alive && p.size > 0.3 && ![...shelters.tunnels, ...shelters.sails].some((r) => under(r, p)))
    .map((p) => new Vector3(p.x, heightOf(p) * 1.05, p.z)), [plants, shelters])
  const calm = weather.rain < 40 && !weather.hail && (weather.wind ?? 0) < 0.2 && (weather.clear ?? 1) > 0.85 && weather.tMean > 16
  if (!MOTION || !calm || !stops.length) return null
  return (
    <Safe><Suspense fallback={null}>
      {[0, 1, 2].map((i) => <Flyer key={`bee${i}`} kind="bee" seed={i + 1} stops={stops} />)}
      <Flyer kind="white" seed={7} stops={stops} />
      <Flyer kind="swallowtail" seed={8} stops={stops} />
    </Suspense></Safe>
  )
}

/** Lightning in a downpour, thumps in hail, a lean in the wind. */
export function Storm({ weather }: { weather: WeatherWeek }) {
  const light = useRef<PointLight>(null)
  const next = useRef(1.2)
  const struck = useRef(-9)
  const camera = useThree((s) => s.camera)
  const moved = useMemo(() => new Vector3(), [])
  const thunder = weather.rain > 100
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    camera.position.sub(moved)
    moved.set(0, 0, 0)
    if (MOTION && thunder && t > next.current) {
      next.current = t + 3.5 + roll(t) * 5
      struck.current = t
      shake(0.012, 0.6)
    }
    if (light.current) {
      const since = t - struck.current
      // One double flash, kept well under three a second.
      light.current.intensity = since < 0.45 ? 60 * Math.exp(-since * 9) + (since > 0.16 ? 34 * Math.exp(-(since - 0.16) * 14) : 0) : 0
    }
    const left = fx.shakeUntil - now()
    if (MOTION && left > 0) {
      moved.set(Math.sin(t * 61), Math.sin(t * 47), 0).multiplyScalar(fx.shakeBy * Math.min(1, left * 3))
      camera.position.add(moved)
    }
  })
  return <pointLight ref={light} position={[-1.5, 5, 2.5]} intensity={0} color="#dfeaff" distance={18} decay={1.2} />
}

/** A small bright heart in a soft halo, `heart` across. */
const glow = (heart: number, halo: string) => {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  fade.addColorStop(0, 'rgba(255,255,255,1)')
  fade.addColorStop(heart, halo)
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = fade
  g.fillRect(0, 0, 64, 64)
  return new CanvasTexture(c)
}
const glowDot = glow(0.25, 'rgba(255,240,170,.7)')
const fireDot = glow(0.13, 'rgba(255,170,70,.4)')

/** Glowing specks in the smoke. They drift down and fade in and out. */
export function Sparks() {
  const mesh = useRef<InstancedMesh>(null)
  const COUNT = 36
  useFrame(({ clock, camera }) => {
    if (!mesh.current) return
    const t = MOTION ? clock.elapsedTime : 4
    for (let i = 0; i < COUNT; i++) {
      const life = (t * 0.09 + roll(i)) % 1
      dummy.position.set((roll(i + 9) - 0.5) * 5.4 + Math.sin(t * 0.7 + i) * 0.2, 2.2 - life * 2.1, (roll(i + 21) - 0.5) * 3.2)
      dummy.quaternion.copy(camera.quaternion)
      dummy.scale.setScalar(0.014 * (1 + roll(i + 4)) * Math.sin(life * Math.PI))
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]} frustumCulled={false} raycast={() => {}}>
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial map={glowDot} color="#ff8a3c" transparent depthWrite={false} blending={AdditiveBlending} fog={false} />
    </instancedMesh>
  )
}

const FIREFLIES = 11

/** A few fireflies that wander from plant to plant at night, each glowing slowly up and down. */
export function Fireflies({ plants }: { plants: PlantState[] }) {
  const mesh = useRef<InstancedMesh>(null)
  const since = useRef(-1)
  const flies = useRef(Array.from({ length: FIREFLIES }, () => new Vector3(0, -9, 0)))
  const goal = useMemo(() => new Vector3(), [])
  useFrame(({ clock, camera }, delta) => {
    if (!mesh.current || !plants.length) return
    const t = MOTION ? clock.elapsedTime : 4
    if (since.current < 0) since.current = clock.elapsedTime
    const dusk = MOTION ? MathUtils.smoothstep(clock.elapsedTime - since.current, 1, 5) : 1
    for (let i = 0; i < FIREFLIES; i++) {
      const p = plants[Math.floor(roll(Math.floor(t / 11 + roll(i)) * 3.1 + i) * plants.length)]
      const a = t * (0.16 + roll(i + 3) * 0.14) * (i % 2 ? 1 : -1) + i * 2.4
      const out = 0.24 + roll(i + 8) * 0.22 + Math.sin(t * 0.31 + i) * 0.07
      goal.set(p.x + Math.cos(a) * out, 0.16 + heightOf(p) * (0.25 + roll(i + 5) * 0.75) + Math.sin(t * 0.5 + i * 1.7) * 0.09, p.z + Math.sin(a) * out)
      const at = flies.current[i]
      if (at.y < -8) at.copy(goal)
      else at.lerp(goal, 1 - Math.exp(-delta * 0.7))
      // Four to seven seconds from one glow to the next, and never quite dark, so nothing blinks.
      const bright = 0.18 + 0.82 * MathUtils.smoothstep(Math.sin((t / (4 + roll(i + 14) * 3)) * Math.PI * 2 + i * 2.4), -0.6, 1)
      dummy.position.copy(at)
      dummy.quaternion.copy(camera.quaternion)
      dummy.scale.setScalar(0.085)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
      mesh.current.setColorAt(i, tint.set('#ffb63d').multiplyScalar(bright * dusk * 1.7))
    }
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, FIREFLIES]} frustumCulled={false} raycast={() => {}}>
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial map={fireDot} transparent depthWrite={false} blending={AdditiveBlending} fog={false} toneMapped={false} />
    </instancedMesh>
  )
}
