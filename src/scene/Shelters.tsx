import { useEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, Mesh, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { SAG, type Roof, type Shelters, type Tunnel } from './roofs.ts'

const [STEEL, GREEN, OAK, IRON, PALE, CREAM, STRIPE, SNOW] = ['#aab2b8', '#3f9a55', '#a9713d', '#2c3032', '#d8b98a', '#f3ead2', '#4f9a78', '#f4f8f8']

function dyed(g: BufferGeometry, color: string) {
  const { r, g: green, b } = new Color(color)
  g.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: g.getAttribute('position').count }, () => [r, green, b]).flat()), 3))
  return g
}
const tube = (points: Vector3[], thick: number, color: string, sides = 8) =>
  dyed(new TubeGeometry(new CatmullRomCurve3(points), Math.max(1, (points.length - 1) * (points.length > 2 ? 2 : 1)), thick, sides), color)
const rod = (a: Vector3, b: Vector3, thick: number, color: string, sides = 8) => tube([a, b], thick, color, sides)

/** A sheet from a function of two shares, with its weave at the same size however big it is. */
function sheet(at: (u: number, v: number) => Vector3, across: number, along: number, size: [number, number], color: string, from = 0, to = 1) {
  const [place, uv, index]: number[][] = [[], [], []]
  for (let i = 0; i <= across; i++) for (let j = 0; j <= along; j++) {
    const [u, v] = [from + (i / across) * (to - from), j / along]
    place.push(...at(u, v).toArray())
    uv.push(u * size[0] * 7, v * size[1] * 7)
    if (i < across && j < along) { const k = i * (along + 1) + j; index.push(k, k + 1, k + along + 1, k + 1, k + along + 2, k + along + 1) }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(place), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return dyed(g, color)
}
const spaced = (from: number, to: number, step: number) => { const n = Math.max(1, Math.round((to - from) / step)); return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n) }

type Parts = Record<string, BufferGeometry>
const together = (parts: Record<string, BufferGeometry[]>): Parts => Object.fromEntries(Object.entries(parts).map(([name, list]) => {
  const one = mergeGeometries(list)
  for (const g of list) g.dispose()
  return [name, one]
}))

/** Hoops with frost fleece pulled over them. */
function tunnel({ x0, x1, z0, z1, high, round }: Tunnel): Parts {
  const [middle, half, long] = [(z0 + z1) / 2, (z1 - z0) / 2, x1 - x0]
  const tall = high > 1.1
  const arch = (a: number, x: number, grow = 1) => new Vector3(x, Math.max(0, Math.sin(a)) ** round * high * grow, middle - Math.cos(a) * half * grow)
  const hoops = spaced(x0, x1, tall ? 0.42 : 0.27)
  const gap = hoops[1] - hoops[0]
  const steps = tall ? 44 : 28
  // Closer together near the ground, where a boxy arch bends the most.
  const turn = (t: number) => Math.PI * (t - Math.sin(t * Math.PI * 2) * (tall ? 0.1 : 0))
  const thick = tall ? 0.0095 : 0.0062
  const fleece = (u: number, v: number) => {
    const x = x0 - 0.012 + u * (long + 0.024)
    const between = Math.sin(Math.min(1, Math.max(0, ((x - x0) / gap) % 1)) * Math.PI)
    const a = turn(v)
    return arch(a, x, 1.01 - 0.026 * between * Math.sin(a) + 0.002 * Math.sin(a * 17 + x * 30))
  }
  const sides = [z0 - 0.008, z1 + 0.008]
  return together({
    fleece: [sheet(fleece, hoops.length * 6, steps, [long, high * 2 + half], SNOW)],
    metal: hoops.map((x) => tube(Array.from({ length: steps + 1 }, (_, i) => arch(turn(i / steps), x)), thick, STEEL)),
    plastic: hoops.flatMap((x) => [0.17, 0.4, 0.6, 0.83].map((t) => rod(arch(turn(t - 0.007), x, 1.012), arch(turn(t + 0.007), x, 1.012), thick * 1.7, GREEN))),
    wood: [
      rod(new Vector3(x0, high - 0.014, middle), new Vector3(x1, high - 0.014, middle), 0.007, OAK),
      ...sides.map((z) => rod(new Vector3(x0 - 0.02, 0.012, z), new Vector3(x1 + 0.02, 0.012, z), 0.0115, OAK)),
    ],
    iron: sides.flatMap((z, i) => spaced(x0 + 0.17, x1 - 0.17, 0.36).map((x) => {
      const out = i ? 1 : -1
      return tube([new Vector3(x, 0.001, z + out * 0.01), new Vector3(x, 0.026, z + out * 0.014), new Vector3(x, 0.03, z - out * 0.004)], 0.003, IRON, 6)
    })),
  })
}

/** Posts and a striped cloth, laced on at the corners. */
function sail({ x0, x1, z0, z1, high }: Roof): Parts {
  const [cx, cz, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2]
  const posts = spaced(x0, x1, 1.25).flatMap((x) => [z0, z1].map((z) => new Vector3(x, 0, z)))
  const [cw, cd] = [w - 0.045, d - 0.045]
  const cloth = (u: number, v: number) => {
    const [x, z] = [u * 2 - 1, v * 2 - 1]
    const pull = (s: number, by: number) => 1 - (0.045 / by) * (1 - s * s)
    const sag = (SAG - 0.03) * (1 - x * x) * (1 - z * z) + (0.03 * (2 - x * x - z * z)) / 2
    const fold = 0.006 * Math.sin((x + z) * 9) * (1 - x * x) * (1 - z * z)
    return new Vector3(cx + x * cw * pull(z, cw), high - 0.012 - sag + fold, cz + z * cd * pull(x, cd))
  }
  const stripes = Math.round((w * 2) / 0.15) | 1
  const hem = (at: (t: number) => Vector3) => tube(Array.from({ length: 21 }, (_, i) => at(i / 20)), 0.0042, CREAM, 5)
  return together({
    cloth: Array.from({ length: stripes }, (_, i) => sheet(cloth, 4, 28, [w * 2, d * 2], i % 2 ? STRIPE : CREAM, i / stripes, (i + 1) / stripes)),
    wood: posts.flatMap((p) => [
      rod(p, p.clone().setY(high + 0.03), 0.0125, OAK, 10),
      dyed(new SphereGeometry(0.016, 12, 8).translate(p.x, high + 0.038, p.z), OAK),
    ]),
    straw: [
      hem((t) => cloth(t, 0)), hem((t) => cloth(1, t)), hem((t) => cloth(t, 1)), hem((t) => cloth(0, t)),
      ...posts.map((p) => dyed(new TorusGeometry(0.0155, 0.0035, 5, 16).rotateX(Math.PI / 2).translate(p.x, high - 0.012, p.z), PALE)),
      ...posts.map((p) => rod(p.clone().setY(high - 0.012), cloth((p.x - x0) / (w * 2), p.z === z0 ? 0 : 1), 0.0026, PALE, 5)),
    ],
  })
}

function Built({ of: roof, name, make }: { of: Roof; name: string; make: () => Parts }) {
  const { scene } = useGLTF('/models/props.glb')
  const parts = useMemo(make, [make])
  const looks = useMemo(() => Object.fromEntries(Object.keys(parts).map((part) => {
    const look = (scene.getObjectByName(`${name}_${part}`) as Mesh).material as Material
    // Thin enough to see who is in there, through two layers of it.
    return [part, part === 'fleece' ? Object.assign(look.clone(), { opacity: 0.26 }) : look]
  })), [scene, name, parts])
  useEffect(() => () => { for (const g of Object.values(parts)) g.dispose() }, [parts])
  return (
    <group position-y={roof.y}>
      {Object.entries(parts).map(([part, geometry]) => (
        <mesh
          key={part} geometry={geometry} material={looks[part]}
          castShadow={part !== 'fleece'} receiveShadow raycast={() => {}}
        />
      ))}
    </group>
  )
}
const TunnelOf = ({ t }: { t: Tunnel }) => <Built of={t} name="cover" make={useMemo(() => () => tunnel(t), [t])} />
const SailOf = ({ s }: { s: Roof }) => <Built of={s} name="shade" make={useMemo(() => () => sail(s), [s])} />

/** The tunnels and the sails. With `only`, just the one that this thing is part of. */
export function Roofs({ shelters: { tunnels, sails }, only }: { shelters: Shelters; only?: string }) {
  const shown = <T extends Roof>(list: T[]) => (only ? list.filter((r) => r.ids.includes(only)) : list)
  return (
    <>
      {shown(tunnels).map((t) => <TunnelOf key={only ?? t.ids.join()} t={t} />)}
      {shown(sails).map((s) => <SailOf key={only ?? s.ids.join()} s={s} />)}
    </>
  )
}
