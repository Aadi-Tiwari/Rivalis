import { useEffect, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedMesh, MathUtils, Mesh, MeshStandardMaterial,
  Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace, SpriteMaterial,
} from 'three'
import { MOTION } from '../motion.ts'
import { inBed, type Bed } from '../sim/beds.ts'
import { LAWN_ID } from '../sim/lawn.ts'
import type { PlantState, WeatherWeek } from '../sim/types.ts'
import { drawGround, type Standing } from './Forest.tsx'
import { fenceOf, outside, yardOf } from './ground.ts'
import { rime } from './mood.ts'
import { pin, type LabelBoard } from './labels.tsx'

const dummy = new Object3D()
const tint = new Color()
const mixed = new Color()
const frosted = new Color('#bfd6cf')
const lush = new Color('#7fbb48')
const straw = new Color('#cdb768')
const roll = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
const FLOOR = -0.2

/** Value noise, enough for lumpy soil and wavy grain. */
function noise(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const at = (a: number, b: number) => roll(a * 57.3 + b * 131.9)
  const s = (t: number) => t * t * (3 - 2 * t)
  return MathUtils.lerp(MathUtils.lerp(at(ix, iy), at(ix + 1, iy), s(fx)), MathUtils.lerp(at(ix, iy + 1), at(ix + 1, iy + 1), s(fx)), s(fy))
}

function drawn(w: number, h: number, shade: (x: number, y: number) => number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const image = g.createImageData(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = shade(x, y) * 255
    image.data.set([v, v * 0.985, v * 0.96, 255], (y * w + x) * 4)
  }
  g.putImageData(image, 0, 0)
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  map.wrapS = map.wrapT = RepeatWrapping
  map.anisotropy = 8
  return map
}

export const grain = drawn(512, 128, (x, y) => {
  const bend = noise(x / 90, y / 26) * 3.2
  return 0.8 + 0.1 * Math.sin((y / 128) * 26 + bend * 2.4) + 0.12 * noise(x / 40, y * 0.9) - (y < 3 || y > 124 ? 0.3 : 0)
})
const crumbs = drawn(256, 256, (x, y) => 0.62 + 0.3 * noise(x / 5, y / 5) + 0.22 * noise(x / 1.7, y / 1.7) - 0.12 * noise(x / 26, y / 26))

const soilOf = (b: Bed) => {
  const g = new PlaneGeometry(b.width, b.depth, 90, 40)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setZ(i, (noise(p.getX(i) * 9 + 40, p.getY(i) * 9 + 40) - 0.62) * 0.035)
  g.computeVertexNormals()
  return g
}

/** Raised beds: lumpy soil inside, two rows of planks and a post on every corner. */
export function Beds({ beds, dry }: { beds: Bed[]; dry: number }) {
  const soils = useMemo(() => beds.map(soilOf), [beds])
  const soil = useRef<(MeshStandardMaterial | null)[]>([])
  useFrame((_, delta) => {
    for (const m of soil.current) m?.color.lerp(tint.set('#8a6143').lerp(mixed.set('#c09a70'), dry), 1 - Math.exp(-delta * 2))
  })
  return (
    <group>
      {beds.map((b, k) => (
        <group key={b.z} position={[b.x, 0, b.z]}>
          <mesh geometry={soils[k]} rotation-x={-Math.PI / 2} receiveShadow>
            <meshStandardMaterial ref={(m) => { soil.current[k] = m }} color="#8a6143" map={crumbs} roughness={1} />
          </mesh>
          <Clods bed={b} dry={Math.round(dry * 8) / 8} />
          <mesh rotation-x={-Math.PI / 2} position-y={FLOOR + 0.004} raycast={() => {}}>
            <planeGeometry args={[b.width + 0.62, b.depth + 0.62]} />
            <meshBasicMaterial color="#0b1f0c" alphaMap={corner} transparent opacity={0.75} depthWrite={false} />
          </mesh>
          {[0, 1].flatMap((row) => ([
            [0, b.depth / 2, b.width + 0.09, 0], [0, -b.depth / 2, b.width + 0.09, 0], [b.width / 2, 0, b.depth, 1], [-b.width / 2, 0, b.depth, 1],
          ] as const).map(([x, z, long, turned]) => (
            <mesh key={`${row}${x},${z}`} position={[x, FLOOR + 0.065 + row * 0.128, z]} rotation-y={turned * Math.PI / 2} castShadow receiveShadow>
              <boxGeometry args={[long, 0.122, 0.045]} />
              <meshStandardMaterial color={row ? '#d6a874' : '#c79763'} map={grain} roughness={0.8} />
            </mesh>
          )))}
          {[-1, 1].flatMap((x) => [-1, 1].map((z) => (
            <mesh key={`${x}${z}`} position={[x * (b.width / 2 + 0.005), FLOOR + 0.15, z * (b.depth / 2 + 0.005)]} castShadow receiveShadow>
              <boxGeometry args={[0.085, 0.3, 0.085]} />
              <meshStandardMaterial color="#b98855" map={grain} roughness={0.8} />
            </mesh>
          )))}
        </group>
      ))}
    </group>
  )
}

const CLODS = 520

/** Lumps of earth and small stones, so the soil has something to catch the light. */
function Clods({ bed: b, dry }: { bed: Bed; dry: number }) {
  const mesh = useRef<InstancedMesh>(null)
  useEffect(() => {
    if (!mesh.current) return
    for (let i = 0; i < CLODS; i++) {
      const n = i + b.z * 71
      const stone = roll(n + 0.6) > 0.94
      const size = 0.005 + roll(n + 0.1) ** 3 * 0.02
      dummy.position.set((roll(n) - 0.5) * (b.width - 0.1), size * 0.1 - 0.004, (roll(n + 0.35) - 0.5) * (b.depth - 0.1))
      dummy.rotation.set(roll(n + 0.2) * 6, roll(n + 0.8) * 6, 0)
      dummy.scale.set(size * (1 + roll(n + 0.9)), size * 0.8, size * (1 + roll(n + 0.45) * 0.6))
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
      mesh.current.setColorAt(i, stone ? tint.set('#b3a797') : tint.set('#6f4a30').lerp(mixed.set('#a57d55'), dry).multiplyScalar(0.75 + roll(n + 0.7) * 0.5))
    }
    mesh.current.instanceMatrix.needsUpdate = true
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
  }, [b, dry])
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, CLODS]} castShadow receiveShadow raycast={() => {}} frustumCulled={false}>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial roughness={1} flatShading />
    </instancedMesh>
  )
}

/** Shade that gathers where a wall meets the ground: dark along the edge, gone a hand's width away. */
const corner = (() => {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const image = g.createImageData(256, 256)
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const edge = Math.min(x, y, 255 - x, 255 - y) / 128
    image.data.set([255, 255, 255, 255], (y * 256 + x) * 4)
    const v = edge ** 0.8 * 255
    image.data.set([v, v, v], (y * 256 + x) * 4)
  }
  g.putImageData(image, 0, 0)
  return new CanvasTexture(c)
})()

/** One tuft of grass. Every blade carries its own height, so the wind can bend the tips and leave the roots still. */
const tuft = (() => {
  const at: number[] = []
  const shade: number[] = []
  const faces: number[] = []
  for (let i = 0; i < 16; i++) {
    const a = roll(i) * 6.28, r = roll(i + 40) * 0.075
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const h = 0.055 + roll(i + 80) * 0.075
    const turn = roll(i + 120) * 6.28, w = 0.0055
    const dx = Math.cos(turn), dz = Math.sin(turn), lean = 0.012 + roll(i + 9) * 0.035
    const n = at.length / 3
    at.push(x - dz * w, 0, z + dx * w, x + dz * w, 0, z - dx * w, x + dx * lean, h, z + dz * lean)
    const tip = 0.95 + roll(i + 200) * 0.2
    shade.push(0.72, 0.74, 0.66, 0.72, 0.74, 0.66, tip, tip, tip * 0.86)
    faces.push(n, n + 1, n + 2)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(shade), 3))
  // Straight-up normals light the lawn as one soft surface.
  g.setAttribute('normal', new BufferAttribute(new Float32Array(at.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3))
  g.setIndex(faces)
  return g
})()

/** `green` is how well the grass is doing, when somebody is keeping track. A drought bleaches it to straw on top of that. */
function lawnColor(w: WeatherWeek, dry: number, night: boolean, green?: number) {
  const fresh = freshLawn(w, night, green)
  return `#${mixed.set(fresh).lerp(straw, dry * (night ? 0.3 : 0.92)).getHexString()}`
}

function freshLawn(w: WeatherWeek, night: boolean, green?: number) {
  if (night) return '#4f8a7c'
  if (green !== undefined) return `#${mixed.set('#cdb36a').lerp(lush, MathUtils.smoothstep(green, 0.15, 0.85)).lerp(frosted, rime(w) * 0.8).getHexString()}`
  if (w.tMean < 16) return '#bfd6cf'
  if (w.tMean > 29) return '#c9bb62'
  return '#7fbb48'
}

/** Metres of ground from edge to edge, trees and all. */
const ACROSS = 60

export function Lawn({ beds, standing, weather, dry, night, state, board, onSelect }: {
  beds: Bed[]; standing: Standing; weather: WeatherWeek; dry: number; night: boolean; state?: PlantState; board: LabelBoard; onSelect?: () => void
}) {
  const color = lawnColor(weather, dry, night, state?.health)
  const yard = yardOf(beds)
  const press = (e: ThreeEvent<MouseEvent>) => {
    // A click that lands on a bed goes through the soil and comes out on the grass behind it.
    const onBeds = e.ray.origin.clone().addScaledVector(e.ray.direction, -e.ray.origin.y / e.ray.direction.y)
    if (e.delta < 5 && !inBed(onBeds, beds)) onSelect?.()
  }
  const grass = useRef<InstancedMesh>(null)
  const ground = useRef<MeshStandardMaterial>(null)
  const wind = useRef({ uTime: { value: 0 }, uWind: { value: 0.1 } })
  const small = innerWidth < 900
  const spots = useMemo(() => {
    const list: { x: number; z: number; size: number }[] = []
    const inBed = (x: number, z: number) => beds.some((b) => Math.abs(x - b.x) < b.width / 2 + 0.07 && Math.abs(z - b.z) < b.depth / 2 + 0.07)
    const most = small ? 3200 : 7000
    for (let i = 0; list.length < most && i < most * 3; i++) {
      // Thickest near the beds, thinner far away.
      const far = 0.4 + roll(i) ** 0.72 * 7.4
      const a = roll(i + 5000) * Math.PI * 2
      const x = Math.cos(a) * far * 1.15, z = Math.sin(a) * far
      if (!inBed(x, z)) list.push({ x, z, size: (0.75 + roll(i + 900) * 0.6) * (1 + far * 0.07) })
    }
    // Looking the other way there is as much lawn again, right up to the fence and a little under the trees.
    const fence = fenceOf(beds)
    const [wide, deep] = [fence.side + 1.2, fence.front - fence.back + 2.4]
    for (let i = 0; i < (small ? 1100 : 5200); i++) {
      const x = (roll(i + 9000.3) - 0.5) * 2 * wide, z = fence.back - 1.2 + roll(i + 9000.7) * deep
      if (Math.abs(x) < 5.5 && z < 2.9 && z > fence.back) continue
      const past = outside(fence, x, z)
      if (!inBed(x, z) && past < 1.2) list.push({ x, z, size: (1.05 + roll(i + 9900) * 0.7) * (Math.abs(past) < 0.25 ? 1.5 : 1.1) })
    }
    return list
  }, [beds, small])

  useEffect(() => {
    const mesh = grass.current
    if (!mesh) return
    spots.forEach((s, i) => {
      dummy.position.set(s.x, FLOOR, s.z)
      dummy.rotation.set(0, roll(i + 77) * 6.28, 0)
      dummy.scale.setScalar(s.size)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, tint.setScalar(0.9 + roll(i + 31) * 0.2))
    })
    mesh.count = spots.length
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [spots])

  const shade = useMemo(() => {
    const map = new CanvasTexture(drawGround(standing, beds, ACROSS))
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 4
    return map
  }, [standing, beds])

  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.85, color: '#7fbb48' })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, wind.current)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 root = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz;
          float gust = sin(root.x * 1.7 + root.z * .9 - uTime * (1.6 + uWind * 5.)) * .6 + sin(root.x * 5.1 - uTime * 3.7 + root.z * 3.) * .4;
          float bend = position.y * position.y * (4. + uWind * 30.);
          transformed.x += bend * (gust * .5 + uWind * 1.4);
          transformed.z += bend * gust * .25;`)
      // Both sides of a blade catch the same light. Flipping the normal would turn half of them black.
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
        float faceDirection = 1.;
        vec3 normal = normalize(vNormal);
        vec3 nonPerturbedNormal = normal;`)
    }
    return m
  }, [])

  useFrame(({ clock }, delta) => {
    const ease = 1 - Math.exp(-delta * 2)
    if (MOTION) wind.current.uTime.value = clock.elapsedTime
    wind.current.uWind.value = MathUtils.lerp(wind.current.uWind.value, 0.12 + (weather.wind ?? 0) * 1.6 + (weather.rain > 60 ? 0.12 : 0), ease)
    material.color.lerp(tint.set(color), ease)
    ground.current?.color.lerp(tint.set(color).multiplyScalar(0.74), ease)
  })

  return (
    <group>
      {state && <object3D ref={pin(board.points, LAWN_ID)} position={[-yard.side * 0.78, FLOOR + 0.1, yard.front * 0.45]} />}
      <mesh rotation-x={-Math.PI / 2} position-y={FLOOR} receiveShadow onClick={onSelect && press}>
        <circleGeometry args={[ACROSS / 2, 64]} />
        <meshStandardMaterial ref={ground} map={shade} color="#4f7a30" roughness={1} />
      </mesh>
      <Daisies beds={beds} hidden={dry > 0.3 || night} />
      <instancedMesh key={spots.length} ref={grass} args={[tuft, material, spots.length]} receiveShadow frustumCulled={false} />
    </group>
  )
}

const DAISIES = 110

/** A few daisies in the lawn. They close up at night and dry out in a drought. */
function Daisies({ beds, hidden }: { beds: Bed[]; hidden: boolean }) {
  const [petals, hearts] = [useRef<InstancedMesh>(null), useRef<InstancedMesh>(null)]
  useEffect(() => {
    for (let i = 0; i < DAISIES; i++) {
      // They grow in patches, the way they do in a real lawn.
      const patch = Math.floor(roll(i + 0.3) * 14)
      const a = roll(patch + 300) * Math.PI * 2, far = 2.6 + roll(patch + 330) * 3.4
      const x = Math.cos(a) * far * 1.2 + (roll(i + 340) - 0.5) * 1.1, z = Math.sin(a) * far + (roll(i + 370) - 0.5) * 1.1
      const size = beds.some((b) => Math.abs(x - b.x) < b.width / 2 + 0.12 && Math.abs(z - b.z) < b.depth / 2 + 0.12) ? 0 : 0.017 + roll(i + 390) * 0.008
      dummy.position.set(x, FLOOR + 0.1 + roll(i + 410) * 0.03, z)
      dummy.rotation.set((roll(i + 420) - 0.5) * 0.7, roll(i) * 6, (roll(i + 430) - 0.5) * 0.7)
      dummy.scale.set(size, size * 0.18, size)
      dummy.updateMatrix()
      petals.current?.setMatrixAt(i, dummy.matrix)
      dummy.scale.set(size * 0.38, size * 0.34, size * 0.38)
      dummy.updateMatrix()
      hearts.current?.setMatrixAt(i, dummy.matrix)
    }
    for (const m of [petals.current, hearts.current]) if (m) m.instanceMatrix.needsUpdate = true
  }, [beds]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group visible={!hidden}>
      <instancedMesh ref={petals} args={[star, undefined, DAISIES]} frustumCulled={false} raycast={() => {}}><meshStandardMaterial color="#ffffff" roughness={0.7} side={DoubleSide} /></instancedMesh>
      <instancedMesh ref={hearts} args={[undefined, undefined, DAISIES]} frustumCulled={false} raycast={() => {}}><sphereGeometry args={[1, 8, 6]} /><meshStandardMaterial color="#f2b51d" roughness={0.8} /></instancedMesh>
    </group>
  )
}

/** Eleven petals round a gap. */
const star = (() => {
  const at: number[] = []
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2, w = 0.2
    at.push(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2, Math.cos(a + w) * 0.95, 0.5, Math.sin(a + w) * 0.95, Math.cos(a - w) * 0.95, 0.5, Math.sin(a - w) * 0.95)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
  g.computeVertexNormals()
  return g
})()

const puff = (() => {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const g = c.getContext('2d')!
  for (let i = 0; i < 46; i++) {
    const x = 256 + (roll(i) - 0.5) * 330, y = 150 + (roll(i + 60) - 0.5) * 90 - (1 - Math.abs(x - 256) / 190) * 34
    const r = 26 + roll(i + 120) * 46
    const fade = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r)
    fade.addColorStop(0, 'rgba(255,255,255,.55)')
    fade.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = fade
    g.fillRect(0, 0, 512, 256)
  }
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  return map
})()

/** Clouds that drift over, and thicken when it rains. */
export function Clouds({ weather, dry }: { weather: WeatherWeek; dry: boolean }) {
  const group = useRef<Group>(null)
  const stormy = weather.rain > 60 || Boolean(weather.hail)
  const smoky = (weather.clear ?? 1) < 0.85
  const cover = stormy ? 0.95 : smoky ? 0 : (weather.wind ?? 0) > 0.2 ? 0.85 : dry ? 0.3 : 0.75
  // The first nine hang where the front page looks. The others fill in the rest of the sky.
  const list = useMemo(() => Array.from({ length: 24 }, (_, i) => ({
    turn: i < 9 ? -0.62 + (i / 9) * 1.24 : 0.75 + ((i - 9) / 15) * 4.8, y: 6 + roll(i + 2) * 7.6, away: 44 + roll(i + 8) * 7, size: 9.4 + roll(i + 5) * 8.4,
  })), [])
  useFrame(({ clock }, delta) => {
    group.current?.children.forEach((c, i) => {
      const t = MOTION ? clock.elapsedTime : 0
      const turn = list[i].turn + t * (0.0042 + (weather.wind ?? 0) * 0.065)
      c.position.set(Math.sin(turn) * list[i].away, list[i].y, 5 - Math.cos(turn) * list[i].away)
      const m = (c as unknown as { material: SpriteMaterial }).material
      m.opacity = MathUtils.lerp(m.opacity, cover, 1 - Math.exp(-delta * 1.5))
      m.color.lerp(tint.set(stormy ? '#7d8b98' : '#ffffff'), 1 - Math.exp(-delta * 1.5))
    })
  })
  return (
    <group ref={group}>
      {list.map((c, i) => (
        <sprite key={i} renderOrder={-6} scale={[c.size, c.size / 2, 1]}>
          <spriteMaterial map={puff} transparent opacity={0} depthWrite={false} fog={false} />
        </sprite>
      ))}
    </group>
  )
}

/** Standing water that rises over the beds in a flood week and drains when it passes. */
export function FloodWater({ beds, weather }: { beds: Bed[]; weather: WeatherWeek }) {
  const level = useRef(0)
  const sheets = useRef<Group>(null)
  const rings = useRef<InstancedMesh>(null)
  const deep = weather.rain > 100 ? 1 : 0
  useFrame(({ clock }, delta) => {
    level.current = MathUtils.lerp(level.current, deep, 1 - Math.exp(-delta * 0.9))
    if (sheets.current) {
      sheets.current.visible = level.current > 0.03
      sheets.current.position.y = -0.035 + level.current * 0.06
      sheets.current.children.forEach((c) => { ((c as Mesh).material as MeshStandardMaterial).opacity = level.current * 0.72 })
    }
    if (!rings.current) return
    rings.current.visible = MOTION && weather.rain > 40
    if (!rings.current.visible) return
    for (let i = 0; i < 70; i++) {
      const t = clock.elapsedTime * 1.7 + roll(i) * 9
      const n = Math.floor(t) * 71 + i
      const b = beds[i % beds.length]
      const life = t % 1
      dummy.position.set(b.x + (roll(n) - 0.5) * b.width * 0.95, 0.006 + level.current * 0.024, b.z + (roll(n + 0.5) - 0.5) * b.depth * 0.92)
      dummy.rotation.set(-Math.PI / 2, 0, 0)
      dummy.scale.setScalar(0.012 + life * 0.05 * (1 + level.current))
      dummy.updateMatrix()
      rings.current.setMatrixAt(i, dummy.matrix)
      rings.current.setColorAt(i, tint.setScalar(1 - life))
    }
    rings.current.instanceMatrix.needsUpdate = true
    if (rings.current.instanceColor) rings.current.instanceColor.needsUpdate = true
  })
  return (
    <group>
      <group ref={sheets} visible={false}>
        {beds.map((b) => (
          <mesh key={b.z} position={[b.x, 0, b.z]} rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[b.width - 0.05, b.depth - 0.05]} />
            <meshStandardMaterial color="#7f7a68" transparent opacity={0} roughness={0.08} metalness={0.25} depthWrite={false} />
          </mesh>
        ))}
      </group>
      <instancedMesh ref={rings} args={[undefined, undefined, 70]} frustumCulled={false} visible={false}>
        <ringGeometry args={[0.82, 1, 20]} />
        <meshBasicMaterial transparent opacity={0.55} depthWrite={false} blending={2} />
      </instancedMesh>
    </group>
  )
}
