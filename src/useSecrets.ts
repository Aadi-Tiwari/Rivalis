import { useCallback, useEffect, useRef, useState } from 'react'
import { activity } from './scene/gaze.ts'
import { SECRETS, type Secret } from './secrets.ts'
import { recall } from './store.ts'

const KEY = 'rivalis-secrets'
const NAP_AFTER = 45_000
const read = () => { try { return JSON.parse(recall(KEY, '-garden-secrets') ?? '[]') as Secret[] } catch { return [] } }

/** Typed words, long naps and the running count of what has been found. */
export function useSecrets() {
  const [asleep, setAsleep] = useState(false)
  const [party, setParty] = useState<'rain' | 'dance' | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const found = useRef(read())

  const discover = useCallback((s: Secret) => {
    if (found.current.includes(s)) return
    found.current = [...found.current, s]
    try { localStorage.setItem(KEY, JSON.stringify(found.current)) } catch { /* not remembered */ }
    setToast(`Secret found: ${SECRETS[s]}. ${found.current.length} of ${Object.keys(SECRETS).length}.`)
  }, [])

  useEffect(() => {
    if (!toast) return
    const done = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(done)
  }, [toast])
  useEffect(() => {
    if (!party) return
    const done = setTimeout(() => setParty(null), 9000)
    return () => clearTimeout(done)
  }, [party])

  useEffect(() => {
    let typed = ''
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.key.length !== 1) return
      typed = (typed + e.key.toLowerCase()).slice(-5)
      const word = typed.endsWith('rain') ? 'rain' : typed.endsWith('dance') ? 'dance' : null
      if (word) { typed = ''; setParty(word); discover(word) }
    }
    addEventListener('keydown', key)
    const nap = setInterval(() => {
      const idle = performance.now() - activity.at > NAP_AFTER
      setAsleep(idle)
      if (idle) discover('sleep')
    }, 500)
    return () => { removeEventListener('keydown', key); clearInterval(nap) }
  }, [discover])

  return { asleep, party, toast, discover }
}
