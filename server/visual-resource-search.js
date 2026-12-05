const stripMarkup = (value) => typeof value === 'string'
  ? value.replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim()
  : ''

const isCommonsImageUrl = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'upload.wikimedia.org'
  } catch {
    return false
  }
}

export const normalizeCommonsVisualResults = (payload) => Object.values(payload?.query?.pages || {})
  .flatMap((page) => {
    const image = page.imageinfo?.[0]
    if (!image || !isCommonsImageUrl(image.thumburl)) return []
    const title = stripMarkup(page.title) || 'Untitled visual'
    const license = stripMarkup(image.extmetadata?.LicenseShortName?.value) || 'License details not listed'
    const artist = stripMarkup(image.extmetadata?.Artist?.value)
    const description = stripMarkup(image.extmetadata?.ImageDescription?.value)
    return [{
      id: String(page.pageid),
      title,
      description: description.slice(0, 500),
      thumbnailUrl: image.thumburl,
      sourceUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
      license,
      artist: artist.slice(0, 300),
      attributionRequired: /by|attribution|gpl|fdl/i.test(license),
    }]
  })

export const searchCommonsVisuals = async (query, limit = 12) => {
  const url = new URL('https://commons.wikimedia.org/w/api.php')
  url.searchParams.set('action', 'query')
  url.searchParams.set('generator', 'search')
  url.searchParams.set('gsrsearch', query)
  url.searchParams.set('gsrnamespace', '6')
  url.searchParams.set('gsrlimit', String(limit))
  url.searchParams.set('prop', 'imageinfo')
  url.searchParams.set('iiprop', 'url|extmetadata')
  url.searchParams.set('iiurlwidth', '640')
  url.searchParams.set('format', 'json')
  url.searchParams.set('origin', '*')
  let response
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': 'VesterTutorAI/1.0 (educational visual resource search)' },
      signal: AbortSignal.timeout(10_000),
    })
  } catch (error) {
    throw new Error(error?.name === 'TimeoutError'
      ? 'Diagram search timed out. Please try again.'
      : 'Diagram search is temporarily unavailable.')
  }
  if (!response.ok) throw new Error(`Diagram search returned HTTP ${response.status}.`)
  return normalizeCommonsVisualResults(await response.json())
}
