/** Things that happen once and then play out: a pour, a burst of leaves, a knock to the camera. */
export interface Burst { kind: 'leaf' | 'splash' | 'puff' | 'spark'; x: number; y: number; z: number; at: number }
export interface PourShow { x: number; z: number; litres: number; at: number }

const seconds = () => performance.now() / 1000
export const POUR_LASTS = 2.6

export const fx = {
  bursts: [] as Burst[],
  pour: null as PourShow | null,
  shakeUntil: 0,
  shakeBy: 0,
}

export const now = seconds

export function burst(kind: Burst['kind'], x: number, y: number, z: number) {
  fx.bursts = [...fx.bursts.filter((b) => seconds() - b.at < 1.4), { kind, x, y, z, at: seconds() }].slice(-24)
}

export function showPour(x: number, z: number, litres: number) {
  fx.pour = { x, z, litres, at: seconds() }
}

export function shake(by: number, lasts = 0.5) {
  fx.shakeBy = by
  fx.shakeUntil = seconds() + lasts
}
