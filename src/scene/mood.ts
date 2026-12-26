import { MathUtils, Vector3, type IUniform } from 'three'
import { MOTION } from '../motion.ts'
import type { WeatherWeek } from '../sim/types.ts'
import { stages } from './drought.ts'

const DIALS = ['uWind', 'uRain', 'uWet', 'uFlood', 'uHail', 'uDry', 'uDead', 'uHeat', 'uCold', 'uRime', 'uAsh', 'uSun', 'uLoad', 'uTorn'] as const
type Dial = typeof DIALS[number]

/** What the weather is doing to the trees right now. Everything that grows round the yard reads the same numbers. */
export type Mood = Record<Dial | 'uTime', IUniform<number>> & { uEye: IUniform<Vector3> }

export const newMood = (): Mood => ({
  uTime: { value: 4 }, uEye: { value: new Vector3() },
  ...Object.fromEntries(DIALS.map((d) => [d, { value: 0 }])) as Record<Dial, IUniform<number>>,
})

const share = (v: number, from: number, to: number) => MathUtils.clamp((v - from) / (to - from), 0, 1)

/** A week that averages 13 degrees has nights with frost. A full cold snap in June gets down to about there. */
const chill = (w: WeatherWeek) => share(w.tMean, 16.5, 13.5)

/** Rain washes it off again. */
export const rime = (w: WeatherWeek) => chill(w) * (1 - share(w.rain, 8, 58) * 0.9)

/** Each dial from 0 to 1, read off the weather itself. So a natural frost in January shows just as a cold snap in June does. */
export function dialsOf(w: WeatherWeek, thirst: number, night: boolean, shower: boolean): Record<Dial, number> {
  const [wind, hail, ash] = [w.wind ?? 0, w.hail ?? 0, share(1 - (w.clear ?? 1), 0.1, 0.75)]
  const rain = Math.max(share(w.rain, 8, 58), shower ? 0.8 : 0), flood = w.soaked ? Math.max(0.3, share(w.rain, 20, 260)) : 0
  // A crown shows the strongest of what weighs it down, not the sum.
  const heat = share(w.tMean, 28, 36), cold = chill(w)
  const { leaves, dead } = stages(thirst)
  return {
    uWind: wind, uRain: MOTION ? rain : 0, uTorn: hail, uWet: Math.max(rain, hail * 0.5), uFlood: flood, uHail: MOTION ? hail : 0, uDry: leaves, uDead: dead, uHeat: heat, uCold: cold, uRime: rime(w), uAsh: ash,
    uSun: night || rain > 0.3 || hail > 0 || ash > 0 ? 0 : 1 - wind * 0.6,
    uLoad: Math.max(rain * 0.35, flood, heat * 0.8, leaves * 0.45, cold * 0.25),
  }
}

/** Moves every dial towards the weather. It is there after about a second. */
export function follow(mood: Mood, to: Record<Dial, number>, delta: number) {
  // Picking a weather costs one slow frame, which would otherwise jump half of the way.
  const ease = 1 - Math.exp(-Math.min(delta, 0.05) * 3)
  for (const d of DIALS) mood[d].value = MathUtils.lerp(mood[d].value, to[d], ease)
}
