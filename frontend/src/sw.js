const { cacheName, files } = self.precache
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(files))
      .then(() => self.skipWaiting())
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('krikbuzz-') && k !== cacheName).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  )
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    url.origin !== self.location.origin ||
    event.request.method !== 'GET' ||
    url.pathname.startsWith('/api/')
  )
    return
  const path = event.request.mode === 'navigate' ? '/' : url.pathname
  if (files.includes(path))
    event.respondWith(
      caches
        .open(cacheName)
        .then((cache) => cache.match(path))
        .then((response) => response || fetch(event.request))
    )
})
