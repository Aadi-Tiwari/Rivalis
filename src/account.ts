import { useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
// Both of these are meant to be public. What protects a garden is the database rule that you can only touch your own row.
import project from './data/supabase.json'
import { currentGarden, onGarden, revive, updateGarden, type Garden } from './store.ts'

/** Signing in is optional. Without a project the site simply keeps gardens on this device. */
const HAS_PROJECT = Boolean(project.url && project.publishableKey)

const SESSION = 'garden-account'
/** The version of the saved garden this device last saw, so a newer one from another device wins. */
const SEEN = 'garden-seen'
const REST = 1500

export interface Account {
  email: string | null
  /** What is happening to your garden's saved copy. */
  copy: 'none' | 'saving' | 'saved' | 'waiting'
}

let account: Account = { email: null, copy: 'none' }
const listeners = new Set<() => void>()
const listen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const tell = (change: Partial<Account>) => { account = { ...account, ...change }; listeners.forEach((l) => l()) }
export const useAccount = () => useSyncExternalStore(listen, () => account)

/** Whether new accounts can be made right now. Asked once, and offline the answer is no. Needing a confirmation email counts as no: the server only mails the project's own team. */
let open = false
let asked: Promise<void> | null = null
async function ask() {
  try {
    const answer = await fetch(`${project.url}/auth/v1/settings`, { headers: { apikey: project.publishableKey } })
    const settings = (await answer.json()) as { disable_signup?: boolean; mailer_autoconfirm?: boolean; external?: { email?: boolean } }
    open = answer.ok && !settings.disable_signup && settings.external?.email === true && settings.mailer_autoconfirm === true
  } catch { open = false }
  if (!open) asked = null
  listeners.forEach((l) => l())
}
const watch = (l: () => void) => {
  if (HAS_PROJECT) asked ??= ask()
  return listen(l)
}
/** A button that leads nowhere is worse than none, so this one only shows while the server takes sign-ups, or to somebody already in. */
export const useCanSignIn = () => useSyncExternalStore(watch, () => open || account.email !== null)

/** The library only loads for people who sign in. */
let ready: Promise<SupabaseClient> | null = null
const client = () => (ready ??= import('@supabase/supabase-js').then(({ createClient }) => createClient(project.url, project.publishableKey, { auth: { storageKey: SESSION } })))

/** The photo stays behind. The page promises it never leaves the device. */
const forSaving = (garden: Garden) => ({ ...garden, photo: null })

let timer: ReturnType<typeof setTimeout> | undefined
let lastSaved = ''
let stop: (() => void) | null = null

async function save() {
  const garden = forSaving(currentGarden())
  const text = JSON.stringify(garden)
  if (text === lastSaved) return tell({ copy: 'saved' })
  tell({ copy: 'saving' })
  const updated_at = new Date().toISOString()
  const { error } = await (await client()).from('gardens').upsert({ garden, updated_at })
  // Nothing is lost when this fails. The garden is still on this device, and goes up with the next change or when the connection is back.
  if (error) return tell({ copy: 'waiting' })
  lastSaved = text
  localStorage.setItem(SEEN, updated_at)
  tell({ copy: 'saved' })
}

const saveSoon = () => { clearTimeout(timer); timer = setTimeout(() => void save(), REST) }

/** Brings this device and the saved copy together, then keeps them that way. */
async function follow(email: string) {
  if (stop) return
  stop = onGarden(saveSoon)
  addEventListener('online', saveSoon)
  tell({ email })
  const { data, error } = await (await client()).from('gardens').select('garden, updated_at').maybeSingle<{ garden: Partial<Garden>; updated_at: string }>()
  if (error) return tell({ copy: 'waiting' })
  const seen = localStorage.getItem(SEEN)
  if (data && (!seen || Date.parse(data.updated_at) > Date.parse(seen))) {
    // Goes through the normal edit, so Undo brings back what was here before.
    updateGarden(revive(data.garden))
    lastSaved = JSON.stringify(forSaving(currentGarden()))
    localStorage.setItem(SEEN, data.updated_at)
    clearTimeout(timer)
    return tell({ copy: 'saved' })
  }
  await save()
}

function leave() {
  stop?.()
  stop = null
  removeEventListener('online', saveSoon)
  clearTimeout(timer)
  lastSaved = ''
  localStorage.removeItem(SEEN)
  tell({ email: null, copy: 'none' })
}

const WORDS: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match an account.',
  user_already_exists: 'There’s already an account with that email. Sign in instead.',
  email_exists: 'There’s already an account with that email. Sign in instead.',
  weak_password: 'Pick a longer password, at least 8 characters.',
  email_address_invalid: 'That email address doesn’t look right.',
  validation_failed: 'That email address doesn’t look right.',
  email_not_confirmed: 'Open the link we emailed you first, then sign in.',
  over_request_rate_limit: 'Too many tries. Wait a minute, then try again.',
}

/** Returns what to tell the person, or null when it worked. */
export async function signIn(how: 'in' | 'new', email: string, password: string): Promise<string | null> {
  const { auth } = await client()
  const { data, error } = await (how === 'in' ? auth.signInWithPassword({ email, password }) : auth.signUp({ email, password }))
  if (error) return WORDS[error.code ?? ''] ?? (navigator.onLine ? 'That didn’t work. Try again in a moment.' : 'You’re offline. Your garden is still saved on this device.')
  if (!data.session) return 'Almost there. Open the link we just emailed you, then sign in.'
  await follow(email)
  return null
}

export async function signOut() {
  await (await client()).auth.signOut({ scope: 'local' })
  leave()
}

/** Removes the saved copy and signs out. The garden on this device stays. */
export async function forgetGarden(): Promise<boolean> {
  const db = await client()
  const { data } = await db.auth.getUser()
  if (!data.user) return false
  const { error } = await db.from('gardens').delete().eq('user_id', data.user.id)
  if (!error) await signOut()
  return !error
}

/** Picks up where you left off if this browser is still signed in. */
export async function resume() {
  if (!HAS_PROJECT || !localStorage.getItem(SESSION)) return
  const { data } = await (await client()).auth.getSession()
  if (data.session?.user.email) await follow(data.session.user.email)
}
