import * as ort from 'onnxruntime-web/webgpu'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import type { Ask, Told } from './looker.ts'

ort.env.wasm.wasmPaths = { wasm }
// It warns about every step it keeps off the graphics card, which is how it should be.
ort.env.logLevel = 'error'
let session: Promise<ort.InferenceSession> | undefined

async function look({ network, side, pixels }: Ask) {
  if (network) session = ort.InferenceSession.create(network, { executionProviders: ['webgpu'], logSeverityLevel: 3 })
  if (!session) throw new Error('The network has to come first')
  const input = new Float32Array(3 * side * side)
  for (let i = 0; i < side * side; i++) for (let c = 0; c < 3; c++) input[c * side * side + i] = pixels[i * 4 + c] / 255
  const out = await (await session).run({ photo: new ort.Tensor('float32', input, [1, 3, side, side]) })
  return { p: (out.sure.data as Float32Array).slice() }
}

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  queue = queue.then(() => look(data)).then((told) => postMessage({ id: data.id, ...told } satisfies Told), (e: unknown) => postMessage({ id: data.id, wrong: String(e) } satisfies Told))
}
let queue = Promise.resolve()
