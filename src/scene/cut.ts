// Leaves press against a tunnel or a windbreak, they don't go through it. Anything drawn with a cut stays on its own side.
import { useEffect } from 'react'
import { Mesh, Vector4, type Material, type Object3D, type WebGLProgramParametersWithUniforms } from 'three'
import type { Position } from '../sim/types.ts'
import { under, type Shelters } from './roofs.ts'

const MOST = 6
/** Farther from a shelter than this, in metres, nothing of a plant can touch it. */
const NEAR = 1.1
type Uniforms = Record<'uCounts' | 'uBoxes' | 'uArches' | 'uWalls', { value: Vector4 | Vector4[] }>
export interface Cut { key: string; uniforms: Uniforms }

/** What stands close to this spot, and which side of it the spot is on. Null when there is nothing to cut. */
export function cutFor(at: Position, { tunnels, walls }: Shelters): Cut | null {
  const close = (b: { x0: number; x1: number }, z0: number, z1: number) => at.x > b.x0 - NEAR && at.x < b.x1 + NEAR && at.z > z0 - NEAR && at.z < z1 + NEAR
  const ts = tunnels.filter((t) => close(t, t.z0, t.z1)).slice(0, MOST)
  const ws = walls.filter((w) => close(w, w.z, w.z)).slice(0, MOST)
  if (!ts.length && !ws.length) return null
  const fill = (list: Vector4[]) => [...list, ...Array.from({ length: MOST - list.length }, () => new Vector4())]
  const uniforms = {
    uCounts: { value: new Vector4(ts.length, ts.findIndex((t) => under(t, at)), ws.length, 0) },
    uBoxes: { value: fill(ts.map((t) => new Vector4(t.x0, t.x1, (t.z0 + t.z1) / 2, (t.z1 - t.z0) / 2))) },
    uArches: { value: fill(ts.map((t) => new Vector4(t.y, t.high, t.round / 2, 0))) },
    uWalls: { value: fill(ws.map((w) => new Vector4(w.x0, w.x1, w.z, w.high * (at.z >= w.z ? 1 : -1)))) },
  }
  return { key: JSON.stringify(uniforms), uniforms }
}

const TEST = /* glsl */`
  for (int i = 0; i < ${MOST}; i++) {
    if (float(i) >= uCounts.x) break;
    vec4 b = uBoxes[i], a = uArches[i];
    if (vCut.x < b.x || vCut.x > b.y) continue;
    bool mine = float(i) == uCounts.y;
    // The cloth hangs a little inside its hoops.
    float slack = mine ? .965 : 1.;
    float s = 1. - pow((vCut.z - b.z) / (b.w * slack), 2.);
    bool in_ = s > 0. && vCut.y - a.x < a.y * slack * pow(max(s, 0.), a.z);
    if (in_ != mine) discard;
  }
  for (int i = 0; i < ${MOST}; i++) {
    if (float(i) >= uCounts.z) break;
    vec4 w = uWalls[i];
    if (vCut.x > w.x && vCut.x < w.y && vCut.y < abs(w.w) && (vCut.z - w.z) * sign(w.w) < .018) discard;
  }`

export function cutting(shader: WebGLProgramParametersWithUniforms, { uniforms }: Cut) {
  Object.assign(shader.uniforms, uniforms)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCut;')
    .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 cutAt = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        cutAt = instanceMatrix * cutAt;
      #endif
      vCut = (modelMatrix * cutAt).xyz;`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vCut;\nuniform vec4 uCounts, uBoxes[${MOST}], uArches[${MOST}], uWalls[${MOST}];`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${TEST}`)
}

function withCut(source: Material, cut: Cut): Material {
  const made = source.clone()
  made.onBeforeCompile = (shader, renderer) => { source.onBeforeCompile(shader, renderer); cutting(shader, cut) }
  made.customProgramCacheKey = () => `${source.customProgramCacheKey()} cut`
  return made
}

/** Gives everything in a model materials that stop at the shelters around it, and its own back when they are gone. */
export function useCut(model: Object3D, cut: Cut | null) {
  useEffect(() => {
    if (!cut) return
    const swapped: [Mesh, Material][] = []
    const made = new Map<Material, Material>()
    model.traverse((o) => {
      if (!(o instanceof Mesh) || Array.isArray(o.material)) return
      const own = o.material as Material
      if (!made.has(own)) made.set(own, withCut(own, cut))
      swapped.push([o, own])
      o.material = made.get(own)!
    })
    return () => {
      for (const [mesh, own] of swapped) mesh.material = own
      for (const m of made.values()) m.dispose()
    }
  }, [model, cut])
}
