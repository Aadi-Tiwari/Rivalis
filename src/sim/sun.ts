import type { PlantState, Position } from './types.ts'
import { SPECIES } from './species.ts'

const RAD = Math.PI / 180
/** Light lost per metre of foliage crossed. A full tomato canopy (0.8 m) blocks about 85%. */
const FOLIAGE_DENSITY = 2.4

export interface SunVector {
  /** Radians above the horizon. */
  altitude: number
  /** Unit vector on the ground pointing toward the sun (+x east, +z south). */
  toSun: Position
}

export function sunAt(latitude: number, dayOfYear: number, solarHour: number): SunVector {
  const lat = latitude * RAD
  const decl = 23.45 * RAD * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365)
  const hourAngle = (solarHour - 12) * 15 * RAD
  const up =
    Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(hourAngle)
  const east = -Math.cos(decl) * Math.sin(hourAngle)
  const south =
    Math.sin(lat) * Math.cos(decl) * Math.cos(hourAngle) - Math.cos(lat) * Math.sin(decl)
  const ground = Math.hypot(east, south) || 1
  return {
    altitude: Math.asin(Math.max(-1, Math.min(1, up))),
    toSun: { x: east / ground, z: south / ground },
  }
}

export const heightOf = (p: PlantState) => SPECIES[p.species].maxHeight * Math.max(0.08, p.size) * (p.tall ?? 1)
export const radiusOf = (p: PlantState) => SPECIES[p.species].maxRadius * Math.max(0.15, p.size)

/** Fraction of direct light that `blocker` removes from `target` for one sun position. */
export function shadeFrom(blocker: PlantState, target: PlantState, sun: SunVector): number {
  if (!blocker.alive || blocker.id === target.id || sun.altitude <= 0) return 0
  const dx = blocker.x - target.x
  const dz = blocker.z - target.z
  const along = dx * sun.toSun.x + dz * sun.toSun.z
  const across = Math.abs(dx * sun.toSun.z - dz * sun.toSun.x)
  const radius = radiusOf(blocker)
  if (across >= radius) return 0

  // Follow the ray from the target's top through the blocker's cylinder of leaves.
  const halfChord = Math.sqrt(radius ** 2 - across ** 2)
  const overTop = (heightOf(blocker) - heightOf(target)) / Math.tan(sun.altitude)
  const enter = Math.max(0, along - halfChord)
  const leave = Math.min(along + halfChord, overTop)
  if (leave <= enter) return 0
  return 1 - Math.exp((-FOLIAGE_DENSITY * (leave - enter)) / Math.cos(sun.altitude))
}

const daySunCache = new Map<string, SunVector[]>()

/** Sun positions at the middle of each daylight hour. */
export function daySun(latitude: number, dayOfYear: number): SunVector[] {
  const key = `${latitude}:${dayOfYear}`
  const cached = daySunCache.get(key)
  if (cached) return cached
  const hours: SunVector[] = []
  for (let h = 0.5; h < 24; h++) {
    const sun = sunAt(latitude, dayOfYear, h)
    if (sun.altitude > 0) hours.push(sun)
  }
  daySunCache.set(key, hours)
  return hours
}

export function directSunHours(target: PlantState, plants: PlantState[], hours: SunVector[]): number {
  let total = 0
  for (const sun of hours) {
    let light = 1
    for (const other of plants) light *= 1 - shadeFrom(other, target, sun)
    total += light
  }
  return total
}
