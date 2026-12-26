// Shrinks finished models. node blender/pack.mjs IN_DIR OUT_DIR [name ...]
// Points are rounded to 0.03 mm, everything else to what a screen can show. Nodes stay exact, because the app turns
// eyes and lids around them.
import { readdirSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { quantize, reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

const nodesOf = (doc) => doc.getRoot().listNodes()
  .map((n) => [n.getName(), n.getParentNode()?.getName(), ...n.getTranslation(), ...n.getRotation(), ...n.getScale(), !!n.getMesh()].join()).sort().join('\n')
const boxes = (doc) => doc.getRoot().listMeshes().sort((a, b) => (a.getName() < b.getName() ? -1 : 1))
  .flatMap((m) => m.listPrimitives().flatMap((p) => [...p.getAttribute('POSITION').getMin([]), ...p.getAttribute('POSITION').getMax([]), p.getIndices().getCount()]))

/** Fewer digits, same units: floats that end in zeros pack far better. */
const round = (key, step) => (doc) => {
  const seen = new Set()
  for (const mesh of doc.getRoot().listMeshes()) for (const part of mesh.listPrimitives()) {
    const data = part.getAttribute(key)
    if (!data || seen.has(data) || !(data.getArray() instanceof Float32Array)) continue
    seen.add(data)
    data.setArray(data.getArray().map((v) => Math.round(v / step) * step))
  }
}

const [from, to, ...names] = process.argv.slice(2)
mkdirSync(to, { recursive: true })
let [before, after] = [0, 0]
for (const file of readdirSync(from).filter((f) => f.endsWith('.glb') && (!names.length || names.includes(f.slice(0, -4))))) {
  const doc = await io.read(join(from, file))
  const [nodes, sizes] = [nodesOf(doc), boxes(doc)]
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    round('POSITION', 2 ** -15),
    quantize({ pattern: /^(NORMAL|COLOR_0|TEXCOORD_0)$/, quantizeNormal: 8, quantizeColor: 12, quantizeTexcoord: 12 }),
    round('TEXCOORD_0', 2 ** -11),
  )
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  const start = statSync(join(from, file)).size
  await io.write(join(to, file), doc)
  const check = await io.read(join(to, file))
  const same = boxes(check).every((v, i) => Math.abs(v - sizes[i]) < 5e-5)
  if (nodesOf(check) !== nodes || !same) throw new Error(`${file} changed shape while packing`)
  before += start
  after += statSync(join(to, file)).size
  console.log(file, (start / 1e6).toFixed(2), 'MB to', (statSync(join(to, file)).size / 1e6).toFixed(2), 'MB, same nodes, same shape')
}
console.log('total', (before / 1e6).toFixed(1), 'MB to', (after / 1e6).toFixed(1), 'MB')
