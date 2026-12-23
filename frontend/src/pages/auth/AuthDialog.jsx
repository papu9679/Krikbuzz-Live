import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
export default function AuthDialog({ mode, open, submit }) {
  const ref = useRef(null)
  const login = mode === 'login'
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    ref.current.showModal()
  }, [])
  async function send(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await submit(Object.fromEntries(new FormData(e.currentTarget)))
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <dialog ref={ref} aria-labelledby="auth-title" onCancel={() => open('')}>
      <button className="icon close" aria-label="Close" onClick={() => open('')}>
        <X />
      </button>
      <img width="48" src="/ball.svg" alt="" />
      <h2 id="auth-title">{login ? 'Welcome back' : 'Join Krikbuzz Live'}</h2>
      <p>Make predictions and join the fan chat.</p>
      <form onSubmit={send} className="grid gap-4 my-6">
        {!login && (
          <label>
            Name
            <input autoComplete="name" required name="name" maxLength={40} />
          </label>
        )}
        <label>
          Email
          <input autoComplete="email" required type="email" name="email" />
        </label>
        <label>
          Password
          <input
            required
            type="password"
            autoComplete={login ? 'current-password' : 'new-password'}
            name="password"
            minLength={6}
            maxLength={72}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="primary">
          {busy ? 'Please wait…' : login ? 'Log in' : 'Sign up'}
        </button>
      </form>
      <button className="link" onClick={() => open(login ? 'signup' : 'login')}>
        {login ? 'New here? Sign up' : 'Already a fan? Log in'}
      </button>
    </dialog>
  )
}
