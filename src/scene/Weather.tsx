import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Color, DirectionalLight, Fog, HemisphereLight, MathUtils } from 'three'
import { MOTION } from '../motion.ts'
import type { Bed } from '../sim/beds.ts'
import { sunAt } from '../sim/sun.ts'
import type { WeatherWeek } from '../sim/types.ts'
import { Hail, Streaks } from './Falling.tsx'
import type { Standing } from './Forest.tsx'
import type { Shelters } from './roofs.ts'

const [mix, air] = [new Color(), new Color()]

/** The sky for this week, from what the weather is really doing. */
export function skyOf(w: WeatherWeek, dry: boolean): string {
  if ((w.clear ?? 1) < 0.85) return '#dd9450'
  if (w.hail) return '#8d9cab'
  if (w.rain > 60) return '#93a7b5'
  if ((w.wind ?? 0) > 0.2) return '#bccdd6'
  if (w.tMean > 29) return '#fbdfa8'
  if (w.tMean < 16) return '#d6e4f2'
  return dry ? '#cfe5ea' : '#a9d8f4'
}

/** At high speed every night would be a flash, so the sun only crosses the sky, once in this many seconds. */
const SWEEP = 1.3
const [NIGHT, GLOW] = ['#16254d', '#f6b98c']

interface Props { weather: WeatherWeek; beds: Bed[]; standing: Standing; shelters: Shelters; dry: boolean; hour: number; latitude: number; shower: boolean; night: boolean; quick: boolean }

export function Weather({ weather, beds, standing, shelters, dry, hour, latitude, shower, night, quick }: Props) {
  const { scene } = useThree()
  const sun = useRef<DirectionalLight>(null)
  const fill = useRef<HemisphereLight>(null)
  const clear = weather.clear ?? 1
  const gloomy = weather.rain > 60 || weather.hail ? 0.45 : 1
  const sky = night ? NIGHT : skyOf(weather, dry)

  const wind = weather.wind ?? 0
  const swept = useRef(0)
  const clock = useRef(hour)

  useFrame(({ camera }, delta) => {
    const ease = 1 - Math.exp(-delta * (night ? 1.6 : 3))
    swept.current = quick ? swept.current + delta : 0
    // The time moves in steps, the sun glides. Over midnight it takes the short way round.
    const behind = ((hour - clock.current + 36) % 24) - 12
    clock.current = (clock.current + behind * (1 - Math.exp(-delta * 6)) + 24) % 24
    const time = quick ? (MOTION ? 7 + ((swept.current / SWEEP + 0.3) % 1) * 11 : 12) : night ? 10 : clock.current
    // The same sun position the shade calculation uses.
    const { altitude, toSun } = sunAt(latitude, weather.dayOfYear, time)
    const up = Math.max(0.05, altitude)
    if (sun.current) {
      sun.current.position.set(toSun.x * Math.cos(up) * 6, Math.sin(up) * 6, toSun.z * Math.cos(up) * 6)
      sun.current.intensity = MathUtils.lerp(sun.current.intensity, night ? 1.5 : 3 * Math.min(1, up * 2.2) * clear * gloomy, ease)
      sun.current.color.lerp(mix.set(night ? '#a9c4ff' : clear < 0.85 ? '#ff9d4d' : up < 0.35 ? '#ffc78a' : '#fff0d6'), ease)
    }
    if (fill.current) fill.current.intensity = MathUtils.lerp(fill.current.intensity, night ? 1.05 : 1.3 + 0.9 * clear * Math.min(1, up * 2), ease)
    const glow = night || quick ? 0 : 0.6 * clear * gloomy * MathUtils.clamp(1 - altitude / 0.32, 0, 1)
    air.set(sky).lerp(mix.set(GLOW), glow)
    if (scene.background instanceof Color) scene.background.lerp(air, ease)
    if (scene.fog instanceof Fog) {
      scene.fog.color.lerp(air, ease)
      // Fog starts behind the beds, however far back the camera is.
      const away = camera.position.length()
      scene.fog.near = MathUtils.lerp(scene.fog.near, clear < 0.85 ? away * 0.72 : away + 2.5, ease)
      scene.fog.far = MathUtils.lerp(scene.fog.far, clear < 0.85 ? away * 1.15 + clear * 9 : away + 14, ease)
    }
  })

  const rain = shower ? 500 : weather.rain > 10 ? Math.min(900, 150 + weather.rain * 3) : 0
  return (
    <>
      <color attach="background" args={['#b9def3']} />
      <fog attach="fog" args={['#b9def3', 10, 22]} />
      <hemisphereLight ref={fill} args={['#eef7fc', night ? '#4d6484' : '#93815f', 2]} />
      <directionalLight position={[-3, 1.6, 4]} intensity={0.7} color="#eef5dd" />
      <directionalLight
        ref={sun} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005} shadow-normalBias={0.02}
        shadow-camera-left={-3.2} shadow-camera-right={3.2} shadow-camera-top={3.2} shadow-camera-bottom={-3.2}
      />
      {/* Thick over the beds, as you would see it close by, and thinner out to the trees. */}
      {rain > 0 && <Streaks count={Math.round(rain)} area={[7, 5]} high={4.4} speed={8} long={0.2} thick={0.0065} color="#d9e9f3" opacity={0.6} wind={wind} />}
      {rain > 0 && <Streaks count={Math.round(rain * (innerWidth < 900 ? 1.2 : 3.6))} area={[30, 26]} middle={2} high={7} speed={9} long={0.26} thick={0.0085} color="#d9e9f3" opacity={0.42} wind={wind} />}
      <Hail strength={weather.hail ?? 0} wind={wind} beds={beds} shelters={shelters} trees={standing.trees} />
    </>
  )
}
