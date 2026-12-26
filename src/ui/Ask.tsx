import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp } from 'lucide-react'
import { hasGraphicsCard } from '../gpu.ts'
import type { Line, Speaker } from '../talk/prompt.ts'
import { getReady, openVoice, reply } from '../talk/voice.ts'

const IDEAS = ['How are you feeling?', 'Should I water you today?', 'Who needs help most?', 'Tell me a secret']
/** Conversations stay with their plant until the page closes. */
const memory = new Map<string, Line[]>()

/** A real conversation with one plant. `plain` is what it says where the language model can't run. */
export function Ask({ id, speaker, plain, onSay }: { id: string; speaker: Speaker; plain: string; onSay: (text: string) => void }) {
  const [talk, setTalk] = useState<Line[]>(() => memory.get(id) ?? [])
  const [question, setQuestion] = useState('')
  const [state, setState] = useState<'idle' | 'loading' | 'thinking'>('idle')
  const [loaded, setLoaded] = useState(0)
  const [writing, setWriting] = useState('')
  const thread = useRef<HTMLDivElement>(null)
  const here = useRef(true)
  const [canTalk, setCanTalk] = useState(false)
  useEffect(() => { void hasGraphicsCard().then(setCanTalk) }, [])
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  useEffect(() => { thread.current?.scrollTo({ top: thread.current.scrollHeight }) }, [talk, writing, state])

  const ask = async (q: string) => {
    if (!q.trim() || state !== 'idle') return
    const asked: Line[] = [...talk, { from: 'you', text: q.trim() }]
    setTalk(asked)
    setQuestion('')
    setState('loading')
    let answer = plain
    try {
      await openVoice(setLoaded)
      setState('thinking')
      answer = (await reply(speaker, asked, setWriting)) || plain
    } catch (e) { console.warn('The voice could not run, so the plant used its plain sentence.', e); answer = `I can’t find my voice on this device right now. What I can tell you: ${plain}` }
    const all: Line[] = [...asked, { from: 'plant', text: answer }]
    memory.set(id, all)
    if (!here.current) return
    setTalk(all)
    setWriting('')
    setState('idle')
    onSay(answer.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? answer)
  }
  const send = (e: FormEvent) => { e.preventDefault(); void ask(question) }

  if (!canTalk) return null
  return (
    <section className="talk">
      {(talk.length > 0 || state !== 'idle') && (
        <div className="thread" ref={thread} data-busy={state !== 'idle'} aria-live="polite">
          {talk.map((l, i) => <p key={i} data-from={l.from}>{l.text}</p>)}
          {state === 'loading' && <p data-from="plant" className="wait-talk">{loaded > 0 && loaded < 1 ? `Finding my voice, ${Math.round(loaded * 100)}%. Only the first time.` : 'Waking up…'}</p>}
          {state === 'thinking' && <p data-from="plant" className={writing ? undefined : 'wait-talk'}>{writing || 'Thinking…'}</p>}
        </div>
      )}
      <form onSubmit={send}>
        <input value={question} maxLength={300} placeholder={`Ask ${speaker.name} anything`} aria-label={`Ask ${speaker.name} anything`} onFocus={() => { openVoice(setLoaded).then(() => getReady(speaker, talk)).catch(() => {}) }} onChange={(e) => setQuestion(e.target.value)} />
        <button type="submit" className="icon" aria-label="Ask" disabled={!question.trim() || state !== 'idle'}><ArrowUp size={18} /></button>
      </form>
      {!talk.length && <div className="ideas">{IDEAS.map((q) => <button key={q} type="button" onClick={() => void ask(q)}>{q}</button>)}</div>}
    </section>
  )
}
