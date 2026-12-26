import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  Color, DoubleSide, Fog, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Vector4,
  Float32BufferAttribute,
} from 'three'
import { MOTION } from '../motion.ts'
import { inBed, type Bed } from '../sim/beds.ts'
import type { Spot } from './Forest.tsx'
import { LAWN, fenceOf, outside } from './ground.ts'
import { throughSmoke } from './haze.ts'
import type { Mood } from './mood.ts'

const roll = (n: number) => { const v = Math.sin(n * 91.7 + 4.1) * 43758.5453; return v - Math.floor(v) }

/** A leaf folded along its middle, one metre long. */
function leafShape() {
  const g = new InstancedBufferGeometry()
  const rib = [[0, 0], [0, 0.4], [0, 0.72], [0, 1]], rim = [[0.27, 0.3], [0.24, 0.66]]
  const at = [...rib.map(([x, y]) => [x, y, 0]), ...[1, -1].flatMap((side) => rim.map(([x, y]) => [x * side, y, 0.1]))].flat()
  g.setAttribute('position', new Float32BufferAttribute(at, 3))
  g.setIndex([0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 0, 1, 6, 1, 7, 6, 1, 2, 7, 2, 3, 7])
  g.computeVertexNormals()
  return g
}

/** Leaves the trees lose: torn off by wind and hail, let go in a drought. Some are in the air and some lie in the grass. */
export function LostLeaves({ trees, beds, mood }: { trees: Spot[]; beds: Bed[]; mood: Mood }) {
  const mesh = useRef<Mesh>(null)
  const { geometry, material } = useMemo(() => {
    const small = innerWidth < 900
    const [flying, lying] = small ? [160, 260] : [640, 1100]
    const fence = fenceOf(beds)
    const from: number[] = [], luck: number[] = []
    for (let i = 0; i < flying; i++) {
      const t = trees[Math.floor(roll(i + 0.1) * trees.length)], a = roll(i + 0.4) * 6.28, r = t.size * (0.5 + roll(i + 0.7) * 0.7)
      // One in three is already over the yard. The wind brought it from farther off, so it only shows in the wind.
      if (i % 3 === 0) from.push(-fence.side + roll(i + 0.2) * fence.side * 1.5, 0.6 + roll(i + 0.5) * 2.6, fence.back + roll(i + 0.8) * (fence.front - fence.back), 1)
      else from.push(t.x + Math.cos(a) * r, t.size * (1.1 + roll(i + 0.9) * 1.9), t.z + Math.sin(a) * r, 0)
      luck.push(roll(i + 0.15), roll(i + 0.35), i / flying, roll(i + 0.55))
    }
    for (let i = 0, k = 0; k < lying && i < lying * 6; i++) {
      const n = i + 5000
      const x = (roll(n) - 0.5) * 2 * (fence.side + 4), z = fence.back - 4 + roll(n + 0.3) * (fence.front - fence.back + 8)
      const past = outside(fence, x, z)
      // Most of them lie near the trees, and fewer and fewer out on the lawn.
      if (inBed({ x, z }, beds) || roll(n + 0.6) > (past > -1 ? 1 : Math.max(0.16, 1 + (past + 1) * 0.42))) continue
      from.push(x, LAWN + 0.035 + roll(n + 0.8) * 0.07, z, 2)
      luck.push(roll(n + 0.15), roll(n + 0.35), roll(n + 0.45), roll(n + 0.55))
      k++
    }
    const g = leafShape()
    g.setAttribute('aFrom', new InstancedBufferAttribute(new Float32Array(from), 4))
    g.setAttribute('aLuck', new InstancedBufferAttribute(new Float32Array(luck), 4))
    const m = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.75 })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, mood)
      throughSmoke(shader)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aFrom, aLuck;
          uniform float uTime, uWind, uHail, uDead;
          varying vec3 vLeaf;
          mat3 spun(vec3 a) {
            vec3 s = sin(a), c = cos(a);
            return mat3(c.z, s.z, 0., -s.z, c.z, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., c.x, s.x, 0., -s.x, c.x) * mat3(c.y, 0., -s.y, 0., 1., 0., s.y, 0., c.y);
          }`)
        .replace('#include <beginnormal_vertex>', `
          float shownNear = 1.;
          bool lies = aFrom.w > 1.5;
          float blow = clamp(uWind * 1.4, 0., 1.);
          float t = fract(uTime * (.12 + .06 * aLuck.x + .2 * uWind) + aLuck.y);
          // Without wind it is down after half of its time and stays there for the rest.
          float fall = min(1., t / mix(.55, 1., blow));
          float air = lies ? 0. : 1. - smoothstep(.93, 1., fall) * (1. - blow);
          vec3 spot = aFrom.xyz;
          if (!lies) {
            spot.y = mix(aFrom.y, ${(LAWN + 0.08).toFixed(2)}, mix(fall, fall * .7, blow)) + blow * .35 * sin(t * 17. + aLuck.x * 9.) * (1. - fall * .6);
            spot.x += blow * uWind * 15. * fall * (.55 + .45 * fall) + air * .22 * sin(t * 26. + aLuck.y * 20.);
            spot.z += air * .2 * cos(t * 21. + aLuck.x * 20.) + blow * fall * 2.4;
          }
          float loose = aFrom.w > .5 && !lies ? blow : max(max(blow, uHail), uDead * .4);
          // One that brushes past the lens would fill the picture.
          shownNear = smoothstep(2.4, 4.4, distance(spot, cameraPosition));
          float much = lies ? max(uDead, max(uHail * .45, uWind * .2)) : loose;
          float shown = smoothstep(0., .06, much - aLuck.z) * (lies ? 1. : smoothstep(0., .05, t) * (1. - smoothstep(.94, 1., t)) * shownNear);
          mat3 pose = spun(vec3(1.5708 + air * uTime * (3. + 3. * aLuck.x) + (aLuck.w - .5) * (lies ? .9 : .4), air * uTime * 2.2 + aLuck.x * 1.2 - .6, aLuck.w * 6.283));
          vec3 objectNormal = pose * normal;
          vec3 green = mix(vec3(.16, .38, .05), vec3(.40, .62, .16), aLuck.w), brown = mix(vec3(.44, .33, .17), vec3(.21, .14, .08), aLuck.w);
          vLeaf = mix(green, brown, max(smoothstep(.02, .3, uDead), blow * step(.62, aLuck.x) * .7));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = pose * position * shown * (.075 + .05 * aLuck.x) + spot;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vLeaf;')
    }
    return { geometry: g, material: m }
  }, [trees, beds, mood])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])
  useFrame(() => { if (mesh.current) mesh.current.visible = Math.max(mood.uDead.value, mood.uHail.value, mood.uWind.value) > 0.02 })
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} raycast={() => {}} visible={false} />
}

/** Water that runs off the crowns and falls from their edges. */
export function Drips({ trees, mood }: { trees: Spot[]; mood: Mood }) {
  const mesh = useRef<Mesh>(null)
  const { geometry, material } = useMemo(() => {
    const EACH = innerWidth < 900 ? 7 : 12
    const g = new InstancedBufferGeometry()
    const quad = new PlaneGeometry(1, 1)
    g.index = quad.index
    g.setAttribute('position', quad.getAttribute('position'))
    const at = new Float32Array(trees.length * EACH * 4)
    trees.forEach((t, k) => {
      for (let i = 0; i < EACH; i++) {
        const n = k * EACH + i, a = roll(n + 0.7) * Math.PI * 2, r = t.size * (0.55 + roll(n + 0.2) * 0.65)
        at.set([t.x + Math.cos(a) * r, t.size * (0.85 + roll(n + 0.5) * 0.5), t.z + Math.sin(a) * r, roll(n + 0.9)], n * 4)
      }
    })
    g.setAttribute('aDrop', new InstancedBufferAttribute(at, 4))
    const m = new MeshBasicMaterial({ color: '#e6f3fb', transparent: true, opacity: 0.8, depthWrite: false })
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, mood)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aDrop;\nuniform float uTime, uWet;')
        .replace('#include <begin_vertex>', `
          float t = fract(uTime * .62 + aDrop.w * 7.);
          // It hangs from the leaf first, then lets go.
          float fall = clamp((t - .45) / .3, 0., 1.);
          float tail = mix(.03, .17, fall) * step(t, .75) * step(aDrop.w, uWet * 1.02 - .02);
          vec3 side = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]));
          vec3 transformed = aDrop.xyz + side * position.x * .017 * smoothstep(0., .3, t);
          transformed.y += position.y * tail - fall * fall * (aDrop.y + .2);`)
    }
    return { geometry: g, material: m }
  }, [trees, mood])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])
  useFrame(() => { if (mesh.current) mesh.current.visible = MOTION && mood.uWet.value > 0.05 })
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} raycast={() => {}} visible={false} />
}

/** Standing water in the grass and round the trunks. It rises out of the low spots first. */
export function Puddles({ beds, mood }: { beds: Bed[]; mood: Mood }) {
  const mesh = useRef<Mesh>(null)
  const material = useMemo(() => {
    const { back, front, side } = fenceOf(beds)
    return new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: mood.uTime, uFlood: mood.uFlood, uRain: mood.uRain, uSky: { value: new Color() }, uYard: { value: new Vector4(side, back, front, 0) } },
      vertexShader: `
        varying vec3 vAt;
        void main() { vAt = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.); }`,
      fragmentShader: `
        uniform float uTime, uFlood, uRain;
        uniform vec3 uSky;
        uniform vec4 uYard;
        varying vec3 vAt;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float hills(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1.)), f.x), f.y);
        }
        void main() {
          vec2 p = vAt.xz;
          float low = hills(p * .62) * .65 + hills(p * 1.7 + 9.) * .27 + hills(p * 5. + 3.) * .08;
          float past = max(abs(p.x) - uYard.x, max(uYard.y - p.y, p.y - uYard.z));
          float shore = mix(1.02, .40, uFlood) - .16 * smoothstep(-2.4, .4, past) * uFlood;
          float deep = smoothstep(shore - .02, shore + .10, low);
          if (deep < .01) discard;
          vec2 slope = vec2(0.);
          for (int k = 0; k < 2; k++) {
            vec2 q = p * (k == 0 ? 2.3 : 3.4) + float(k) * 5.;
            vec2 cell = floor(q);
            float turn = uTime * 1.3 + hash(cell) * 9.;
            vec2 d = fract(q) - .3 - .4 * vec2(hash(cell + floor(turn)), hash(cell + floor(turn) + 7.));
            float r = length(d), life = fract(turn);
            slope += normalize(d + 1e-4) * sin((r - life * .42) * 60.) * exp(-pow((r - life * .42) * 13., 2.)) * (1. - life) * uRain;
          }
          slope += .10 * vec2(sin(p.x * 7. + uTime * 1.1 + p.y * 3.), cos(p.y * 8. - uTime * .9 + p.x * 2.));
          vec3 eye = normalize(cameraPosition - vAt);
          vec3 n = normalize(vec3(slope.x * .35, 1., slope.y * .35));
          float glance = pow(1. - max(dot(eye, n), 0.), 3.);
          vec3 sky = uSky * (.78 + .5 * n.x + .5 * n.z);
          vec3 c = mix(vec3(.13, .13, .10), sky, .52 + .44 * glance);
          // A bright rim where the water meets the grass.
          c += .10 * smoothstep(.0, .5, deep) * smoothstep(1., .5, deep);
          gl_FragColor = vec4(c, deep * (.74 + .2 * glance));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  }, [beds, mood])
  useEffect(() => () => material.dispose(), [material])
  useFrame(({ scene }) => {
    if (!mesh.current) return
    const deep = mood.uFlood.value
    mesh.current.visible = deep > 0.02
    mesh.current.position.y = LAWN + 0.02 + deep * 0.055
    if (scene.fog instanceof Fog) (material.uniforms.uSky.value as Color).copy(scene.fog.color)
  })
  return (
    <mesh ref={mesh} material={material} rotation-x={-Math.PI / 2} raycast={() => {}} visible={false}>
      <circleGeometry args={[24, 48]} />
    </mesh>
  )
}
