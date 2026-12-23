import { useState, useEffect } from 'react'
import { api, base, cached, path, save } from './api'

function merge(list, items) {
  const combined = new Map([...list, ...items].map((m) => [m._id, m]))
  return [...combined.values()].sort((a, b) => a._id.localeCompare(b._id)).slice(-50)
}
function notify(b) {
  if (!b.wicket || !cached('kb-alerts') || window.Notification?.permission !== 'granted') return
  const body =
    b.bowler + ' gets ' + b.batter + ' • ' + b.score.team + ' ' + b.score.runs + '/' + b.score.wickets
  if (navigator.serviceWorker?.controller)
    navigator.serviceWorker.ready
      .then((reg) => reg.showNotification('Wicket!', { body, icon: '/ball.svg' }))
      .catch(() => {})
  else
    try {
      new Notification('Wicket!', { body })
    } catch {
      /* Platform requires a service worker. */
    }
}
export function useMatch(user) {
  const [balls, setBalls] = useState(() => cached('kb-balls', []))
  const [messages, setMessages] = useState([])
  const [leaders, setLeaders] = useState(null)
  const [predictions, setPredictions] = useState([])
  const [connection, setConnection] = useState('Connecting')
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const [refresh, update] = useState(0)

  useEffect(() => {
    let active = true
    if (user)
      api(path + '/predictions')
        .then((r) => {
          if (active) setPredictions(r.predictions)
        })
        .catch((e) => {
          if (active) setError(e.message)
        })
    else setPredictions([])
    return () => {
      active = false
    }
  }, [user, refresh])
  useEffect(() => {
    let closed = false,
      socket,
      timer,
      watchdog,
      wait = 1000,
      cursor = 0
    const refreshPanels = () => {
      update((n) => n + 1)
      api(path + '/chat')
        .then((r) => {
          if (!closed) setMessages((m) => merge(m, r.messages))
        })
        .catch(() => {
          if (!closed) setError('Could not refresh chat.')
        })
      api(path + '/leaderboard')
        .then((r) => {
          if (!closed) setLeaders(r.leaderboard)
        })
        .catch(() => {
          if (!closed) setError('Could not refresh rankings.')
        })
    }
    function reconnect() {
      if (closed) return
      clearTimeout(watchdog)
      setConnection(navigator.onLine ? 'Reconnecting' : 'Offline')
      clearTimeout(timer)
      timer = setTimeout(connect, wait)
      wait = Math.min(wait * 2, 10000)
    }
    function keepAlive() {
      clearTimeout(watchdog)
      watchdog = setTimeout(() => socket?.close(), 10000)
    }
    async function connect() {
      try {
        if (!cursor) {
          const { matches } = await api('/matches')
          const { balls: history } = await api(path + '/balls?game=' + matches[0].last.game)
          if (closed) return
          cursor = history.at(-1).seq
          setBalls(history)
        }
        const url = new URL('/ws', base || location.origin)
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
        socket = new WebSocket(url + '?matchId=demo&since=' + cursor)
        let live = false
        keepAlive()
        socket.onclose = (e) => {
          if (e.code === 1008) cursor = 0
          reconnect()
        }
        socket.onmessage = (e) => {
          if (closed) return
          const event = JSON.parse(e.data)
          keepAlive()
          if (event.type === 'ready') {
            live = true
            setConnection('Live')
            setError('')
            wait = 1000
            refreshPanels()
          }
          if (event.type === 'ball') {
            if (event.seq !== cursor + 1) {
              socket.close()
              return
            }
            cursor = event.seq
            setBalls((old) => (old.at(-1)?.game === event.game ? [...old, event] : [event]))
            if (live) notify(event)
          }
          if (event.type === 'commentary')
            setBalls((old) =>
              old.map((b) => (b.seq === event.seq ? { ...b, ...event, type: 'ball' } : b))
            )
          if (event.type === 'chat') setMessages((old) => merge(old, [event.message]))
          if (event.type === 'leaderboard') {
            setLeaders(event.leaderboard)
            update((n) => n + 1)
          }
        }
      } catch {
        reconnect()
      }
    }
    connect()
    return () => {
      closed = true
      clearTimeout(timer)
      clearTimeout(watchdog)
      socket?.close()
    }
  }, [attempt])
  useEffect(() => {
    if (balls.length) save('kb-balls', balls)
  }, [balls])
  return {
    balls,
    last: balls.at(-1),
    messages,
    leaders,
    predictions,
    connection,
    error,
    add: (p) => setPredictions((old) => [p, ...old]),
    retry: () => retry((n) => n + 1),
  }
}
