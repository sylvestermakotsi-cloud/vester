const maxSearchPageBytes = 5 * 1024 * 1024
const maxVideoResults = 12

const textFromRenderer = (renderer) => {
  if (typeof renderer?.simpleText === 'string') return renderer.simpleText
  if (Array.isArray(renderer?.runs)) return renderer.runs.map((run) => run?.text || '').join('')
  return ''
}

const findVideoRenderers = (root) => {
  const found = []
  const pending = [root]
  let visited = 0
  while (pending.length && found.length < maxVideoResults && visited < 50_000) {
    const current = pending.pop()
    visited += 1
    if (!current || typeof current !== 'object') continue
    if (!Array.isArray(current) && current.videoId && current.title && current.thumbnail) {
      found.push(current)
      continue
    }
    const children = Array.isArray(current) ? current : Object.values(current)
    for (let index = children.length - 1; index >= 0; index -= 1) pending.push(children[index])
  }
  return found
}

const initialSearchData = (html) => {
  const marker = /ytInitialData\s*=\s*/
  const match = marker.exec(html)
  if (!match) throw new Error('YouTube returned an unrecognized search page. Please try again later.')
  const start = match.index + match[0].length
  if (html[start] !== '{') throw new Error('YouTube returned an invalid search response. Please try again.')
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < html.length; index += 1) {
    const character = html[index]
    if (inString) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') inString = false
      continue
    }
    if (character === '"') inString = true
    else if (character === '{') depth += 1
    else if (character === '}' && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, index + 1))
      } catch {
        throw new Error('YouTube returned invalid video search data. Please try again.')
      }
    }
  }
  throw new Error('YouTube returned incomplete search data. Please try again.')
}

export const parseYouTubeSearchPage = (html) => {
  const data = initialSearchData(html)
  return findVideoRenderers(data).flatMap((renderer) => {
    const id = renderer.videoId
    if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return []
    const thumbnails = renderer.thumbnail.thumbnails
    const channel = renderer.ownerText || renderer.longBylineText || renderer.shortBylineText
    return [{
      id,
      title: textFromRenderer(renderer.title) || 'Untitled video',
      description: textFromRenderer(renderer.descriptionSnippet),
      channelTitle: textFromRenderer(channel) || 'YouTube',
      thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      publishedAt: textFromRenderer(renderer.publishedTimeText),
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
    }]
  })
}

export const searchYouTubeVideos = async (query) => {
  const searchUrl = new URL('https://www.youtube.com/results')
  searchUrl.searchParams.set('search_query', query)
  let response
  try {
    response = await fetch(searchUrl, {
      headers: {
        'Accept-Language': 'en',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(10_000),
    })
  } catch (error) {
    throw new Error(error.name === 'TimeoutError'
      ? 'YouTube video search timed out. Please try again.'
      : 'YouTube video search is temporarily unavailable. Please try again.')
  }
  if (!response.ok) throw new Error(`YouTube video search is temporarily unavailable (HTTP ${response.status}).`)
  const html = await response.text()
  if (Buffer.byteLength(html) > maxSearchPageBytes) throw new Error('YouTube returned an oversized search page. Please try again.')
  return parseYouTubeSearchPage(html)
}
