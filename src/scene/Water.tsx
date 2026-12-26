import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, Plane, InstancedMesh, Object3D, QuadraticBezierCurve3, TubeGeometry, Vector3 } from 'three'
import { MOTION } from '../motion.ts'
import type { Bed } from '../sim/beds.ts'
import { soilCapacity } from '../sim/grow.ts'
import { rootRadius } from '../sim/pour.ts'
import { heightOf } from '../sim/sun.ts'
import type { PlantState } from '../sim/types.ts'
import { pin, type LabelBoard } from './labels.tsx'

const WATER = '#1677d2'
const dummy = new Object3D()

const softDisc = (() => {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  fade.addColorStop(0, '#fff')
  fade.addColorStop(0.55, '#bbb')
  fade.addColorStop(1, '#000')
  g.fillStyle = fade
  g.fillRect(0, 0, 128, 128)
  return new CanvasTexture(c)
})()

/** Cuts the wet patches off at the bed walls. */
const wallsOf = (b: Bed) => [
  new Plane(new Vector3(1, 0, 0), b.width / 2 - b.x), new Plane(new Vector3(-1, 0, 0), b.width / 2 + b.x),
  new Plane(new Vector3(0, 0, 1), b.depth / 2 - b.z), new Plane(new Vector3(0, 0, -1), b.depth / 2 + b.z),
]

/** How wet the soil is around each plant. Darker is wetter, and a shiny pool means the roots are drowning. */
export function WetSoil({ plants, beds }: { plants: PlantState[]; beds: Bed[] }) {
  const edges = useMemo(() => beds.map(wallsOf), [beds])
  return plants.map((p, i) => {
    const full = p.soil / soilCapacity(p)
    const reach = Math.max(0.16, rootRadius(p) * 1.5)
    const walls = edges[Math.max(0, beds.findIndex((b) => Math.abs(p.z - b.z) <= b.depth / 2))]
    return (
      <group key={p.id} position={[p.x, 0.003 + i * 0.0004, p.z]} rotation-x={-Math.PI / 2}>
        <mesh receiveShadow>
          <circleGeometry args={[reach, 40]} />
          <meshStandardMaterial color="#23130a" alphaMap={softDisc} transparent opacity={Math.min(0.85, full * 0.85)} depthWrite={false} roughness={0.75} clippingPlanes={walls} />
        </mesh>
        {full > 1.15 && (
          <mesh position-z={0.004}>
            <circleGeometry args={[reach * 0.95, 40]} />
            <meshStandardMaterial color="#6f8ea0" alphaMap={softDisc} transparent opacity={Math.min(0.95, (full - 1) * 1.4)} depthWrite={false} roughness={0.05} metalness={0.2} clippingPlanes={walls} />
          </mesh>
        )}
      </group>
    )
  })
}

/** Something going from one plant to another: water it gave up, or sun and soil it lost. */
export function Arc({ id, from, to, board, color = WATER }: { id: string; from: PlantState; to: PlantState; board: LabelBoard; color?: string }) {
  const drops = useRef<InstancedMesh>(null)
  const { path, tube, middle } = useMemo(() => {
    const a = new Vector3(from.x, heightOf(from) * 0.75, from.z)
    const b = new Vector3(to.x, heightOf(to) * 0.75, to.z)
    const top = a.clone().lerp(b, 0.5)
    top.y = Math.max(a.y, b.y) + 0.35
    const curve = new QuadraticBezierCurve3(a, top, b)
    return { path: curve, tube: new TubeGeometry(curve, 40, 0.006, 6), middle: curve.getPoint(0.5) }
  }, [from, to])

  useFrame(({ clock }) => {
    if (!drops.current) return
    for (let i = 0; i < 6; i++) {
      dummy.position.copy(path.getPoint(((MOTION ? clock.elapsedTime * 0.3 : 0) + i / 6) % 1))
      dummy.scale.setScalar(0.022)
      dummy.updateMatrix()
      drops.current.setMatrixAt(i, dummy.matrix)
    }
    drops.current.instanceMatrix.needsUpdate = true
  })

  return (
    <group>
      <mesh geometry={tube}><meshBasicMaterial color={color} transparent opacity={0.65} /></mesh>
      <instancedMesh ref={drops} args={[undefined, undefined, 6]} frustumCulled={false}>
        <sphereGeometry args={[1, 12, 10]} />
        <meshStandardMaterial color={color} roughness={0.1} emissive={color} emissiveIntensity={0.35} />
      </instancedMesh>
      <object3D ref={pin(board.points, id)} position={middle} />
    </group>
  )
}
