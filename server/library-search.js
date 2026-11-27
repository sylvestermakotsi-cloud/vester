const OPEN_LIBRARY_FIELDS = 'key,title,author_name,first_publish_year,edition_count,cover_i,ia,lending_edition_s,ebook_access,public_scan_b'

const cleanText = (value, fallback = '') => {
  const text = typeof value === 'string' ? value.trim() : ''
  return text || fallback
}

const fetchJson = async (url) => {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'TutorAI-Library/1.0' },
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw new Error(`Library provider returned ${response.status}`)
  return response.json()
}

const openLibraryResults = async (query, limit) => {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}&fields=${encodeURIComponent(OPEN_LIBRARY_FIELDS)}`
  const payload = await fetchJson(url)
  return (payload.docs || []).map((book) => {
    const iaId = Array.isArray(book.ia) ? book.ia.find((value) => value) : ''
    const publicScan = book.public_scan_b === true
    const readerUrl = iaId
      ? `https://archive.org/embed/${encodeURIComponent(iaId)}`
      : cleanText(book.key) ? `https://openlibrary.org${book.key}` : ''
    return {
      id: `openlibrary:${cleanText(book.key)}`,
      title: cleanText(book.title, 'Untitled book'),
      authors: Array.isArray(book.author_name) ? book.author_name.slice(0, 3) : [],
      publishedYear: book.first_publish_year || null,
      source: 'Open Library',
      coverUrl: book.cover_i ? `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg` : '',
      readerUrl,
      externalUrl: readerUrl,
      availability: publicScan || iaId ? 'Publicly readable' : 'View availability',
      format: iaId ? 'PDF / scanned pages' : 'Catalog link',
      publicDomain: publicScan,
    }
  })
}

const gutenbergResults = async (query, limit) => {
  const url = `https://gutendex.com/books/?search=${encodeURIComponent(query)}&page=1`
  const payload = await fetchJson(url)
  return (payload.results || []).slice(0, limit).map((book) => {
    const formats = book.formats || {}
    const readerUrl = cleanText(formats['text/html'])
      || cleanText(formats['application/pdf'])
      || cleanText(formats['application/epub+zip'])
      || `https://www.gutenberg.org/ebooks/${book.id}`
    return {
      id: `gutenberg:${book.id}`,
      title: cleanText(book.title, 'Untitled book'),
      authors: Array.isArray(book.authors) ? book.authors.map((author) => cleanText(author.name)).filter(Boolean).slice(0, 3) : [],
      publishedYear: null,
      source: 'Project Gutenberg',
      coverUrl: cleanText(formats['image/jpeg']) ? String(formats['image/jpeg']).replace('/cover.medium.jpg', '/cover.large.jpg') : cleanText(book?.formats?.['image/jpeg'], ''),
      readerUrl,
      externalUrl: `https://www.gutenberg.org/ebooks/${book.id}`,
      availability: 'Public domain',
      format: formats['application/pdf'] ? 'PDF / HTML' : 'HTML / EPUB',
      publicDomain: true,
    }
  })
}

const internetArchiveResults = async (query, limit) => {
  const archiveQuery = `(title:("${query.replace(/([\\"])/g, '\\$1')}") OR creator:("${query.replace(/([\\"])/g, '\\$1')}")) AND mediatype:texts`
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(archiveQuery)}&fl[]=identifier,title,creator,date&rows=${limit}&page=1&output=json`
  const payload = await fetchJson(url)
  return (payload.response?.docs || []).map((book) => {
    const identifier = cleanText(book.identifier)
    if (!identifier) return null
    return {
      id: `archive:${identifier}`,
      title: cleanText(book.title, 'Untitled book'),
      authors: Array.isArray(book.creator) ? book.creator.slice(0, 3) : book.creator ? [book.creator] : [],
      publishedYear: book.date ? Number(String(book.date).slice(0, 4)) || null : null,
      source: 'Internet Archive',
      coverUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      readerUrl: `https://archive.org/embed/${encodeURIComponent(identifier)}`,
      externalUrl: `https://archive.org/details/${encodeURIComponent(identifier)}`,
      availability: 'Open / borrow status varies',
      format: 'Scanned pages',
      publicDomain: false,
    }
  }).filter(Boolean)
}

const normalizeForMatch = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export const rankLibraryResults = (results, query, subject = '') => {
  const normalizedQuery = normalizeForMatch(query)
  const subjectTerms = normalizeForMatch(subject).split(' ').filter(Boolean)
  const queryTerms = normalizedQuery.split(' ').filter((term) => term.length > 2)
  const schoolTitles = ['fathers of nations', 'the samaritan', 'parliament of owls', 'set book', 'revision', 'made familiar', 'k c s e', 'kcse']

  return results.map((book) => {
    const searchable = normalizeForMatch(`${book.title} ${book.authors.join(' ')}`)
    let score = 0
    if (normalizedQuery && searchable.includes(normalizedQuery)) score += 30
    score += queryTerms.filter((term) => searchable.includes(term)).length * 3
    score += subjectTerms.filter((term) => searchable.includes(term)).length * 8
    if (schoolTitles.some((term) => searchable.includes(term))) score += 25
    if (/\b(class|form|grade|secondary|high school|revision)\b/.test(searchable)) score += 12
    if (book.publicDomain) score += 2
    return { book, score }
  }).sort((left, right) => right.score - left.score).map(({ book }) => {
    const searchable = normalizeForMatch(`${book.title} ${book.authors.join(' ')}`)
    const schoolMatch = schoolTitles.some((term) => searchable.includes(term))
      || /\b(class|form|grade|secondary|high school|revision)\b/.test(searchable)
    return { ...book, schoolPriority: schoolMatch }
  })
}

export const searchPublicLibrary = async (query, limit = 18, subject = '') => {
  const cleanQuery = cleanText(query)
  if (!cleanQuery) throw new Error('Enter a title, author or topic.')
  const perSource = Math.max(3, Math.ceil(limit / 3))
  const cleanSubject = cleanText(subject)
  const providerQuery = cleanSubject ? `${cleanQuery} ${cleanSubject}` : cleanQuery
  const searches = await Promise.allSettled([
    openLibraryResults(providerQuery, perSource),
    gutenbergResults(providerQuery, perSource),
    internetArchiveResults(providerQuery, perSource),
  ])
  const results = searches.flatMap((search) => search.status === 'fulfilled' ? search.value : [])
  const seen = new Set()
  const uniqueResults = results.filter((book) => {
    const key = `${book.title.toLowerCase()}|${book.authors.join('|').toLowerCase()}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, limit * 2)
  const ranked = rankLibraryResults(uniqueResults, cleanQuery, cleanSubject)
  return ranked.slice(0, limit)
}
