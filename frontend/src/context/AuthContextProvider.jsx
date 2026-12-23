import { useEffect, useState } from 'react'
import { AuthContext } from './AuthContext'
import { api, cached, save } from '../services/api'
import AuthDialog from '../pages/auth/AuthDialog'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => cached('kb-session'))
  const [mode, open] = useState('')
  function change(next) {
    save('kb-session', next)
    setSession(next)
  }
  async function submit(body) {
    change(await api('/auth/' + mode, body))
    open('')
  }
  useEffect(() => {
    const expire = () => {
      change(null)
      open('login')
    }
    window.addEventListener('kb-expired', expire)
    return () => window.removeEventListener('kb-expired', expire)
  }, [])
  return (
    <AuthContext.Provider value={{ user: session?.user, open, logout: () => change(null) }}>
      {children}
      {mode && <AuthDialog key={mode} mode={mode} open={open} submit={submit} />}
    </AuthContext.Provider>
  )
}
