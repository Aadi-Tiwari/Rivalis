import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  Color, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Object3D,
  PlaneGeometry, Quaternion, Vector3, type BufferGeometry,
} from 'three'
import { MOTION } from '../motion.ts'
import type { Bed } from '../sim/beds.ts'
import type { Spot } from './Forest.tsx'
import { LAWN } from './ground.ts'
import { archAt, under, type Shelters } from './roofs.ts'

const dummy = new Object3D()
const tint = new Color()
const toward = new Vector3()
const roll = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }

/** Streaks that fall over a patch `area` wide and deep. The graphics card moves them, so a few thousand cost nothing. */
export function Streaks({ count, area, middle = 0, high, speed, long, thick, color, opacity, wind }: {
  count: number; area: [number, number]; middle?: number; high: number; speed: number; long: number; thick: number; color: string; opacity: number; wind: number
}) {
  const mesh = useRef<Mesh>(null)
  const uniforms = useRef({ uTime: { value: 0 }, uLean: { value: wind } }).current
  const [wide, deep] = area
  const { geometry, material } = useMemo(() => {
    const quad = new PlaneGeometry(1, 1)
    const g = new InstancedBufferGeometry()
    g.index = quad.index
    g.setAttribute('position', quad.getAttribute('position'))
    g.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(Array.from({ length: count * 4 }, (_, i) => roll(i * 0.731 + 3))), 4))
    const m = new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aSeed;\nuniform float uTime, uLean;')
        .replace('#include <begin_vertex>', `
          float way = uTime * ${(speed / high).toFixed(3)} * (.8 + .5 * aSeed.w) + aSeed.z;
          float t = fract(way), turn = floor(way);
          vec2 spot = fract(aSeed.xy + turn * vec2(.618, .414)) - .5;
          vec3 side = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
          // Right in front of the lens a streak would be a white bar.
          vec3 mid = vec3(spot.x * ${wide.toFixed(2)}, (1. - t) * ${high.toFixed(2)}, spot.y * ${deep.toFixed(2)} + ${middle.toFixed(2)});
          side *= smoothstep(1.4, 3.2, distance(mid, cameraPosition));
          float up = (1. - t) * ${high.toFixed(2)} + ${LAWN.toFixed(2)} + position.y * ${long.toFixed(3)} * (.7 + .6 * aSeed.x);
          vec3 transformed = vec3(spot.x * ${wide.toFixed(2)} - (up - 1.) * uLean, up, spot.y * ${deep.toFixed(2)} + ${middle.toFixed(2)}) + side * position.x * ${thick.toFixed(4)};`)
    }
    return { geometry: g, material: m }
  }, [count, wide, deep, middle, high, speed, long, thick, color, opacity, uniforms])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])
  useFrame(({ clock }) => {
    if (MOTION) uniforms.uTime.value = clock.elapsedTime
    uniforms.uLean.value = 0.05 + wind * 0.5
  })
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} raycast={() => {}} />
}

/** Four lumps of ice. Real hailstones are knobbly and lopsided, not round. */
const LUMPS: BufferGeometry[] = [0, 1, 2, 3].map((k) => {
  const g = new IcosahedronGeometry(1, 1)
  const at = g.getAttribute('position')
  const p = new Vector3()
  const [long, flat] = [[1.0, 0.86], [1.28, 0.78], [0.94, 0.66], [1.12, 0.95]][k]
  const knobs = Array.from({ length: 4 + k }, (_, i) => new Vector3(roll(k * 9 + i) - 0.5, roll(k * 9 + i + 0.3) - 0.5, roll(k * 9 + i + 0.6) - 0.5).normalize())
  for (let i = 0; i < at.count; i++) {
    p.fromBufferAttribute(at, i).normalize()
    // Points shared by several faces must move together, so the shape comes from where they are, not from their number.
    const bumps = knobs.reduce((s, n) => s + Math.max(0, p.dot(n) - 0.62) * 1.0, 0)
    const pits = Math.sin(p.x * 5.1 + k) * Math.sin(p.y * 4.3 + k * 2) * Math.sin(p.z * 4.7 - k) * 0.16
    p.multiplyScalar(0.86 + bumps + pits)
    at.setXYZ(i, p.x * long, p.y * flat, p.z)
  }
  g.computeVertexNormals()
  return g
})

const POOL = innerWidth < 900 ? 420 : 1300
const EACH = Math.ceil(POOL / LUMPS.length)
const TAILS = 160
const MELTS = 2.6
const UP = new Vector3(0, 1, 0)

const NO_ROOF: Shelters = { tunnels: [], sails: [], walls: [] }

type State = 'none' | 'air' | 'lying' | 'gone'
interface Stone { at: Vector3; way: Vector3; turn: Quaternion; spin: Vector3; size: number; state: State; since: number; stays: number; landed: boolean; knocks: number[] }

/** What a stone that was `from` high meets here: how high it is, how much of its speed comes back, and which way it slopes. */
function meets(x: number, z: number, beds: Bed[], { tunnels, sails }: Shelters, from: number) {
  for (const s of sails) if (under(s, { x, z }) && from > s.y + s.high - 0.2) return { y: s.y + s.high - 0.04, back: 0.3 }
  for (const t of tunnels) {
    const y = t.y + archAt(t, { x, z })
    if (y > t.y && from > y - 0.1) return { y, back: 0.35, slides: Math.sign(z - (t.z0 + t.z1) / 2) || 1 }
  }
  for (const b of beds) {
    const [dx, dz] = [Math.abs(x - b.x) - b.width / 2, Math.abs(z - b.z) - b.depth / 2]
    if (dx > 0.03 || dz > 0.03) continue
    return dx > -0.03 || dz > -0.03 ? { y: 0.054, back: 0.42 } : { y: 0.0, back: 0.2 }
  }
  return { y: LAWN + 0.03, back: 0.14 }
}

/** Ice that comes down fast, knocks about where it lands, lies there in a scatter and then melts away. */
export function Hail({ strength, wind, beds, shelters, trees }: { strength: number; wind: number; beds: Bed[]; shelters: Shelters; trees: Spot[] }) {
  const lumps = useRef<(InstancedMesh | null)[]>([])
  const tails = useRef<InstancedMesh>(null)
  const time = useRef({ now: 0, owed: 0, next: 0, started: 0, idle: true })
  const stones = useMemo<Stone[]>(() => Array.from({ length: EACH * LUMPS.length }, (_, i) => ({
    at: new Vector3(), way: new Vector3(), turn: new Quaternion().setFromAxisAngle(new Vector3(roll(i), roll(i + 0.2), roll(i + 0.4)).normalize(), roll(i + 0.6) * 6),
    spin: new Vector3(roll(i + 0.1) - 0.5, roll(i + 0.3) - 0.5, roll(i + 0.7) - 0.5),
    // Mostly small ones, with a few big enough to notice.
    size: 0.008 + roll(i + 0.5) ** 2.2 * 0.021, state: 'none', since: 0, stays: 0, landed: false, knocks: [],
  })), [])

  useEffect(() => {
    dummy.scale.setScalar(0)
    dummy.updateMatrix()
    lumps.current.forEach((m, k) => {
      if (!m) return
      for (let i = 0; i < EACH; i++) {
        m.setMatrixAt(i, dummy.matrix)
        m.setColorAt(i, tint.set(roll(k * EACH + i) > 0.55 ? '#ffffff' : '#d3e6f2'))
      }
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    })
    if (tails.current) tails.current.count = 0
  }, [])

  const front = Math.max(...beds.map((b) => b.z + b.depth / 2))
  const drop = (s: Stone, n: number) => {
    const t = time.current
    // Half of them come down around the beds, some in the trees and the others over the rest of the yard.
    const where = roll(n), near = where < 0.5
    const tree = where > 0.66 ? trees[Math.floor(roll(n + 0.61) * trees.length)] : undefined
    const x = tree ? tree.x + (roll(n + 0.17) - 0.5) * 1.5 * tree.size : (roll(n + 0.17) - 0.5) * (near ? 5.2 : 13)
    const z = tree ? tree.z + (roll(n + 0.43) - 0.5) * 1.5 * tree.size : near ? (roll(n + 0.43) - 0.5) * (front * 2 + 1.6) : -2.7 + roll(n + 0.43) * (front + 5.6)
    // Where it knocks against a branch on the way down.
    s.knocks = tree ? [tree.size * (2.3 + roll(n + 0.23) * 0.9), tree.size * (1.3 + roll(n + 0.29) * 0.7)] : []
    const fast = 10.5 + roll(n + 0.71) * 4 + s.size * 60
    s.way.set((0.09 + wind * 0.45) * fast, -fast, (roll(n + 0.9) - 0.5) * 0.8)
    const high = 5.5 + roll(n + 0.33) * 1.5
    s.at.set(x - (s.way.x / fast) * high, high, z)
    s.state = 'air'
    s.landed = false
    s.since = t.now
    s.stays = 4.5 + roll(n + 0.55) * 5
  }

  useFrame(({ camera }, delta) => {
    const t = time.current
    const on = strength > 0
    if (!on && t.idle) return
    const step = Math.min(delta, 0.034)
    if (on && t.idle) { t.started = t.now; t.idle = false }
    t.now += delta
    if (on && !MOTION) {
      // With motion turned down there is no fall, only what has fallen.
      for (let i = 0; i < stones.length / 2; i++) {
        const s = stones[i]
        if (s.state !== 'none') continue
        drop(s, i)
        s.at.y = meets(s.at.x, s.at.z, beds, NO_ROOF, 9).y + s.size * 0.5
        if (shelters.tunnels.some((t) => under(t, s.at))) { s.state = 'gone'; continue }
        s.state = 'lying'
        s.stays = Infinity
      }
    } else if (on) {
      // It starts with a rush, so a week that ticks by still gets its layer of ice.
      t.owed += step * (stones.length / 11) * (0.55 + strength * 0.5) * (t.now - t.started < 2.5 ? 2.6 : 1)
      while (t.owed >= 1) {
        t.owed--
        const s = stones[t.next % stones.length]
        if (s.state === 'none' || s.state === 'gone') drop(s, t.next * 1.37 + 5)
        t.next++
      }
    }

    let [tail, busy] = [0, false]
    stones.forEach((s, i) => {
      if (s.state === 'none') return
      if (s.state === 'gone') { s.state = 'none'; return }
      busy = true
      const mesh = lumps.current[Math.floor(i / EACH)]
      if (!mesh) return
      let melt = 1
      if (s.state === 'air') {
        s.way.y -= 9.8 * step
        s.at.addScaledVector(s.way, step)
        if (s.knocks.length && s.at.y < s.knocks[0]) {
          s.at.y = s.knocks.shift()!
          const n = i + s.at.y * 9
          s.way.set((roll(n) - 0.5) * 2.6, 0.5 + roll(n + 0.4) * 1.3, (roll(n + 0.8) - 0.5) * 2.6)
          s.landed = true
        }
        const hit = meets(s.at.x, s.at.z, beds, shelters, s.at.y - s.way.y * step)
        const rests = hit.y + s.size * 0.5
        if (s.at.y < rests) {
          s.at.y = rests
          const back = -s.way.y * hit.back * (0.6 + roll(i + s.since) * 0.8)
          // It rolls off a tunnel. Everywhere else it comes to rest.
          if (hit.slides) s.way.set(s.way.x * 0.3, Math.max(0.35, Math.min(back, 1.6)), hit.slides * (0.5 + roll(i + s.since * 5) * 0.7))
          else if (back < 0.45) { s.state = 'lying'; s.since = t.now } else {
            s.way.set(s.way.x * 0.35 + (roll(i + s.since * 3) - 0.5) * back * 0.9, Math.min(back, 2.6), s.way.z * 0.35 + (roll(i + s.since * 7) - 0.5) * back * 0.9)
          }
          s.landed = true
        }
      } else {
        const age = t.now - s.since
        // Once the storm is over everything goes within a few seconds.
        if (!on && s.stays > age + 6) s.stays = age + 1 + roll(i) * 5
        if (age < s.stays && age > 0.1) return
        melt = Math.max(0, 1 - Math.max(0, age - s.stays) / MELTS)
        if (melt === 0) s.state = 'gone'
      }
      dummy.position.copy(s.at)
      dummy.quaternion.copy(s.turn)
      if (s.state === 'air') {
        dummy.rotateX(t.now * s.spin.x * 22)
        dummy.rotateY(t.now * s.spin.y * 22)
        s.turn.slerp(dummy.quaternion, s.landed ? 0.2 : 0)
      }
      dummy.scale.setScalar(s.size * Math.cbrt(melt))
      if (s.state !== 'air') dummy.position.y -= s.size * 0.5 * (1 - melt)
      dummy.updateMatrix()
      mesh.setMatrixAt(i % EACH, dummy.matrix)
      mesh.instanceMatrix.needsUpdate = true
      if (s.state === 'air' && !s.landed && tail < TAILS && tails.current && s.at.distanceToSquared(camera.position) > 7) {
        const long = 0.012 * s.way.length() * (1 + s.size * 20)
        dummy.quaternion.setFromUnitVectors(UP, toward.copy(s.way).normalize().negate())
        dummy.position.copy(s.at).addScaledVector(toward, long / 2)
        dummy.scale.set(s.size * 0.75, long, s.size * 0.75)
        dummy.updateMatrix()
        tails.current.setMatrixAt(tail++, dummy.matrix)
      }
    })
    if (tails.current) {
      tails.current.count = tail
      tails.current.instanceMatrix.needsUpdate = true
    }
    if (!busy && !on) t.idle = true
  })

  return (
    <group>
      {LUMPS.map((g, k) => (
        <instancedMesh key={k} ref={(m) => { lumps.current[k] = m }} args={[g, undefined, EACH]} castShadow receiveShadow frustumCulled={false} raycast={() => {}}>
          <meshStandardMaterial roughness={0.18} emissive="#a9c9dd" emissiveIntensity={0.16} flatShading />
        </instancedMesh>
      ))}
      <instancedMesh ref={tails} args={[undefined, undefined, TAILS]} frustumCulled={false} raycast={() => {}}>
        <cylinderGeometry args={[0.15, 1, 1, 5, 1, true]} />
        <meshBasicMaterial color="#f3f9fd" transparent opacity={0.34} depthWrite={false} />
      </instancedMesh>
      {strength > 0 && MOTION && <Streaks count={innerWidth < 900 ? 120 : 380} area={[26, 22]} middle={2} high={7} speed={12} long={0.16} thick={0.007} color="#f1f7fb" opacity={0.42} wind={0.08 + wind} />}
    </group>
  )
}
