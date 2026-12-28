import { Vector3 } from 'three'
import type { Seat } from './Flyer.tsx'

/** The opening shot of the front page. `low` is 1 down by the soil and 0 back where the camera lives. */
export const opening = { low: 0 }

const soil: Seat = { from: new Vector3(), at: new Vector3() }

/** Puts the camera where the opening shot is now, on its way up to `home`. */
export function riseTo(home: Seat, from: Vector3, at: Vector3) {
  soil.from.set(home.from.x + 0.35, 0.34, home.from.z * 0.7)
  soil.at.set(home.at.x + 0.35, 0.3, 0)
  from.lerpVectors(home.from, soil.from, opening.low)
  at.lerpVectors(home.at, soil.at, opening.low)
}
