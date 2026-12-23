import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import WebSocket from 'ws'
import { connect } from '../src/config/db.js'
import { User } from '../src/models/user.model.js'
import { createApp } from '../src/app.js'
import { engine } from '../src/services/match.service.js'

test('HTTP and socket contract on a fresh isolated database', { timeout: 25000 }, async (t) => {
  const db = 'krikbuzz_test_' + randomUUID().replaceAll('-', '')
  await connect('mongodb://127.0.0.1:27017/' + db)
  t.after(async () => {
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  const app = await createApp({ secret: randomUUID(), seed: false })
  t.after(() => app.close())
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + app.server.address().port
  const path = '/matches/demo'
  let token
  async function call(url, body, status = 200) {
    const res = await fetch(base + '/api' + url, {
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    })
    const data = await res.json()
    assert.equal(res.status, status, JSON.stringify(data).slice(0, 250))
    return data
  }
  assert.deepEqual(await call('/health'), { status: 'ok' })
  await call(path + '/simulate', {}, 401)
  const credentials = {
    email: 'test@example.com',
    name: 'Test',
    password: 'random-password',
    role: 'admin',
  }
  const signup = await call('/auth/signup', credentials, 201)
  assert.equal(signup.user.role, 'fan')
  assert.ok(signup.token)
  token = (await call('/auth/login', credentials)).token
  await call(path + '/simulate', {}, 403)
  await User.updateOne({ email: credentials.email }, { role: 'admin' })
  assert.equal((await call('/matches')).matches[0].id, 'demo')
  const prediction = { innings: 1, over: 2, bucket: '6-10' }
  await call(path + '/predictions', { ...prediction, over: 1 }, 409)
  await call(path + '/predictions', prediction, 201)
  await call(path + '/predictions', prediction, 409)
  while (!(await call('/matches')).matches[0].last.endOver) await app.match.tick(0)
  await call(path + '/simulate', { outcome: 'wide' })
  await call(path + '/predictions', prediction, 409)
  for (let i = 0; i < 6; i++) await app.match.tick(1)
  assert.equal((await call(path + '/leaderboard')).leaderboard[0].points, 10)
  await call(path + '/balls?since=-2', undefined, 400)
  const history = (await call(path + '/balls?since=2')).balls
  const socket = new WebSocket(base.replace('http', 'ws') + '/ws?matchId=demo&since=2')
  const received = []
  const message = new Promise((resolve) =>
    socket.on('message', (raw) => {
      const event = JSON.parse(raw)
      if (event.type === 'ball') received.push(event.seq)
      if (event.type === 'chat') resolve(event.message)
    })
  )
  await new Promise((resolve) => socket.once('open', resolve))
  const live = await app.match.tick(4)
  await call(path + '/chat', { text: 'hello' }, 201)
  assert.equal((await message).text, 'hello')
  assert.deepEqual(received, [...history.map((b) => b.seq), live.seq])
  socket.close()
  await call(path + '/chat', { text: 'You idiot!' }, 422)
  for (let i = 0; i < 3; i++) await call(path + '/chat', { text: 'Good game' }, 201)
  await call(path + '/chat', { text: 'too fast' }, 429)
  assert.match((await call(path + '/ask', { question: 'Who is the top scorer?' })).answer, /runs/)

  // A disconnected spectator must receive precisely the missing suffix.
  const missed = [await app.match.tick(2), await app.match.tick(0)]
  const resumed = new WebSocket(base.replace('http', 'ws') + '/ws?matchId=demo&since=' + live.seq)
  const replay = []
  await new Promise((resolve, reject) => {
    resumed.on('error', reject)
    resumed.on('message', (raw) => {
      const event = JSON.parse(raw)
      if (event.type === 'ball') replay.push(event.seq)
      if (event.type === 'ready') resolve()
    })
  })
  assert.deepEqual(replay, missed.map((b) => b.seq))
  resumed.close()

  const market = missed.at(-1).market
  const concurrent = await Promise.all(
    [1, 2].map(() =>
      fetch(base + '/api' + path + '/predictions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ ...market, bucket: '11+' }),
      })
    )
  )
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [201, 409])

  // Deliberately stall the model until after the write and initial broadcast.
  const model = Promise.withResolvers()
  const annotated = Promise.withResolvers()
  const events = []
  const delayed = engine((event) => {
    events.push(event)
    if (event.type === 'commentary') annotated.resolve()
  }, async (_, data) => {
    await model.promise
    return { line: data.options[0] }
  })
  const delivery = await delayed.tick(6)
  assert.equal(events[0].type, 'ball')
  assert.equal(events[0].seq, delivery.seq)
  model.resolve()
  await annotated.promise
  assert.equal(events[1].seq, delivery.seq)
  assert.equal(events[1].ai, true)
})
