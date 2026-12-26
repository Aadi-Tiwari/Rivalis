import { useEffect, useMemo, useRef } from 'react'
import { Color, InstancedMesh, Matrix4, Object3D } from 'three'
import type { Bed } from '../sim/beds.ts'
import { LAWN, fenceOf } from './ground.ts'
import { throughSmoke } from './haze.ts'
import { grain } from './Yard.tsx'

const dummy = new Object3D()
const tint = new Color()
const roll = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }
const BOARDS = ['#d9b98f', '#cfac80', '#e0c39c'], FRAME = '#c3a078', IRON = '#3a3733'
const STEP = 0.232, TALL = 0.62, OPENING = 1.24

interface Piece { matrix: Matrix4; color: string }

/** Boards on the inside, rails and posts behind them, on all four sides, and a gate at the front. */
function build(beds: Bed[]) {
  const { back, front, side } = fenceOf(beds)
  const pieces: Piece[] = []
  /** One piece of timber. `long` runs along the grain, and `up` stands it on end. */
  const beam = (frame: Matrix4, [x, y, z]: number[], [long, broad, thick]: number[], color: string, up = false, tilt = 0) => {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, 0, (up ? Math.PI / 2 : 0) + tilt)
    dummy.scale.set(long, broad, thick)
    dummy.updateMatrix()
    pieces.push({ matrix: frame.clone().multiply(dummy.matrix), color })
  }
  const post = (frame: Matrix4, x: number, tall: number) => {
    beam(frame, [x, LAWN + tall / 2 - 0.02, -0.092], [tall + 0.04, 0.09, 0.09], FRAME, true)
    beam(frame, [x, LAWN + tall + 0.012, -0.092], [0.12, 0.026, 0.12], BOARDS[2])
  }
  /** A straight run from the frame's origin along its x axis, with the yard on its +z side. */
  const run = (frame: Matrix4, long: number, seed: number) => {
    const count = Math.max(1, Math.round(long / STEP)), step = long / count
    for (let i = 0; i < count; i++) {
      const n = seed + i
      beam(frame, [(i + 0.5) * step, LAWN + 0.3 + roll(n) * 0.02, roll(n + 6) * 0.012], [TALL, 0.2, 0.025], BOARDS[i % 3], true, (roll(n + 3) - 0.5) * 0.012)
    }
    for (const y of [0.13, 0.45]) beam(frame, [long / 2, LAWN + y, -0.032], [long, 0.075, 0.034], FRAME)
    const bays = Math.max(1, Math.round(long / 1.85))
    for (let i = 0; i <= bays; i++) post(frame, (i / bays) * long, 0.66)
  }
  const frameAt = (x: number, z: number, turn: number) => new Matrix4().makeRotationY(turn).setPosition(x, 0, z)

  run(frameAt(-side, back, 0), side * 2, 0)
  run(frameAt(side, back, -Math.PI / 2), front - back, 100)
  run(frameAt(-side, front, Math.PI / 2), front - back, 200)
  const half = side - OPENING / 2
  run(frameAt(side, front, Math.PI), half, 300)
  run(frameAt(-OPENING / 2, front, Math.PI), half, 400)

  // The gate hangs from a taller post and stands a little open.
  const way = frameAt(OPENING / 2, front, Math.PI)
  post(way, 0, 0.92)
  post(way, OPENING, 0.92)
  const leaf = way.clone().multiply(new Matrix4().makeRotationY(-0.42).setPosition(0.05, 0, -0.03))
  const wide = OPENING - 0.12
  for (let i = 0; i < 5; i++) {
    const rise = 0.07 * Math.sin(((i + 0.5) / 5) * Math.PI)
    beam(leaf, [(i + 0.5) * (wide / 5), LAWN + 0.36 + rise / 2, 0], [TALL + rise, 0.2, 0.025], BOARDS[(i + 1) % 3], true)
  }
  for (const y of [0.17, 0.52]) {
    beam(leaf, [wide / 2, LAWN + y, -0.03], [wide, 0.075, 0.032], FRAME)
    beam(leaf, [0.1, LAWN + y, -0.05], [0.24, 0.03, 0.01], IRON)
  }
  beam(leaf, [wide / 2, LAWN + 0.345, -0.034], [Math.hypot(wide, 0.3) * 0.96, 0.06, 0.028], FRAME, false, Math.atan2(0.3, wide))
  beam(leaf, [wide - 0.07, LAWN + 0.45, 0.02], [0.13, 0.022, 0.018], IRON)
  return pieces
}

/** A wooden fence round the whole yard. */
export function Fence({ beds }: { beds: Bed[] }) {
  const mesh = useRef<InstancedMesh>(null)
  const pieces = useMemo(() => build(beds), [beds])
  useEffect(() => {
    const m = mesh.current
    if (!m) return
    pieces.forEach((p, i) => { m.setMatrixAt(i, p.matrix); m.setColorAt(i, tint.set(p.color)) })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [pieces])
  return (
    <instancedMesh key={pieces.length} ref={mesh} args={[undefined, undefined, pieces.length]} receiveShadow castShadow raycast={() => {}}>
      <boxGeometry />
      <meshStandardMaterial map={grain} roughness={0.9} onBeforeCompile={throughSmoke} />
    </instancedMesh>
  )
}
