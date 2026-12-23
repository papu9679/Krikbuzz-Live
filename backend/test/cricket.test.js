import test from 'node:test'
import assert from 'node:assert/strict'
import { deliver, pointsFor, nextMarket } from '../src/services/cricket.service.js'
import { ask, refusal, blocked, commentary, highlights } from '../src/services/ai.service.js'

test('wides and no-balls count in totals and lock the over without advancing the legal count', () => {
  let b = deliver(null, 'wide')
  assert.equal(b.score.overs, '0.0')
  assert.equal(nextMarket(b).over, 2)
  b = deliver(b, 'no-ball')
  b = deliver(b, 'wide')
  b = deliver(b, 'W')
  assert.equal(b.score.wickets, 0)
  for (const n of [1, 2, 4, 6, 'W']) b = deliver(b, n)
  assert.equal(b.score.runRate, 16)
  assert.equal(b.score.overs, '1.0')
  assert.equal(b.score.wickets, 1)
  assert.equal(b.score.extras, 3)
  assert.equal(b.overRuns, 16)
  assert.equal(b.endOver, true)
  assert.equal(deliver(b, 2).overRuns, 2)
})
test('chase, all out and next game keep a contiguous cursor', () => {
  let b
  for (let i = 0; i < 10; i++) b = deliver(b, 'W')
  assert.equal(b.endInnings, true)
  assert.deepEqual(nextMarket(b), { game: 1, innings: 2, over: 1 })
  b = deliver(b, 'wide')
  assert.equal(b.endGame, true)
  b = deliver(b, 6)
  assert.equal(b.seq, 12)
  assert.equal(b.game, 2)
  assert.equal(b.score.runs, 6)
})
test('points at bucket edges', () => {
  assert.deepEqual(
    [5, 6, 10, 11].map((n) => pointsFor('0-5', n)),
    [10, 3, 3, 0]
  )
  assert.deepEqual(
    [5, 6, 10, 11].map((n) => pointsFor('6-10', n)),
    [3, 10, 10, 3]
  )
})
test('model output cannot inject invented numbers or arbitrary commentary', async () => {
  const b = deliver(null, 6)
  const liar = async () => ({ key: '987', line: 'A record 987!', indexes: [0, 0, 99] })
  assert.equal(await ask(liar, b, 'Top scorer?'), refusal)
  assert.equal(await commentary(liar, b), null)
  assert.equal((await highlights(liar, b)).length, 3)
  assert.match(await ask(null, b, 'Who is the top scorer?'), /Travis Head.*6 runs/)
  assert.equal(await ask(null, b, 'Who will win?'), refusal)
  assert.equal(await ask(null, b, 'What is the score of England vs Pakistan?'), refusal)
  assert.equal(await ask(null, b, 'What was the score in the previous match?'), refusal)
  assert.match(await ask(null, b, 'What is the current score?'), /AUS 6\/0/)
  assert.equal(await blocked(async () => ({ block: true }), 'test'), true)
})
