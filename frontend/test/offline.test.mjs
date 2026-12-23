import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

test('production service worker serves navigation and all bundles offline and bypasses API', async () => {
  const origin = 'http://localhost:3000'
  const handlers = {}
  const store = new Map()
  const cache = {
    async addAll(paths) {
      for (const path of paths) {
        assert.ok(path.startsWith('/'))
        const url = new URL('../dist' + (path === '/' ? '/index.html' : path), import.meta.url)
        store.set(path, await readFile(url))
      }
    },
    match: (key) => store.get(key),
  }
  const self = {
    location: { origin },
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting: () => {},
  }
  vm.runInNewContext(await readFile(new URL('../dist/sw.js', import.meta.url), 'utf8'), {
    self,
    URL,
    caches: { open: async () => cache },
    fetch: () => assert.fail('Offline'),
  })
  let pending
  handlers.install({ waitUntil: (value) => (pending = value) })
  await pending
  assert.ok([...store.keys()].some((k) => k.endsWith('.js')))
  for (const path of [...store.keys(), '/leaderboard', '/api/health']) {
    let response
    const request = {
      url: origin + path,
      method: 'GET',
      mode: path === '/leaderboard' ? 'navigate' : 'cors',
    }
    handlers.fetch({ request, respondWith: (value) => (response = value) })
    if (path === '/api/health') assert.equal(response, undefined)
    else assert.ok((await response).length > 0)
  }
})
