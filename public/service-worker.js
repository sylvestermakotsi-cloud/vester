const CACHE_PREFIX = 'vesta-static-shell-'
const CACHE_NAME = `${CACHE_PREFIX}v1`
const ASSET_PATTERN = /(?:^|\/)assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|mjs|css|woff2?|ttf|otf|eot|svg|png|jpe?g|webp|avif|gif|ico|wasm)$/i

function isApiRequest(url) {
  let pathname = url.pathname
  try {
    pathname = decodeURIComponent(pathname)
  } catch {
    return true
  }
  return /^\/+api(?:\/|$)/i.test(pathname)
}

function isCacheableResponse(response, contentTypePattern) {
  if (!response || !response.ok || response.type === 'opaque' || response.type === 'opaqueredirect') return false
  if (response.url && new URL(response.url).origin !== self.location.origin) return false
  const cacheControl = response.headers.get('cache-control') || ''
  if (/\b(?:private|no-store)\b/i.test(cacheControl)) return false
  if (/(?:^|,)\s*(?:\*|cookie|authorization)\s*(?:,|$)/i.test(response.headers.get('vary') || '')) return false
  return contentTypePattern.test(response.headers.get('content-type') || '')
}

function shellUrl() {
  return new URL('index.html', self.registration.scope)
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const url = shellUrl()
    const response = await fetch(url.href, {
      credentials: 'omit',
      cache: 'reload',
      headers: { Accept: 'text/html' },
    })
    if (!isCacheableResponse(response, /^text\/html\b/i)) {
      throw new Error('The static app shell could not be cached')
    }
    const cache = await caches.open(CACHE_NAME)
    await cache.put(url.href, response.clone())
    await Promise.all([
      '/manifest.webmanifest',
      '/favicon.svg',
    ].map(async (asset) => {
      try {
        const assetResponse = await fetch(new URL(asset, self.registration.scope).href, {
          credentials: 'omit',
          cache: 'reload',
        })
        if (isCacheableResponse(assetResponse, /^(?:text\/|application\/manifest\+json|image\/)/i)) {
          await cache.put(new URL(asset, self.registration.scope).href, assetResponse.clone())
        }
      } catch {
        // The app shell remains usable if an optional PWA asset is unavailable.
      }
    }))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys()
    await Promise.all(cacheNames
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('notificationclick', (event) => {
  const page = ['chats', 'timetable'].includes(event.notification.data?.page) ? event.notification.data.page : 'dashboard'
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue
      client.postMessage({ type: 'NAVIGATE', page })
      await client.focus()
      return
    }
    const target = new URL(self.registration.scope)
    target.searchParams.set('page', page)
    await self.clients.openWindow(target.href)
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin || isApiRequest(url)) return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request)
      } catch {
        const shell = await caches.match(shellUrl().href)
        return shell || Response.error()
      }
    })())
    return
  }

  if (!ASSET_PATTERN.test(url.pathname)) return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    const cached = await cache.match(url.href)
    if (cached) return cached

    const response = await fetch(url.href, { credentials: 'omit' })
    if (isCacheableResponse(response, /^(?:text\/css|text\/javascript|application\/javascript|application\/wasm|font\/|image\/)/i)) {
      await cache.put(url.href, response.clone())
    }
    return response
  })())
})
