import { useState } from 'react'
import {
  AudioLines,
  ClipboardList,
  ChartNoAxesColumn,
  ChevronDown,
  Sparkles,
  ArrowUp,
} from 'lucide-react'
import { Outcome } from './Scoreboard'

function Stats({ balls, last }) {
  const totals = balls.filter((b) => b.innings === last.innings && (b.endOver || b.seq === last.seq))
  const max = Math.max(...totals.map((b) => b.overRuns), 10)
  const s = last.score
  return (
    <div className="stats">
      <h3>Runs per over · {s.team}</h3>
      <div className="bars">
        {totals.map((b) => (
          <div key={b.seq}>
            <b>{b.overRuns}</b>
            <span style={{ height: (120 * b.overRuns) / max + 2 }} />
            {b.over}
          </div>
        ))}
      </div>
      <div className="numbers">
        {['Fours', 'Sixes', 'Extras', 'Wickets'].map((name) => (
          <div key={name}>
            {name}
            <b>{s[name.toLowerCase()]}</b>
          </div>
        ))}
      </div>
    </div>
  )
}
function Scorecard({ score: s }) {
  return (
    <div className="score-table">
      <h3>
        {s.team} · {s.runs}/{s.wickets} ({s.overs})
      </h3>
      <table>
        <thead>
          <tr>
            <th>Batter</th>
            <th>R</th>
            <th>B</th>
            <th>4s</th>
            <th>6s</th>
            <th>SR</th>
          </tr>
        </thead>
        <tbody>
          {s.batting
            .filter((p, i) => p.balls || i <= s.wickets + 1)
            .map((p) => (
              <tr key={p.name}>
                <td>
                  {p.name}
                  {p.out && <small>b {p.out}</small>}
                </td>
                <td>
                  <strong>{p.runs}</strong>
                </td>
                <td>{p.balls}</td>
                <td>{p.fours}</td>
                <td>{p.sixes}</td>
                <td>{p.balls ? ((100 * p.runs) / p.balls).toFixed(1) : '–'}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p>
        Extras <strong>{s.extras}</strong>
      </p>
      <table>
        <thead>
          <tr>
            <th>Bowler</th>
            <th>O</th>
            <th>R</th>
            <th>W</th>
            <th>Econ</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(s.bowling).map(([name, p]) => (
            <tr key={name}>
              <td>{name}</td>
              <td>
                {Math.floor(p.balls / 6)}.{p.balls % 6}
              </td>
              <td>{p.runs}</td>
              <td>{p.wickets}</td>
              <td>{p.balls ? ((6 * p.runs) / p.balls).toFixed(2) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function Commentary({ balls }) {
  const [limit, setLimit] = useState(20)
  const [filter, setFilter] = useState('All balls')
  const events = balls
    .filter((b) => filter === 'All balls' || (filter === 'Wickets' ? b.wicket : b.runs >= 4))
    .reverse()
  return (
    <>
      <div className="feed-title">
        <h2>
          <span className="live-dot" />
          Ball-by-ball
        </h2>
        <label>
          <select
            aria-label="Filter deliveries"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option>All balls</option>
            <option>Wickets</option>
            <option>Boundaries</option>
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      {!events.length && <p className="empty">No {filter.toLowerCase()} yet.</p>}
      <ol>
        {events.slice(0, limit).map((b) => (
          <li key={b.seq}>
            {b.highlights?.length > 0 && (
              <div className="highlights">
                <h3>
                  <Sparkles size={16} /> {b.score.team} innings highlights
                </h3>
                {b.highlights.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            )}
            <div className="delivery">
              <strong className="ball-no">
                {b.over - 1}.{b.ball}
              </strong>
              <Outcome ball={b} />
              <div className="min-w-0">
                <strong>
                  {b.bowler} <span>to</span> {b.batter}
                </strong>
                <p>{b.commentary}</p>
              </div>
              <time>
                {new Date(b.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </time>
            </div>
          </li>
        ))}
      </ol>
      {events.length > limit && (
        <button className="more link" onClick={() => setLimit(limit + 20)}>
          Show earlier balls <ChevronDown size={16} />
        </button>
      )}
      {limit > 20 && (
        <button className="icon to-top" aria-label="Back to top" onClick={() => window.scrollTo(0, 0)}>
          <ArrowUp />
        </button>
      )}
    </>
  )
}
export default function MatchDetails({ balls, last }) {
  const [tab, select] = useState('Commentary')
  return (
    <section className="card details">
      <div className="tabs">
        {[
          [AudioLines, 'Commentary'],
          [ClipboardList, 'Scorecard'],
          [ChartNoAxesColumn, 'Match Stats'],
        ].map(([Icon, name]) => (
          <button key={name} aria-pressed={tab === name} onClick={() => select(name)}>
            <Icon />
            {name}
          </button>
        ))}
      </div>
      {tab === 'Commentary' ? (
        <Commentary balls={balls} />
      ) : tab === 'Scorecard' ? (
        <>
          <Scorecard score={last.score} />
          {last.first && <Scorecard score={last.first} />}
        </>
      ) : (
        <Stats last={last} balls={balls} />
      )}
    </section>
  )
}
