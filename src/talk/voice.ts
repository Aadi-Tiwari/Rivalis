import type { PreTrainedModel, PreTrainedTokenizer } from '@huggingface/transformers'
import { hasGraphicsCard } from '../gpu.ts'
import { madeUp } from './facts.ts'
import { REACH_OUT, inTrouble, plainWords as clean, tooDark } from './guard.ts'
import { promptFor, type Line, type Speaker } from './prompt.ts'

const LONGEST = 160

/** The model we trained. Served next to the app when it is on this computer, otherwise fetched once from Hugging Face and kept in the browser. */
const HERE = 'voice'
const ELSEWHERE = 'NotAT7600/rivalis-plant-voice'

interface Voice { tokenizer: PreTrainedTokenizer; model: PreTrainedModel; lib: typeof import('@huggingface/transformers') }
let ready: Promise<Voice> | undefined

/** Loads the language model once. It runs on this device, so what you say to your plants stays here. */
export function openVoice(onProgress?: (share: number) => void): Promise<Voice> {
  ready ??= (async () => {
    if (!(await hasGraphicsCard())) throw new Error('No graphics card to run it on')
    const [lib, wasm, mjs, local] = await Promise.all([
      import('@huggingface/transformers'),
      import('onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'),
      import('onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'),
      fetch(`/${HERE}/config.json`).then((r) => r.ok && r.headers.get('content-type')?.includes('json')).catch(() => false),
    ])
    const { AutoModelForCausalLM, AutoTokenizer, env } = lib
    env.allowLocalModels = Boolean(local)
    env.allowRemoteModels = !local
    env.localModelPath = '/'
    env.backends.onnx.wasm!.wasmPaths = { wasm: wasm.default, mjs: mjs.default }
    const from = local ? HERE : ELSEWHERE
    const files = new Map<string, { loaded: number; total: number }>()
    const tokenizer = await AutoTokenizer.from_pretrained(from)
    const model = await AutoModelForCausalLM.from_pretrained(from, {
      device: 'webgpu', dtype: 'q4f16',
      progress_callback: (p) => {
        if (p.status !== 'progress' || !p.file.includes('.onnx')) return
        files.set(p.file, { loaded: p.loaded, total: p.total })
        const all = [...files.values()]
        onProgress?.(all.reduce((t, f) => t + f.loaded, 0) / all.reduce((t, f) => t + f.total, 0))
      },
    })
    return { tokenizer, model, lib }
  })()
  ready.catch(() => { ready = undefined })
  return ready
}

/** The conversation the model has in its head right now, so it only has to read what is new. */
interface Head { system: string; ids: bigint[]; memory: { dispose(): Promise<void> } | null; heard: number }
let head: Head | null = null
/** One answer at a time. The graphics card can't hold two conversations. */
let turn: Promise<unknown> = Promise.resolve()
function queue<T>(job: () => Promise<T>): Promise<T> {
  const next = turn.then(job, job)
  turn = next.catch(() => {})
  return next
}

const SAMPLING = { do_sample: true, temperature: 0.7, top_p: 0.8, top_k: 20, repetition_penalty: 1.05 }
/** The model answers right after an empty thought. voices/train.py taught it with exactly this opening. */
const OPEN = '<|im_start|>assistant\n<think>\n\n</think>\n\n'
const said = (l: Line) => `${l.from === 'you' ? '<|im_start|>user\n' : OPEN}${l.text.replace(/<\|.*?\|>|<\/?think>/g, '')}<|im_end|>\n`

async function forget() {
  const old = head
  head = null
  await old?.memory?.dispose()
}

/** Gets the model's head to the point where it has read `system` and everything up to the last line of `talk`. */
async function listen({ tokenizer }: Voice, system: string, talk: Line[]): Promise<Head> {
  const encode = (text: string) => tokenizer.encode(text, { add_special_tokens: false }).map(BigInt)
  if (head?.system !== system || head.heard > talk.length) {
    await forget()
    head = { system, ids: encode(`<|im_start|>system\n${system}<|im_end|>\n`), memory: null, heard: 0 }
  }
  for (const line of talk.slice(head.heard)) head.ids.push(...encode(said(line)))
  head.heard = talk.length
  return head
}

async function run({ model, lib }: Voice, ids: bigint[], memory: Head['memory'], options: Record<string, unknown>) {
  const shape = [1, ids.length]
  return await model.generate({
    input_ids: new lib.Tensor('int64', BigInt64Array.from(ids), shape), attention_mask: new lib.Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape),
    ...(memory && { past_key_values: memory }), return_dict_in_generate: true, ...options,
  } as Record<string, unknown>) as unknown as { sequences: { tolist(): bigint[][] }; past_key_values: NonNullable<Head['memory']> }
}

/** Reads the plant's notes ahead of time, so the first answer comes sooner. */
export const getReady = (who: Speaker, talk: Line[]) => openVoice().then((voice) => queue(async () => {
  const now = await listen(voice, promptFor(who), talk)
  if (now.memory) return
  now.memory = (await run(voice, now.ids, null, { max_new_tokens: 1, do_sample: false })).past_key_values
}))

/** Answers the last line of the conversation. `onText` gets the answer as it is being written. Empty when it had nothing fit to say. */
export async function reply(who: Speaker, talk: Line[], onText: (soFar: string) => void): Promise<string> {
  if (inTrouble(talk.at(-1)?.text ?? '')) return REACH_OUT
  const voice = await openVoice()
  return queue(async () => {
    const { tokenizer, lib } = voice
    const say = async (ids: bigint[], memory: Head['memory'], options: Record<string, unknown>) => {
      let text = ''
      const streamer = new lib.TextStreamer(tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: (piece: string) => { text += piece; if (!tooDark(text)) onText(clean(text)) } })
      const out = await run(voice, ids, memory, { max_new_tokens: LONGEST, streamer, ...options })
      return { text: clean(text), out }
    }
    const open = tokenizer.encode(OPEN, { add_special_tokens: false }).map(BigInt)
    try {
      const now = await listen(voice, promptFor(who), talk)
      const first = await say([...now.ids, ...open], now.memory, SAMPLING)
      const known = `${who.notes}\n${talk.map((l) => l.text).join('\n')}`
      const wrong = madeUp(first.text, known)
      const dark = tooDark(first.text)
      if (!wrong.length && !dark) {
        head = { ...now, ids: [...first.out.sequences.tolist()[0], ...tokenizer.encode('\n', { add_special_tokens: false }).map(BigInt)], memory: first.out.past_key_values, heard: talk.length + 1 }
        return first.text
      }
      // It made a number up or lost its spirits. Start over with a warning, and cut the sentence if it happens again.
      await first.out.past_key_values.dispose()
      head = null
      const warning = [
        wrong.length && `Don't say ${wrong.join(' or ')}: that is not in the notes. Answer without numbers.`,
        dark && 'Stay a cheeky plant. Complain about the weather or the watering if you like, never about life.',
      ].filter(Boolean).join(' ')
      const warned = await listen(voice, `${promptFor(who)}\n\n${warning}`, talk)
      const second = await say([...warned.ids, ...open], null, { do_sample: false })
      await second.out.past_key_values.dispose()
      head = null
      const honest = (text: string) => (tooDark(text) ? '' : madeUp(text, known).length ? text.replace(/[^.!?]*\d[^.!?]*[.!?]?/g, '').trim() : text)
      return honest(second.text) || honest(first.text)
    } catch (e) {
      await forget().catch(() => {})
      throw e
    }
  })
}
