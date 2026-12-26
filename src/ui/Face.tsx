import { useRef } from 'react'
import { lookOf } from '../scene/models.ts'
import type { PlantState } from '../sim/types.ts'
import { usePlayInView } from './moving.ts'

/** A moving portrait that shows how the plant is doing right now. */
export function Face({ plant }: { plant: PlantState }) {
  const video = useRef<HTMLVideoElement>(null)
  const well = plant.alive && plant.health > 0.55
  const src = `/faces/${lookOf(plant)}${well ? '' : '-dry'}`
  usePlayInView(video, plant.alive)
  return <video key={src} ref={video} className="face" data-alive={plant.alive} src={`${src}.mp4`} poster={`${src}.webp`} muted loop autoPlay={plant.alive} playsInline />
}
