import { Route, Routes, Navigate, useLocation } from 'react-router'
import { Trophy, Target, Radio } from 'lucide-react'
import Navbar from './components/navigation/Navbar'
import Scoreboard from './components/match/Scoreboard'
import MatchDetails from './components/match/MatchDetails'
import Prediction from './components/match/Prediction'
import FanHub from './components/match/FanHub'
import { useAuth } from './context/AuthContext'
import { useMatch } from './services/useMatch'

function Leaderboard({ leaders }) {
  return (
    <section className="card list">
      <h2>
        <Trophy />
        Leaderboard
      </h2>
      <p>Top fans across all demo matches</p>
      {leaders === null ? (
        <p>Loading rankings…</p>
      ) : !leaders.length ? (
        <p className="empty">No scores yet. Lock a prediction to get on the board.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Rank</th>
              <th>Fan</th>
              <th>Picks</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {leaders.map((l, i) => (
              <tr key={l._id}>
                <td>#{i + 1}</td>
                <td>{l.name}</td>
                <td>{l.played}</td>
                <td>
                  <b>{l.points}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
function Predictions({ predictions }) {
  const { user, open } = useAuth()
  return (
    <section className="card list">
      <h2>
        <Target />
        My Predictions
      </h2>
      {!user ? (
        <div className="empty">
          <p>Log in to track your picks and points.</p>
          <button className="primary mt-5" onClick={() => open('login')}>
            Log in
          </button>
        </div>
      ) : !predictions.length ? (
        <p className="empty">Your predictions will appear here after you lock a pick.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Match · Team</th>
              <th>Over</th>
              <th>Pick</th>
              <th>Runs</th>
              <th>Pts</th>
            </tr>
          </thead>
          <tbody>
            {predictions.map((p) => (
              <tr key={p._id}>
                <td>
                  #{p.game} · {p.innings === 1 ? 'AUS' : 'IND'}
                </td>
                <td>{p.over}</td>
                <td>{p.bucket}</td>
                <td>{p.actual ?? '–'}</td>
                <td>{p.voided ? 'Void' : (p.points ?? '–')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
export default function App() {
  const { user } = useAuth()
  const state = useMatch(user)
  const location = useLocation()
  const { connection, last, retry, error } = state
  const waiting = connection !== 'Live'
  return (
    <>
      <Navbar />
      <main className="wrap">
        <h1 className="sr-only">Krikbuzz Live · India vs Australia</h1>
        {(waiting || error) && (
          <div className="notice" role="status">
            <Radio size={18} />
            {waiting ? connection + (last ? ' · Showing saved score' : ' to the match…') : error}
            <button className="link" onClick={retry}>
              Retry
            </button>
          </div>
        )}
        {last ? (
          <div className={'layout ' + (location.pathname === '/' ? '' : 'secondary')}>
            <Scoreboard {...state} />
            <Prediction
              key={[last.market.game, last.market.innings, last.market.over].join('-')}
              {...state}
            />
            <div className="lower">
              <Routes>
                <Route path="/" element={<MatchDetails {...state} />} />
                <Route path="/predictions" element={<Predictions {...state} />} />
                <Route path="/leaderboard" element={<Leaderboard {...state} />} />
                <Route path="*" element={<Navigate replace to="/" />} />
              </Routes>
            </div>
            <FanHub {...state} />
          </div>
        ) : (
          <div className="skeleton" aria-hidden="true" />
        )}
      </main>
    </>
  )
}
