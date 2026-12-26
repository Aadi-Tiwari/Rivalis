import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import type { Bed } from '../sim/beds.ts'
import { fenceOf, lowest } from './ground.ts'

const KEYS: Record<string, [number, number, number]> = {
  KeyW: [0, 0, 1], ArrowUp: [0, 0, 1], KeyS: [0, 0, -1], ArrowDown: [0, 0, -1],
  KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0],
  KeyE: [0, 1, 0], Space: [0, 1, 0], KeyQ: [0, -1, 0],
}
const SPEED = 2.4
const way = new Vector3()
const ahead = new Vector3()
const aside = new Vector3()

/** Buttons on a phone push here, because there is no keyboard. */
export const push = { forward: 0 }

export interface Seat { from: Vector3; at: Vector3 }

/** Look around by dragging and, when flying, move with the keyboard. Starts from `seat`. */
export function Flyer({ seat, beds, canMove }: { seat: Seat; beds: Bed[]; canMove: boolean }) {
  const fence = useMemo(() => fenceOf(beds), [beds])
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const canvas = useThree((s) => s.gl.domElement)
  const look = useRef({ yaw: 0, pitch: 0 })
  const speed = useRef(new Vector3())
  const held = useRef(new Set<string>())
  const settle = useRef(0)

  useEffect(() => {
    const to = seat.at.clone().sub(seat.from)
    look.current = { yaw: Math.atan2(-to.x, -to.z), pitch: Math.atan2(to.y, Math.hypot(to.x, to.z)) }
    settle.current = 0.9
  }, [seat])

  useEffect(() => {
    const before = camera.fov
    camera.fov = 58
    camera.updateProjectionMatrix()
    return () => {
      camera.fov = before
      camera.updateProjectionMatrix()
    }
  }, [camera])

  useEffect(() => {
    let last: { x: number; y: number } | null = null
    const down = (e: PointerEvent) => { last = { x: e.clientX, y: e.clientY } }
    const move = (e: PointerEvent) => {
      if (!last || !e.buttons) return
      look.current.yaw += (e.clientX - last.x) * 0.0042
      look.current.pitch = MathUtils.clamp(look.current.pitch + (e.clientY - last.y) * 0.0036, -1.35, 1.35)
      last = { x: e.clientX, y: e.clientY }
    }
    const up = () => { last = null }
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || !(e.code in KEYS)) return
      if (e.type === 'keydown') { held.current.add(e.code); e.preventDefault() } else held.current.delete(e.code)
    }
    const blur = () => held.current.clear()
    // Control and wheel, or a pinch on a trackpad, would zoom the whole page.
    const wheel = (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault() }
    const box = canvas.closest('.scene') as HTMLElement
    box.addEventListener('wheel', wheel, { passive: false })
    canvas.addEventListener('pointerdown', down)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('keydown', key)
    addEventListener('keyup', key)
    addEventListener('blur', blur)
    return () => {
      box.removeEventListener('wheel', wheel)
      canvas.removeEventListener('pointerdown', down)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('keydown', key)
      removeEventListener('keyup', key)
      removeEventListener('blur', blur)
    }
  }, [canvas])

  useFrame((_, delta) => {
    const step = Math.min(delta, 0.05)
    if (settle.current > 0) {
      settle.current -= step
      camera.position.lerp(seat.from, 1 - Math.exp(-step * 6))
    }
    camera.rotation.order = 'YXZ'
    const turn = 1 - Math.exp(-step * 14)
    const gap = MathUtils.euclideanModulo(look.current.yaw - camera.rotation.y + Math.PI, Math.PI * 2) - Math.PI
    camera.rotation.set(MathUtils.lerp(camera.rotation.x, look.current.pitch, turn), camera.rotation.y + gap * turn, 0)
    if (!canMove) return

    way.set(0, 0, push.forward)
    for (const k of held.current) way.add(ahead.fromArray(KEYS[k]))
    if (way.lengthSq()) settle.current = 0
    camera.getWorldDirection(ahead)
    aside.set(-ahead.z, 0, ahead.x).normalize()
    const goal = ahead.clone().multiplyScalar(way.z).addScaledVector(aside, way.x)
    goal.y += way.y
    if (goal.lengthSq() > 1) goal.normalize()
    speed.current.lerp(goal.multiplyScalar(SPEED), 1 - Math.exp(-step * 5))
    camera.position.addScaledVector(speed.current, step)
    const p = camera.position
    p.set(MathUtils.clamp(p.x, -fence.side - 6, fence.side + 6), p.y, MathUtils.clamp(p.z, fence.back - 6, fence.front + 6))
    // Up and over the fence and the treetops, never through them.
    p.y = MathUtils.clamp(p.y, Math.max(0.08, lowest(fence, p.x, p.z)), 9)
  })
  return null
}
