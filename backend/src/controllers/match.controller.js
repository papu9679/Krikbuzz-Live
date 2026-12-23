import { Ball, Prediction } from '../models/match.model.js'
import { ask } from '../services/ai.service.js'
import { teams } from '../services/cricket.service.js'
import { latest, leaderboard, present, recentChat, sequence } from '../services/match.service.js'
import { fail } from '../middlewares/verify.middleware.js'

const matchId = 'demo'
function input(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    fail(400, 'Enter 1–' + max + ' characters.')
  return value.trim()
}
export async function matches(req, res) {
  const b = await latest()
  res.json({
    matches: [
      {
        id: matchId,
        venue: 'Wankhede Stadium, Mumbai',
        format: 'T20',
        teams,
        live: true,
        last: b && present(b),
      },
    ],
  })
}
export async function balls(req, res) {
  const since = sequence(req.query.since)
  const filter = { matchId, seq: { $gt: since } }
  if (req.query.game) filter.game = sequence(req.query.game)
  // Keep long replay responses bounded in server memory.
  res.type('json').write('{"balls":[')
  let comma = ''
  for await (const b of Ball.find(filter, { _id: 0 }).sort({ seq: 1 }).lean().cursor()) {
    if (res.destroyed) break
    if (!res.write(comma + JSON.stringify(present(b)))) {
      await new Promise((resolve) => {
        const resume = () => {
          res.off('close', resume)
          res.off('drain', resume)
          resolve()
        }
        res.once('close', resume).once('drain', resume)
      })
    }
    comma = ','
  }
  res.end(']}')
}
export async function predict(req, res) {
  const prediction = await req.app.locals.engine.predict(req.user, req.body ?? {})
  res.status(201).json({ prediction })
}
export async function mine(req, res) {
  res.json({
    predictions: await Prediction.find({ matchId, user: req.user.id })
      .sort({ _id: -1 })
      .limit(50)
      .lean(),
  })
}
export async function leaders(req, res) {
  res.json({ leaderboard: await leaderboard() })
}
export async function messages(req, res) {
  res.json({ messages: await recentChat() })
}
export async function chat(req, res) {
  const message = await req.app.locals.engine.chat(req.user, input(req.body?.text, 300))
  res.status(201).json({ message })
}
export async function question(req, res) {
  const q = input(req.body?.question, 250)
  const b = await latest()
  if (!b) fail(503, 'Waiting for the first delivery.')
  res.json({ answer: await ask(req.app.locals.ai, b, q), seq: b.seq })
}
export async function simulate(req, res) {
  const outcome = req.body?.outcome
  if (outcome !== undefined && ![0, 1, 2, 3, 4, 6, 'W', 'wide', 'no-ball'].includes(outcome))
    fail(400, 'Unknown delivery.')
  res.json({ ball: await req.app.locals.engine.tick(outcome) })
}
