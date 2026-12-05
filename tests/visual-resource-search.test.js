import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCommonsVisualResults, searchCommonsVisuals } from '../server/visual-resource-search.js'

test('normalizes Wikimedia visual metadata and rejects non-Wikimedia image hosts', () => {
  const results = normalizeCommonsVisualResults({
    query: {
      pages: {
        1: {
          pageid: 1,
          title: 'File:Series circuit',
          imageinfo: [{
            thumburl: 'https://upload.wikimedia.org/example/circuit.png',
            extmetadata: {
              LicenseShortName: { value: 'CC BY-SA 4.0' },
              Artist: { value: '<b>Teacher &amp; artist</b>' },
              ImageDescription: { value: 'A simple circuit &amp; lamp' },
            },
          }],
        },
        2: {
          pageid: 2,
          title: 'File:Untrusted preview',
          imageinfo: [{ thumburl: 'https://attacker.example/image.png' }],
        },
      },
    },
  })

  assert.equal(results.length, 1)
  assert.equal(results[0].artist, 'Teacher & artist')
  assert.equal(results[0].description, 'A simple circuit & lamp')
  assert.match(results[0].sourceUrl, /^https:\/\/commons\.wikimedia\.org\//)
  assert.equal(results[0].attributionRequired, true)
})

test('searches Commons with namespace, metadata, and the requested query', async (t) => {
  let requestedUrl
  t.mock.method(globalThis, 'fetch', async (url) => {
    requestedUrl = new URL(url)
    return { ok: true, json: async () => ({ query: { pages: {} } }) }
  })

  await searchCommonsVisuals('series circuit', 4)
  assert.equal(requestedUrl.hostname, 'commons.wikimedia.org')
  assert.equal(requestedUrl.searchParams.get('gsrsearch'), 'series circuit')
  assert.equal(requestedUrl.searchParams.get('gsrnamespace'), '6')
  assert.equal(requestedUrl.searchParams.get('gsrlimit'), '4')
  assert.equal(requestedUrl.searchParams.get('iiprop'), 'url|extmetadata')
})
