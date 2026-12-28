import { useState, type FormEvent } from 'react'
import { CircleUserRound, CloudCheck, CloudOff, CloudUpload } from 'lucide-react'
import { forgetGarden, signIn, signOut, useAccount } from '../account.ts'
import { Pick } from './kit.tsx'

const COPY = {
  none: { icon: CloudUpload, text: 'Getting your garden…' },
  saving: { icon: CloudUpload, text: 'Saving your garden…' },
  saved: { icon: CloudCheck, text: 'Your garden is saved. Sign in anywhere to carry on.' },
  waiting: { icon: CloudOff, text: 'Can’t reach the server right now. Your garden is safe on this device and will save when you’re back online.' },
}

/** Keeps your garden with your account. Everything also works without one. */
export function SignIn() {
  const { email, copy } = useAccount()
  const [how, setHow] = useState<'in' | 'new'>('new')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const { icon: Icon, text } = COPY[copy]

  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setNote(null)
    setNote(await signIn(how, String(form.get('email')).trim(), String(form.get('password'))).catch(() => 'Can’t reach the server. Your garden is still saved on this device.'))
    setBusy(false)
  }

  return (
    <>
      <button type="button" className="button" title={email ? 'Your account' : 'Sign in to save your progress'} popoverTarget="account"><CircleUserRound size={18} /><span>{email ? 'Saved' : 'Save progress'}</span></button>
      <div id="account" popover="auto" className="panel setup">
        {email ? (
          <>
            <h2>Signed in</h2>
            <p><b>{email}</b></p>
            <p className="copy"><Icon size={18} aria-hidden="true" />{text}</p>
            <button type="button" className="button strong" onClick={() => void signOut()}>Sign out</button>
            <button type="button" className="quiet" onClick={() => void forgetGarden().then((ok) => setNote(ok ? null : 'That didn’t work. Try again in a moment.'))}>Delete my saved garden</button>
          </>
        ) : (
          <>
            <h2>Save your progress</h2>
            <p>Sign in and your garden saves by itself, so you can carry on from your phone or your computer. You stay signed in on this browser. Photos never leave your device.</p>
            <Pick label="New or returning" value={how} options={[['new', 'New account'], ['in', 'I have one']]} onPick={(v) => { setHow(v); setNote(null) }} />
            <form onSubmit={(e) => void send(e)}>
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" required />
              <label htmlFor="password">Password</label>
              <input id="password" name="password" type="password" minLength={8} autoComplete={how === 'new' ? 'new-password' : 'current-password'} required />
              <button type="submit" className="button strong" disabled={busy}>{busy ? 'One moment…' : how === 'new' ? 'Create account' : 'Sign in'}</button>
            </form>
          </>
        )}
        {note && <p role="alert">{note}</p>}
      </div>
    </>
  )
}
