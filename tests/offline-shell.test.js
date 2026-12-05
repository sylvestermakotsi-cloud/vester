import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'

const mainSource = await readFile(new URL('../src/main.tsx', import.meta.url), 'utf8')
const indexSource = await readFile(new URL('../index.html', import.meta.url), 'utf8')
const workerSource = await readFile(new URL('../public/service-worker.js', import.meta.url), 'utf8')

function createWorkerHarness(fetchImpl) {
  const listeners = new Map()
  const entries = new Map()
  const openedWindows = []
  const cache = {
    async match(key) {
      return entries.get(typeof key === 'string' ? key : key.url)
    },
    async put(key, response) {
      entries.set(typeof key === 'string' ? key : key.url, response)
    },
  }
  const context = {
    URL,
    Request,
    Response,
    fetch: fetchImpl,
    caches: {
      async open() {
        return cache
      },
      async match(key) {
        return cache.match(key)
      },
      async keys() {
        return []
      },
      async delete() {
        return true
      },
    },
    self: {
      location: { origin: 'https://app.test' },
      registration: { scope: 'https://app.test/' },
      clients: {
        claim: async () => {},
        matchAll: async () => [],
        openWindow: async (url) => { openedWindows.push(url) },
      },
      skipWaiting: async () => {},
      addEventListener(name, callback) {
        listeners.set(name, callback)
      },
    },
  }
  vm.runInNewContext(workerSource, context)
  return { entries, listeners, openedWindows }
}

test('registers the offline shell only in production at the Vite base path', () => {
  assert.match(mainSource, /appEnvironment\.PROD && 'serviceWorker' in navigator/)
  assert.match(mainSource, /appEnvironment = \(import\.meta as ImportMeta & \{ env: \{ PROD: boolean; BASE_URL: string \} \}\)\.env/)
  assert.match(mainSource, /\.register\(`\$\{appEnvironment\.BASE_URL\}service-worker\.js`\)/)
  assert.match(mainSource, /\.catch\(\(\) => \{\}\)/)
})

test('publishes the Vester Tutor AI name and search/browser favicon', () => {
  assert.match(indexSource, /<title>Vester Tutor AI<\/title>/)
  assert.match(indexSource, /<meta name="application-name" content="Vester Tutor AI"/)
  assert.match(indexSource, /<link rel="manifest" href="\/manifest.webmanifest"/)
  assert.match(indexSource, /<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg"/)
})

test('caches the unauthenticated shell and same-origin versioned static assets only', async () => {
  const requests = []
  const { entries, listeners } = createWorkerHarness(async (input, options) => {
    requests.push({ input, options })
    const url = typeof input === 'string' ? input : input.url
    return new Response(url.endsWith('index.html') ? '<main>App</main>' : 'static bundle', {
      headers: {
        'Content-Type': url.endsWith('index.html') ? 'text/html' : 'application/javascript',
        'Cache-Control': url.includes('private-') ? 'private, max-age=31536000' : 'public, max-age=31536000',
      },
    })
  })

  let installation
  listeners.get('install')({ waitUntil(promise) { installation = promise } })
  await installation
  assert.equal(requests[0].options.credentials, 'omit')
  assert.ok([...entries.keys()].some((key) => key.endsWith('/index.html')))

  let versionedResponse
  listeners.get('fetch')({
    request: new Request('https://app.test/assets/index-a1b2c3d4.js'),
    respondWith(promise) { versionedResponse = promise },
  })
  await versionedResponse
  assert.equal(requests[1].options.credentials, 'omit')
  assert.ok([...entries.keys()].some((key) => key.endsWith('/assets/index-a1b2c3d4.js')))

  let privateResponse
  listeners.get('fetch')({
    request: new Request('https://app.test/assets/private-a1b2c3d5.js'),
    respondWith(promise) { privateResponse = promise },
  })
  await privateResponse
  assert.ok(![...entries.keys()].some((key) => key.endsWith('/assets/private-a1b2c3d5.js')))

  let unversionedIntercepted = false
  listeners.get('fetch')({
    request: new Request('https://app.test/assets/app.js'),
    respondWith() { unversionedIntercepted = true },
  })
  assert.equal(unversionedIntercepted, false)
})

test('explicitly bypasses API requests, including authenticated student data', () => {
  let networkCalls = 0
  const { entries, listeners } = createWorkerHarness(async () => {
    networkCalls += 1
    return new Response('private data', { headers: { 'Content-Type': 'application/json' } })
  })

  let intercepted = false
  listeners.get('fetch')({
    request: new Request('https://app.test/api/students?limit=10', {
      headers: { Authorization: 'Bearer test-token' },
    }),
    respondWith() { intercepted = true },
  })

  assert.equal(intercepted, false)
  assert.equal(networkCalls, 0)
  assert.equal(entries.size, 0)
})

test('notification clicks open the app on the relevant page', async () => {
  const { listeners, openedWindows } = createWorkerHarness(async () => new Response())
  let clickWork
  listeners.get('notificationclick')({
    notification: { data: { page: 'chats' }, close() {} },
    waitUntil(promise) { clickWork = promise },
  })
  await clickWork
  assert.equal(new URL(openedWindows[0]).searchParams.get('page'), 'chats')
})
