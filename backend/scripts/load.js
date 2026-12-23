import WebSocket from 'ws'
import assert from 'node:assert/strict'
const host = (process.argv[2] || 'http://127.0.0.1:3000').replace(/\/$/, '')
const { matches } = await (await fetch(host + '/api/matches')).json()
const since = matches[0].last.seq
const timeout = setTimeout(() => {
  console.error('Timed out waiting for all fans')
  process.exit(1)
}, 30000)
const latencies = []
let ready = 0,
  start = Infinity
const results = await Promise.all(
  Array.from(
    { length: 50 },
    () =>
      new Promise((resolve, reject) => {
        let cursor = since
        const measured = []
        const socket = new WebSocket(host.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + cursor)
        socket.on('error', reject)
        socket.on('message', (raw) => {
          const b = JSON.parse(raw)
          if (b.type === 'ready' && ++ready === 50) start = Date.now()
          if (b.type !== 'ball') return
          assert.equal(b.seq, ++cursor)
          if (Date.parse(b.at) < start || measured.length === 5) return
          measured.push(b.seq)
          latencies.push(Date.now() - Date.parse(b.at))
          if (measured.length === 5) {
            socket.close()
            resolve(measured)
          }
        })
      })
  )
)
clearTimeout(timeout)
for (const series of results) assert.deepEqual(series, results[0])
assert.equal(latencies.length, 250)
console.log(
  '50 fans × 5 deliveries, p95',
  latencies.sort((a, b) => a - b)[237],
  'ms, worst',
  latencies.at(-1),
  'ms'
)
assert.ok(latencies[0] >= 0 && latencies.at(-1) < 1000, 'Sync clocks and verify latency')
