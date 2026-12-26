import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BackSide, CanvasTexture, Color, MeshBasicMaterial } from 'three'

const tint = new Color()
/** Clear at the horizon, full strength overhead. */
const overhead = () => {
  const c = document.createElement('canvas')
  c.width = 4
  c.height = 256
  const g = c.getContext('2d')!
  const fade = g.createLinearGradient(0, 0, 0, 256)
  fade.addColorStop(0, '#fff')
  fade.addColorStop(0.32, '#999')
  fade.addColorStop(0.5, '#000')
  g.fillStyle = fade
  g.fillRect(0, 0, 4, 256)
  return new CanvasTexture(c)
}

/** A sky that is deeper overhead than at the horizon. */
export function Backdrop({ night, clear, gloomy }: { night: boolean; clear: number; gloomy: boolean }) {
  const up = useMemo(overhead, [])
  const sky = useRef<MeshBasicMaterial>(null)
  useFrame((_, delta) => {
    sky.current?.color.lerp(tint.set(night ? '#060d26' : clear < 0.85 ? '#a8642c' : gloomy ? '#66788a' : '#3f93dd'), 1 - Math.exp(-delta * 2))
  })
  return (
    <mesh raycast={() => {}} renderOrder={-10}>
      <sphereGeometry args={[90, 32, 24]} />
      <meshBasicMaterial ref={sky} color="#3f93dd" alphaMap={up} side={BackSide} transparent opacity={0.85} depthWrite={false} fog={false} toneMapped={false} />
    </mesh>
  )
}
