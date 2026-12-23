import { NavLink, Link } from 'react-router'
import { Bell, BellRing, LogOut, Moon, Sun, Radio, Trophy, Target } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useAuth } from '../../context/AuthContext'
import { cached, save } from '../../services/api'

export default function Navbar() {
  const { user, open, logout } = useAuth()
  const [dark, toggle] = useState(() => cached('kb-dark', false))
  const [alerts, setAlerts] = useState(() => cached('kb-alerts', false))
  const [note, setNote] = useState('')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    save('kb-dark', dark)
  }, [dark])
  useEffect(() => {
    if (note) {
      const timer = setTimeout(() => setNote(''), 4000)
      return () => clearTimeout(timer)
    }
  }, [note])
  async function enable() {
    if (!alerts && (!window.Notification || (await Notification.requestPermission()) !== 'granted')) {
      setNote('Allow notifications in a supported browser to get wicket alerts.')
      return
    }
    save('kb-alerts', !alerts)
    setAlerts(!alerts)
    setNote(alerts ? 'Wicket alerts off' : 'Wicket alerts on while this page is open')
  }
  return (
    <header>
      <div className="wrap bar">
        <Link to="/" className="brand">
          <img src="/ball.svg" alt="" />
          Krikbuzz<span>Live</span>
        </Link>
        <nav aria-label="Main">
          <NavLink to="/">
            <Radio />
            Live Match
          </NavLink>
          <NavLink to="/leaderboard">
            <Trophy />
            Leaderboard
          </NavLink>
          <NavLink to="/predictions">
            <Target />
            My Predictions
          </NavLink>
        </nav>
        <div className="actions">
          <button
            className="icon"
            title="Wicket alerts"
            aria-label="Wicket alerts"
            aria-pressed={alerts}
            onClick={enable}
          >
            {alerts ? <BellRing /> : <Bell />}
          </button>
          <button
            className="icon"
            aria-label="Dark mode"
            aria-pressed={dark}
            onClick={() => toggle(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <i />
          {user ? (
            <>
              <strong className="truncate max-w-28">{user.name}</strong>
              <button className="icon" onClick={logout} aria-label="Log out">
                <LogOut />
              </button>
            </>
          ) : (
            <>
              <button className="login" onClick={() => open('login')}>
                Log in
              </button>
              <button className="primary" onClick={() => open('signup')}>
                Sign up
              </button>
            </>
          )}
        </div>
        {note && (
          <div className="toast" role="status">
            {note}
          </div>
        )}
      </div>
    </header>
  )
}
