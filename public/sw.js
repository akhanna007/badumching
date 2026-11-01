// badumching is no longer a PWA. A browser that still holds the old service worker (it precached a whole
// build and served it, so that device never saw a newer one) fetches this file when it checks for an
// update. This worker takes over at once, empties every cache, unregisters itself and reloads its windows,
// which then load the live site. It has to stay here: the Netlify rule serves index.html for any missing
// path, and a worker whose script turns into HTML is simply kept. Harmless for anyone who never had it.
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key)
      await self.registration.unregister()
      for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url)
    })(),
  )
})
