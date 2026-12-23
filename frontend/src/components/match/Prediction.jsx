import { useState } from 'react'
import { Target, LockKeyhole, Check, CircleHelp } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { api, path } from '../../services/api'

export default function Prediction({ last, predictions, add, connection }) {
  const [pick, choose] = useState('')
  const [busy, setBusy] = useState(false)
  const [tip, setTip] = useState(false)
  const [error, setError] = useState('')
  const { user, open } = useAuth()
  const { game, innings, over } = last.market
  const locked = predictions.find((p) => p.game === game && p.innings === innings && p.over === over)
  async function submit() {
    if (!user) return open('login')
    if (!pick) return setError('Select a run range first.')
    setBusy(true)
    try {
      add((await api(path + '/predictions', { game, innings, over, bucket: pick })).prediction)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card predict">
      <div className="flex items-center gap-2.5">
        <div className="target">
          <Target size={22} />
        </div>
        <h2>Predict & Win</h2>
        <button
          className="help"
          onClick={() => setTip(!tip)}
          aria-label="Scoring rules"
          aria-expanded={tip}
        >
          <CircleHelp size={17} />
        </button>
        <span className="points">+10 pts</span>
      </div>
      {tip && (
        <p className="tip">
          Earn 10 points for the right range or 3 for the adjacent range. One pick per over, locked on
          submission.
        </p>
      )}
      <p>
        How many runs in <strong>Over {over}</strong>
        {innings !== last.innings ? ' (' + (innings === 1 ? 'AUS' : 'IND') + ')' : ''}?
      </p>
      <div className="choices">
        {['0-5', '6-10', '11+'].map((value) => (
          <button
            key={value}
            disabled={!!locked || busy}
            aria-pressed={(locked?.bucket || pick) === value}
            onClick={() => {
              choose(value)
              setError('')
            }}
          >
            {value.replace('-', '–')} <span>runs</span>
          </button>
        ))}
      </div>
      <button
        disabled={!!locked || busy || connection !== 'Live'}
        className="primary w-full"
        onClick={submit}
      >
        {locked ? (
          <>
            <Check size={17} />
            Prediction locked
          </>
        ) : (
          <>
            <LockKeyhole size={16} />
            {busy ? 'Locking…' : 'Lock prediction'}
          </>
        )}
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
