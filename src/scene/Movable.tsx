import { useRef, type ReactNode } from 'react'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { Group, Plane, Vector3 } from 'three'
import type { Bed } from '../sim/beds.ts'
import type { Position } from '../sim/types.ts'
import { touch } from './CameraRig.tsx'
import { groundAt, insideYard } from './ground.ts'

const FLOOR = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

/** Click it to pick it, drag it to move it. `size` is the invisible box that catches the pointer. */
export function Movable({ at, beds, size, locked, onSelect, onMove, onHold, children }: {
  at: Position; beds: Bed[]; size: [number, number, number]; locked: boolean
  onSelect: () => void; onMove?: (to: Position) => void; /** Where it is while it is being dragged, and null when it is let go. */ onHold?: (at: Position | null) => void; children: ReactNode
}) {
  const root = useRef<Group>(null)
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  const down = (e: ThreeEvent<PointerEvent>) => {
    // The other buttons and Shift move the view, wherever you grab it.
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || touch.down > 1) return
    e.stopPropagation()
    press.current = { x: e.clientX, y: e.clientY, moved: false }
    if (controls) controls.enabled = false
    ;(e.target as Element).setPointerCapture(e.pointerId)
  }
  const move = (e: ThreeEvent<PointerEvent>) => {
    const p = press.current
    if (!p || !onMove || !root.current) return
    if (touch.down > 1 || !e.buttons) {
      press.current = null
      if (controls && !touch.down) controls.enabled = true
      root.current.position.set(at.x, groundAt(at, beds), at.z)
      onHold?.(null)
      return
    }
    if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return
    p.moved = true
    if (!e.ray.intersectPlane(FLOOR, hit)) return
    const to = insideYard(hit, beds)
    root.current.position.set(to.x, groundAt(to, beds), to.z)
    onHold?.(to)
  }
  const up = (e: ThreeEvent<PointerEvent>) => {
    if (!press.current) return
    e.stopPropagation()
    if (controls) controls.enabled = true
    if (press.current.moved && root.current) onMove?.({ x: root.current.position.x, z: root.current.position.z })
    onHold?.(null)
    onSelect()
    press.current = null
  }
  const point = (on: boolean) => () => { document.body.style.cursor = on ? 'grab' : '' }

  return (
    <group ref={root} position={[at.x, groundAt(at, beds), at.z]}>
      {children}
      {!locked && (
        <mesh position-y={size[1] / 2} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerOver={point(true)} onPointerOut={point(false)}>
          <boxGeometry args={size} />
          <meshBasicMaterial visible={false} />
        </mesh>
      )}
    </group>
  )
}
