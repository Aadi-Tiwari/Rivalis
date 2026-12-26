import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

export interface Ask { id: number; /** The network itself, with the first question only. */ network?: ArrayBuffer; side: number; /** RGBA, side by side pixels. */ pixels: Uint8ClampedArray<ArrayBuffer> }
export interface Told { id: number; p?: Float32Array; seen?: Float32Array; wrong?: string }

ort.env.wasm.wasmPaths = { wasm }
ort.env.wasm.numThreads = 1
let session: Promise<ort.InferenceSession> | undefined

async function look({ network, side, pixels }: Ask) {
  if (network) session = ort.InferenceSession.create(network, { executionProviders: ['wasm'] })
  if (!session) throw new Error('The network has to come first')
  const input = new Float32Array(3 * side * side)
  for (let i = 0; i < side * side; i++) for (let c = 0; c < 3; c++) input[c * side * side + i] = pixels[i * 4 + c] / 255
  const out = await (await session).run({ photo: new ort.Tensor('float32', input, [1, 3, side, side]) })
  const seen = (out.seen.data as Float32Array).slice()
  const long = Math.hypot(...seen) || 1
  return { p: (out.sure.data as Float32Array).slice(), seen: seen.map((v) => v / long) }
}

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  // One at a time: a session can't run two photos at once.
  queue = queue.then(() => look(data)).then((told) => postMessage({ id: data.id, ...told } satisfies Told), (e: unknown) => postMessage({ id: data.id, wrong: String(e) } satisfies Told))
}
let queue = Promise.resolve()
