import { useState, useRef, useEffect } from 'react'
import { MessagesSquare, Sparkles, SendHorizontal, Mic } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { api, path } from '../../services/api'

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
export default function FanHub({ messages, connection }) {
  const [ask, setAsk] = useState(false)
  const [questions, setQuestions] = useState([])
  const [draft, edit] = useState(['', ''])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, listen] = useState(false)
  const feed = useRef(null)
  const { user, open } = useAuth()
  const text = draft[+ask]
  function setText(value) {
    edit((old) => (ask ? [old[0], value] : [value, old[1]]))
  }
  useEffect(() => {
    feed.current.scrollTop = feed.current.scrollHeight
  }, [ask, messages, questions])
  async function send(value) {
    if (!ask && !user) return open('login')
    if (!value.trim()) return
    setError('')
    setBusy(true)
    try {
      if (ask) {
        const result = await api(path + '/ask', { question: value })
        setQuestions((old) => [...old, { question: value, ...result }])
      } else await api(path + '/chat', { text: value })
      setText('')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  function speak() {
    const mic = new Recognition()
    mic.lang = 'en-IN'
    mic.onresult = (e) => setText(e.results[0][0].transcript)
    mic.onend = () => listen(false)
    mic.onerror = () => setError('Could not hear you. Please type your question.')
    listen(true)
    mic.start()
  }
  return (
    <section className="card fan" id="fan">
      <div className="tabs">
        <button
          aria-pressed={!ask}
          disabled={busy || listening}
          onClick={() => {
            setAsk(false)
            setError('')
          }}
        >
          <MessagesSquare />
          Fan Chat
        </button>
        <button
          aria-pressed={ask}
          disabled={busy || listening}
          onClick={() => {
            setAsk(true)
            setError('')
          }}
        >
          <Sparkles />
          Ask the Match
        </button>
      </div>
      <div ref={feed} role="log" className="feed" aria-label={ask ? 'Match questions' : 'Chat messages'}>
        {ask ? (
          <div className="questions">
            {!questions.length && (
              <>
                <Sparkles size={26} />
                <h3>Ask about this match</h3>
                <p>Answers use recorded deliveries.</p>
                {['Who is the top scorer?', 'How many sixes?', 'What is the run rate?'].map((q) => (
                  <button key={q} disabled={busy} onClick={() => send(q)}>
                    {q}
                  </button>
                ))}
              </>
            )}
            {questions.map((q, i) => (
              <div key={i}>
                <strong>{q.question}</strong>
                <p>{q.answer}</p>
                <small>Through delivery #{q.seq}</small>
              </div>
            ))}
            {busy && <p>Checking the scorecard…</p>}
          </div>
        ) : messages.length ? (
          messages.map((m) => (
            <div className="message" key={m._id}>
              <span className={'avatar av' + ((m.name.charCodeAt(0) + m.name.length) % 5)}>
                {m.name
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => Array.from(w)[0])
                  .join('')
                  .toUpperCase()}
              </span>
              <div>
                <strong>{m.name}</strong>
                {m.demo && <small>Demo</small>}
                <time>
                  {new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </time>
                <p>{m.text}</p>
              </div>
            </div>
          ))
        ) : (
          <p className="empty">Be the first to cheer for your team.</p>
        )}
      </div>
      {error && (
        <p className="mx-5" role="alert">
          {error}
        </p>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        <input
          aria-label={ask ? 'Ask the match' : 'Chat message'}
          disabled={busy}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={ask ? 250 : 300}
          placeholder={ask ? (listening ? 'Listening…' : 'Ask a question…') : 'Write a message…'}
        />
        {ask && Recognition && (
          <button
            className="icon"
            type="button"
            aria-label="Voice input"
            disabled={listening || busy}
            onClick={speak}
          >
            <Mic />
          </button>
        )}
        <button className="primary" aria-label="Send" disabled={busy || connection !== 'Live'}>
          <SendHorizontal size={19} />
        </button>
      </form>
    </section>
  )
}
