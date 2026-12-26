import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { Mesh, type MeshStandardMaterial, type Object3D } from 'three'

export type Visitor = 'bee' | 'white' | 'swallowtail'

/** A hair is lit like the skin it grows from, whichever side of it you see. Flipping the normal would turn half the coat black. */
const softCoat: MeshStandardMaterial['onBeforeCompile'] = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
    float faceDirection = 1.;
    vec3 normal = normalize(vNormal);
    vec3 nonPerturbedNormal = normal;`)
}

/** A visitor from Blender with its wings on their hinges. `flap` lifts the front and hind pair by an angle each. */
export function useCreature(kind: Visitor) {
  const { scene } = useGLTF('/models/creatures.glb')
  return useMemo(() => {
    const source = scene.getObjectByName(kind)
    if (!source) throw new Error(`No model for ${kind}`)
    const model = source.clone(true)
    const front: [Object3D, number][] = []
    const hind: [Object3D, number][] = []
    model.traverse((o) => {
      if (o instanceof Mesh && o.material.name === 'hair') o.material.onBeforeCompile = softCoat
      const wing = /_(fore|hind)_([lr])$/.exec(o.name)
      if (wing) (wing[1] === 'fore' ? front : hind).push([o, wing[2] === 'l' ? 1 : -1])
    })
    const flap = (fore: number, back: number) => {
      for (const [wing, side] of front) wing.rotation.z = side * fore
      for (const [wing, side] of hind) wing.rotation.z = side * back
    }
    return { model, flap }
  }, [scene, kind])
}
