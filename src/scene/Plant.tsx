import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Box3, Color, Group, MathUtils, Mesh, MeshStandardMaterial, Object3D, Plane, Sphere, Vector3 } from 'three'
import { grow } from '../growing.ts'
import { MOTION } from '../motion.ts'
import { FED_UP, type Secret } from '../secrets.ts'
import { insideBeds, type Bed } from '../sim/beds.ts'
import { heightOf, radiusOf } from '../sim/sun.ts'
import { useCut, type Cut } from './cut.ts'
import type { PlantState, Position } from '../sim/types.ts'
import { blow, buildFrom, shape } from './build.ts'
import { touch } from './CameraRig.tsx'
import { burst, fx, now as clockTime } from './fx.ts'
import { gazeFrom } from './gaze.ts'
import { hot, pin, type LabelBoard } from './labels.tsx'
import { lookOf as shownAs, modelUrl } from './models.ts'

const LID_TIRED = MathUtils.degToRad(4)
const LID_SHUT = MathUtils.degToRad(62)
const GROUND = new Plane(new Vector3(0, 1, 0), 0)
const TICKLISH = 5
/** What drying out does to the soil round a root: the same change the bed goes through. */
const DAMP = new Color('#ffffff')
const DUSTY = new Color(new Color('#c09a70').r / new Color('#8a6143').r, new Color('#c09a70').g / new Color('#8a6143').g, new Color('#c09a70').b / new Color('#8a6143').b)
/** Two clicks this close together, in milliseconds, are a double-click. A third one means somebody is poking. */
const TWICE = 420

function lookOf(p: PlantState) {
  if (!p.alive || p.health < 0.25) return 'wilt'
  if (p.size < 0.2) return 's0'
  if (p.size < 0.5) return 's1'
  return p.size < 0.85 ? 's2' : 's3'
}

interface Face { eyes: Object3D[]; lids: Object3D[]; happy?: Object3D; worried?: Object3D }

export interface PlantProps {
  plant: PlantState
  /** Where its leaves have to stop, next to a tunnel or a windbreak. */
  cut: Cut | null
  beds: Bed[]
  selected: boolean
  board: LabelBoard
  wind: number
  /** How far the top of the soil has dried out, 0 to 1. */
  dry: number
  asleep: boolean
  dancing: boolean
  /** A tool is in hand, so clicks belong to the ground. */
  locked?: boolean
  onSelect: () => void
  /** Double-clicked: take a closer look. */
  onVisit?: () => void
  onMove?: (to: Position) => void
  onSay: (text: string) => void
  onSecret: (secret: Secret) => void
}

const face = new Vector3()
const target = new Vector3()
const hit = new Vector3()

export function Plant({ plant, cut, beds, selected, board, wind, dry, asleep, dancing, locked, onSelect, onVisit, onMove, onSay, onSecret }: PlantProps) {
  const { scene } = useGLTF(modelUrl(shownAs(plant)))
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null
  const root = useRef<Group>(null)
  const body = useRef<Group>(null)
  const look = lookOf(plant)
  const shown = shownAs(plant)
  const act = useRef({ hop: -9, ouch: -9, dizzy: -9, pokes: [] as number[], press: null as null | { x: number; y: number }, drag: false, visit: 0 })
  const build = useMemo(() => buildFrom({ id: plant.id, tall: plant.tall, wide: plant.wide }), [plant.id, plant.tall, plant.wide])
  useEffect(() => { const a = act.current; return () => clearTimeout(a.visit) }, [])

  const { model, parts, height, eyeSpots, tops, ring } = useMemo(() => {
    const source = scene.getObjectByName(`${shown}_${look}`)
    if (!source) throw new Error(`No model for ${shown}_${look}`)
    const copy = source.clone(true)
    copy.position.set(0, 0, 0)
    const tops = shape(copy, build)
    // Only what stands above the soil counts. Most of a carrot is under it.
    const height = new Box3().setFromObject(copy).max.y
    copy.updateMatrixWorld(true)
    const found: Face = { eyes: [], lids: [] }
    copy.traverse((o) => {
      if (o.name.includes('_eye_')) { found.eyes.push(o); o.rotation.order = 'YXZ' }
      else if (o.name.includes('_lid_')) found.lids.push(o)
      else if (o.name.endsWith('_mouth_happy')) found.happy = o
      else if (o.name.endsWith('_mouth_worried')) found.worried = o
      if (o instanceof Mesh) {
        o.castShadow = o.receiveShadow = true
        // Clicks land on simple shapes below, not on 45,000 triangles.
        o.raycast = () => {}
      }
    })
    const spots = found.eyes.map((e) => new Box3().setFromObject(e).getBoundingSphere(new Sphere()))
    const ring = copy.children.find((o): o is Mesh => o instanceof Mesh && o.name.endsWith('_soil'))
    if (ring) ring.material = (ring.material as MeshStandardMaterial).clone()
    return { model: copy, parts: found, eyeSpots: spots, height, tops, ring }
  }, [scene, shown, look, build])

  useCut(model, cut)

  const tall = look === 'wilt' ? height * Math.max(0.3, plant.size) * build.tall : heightOf(plant) * 1.08 * build.tall
  const scale = tall / height
  const grown = useRef(0)
  const phase = (plant.x * 7.3 + plant.z * 3.1 + 50) % 4

  // Pops out of the soil the first time it is seen, left to right.
  const born = useRef<number | null>(null)
  const seen = useRef({ look, alive: plant.alive })
  useEffect(() => {
    const before = seen.current
    seen.current = { look, alive: plant.alive }
    if (!MOTION || before.look === look) return
    if (before.alive && !plant.alive) burst('puff', plant.x, 0.1, plant.z)
    else if (look !== 'wilt') burst('leaf', plant.x, tall * 0.6, plant.z)
  }, [look, plant.alive, plant.x, plant.z, tall])

  useFrame(({ clock }, delta) => {
    if (!root.current || !body.current) return
    if (born.current === null) {
      // Drawn, so the graphics card is ready for it, but too small to see until the loading screen lifts.
      if (MOTION && grow.up) { body.current.scale.setScalar(0.001); return }
      born.current = clock.elapsedTime + (MOTION ? 0.15 + (plant.x + 2) * 0.22 + (plant.z + 1) * 0.12 : -9)
      body.current.scale.setScalar(scale)
    }
    const now = clock.elapsedTime
    const ease = 1 - Math.exp(-delta * 6)
    const a = act.current

    // Walks to a new spot when it trades places.
    if (!a.drag) {
      root.current.position.x = MathUtils.lerp(root.current.position.x, plant.x, ease * 0.5)
      root.current.position.z = MathUtils.lerp(root.current.position.z, plant.z, ease * 0.5)
    }
    const walking = Math.hypot(root.current.position.x - plant.x, root.current.position.z - plant.z) > 0.03

    const hop = MOTION ? Math.max(0, 1 - (now - a.hop) / 0.5) : 0
    // Happy little jump when water lands on its roots.
    const pour = fx.pour
    if (pour && plant.alive && Math.hypot(pour.x - plant.x, pour.z - plant.z) < 0.45 && clockTime() - pour.at > 1.1 && clockTime() - pour.at < 1.2) a.hop = now
    const age = now - born.current
    const pop = age < 0 ? 0.001 : age > 1.1 ? 1 : 1 - Math.exp(-age * 6) * Math.cos(age * 11)
    const bounce = walking && MOTION ? Math.abs(Math.sin(now * 9)) * 0.06 : Math.sin(hop * Math.PI) * 0.07
    const squash = hop ? Math.sin(hop * Math.PI * 2) * 0.09 : 0
    grown.current = grown.current === 0 ? scale : MathUtils.lerp(grown.current, scale, ease)
    const size = grown.current * Math.max(0.001, pop)
    body.current.scale.set(size * (1 - squash / 2) * build.wide * build.flip, size * (1 + squash), size * (1 - squash / 2) * build.deep)
    body.current.position.y = bounce

    const beat = dancing ? 1 : 0
    const sway = MOTION ? Math.sin(now * (1.1 + wind * 3) * build.pace + phase) * (0.012 + wind * 0.05) - wind * 0.14 : 0
    const spin = MOTION ? Math.max(0, 1 - (now - a.dizzy) / 1.2) : 0
    // Soil holds a root still, so only its leaves lean with the wind.
    body.current.rotation.set(build.nod, build.turn + spin * spin * Math.PI * 4 + beat * Math.sin(now * 4 + phase) * 0.5, build.lean + (tops ? 0 : sway) + beat * Math.sin(now * 8) * 0.12)
    if (tops) blow(tops, build, sway * 1.3)
    if (ring) {
      ring.quaternion.copy(body.current.quaternion).invert()
      ;(ring.material as MeshStandardMaterial).color.lerpColors(DAMP, DUSTY, dry)
    }

    const content = plant.alive && plant.health > 0.55 && !(now - a.ouch < 1.2)
    if (parts.happy) parts.happy.visible = content
    if (parts.worried) parts.worried.visible = !content

    for (const eye of parts.eyes) {
      eye.getWorldPosition(face)
      gazeFrom(face, target).sub(face)
      const yaw = MathUtils.clamp(Math.atan2(target.x, target.z) - body.current.rotation.y, -0.75, 0.75) * build.flip
      const pitch = MathUtils.clamp(Math.atan2(target.y, Math.hypot(target.x, target.z)), -0.5, 0.5)
      eye.rotation.y = MathUtils.lerp(eye.rotation.y, spin ? now * 14 : yaw, spin ? 1 : ease)
      eye.rotation.x = MathUtils.lerp(eye.rotation.x, -pitch, ease)
    }

    const beatOfBlink = (now + phase) % build.blink
    const ouch = now - a.ouch < 1.2
    const shut = !plant.alive || asleep || ouch ? 1 : beatOfBlink < 0.16 ? Math.sin((beatOfBlink / 0.16) * Math.PI) : 0
    const rest = look === 'wilt' ? LID_TIRED : build.lids
    for (const lid of parts.lids) lid.rotation.x = MathUtils.lerp(lid.rotation.x, MathUtils.lerp(rest, LID_SHUT, shut), 1 - Math.exp(-delta * 30))
  })

  const poke = (inTheEye: boolean) => {
    const a = act.current
    const now = performance.now()
    a.hop = -9
    clearTimeout(a.visit)
    if (onVisit && now - (a.pokes.at(-1) ?? -9999) < TWICE && now - (a.pokes.at(-2) ?? -9999) > 2 * TWICE) a.visit = window.setTimeout(onVisit, 260)
    a.pokes = [...a.pokes.filter((t) => now - t < 2500), now]
    onSelect()
    requestAnimationFrame(() => { a.hop = clockNow() })
    if (inTheEye && plant.alive) {
      a.ouch = clockNow()
      onSay('Ow. My eye.')
      onSecret('eye')
    } else if (a.pokes.length >= TICKLISH && plant.alive) {
      a.pokes = []
      a.dizzy = clockNow()
      onSay(FED_UP[plant.species])
      onSecret('poke')
    }
  }
  const clock = useThree((s) => s.clock)
  const clockNow = () => clock.elapsedTime

  const down = (e: ThreeEvent<PointerEvent>) => {
    // The other buttons and Shift move the view, wherever you grab it.
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || touch.down > 1) return
    e.stopPropagation()
    act.current.press = { x: e.clientX, y: e.clientY }
    if (controls) controls.enabled = false
    ;(e.target as Element).setPointerCapture(e.pointerId)
  }
  const move = (e: ThreeEvent<PointerEvent>) => {
    const a = act.current
    if (a.press && (touch.down > 1 || !e.buttons)) {
      // A second finger came down, or the browser took the pointer away. Let go where it stood.
      a.press = null
      a.drag = false
      if (controls && !touch.down) controls.enabled = true
      return
    }
    if (!a.press || !onMove || !root.current) return
    if (!a.drag && Math.hypot(e.clientX - a.press.x, e.clientY - a.press.y) < 7) return
    a.drag = true
    if (!e.ray.intersectPlane(GROUND, hit)) return
    const to = insideBeds(hit, beds)
    root.current.position.set(to.x, 0, to.z)
  }
  const up = (e: ThreeEvent<PointerEvent>) => {
    const a = act.current
    if (!a.press) return
    e.stopPropagation()
    if (controls) controls.enabled = true
    if (a.drag && root.current) onMove?.({ x: root.current.position.x, z: root.current.position.z })
    // The body shape is in front of the eyes, so look at everything under the pointer.
    else poke(e.intersections.some((i) => i.object.name === `eye of ${plant.id}`))
    a.press = null
    a.drag = false
  }
  const point = (on: boolean) => () => { document.body.style.cursor = on ? 'pointer' : ''; if (on) hot.id = plant.id; else if (hot.id === plant.id) hot.id = '' }

  return (
    <group ref={(g) => { if (g && !root.current) g.position.set(plant.x, 0, plant.z); root.current = g }}>
      <group ref={body}>
        <primitive object={model} />
        {!locked && eyeSpots.map((s, i) => (
          <mesh key={i} name={`eye of ${plant.id}`} position={s.center} onPointerDown={down} onPointerMove={move} onPointerUp={up}>
            <sphereGeometry args={[s.radius * 1.05, 10, 8]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        ))}
      </group>
      {!locked && <mesh
        position-y={tall / 2} onPointerDown={down} onPointerMove={move} onPointerUp={up}
        onPointerOver={point(true)} onPointerOut={point(false)}
      >
        <cylinderGeometry args={[Math.max(0.09, radiusOf(plant) * 0.6), Math.max(0.09, radiusOf(plant) * 0.75), Math.max(0.12, tall), 10]} />
        <meshBasicMaterial visible={false} />
      </mesh>}
      {selected && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.014}>
          <ringGeometry args={[Math.max(0.13, radiusOf(plant)) + 0.02, Math.max(0.13, radiusOf(plant)) + 0.045, 64]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      )}
      <object3D ref={pin(board.points, plant.id)} position-y={tall + 0.05} />
    </group>
  )
}
