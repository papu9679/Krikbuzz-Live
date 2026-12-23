import { MapPin } from 'lucide-react'
import india from 'flag-icons/flags/4x3/in.svg'
import australia from 'flag-icons/flags/4x3/au.svg'

export function Outcome({ ball: b }) {
  const label = b.wicket ? 'W' : b.extra === 'wide' ? 'Wd' : b.extra ? 'Nb' : b.runs
  return (
    <span
      className={'outcome value' + label}
      aria-label={b.wicket ? 'Wicket' : b.extra || b.runs + ' runs'}
    >
      {label}
    </span>
  )
}

function Team({ score, ind, active }) {
  return (
    <div className={'team ' + (active ? 'active' : '')}>
      <img src={ind ? india : australia} alt="" />
      <h2>
        {ind ? 'India' : 'Australia'}
        {active && (
          <svg viewBox="0 0 24 24" aria-label="Batting" width="18" fill="currentColor">
            <path d="m2 16 11-11 6 6L8 22H5l-3-3zM15 5l5-5 3 3-5 5z" />
          </svg>
        )}
      </h2>
      {score ? (
        <strong>
          {score.runs}/{score.wickets} <small>({score.overs})</small>
        </strong>
      ) : (
        <span>Yet to bat</span>
      )}
    </div>
  )
}
export default function Scoreboard({ last: b, balls, connection }) {
  const s = b.score,
    chasing = b.innings === 2
  const thisOver = balls.filter((x) => x.innings === b.innings && x.over === b.over)
  const remaining = 6 - thisOver.filter((x) => x.legal).length
  return (
    <section className="card board" aria-label="Live scoreboard">
      <div className="stadium">
        <div className="meta">
          <span className={'signal ' + connection}>
            <i />
            {connection}
          </span>
          T20 International <b>•</b> Demo Match
          <span className="venue">
            <MapPin size={15} /> Wankhede Stadium, Mumbai
          </span>
        </div>
        <div className="teams" aria-live="polite" aria-atomic="true">
          <Team score={s} ind={chasing} active={!b.endInnings} />
          <Team score={b.first} ind={!chasing} />
        </div>
        <div className="situation">
          <strong>{b.status}</strong>
          <div>
            <span>CRR</span> {s.runRate.toFixed(2)}
            {chasing && !b.endGame && (
              <>
                <i />
                <span>RRR</span> {(((b.first.runs + 1 - s.runs) * 6) / (120 - s.legalBalls)).toFixed(2)}
              </>
            )}
          </div>
        </div>
      </div>
      <div className="over">
        <strong>This over</strong>
        <div className="dots">
          {thisOver.map((x) => (
            <Outcome key={x.seq} ball={x} />
          ))}
          {!b.endOver &&
            Array.from({ length: remaining }, (_, i) => <span key={i} className="outcome future" />)}
        </div>
        <div className="total">
          <b>{b.overRuns}</b> {b.overRuns === 1 ? 'run' : 'runs'}
        </div>
      </div>
    </section>
  )
}
