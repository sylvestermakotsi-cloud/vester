import { useState, type KeyboardEvent } from 'react'
import { ExternalLink, ImagePlus, Search } from 'lucide-react'

export type VisualResource = {
  id: string
  title: string
  description: string
  thumbnailUrl: string
  sourceUrl: string
  license: string
  artist: string
  attributionRequired: boolean
}

type VisualApi = <T,>(path: string) => Promise<T>

export function VisualResourceBrowser({
  api,
  onSelect,
  buttonLabel = 'Add reference',
}: {
  api: VisualApi
  onSelect: (resource: VisualResource) => void
  buttonLabel?: string
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<VisualResource[]>([])
  const [error, setError] = useState('')
  const [searching, setSearching] = useState(false)

  const search = async () => {
    if (!query.trim() || searching) return
    setSearching(true)
    setError('')
    try {
      const result = await api<{ results: VisualResource[] }>(`/visual-resources/search?q=${encodeURIComponent(query.trim())}`)
      setResults(result.results)
      if (!result.results.length) setError('No diagrams found. Try a broader topic or different keywords.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not search diagrams.')
    } finally {
      setSearching(false)
    }
  }
  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void search()
  }

  return <section className="visual-resource-browser">
    <div className="visual-resource-browser-heading">
      <div><strong>Browse educational diagrams</strong><small>Search Wikimedia Commons for circuits, flowcharts, and other visual references.</small></div>
      <ImagePlus size={16} />
    </div>
    <div className="visual-resource-search">
      <input aria-label="Search diagrams and circuits" maxLength={160} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={handleSearchKeyDown} placeholder="e.g. series circuit diagram, water cycle" />
      <button type="button" disabled={!query.trim() || searching} onClick={() => void search()}>{searching ? 'Searching…' : <><Search size={14} /> Search</>}</button>
    </div>
    {error && <p className="visual-resource-error" role="status">{error}</p>}
    {results.length > 0 && <div className="visual-resource-grid">
      {results.map((resource) => <article className="visual-resource-card" key={resource.id}>
        <a href={resource.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open source for ${resource.title}`}>
          <img src={resource.thumbnailUrl} alt={resource.title} loading="lazy" referrerPolicy="no-referrer" />
        </a>
        <div><strong>{resource.title.replace(/^File:/, '')}</strong>
          <small>{resource.artist ? `By ${resource.artist} · ` : ''}{resource.license}</small>
          {resource.description && <p>{resource.description}</p>}
        </div>
        <div className="visual-resource-card-actions">
          <a href={resource.sourceUrl} target="_blank" rel="noopener noreferrer">Source & license <ExternalLink size={12} /></a>
          <button type="button" onClick={() => onSelect(resource)}>{buttonLabel}</button>
        </div>
      </article>)}
    </div>}
    <small className="visual-resource-licensing">Check the source page for reuse terms and attribution requirements before publishing or assessing with a visual.</small>
  </section>
}
