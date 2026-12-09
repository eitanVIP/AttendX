// AttendX service worker - lets the app open with no signal (for example inside
// a stadium). The build (scripts/vite-sw-plugin.mjs) fills in the two values
// below and writes the result to dist/sw.js.
//
// - Everything the app is made of is saved on the device when the worker is
//   installed, so a reload with no connection still opens it.
// - The page itself (index.html) is fetched from the network first, so a new
//   version is picked up when there is a connection; with none (or a very slow
//   one) the saved copy is used.
// - Only this site's own files go through here. Firebase, Google and The Blue
//   Alliance are other sites and are never touched, so data is never served stale.
//
// If something ever goes wrong with it: unregister the worker in the browser's
// site settings, or deploy a build without it (see scripts/vite-sw-plugin.mjs).

const VERSION = '__VERSION__'
const PRECACHE = __PRECACHE__
const CACHE = `attendx-${VERSION}`
const NAVIGATION_WAIT_MS = 4000

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      // "reload" skips the browser's own cache so a half-old file is never saved.
      await Promise.all(PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' }))))
      await self.skipWaiting()
    })()
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Keep this version and the three before it: a page that is still open
      // on an older version (phones keep the app open for days, across several
      // deploys) can still load its lazy files from that version's cache.
      const names = (await caches.keys()).filter((name) => name.startsWith('attendx-')).sort()
      const keep = new Set([CACHE, ...names.filter((n) => n !== CACHE).slice(-3)])
      await Promise.all(names.filter((name) => !keep.has(name)).map((name) => caches.delete(name)))
      await self.clients.claim()
    })()
  )
})

async function networkFirstPage(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('slow')), NAVIGATION_WAIT_MS)
      fetch(request).then(
        (res) => {
          clearTimeout(timer)
          resolve(res)
        },
        (err) => {
          clearTimeout(timer)
          reject(err)
        }
      )
    })
    if (response.ok) cache.put('/index.html', response.clone())
    return response
  } catch {
    // No signal (or too slow): the saved copy of the page. Every address of the
    // app is the same page (the app picks the screen from the address).
    return (await caches.match('/index.html')) || (await caches.match('/')) || Response.error()
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request)
  if (hit && !isPageInsteadOfFile(hit)) return hit
  const response = await fetch(request)
  // A file from a version that has since been replaced no longer exists, and
  // the hosting answers any unknown address with the app's page (index.html).
  // Saving that under the file's name would break it for good, and handing it
  // over as a script fails in a confusing way - say "not found" instead, so
  // the app can reload into the new version (see src/lib/lazyPage.js).
  if (isPageInsteadOfFile(response)) return new Response('Not found', { status: 404, statusText: 'Not Found' })
  if (response.ok) {
    const cache = await caches.open(CACHE)
    cache.put(request, response.clone())
  }
  return response
}

function isPageInsteadOfFile(response) {
  return (response.headers.get('content-type') || '').includes('text/html')
}

async function staleWhileRevalidate(request) {
  const hit = await caches.match(request)
  const update = fetch(request).then(async (response) => {
    if (response.ok) {
      const cache = await caches.open(CACHE)
      cache.put(request, response.clone())
    }
    return response
  })
  if (hit) {
    update.catch(() => {})
    return hit
  }
  return update
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // Firebase sign-in helper pages, the worker itself and version.json (which
  // says which version is live, see UpdateNotice.jsx) always come from the network.
  if (url.pathname.startsWith('/__/') || url.pathname === '/sw.js' || url.pathname === '/version.json') return

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request))
  } else if (url.pathname.startsWith('/assets/')) {
    // Their names carry a fingerprint of their content, so a saved copy is never stale.
    event.respondWith(cacheFirst(request))
  } else {
    event.respondWith(staleWhileRevalidate(request))
  }
})
