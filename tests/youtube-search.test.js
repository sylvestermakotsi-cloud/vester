import test from 'node:test'
import assert from 'node:assert/strict'
import { parseYouTubeSearchPage, searchYouTubeVideos } from '../server/youtube-search.js'

const video = (id, title) => ({
  videoRenderer: {
    videoId: id,
    title: { runs: [{ text: title }] },
    thumbnail: { thumbnails: [{ url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }] },
    ownerText: { runs: [{ text: 'Science Channel' }] },
    descriptionSnippet: { runs: [{ text: 'A helpful explanation.' }] },
    publishedTimeText: { simpleText: '2 years ago' },
  },
})
const searchPage = (items) => `<script>var ytInitialData = ${JSON.stringify({ contents: { items } })};</script>`

test('parses YouTube search results into safe watch and thumbnail URLs', () => {
  const html = searchPage([
    video('abcdefghijk', 'Topic introduction'),
    video('invalid-id', 'Invalid video'),
  ])
  assert.deepEqual(parseYouTubeSearchPage(html), [{
    id: 'abcdefghijk',
    title: 'Topic introduction',
    description: 'A helpful explanation.',
    channelTitle: 'Science Channel',
    thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
    publishedAt: '2 years ago',
    watchUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
  }])
})

test('fetches search results directly from YouTube without an API key', async (context) => {
  const originalFetch = globalThis.fetch
  let requestedUrl
  context.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = async (input) => {
    requestedUrl = new URL(input)
    return new Response(searchPage([video('abcdefghijk', 'Topic introduction')]), { status: 200 })
  }

  const videos = await searchYouTubeVideos('cell division')
  assert.equal(requestedUrl.origin, 'https://www.youtube.com')
  assert.equal(requestedUrl.pathname, '/results')
  assert.equal(requestedUrl.searchParams.get('search_query'), 'cell division')
  assert.equal(videos[0].watchUrl, 'https://www.youtube.com/watch?v=abcdefghijk')
})

test('reports changed or failed YouTube search responses explicitly', async (context) => {
  const originalFetch = globalThis.fetch
  context.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = async () => new Response('<html>Unexpected page</html>', { status: 200 })
  await assert.rejects(searchYouTubeVideos('biology'), /unrecognized search page/)

  globalThis.fetch = async () => new Response('', { status: 503 })
  await assert.rejects(searchYouTubeVideos('biology'), /HTTP 503/)
})
