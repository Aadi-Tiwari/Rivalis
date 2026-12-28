import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, Plane, Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three'
import type { OrbitControls as Controls } from 'three-stdlib'
import type { Bed } from '../sim/beds.ts'
import { heightOf } from '../sim/sun.ts'
import type { PlantState } from '../sim/types.ts'
import type { Seat } from './Flyer.tsx'
import { fenceOf, lowest, yardOf } from './ground.ts'
import { hot } from './labels.tsx'
import { useShape } from '../screen.ts'
import { opening, riseTo } from './opening.ts'
import { framed, trip } from './shots.ts'

/** Fingers on the glass. A plant lets go of its drag as soon as a second one lands. */
export const touch = { down: 0 }

export const NEAREST = 0.45
const UP = new Vector3(0, 1, 0)
const FLOOR = new Plane(UP, 0)
const upright = new Plane()
const caster = new Raycaster()
const spot = new Vector2()
const toward = new Vector3()
const aside = new Vector3()
const ahead = new Vector3()
const before = new Vector3()
const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }

interface Props {
  seat: Seat
  beds: Bed[]
  plants: PlantState[]
  /** The front page keeps its camera still and leaves the wheel to the page. */
  still: boolean
  /** Told when the camera has wandered off, and when it is home again. */
  onAway: (away: boolean) => void
  /** Told the first time somebody zooms or moves. */
  onMoved: () => void
  onHome: () => void
}

/**
 * Glides to each view, then leaves the camera to whoever is looking. OrbitControls turns it. The rest is here, because its own
 * zoom swings the camera round when it looks this flat across the ground, and takes the same step however far the wheel went.
 */
export function CameraRig({ seat, beds, plants, still, onAway, onMoved, onHome }: Props) {
  const controls = useThree((s) => s.controls) as Controls | null
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const canvas = useThree((s) => s.gl.domElement)
  const scene = useThree((s) => s.scene)
  const fence = useMemo(() => fenceOf(beds), [beds])
  const turned = useShape()
  const home = useMemo(() => framed('garden', beds), [beds, turned]) // eslint-disable-line react-hooks/exhaustive-deps
  const at = useRef(seat.at.clone())
  const rig = useRef({ glide: 0, first: true, lift: 0, zoom: 0, asked: trip.asked, away: false, anchor: new Vector3(), held: new Set<string>() }).current
  const target = () => controls?.target ?? at.current
  const farthest = Math.max(20, home.from.distanceTo(home.at) * 1.3)

  useEffect(() => { rig.glide = 1.1; rig.zoom = 0 }, [seat, controls, rig])

  /** The point under the pointer: on a plant if there is one, or else on the ground. */
  const aimAt = (x: number, y: number) => {
    const box = canvas.getBoundingClientRect()
    spot.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2)
    caster.setFromCamera(spot, camera)
    const far = camera.position.distanceTo(target())
    const plant = plants.find((p) => p.id === hot.id)
    let hit: Vector3 | null = null
    if (plant) {
      toward.copy(camera.position).setY(0).sub(aside.set(plant.x, 0, plant.z)).normalize()
      upright.setFromNormalAndCoplanarPoint(toward, aside.setY(heightOf(plant) / 2))
      hit = caster.ray.intersectPlane(upright, rig.anchor)
    }
    hit ??= caster.ray.intersectPlane(FLOOR, rig.anchor)
    // Pointing at the trees or the sky means "that way", not a spot half a mile off.
    if (!hit || hit.distanceTo(camera.position) > far * 1.7) caster.ray.at(far * 1.2, rig.anchor)
  }

  /** `by` is how much nearer or farther, as a power: 0 stays, less than 0 comes closer. */
  const zoom = (by: number) => {
    const goal = target()
    const far = camera.position.distanceTo(goal)
    const grow = MathUtils.clamp(far * Math.exp(by), NEAREST, farthest) / far
    if (grow < 1) {
      camera.position.sub(rig.anchor).multiplyScalar(grow).add(rig.anchor)
      goal.sub(rig.anchor).multiplyScalar(grow).add(rig.anchor)
      return
    }
    // Backing away also drifts home, so the whole garden is back in the picture by the time it fits.
    toward.copy(camera.position).sub(goal).multiplyScalar(grow)
    const left = Math.log(home.from.distanceTo(home.at) / far)
    goal.lerp(home.at, left <= 0.001 ? 1 - grow ** -4 : Math.min(1, Math.log(grow) / left))
    camera.position.copy(goal).add(toward)
  }

  /** Slides camera and target together over the ground. Metres to the right and ahead. */
  const slide = (right: number, on: number) => {
    aside.setFromMatrixColumn(camera.matrix, 0).setY(0).normalize()
    ahead.crossVectors(UP, aside)
    toward.set(0, 0, 0).addScaledVector(aside, right).addScaledVector(ahead, on)
    camera.position.add(toward)
    target().add(toward)
  }
  const perPixel = () => (2 * camera.position.distanceTo(target()) * Math.tan(MathUtils.degToRad(camera.fov / 2))) / canvas.clientHeight

  const act = useRef({ aimAt, zoom, slide, perPixel, onMoved, onHome })
  useEffect(() => { act.current = { aimAt, zoom, slide, perPixel, onMoved, onHome } })

  useEffect(() => {
    // The name plates lie over the picture, so listen on the box round both of them.
    const box = canvas.closest('.scene') as HTMLElement | null
    if (!box) return
    const wheel = (e: WheelEvent) => {
      // A pinch on a trackpad arrives as a wheel with Control held. Neither may zoom the whole page.
      if (still) { if (e.ctrlKey) e.preventDefault(); return }
      e.preventDefault()
      e.stopPropagation()
      const pixels = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1)
      act.current.aimAt(e.clientX, e.clientY)
      const pinch = e.ctrlKey && Math.abs(pixels) < 50
      rig.zoom += MathUtils.clamp(pixels * (pinch ? 0.01 : 0.0014), -0.5, 0.5)
      rig.glide = 0
      act.current.onMoved()
    }
    // Safari sends a trackpad pinch as gestures of its own.
    let pinched = 1
    const gesture = (e: Event) => {
      e.preventDefault()
      const { scale, clientX, clientY } = e as Event & { scale: number; clientX: number; clientY: number }
      if (e.type === 'gesturechange' && !still) { act.current.aimAt(clientX, clientY); rig.zoom -= Math.log(scale / pinched); rig.glide = 0 }
      pinched = scale
    }
    box.addEventListener('wheel', wheel, { passive: false, capture: true })
    box.addEventListener('gesturestart', gesture)
    box.addEventListener('gesturechange', gesture)
    return () => {
      box.removeEventListener('wheel', wheel, { capture: true })
      box.removeEventListener('gesturestart', gesture)
      box.removeEventListener('gesturechange', gesture)
    }
  }, [canvas, still, rig])

  // Two fingers move and zoom at once, about the point between them.
  useEffect(() => {
    if (still || !controls) return
    const box = canvas.parentElement!
    const fingers = new Map<number, { x: number; y: number }>()
    const between = () => {
      const [a, b] = [...fingers.values()]
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) }
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      touch.down = fingers.size
      if (fingers.size > 1) { controls.enabled = false; rig.glide = 0; hot.id = '' }
    }
    const move = (e: PointerEvent) => {
      const finger = fingers.get(e.pointerId)
      if (!finger) return
      if (fingers.size !== 2) { finger.x = e.clientX; finger.y = e.clientY; return }
      const was = between()
      finger.x = e.clientX
      finger.y = e.clientY
      const is = between()
      const { aimAt, zoom, slide, perPixel, onMoved } = act.current
      aimAt(is.x, is.y)
      if (is.wide > 10 && was.wide > 10) zoom(Math.log(was.wide / is.wide))
      const scale = perPixel()
      slide((was.x - is.x) * scale, (is.y - was.y) * scale)
      onMoved()
    }
    const up = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return
      touch.down = fingers.size
      if (!fingers.size) controls.enabled = true
    }
    box.addEventListener('pointerdown', down, { capture: true })
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    return () => {
      box.removeEventListener('pointerdown', down, { capture: true })
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      touch.down = 0
    }
  }, [canvas, controls, still, rig])

  useEffect(() => {
    if (still) return
    const key = (e: KeyboardEvent) => {
      if (e.type === 'keyup') { rig.held.delete(e.code); return }
      // Sliders, tabs and menus use the arrows themselves, and say so.
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return
      if (e.code === 'Home') act.current.onHome()
      else if (e.code in ARROWS) { rig.held.add(e.code); rig.glide = 0; act.current.onMoved() } else return
      e.preventDefault()
    }
    const blur = () => rig.held.clear()
    addEventListener('keydown', key)
    addEventListener('keyup', key)
    addEventListener('blur', blur)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('keyup', key)
      removeEventListener('blur', blur)
    }
  }, [still, rig])

  // A drag on the garden takes over from a glide that is still under way.
  useEffect(() => {
    if (!controls) return
    const start = () => { rig.glide = 0 }
    controls.addEventListener('start', start)
    return () => controls.removeEventListener('start', start)
  }, [controls, rig])

  // Going over the fence or the trees only lends the camera some height, for as long as it takes to draw the picture.
  // OrbitControls also moves between two pictures, and would otherwise take the loan for its own.
  useEffect(() => {
    scene.onAfterRender = () => { camera.position.y -= rig.lift; rig.lift = 0 }
    return () => { scene.onAfterRender = () => {} }
  }, [scene, camera, rig])

  useFrame((_, delta) => {
    const goal = target()
    const step = Math.min(delta, 0.05)
    if (rig.asked !== trip.asked) { rig.asked = trip.asked; rig.glide = 1.1; rig.zoom = 0 }
    if (still && opening.low > 0) {
      rig.first = false
      riseTo(seat, camera.position, goal)
    } else if (rig.first || rig.glide > 0) {
      rig.glide -= delta
      const ease = rig.first || rig.glide <= 0 ? 1 : 1 - Math.exp(-delta * 5)
      rig.first = false
      camera.position.lerp(seat.from, ease)
      goal.lerp(seat.at, ease)
    } else if (!still) {
      if (Math.abs(rig.zoom) > 0.0005) {
        const part = rig.zoom * (1 - Math.exp(-step * 13))
        rig.zoom -= part
        zoom(part)
      }
      if (rig.held.size) {
        let [right, on] = [0, 0]
        for (const k of rig.held) { right += ARROWS[k][0]; on += ARROWS[k][1] }
        const pace = camera.position.distanceTo(goal) * 0.45 * step
        slide(right * pace, on * pace)
      }
      // Nobody gets lost: the middle of the picture never leaves the yard.
      const { back, front, side } = yardOf(beds)
      before.copy(goal)
      goal.set(MathUtils.clamp(goal.x, -side - 0.6, side + 0.6), MathUtils.clamp(goal.y, Math.min(seat.at.y, 0), 1.8), MathUtils.clamp(goal.z, back, front + 0.6))
      camera.position.add(goal).sub(before)
    }
    if (!still) {
      rig.lift = Math.max(0, lowest(fence, camera.position.x, camera.position.z) - camera.position.y)
      camera.position.y += rig.lift
    }
    camera.lookAt(goal)
    // The name plates are placed next, from where the camera is now.
    camera.updateMatrixWorld()

    const far = camera.position.distanceTo(goal)
    const away = !still && rig.glide <= 0 && (goal.distanceTo(seat.at) > 0.5 || far < seat.from.distanceTo(seat.at) * 0.7)
    if (away !== rig.away) { rig.away = away; onAway(away) }
  })
  return null
}
