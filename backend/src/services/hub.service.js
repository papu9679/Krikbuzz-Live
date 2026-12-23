import { WebSocketServer, WebSocket } from 'ws'
import { createClient } from 'redis'
import { Ball } from '../models/match.model.js'
import { latest, present, sequence } from './match.service.js'

const channel = 'krikbuzz:demo'
export async function hub(server, redisUrl, replica) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024, perMessageDeflate: false })
  function broadcast(event) {
    const raw = JSON.stringify(event)
    for (const socket of wss.clients) socket.receive?.(event, raw)
  }
  let redis
  if (redisUrl) {
    redis = createClient({ url: redisUrl })
    redis.on('error', () => console.error('Redis unavailable'))
    if (replica)
      redis.on('reconnecting', () => {
        // Force clients to resume from Mongo rather than skip a pub/sub gap.
        for (const s of wss.clients) s.terminate()
      })
    await redis.connect()
    if (replica) await redis.subscribe(channel, (raw) => broadcast(JSON.parse(raw)))
  }
  function publish(event) {
    broadcast(event)
    if (redis && !replica)
      redis.publish(channel, JSON.stringify(event)).catch(() => console.error('Publish failed'))
  }
  const heartbeat = setInterval(() => {
    for (const s of wss.clients) {
      if (!s.alive || (replica && !redis?.isReady)) {
        s.terminate()
        continue
      }
      s.alive = false
      s.ping()
    }
  }, 15000)
  heartbeat.unref()
  wss.on('connection', async (socket, req) => {
    socket.on('error', () => socket.terminate())
    socket.alive = true
    socket.on('pong', () => {
      socket.alive = true
    })
    try {
      const params = new URL(req.url, 'http://localhost').searchParams
      if (params.get('matchId') !== 'demo') return socket.close(1008, 'Unknown match')
      let cursor = sequence(params.get('since'))
      let pending = []
      function send(event, raw) {
        if (socket.readyState !== WebSocket.OPEN) return
        if (event.type === 'ball') {
          if (event.seq <= cursor) return
          if (event.seq !== cursor + 1) return socket.close(1013, 'Resume from last sequence')
          cursor = event.seq
        }
        if (socket.bufferedAmount > 4 * 1024 * 1024) return socket.close(1013, 'Slow consumer')
        socket.send(raw || JSON.stringify(event))
      }
      // Subscribe before reading the high watermark. No await between drain and live.
      socket.receive = (event, raw) => (pending ? pending.push([event, raw]) : send(event, raw))
      const high = (await latest())?.seq ?? 0
      if (cursor > high) return socket.close(1008, 'Sequence is ahead of match')
      while (cursor < high && socket.readyState === WebSocket.OPEN) {
        const page = await Ball.find({ matchId: 'demo', seq: { $gt: cursor, $lte: high } }, { _id: 0 })
          .sort({ seq: 1 })
          .limit(100)
          .lean()
        if (!page.length) return socket.close(1011, 'Missing history')
        for (const b of page) {
          while (socket.bufferedAmount > 512000 && socket.readyState === WebSocket.OPEN)
            await new Promise((resolve) => setTimeout(resolve, 10))
          send({ type: 'ball', ...present(b) })
        }
      }
      for (const args of pending) send(...args)
      pending = null
      send({ type: 'ready', seq: cursor })
    } catch (error) {
      socket.close(error.status === 400 ? 1008 : 1011, 'Unable to resume')
    }
  })
  return {
    publish,
    close: async () => {
      clearInterval(heartbeat)
      for (const s of wss.clients) s.terminate()
      wss.close()
      if (redis) await redis.close()
    },
  }
}
