const stopWords = new Set(['a', 'an', 'and', 'are', 'does', 'for', 'how', 'in', 'is', 'of', 'on', 'the', 'to', 'what', 'why'])

export const normalizeSearchQuery = (value) => value
  .trim()
  .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
  .split(/\s+/)
  .filter((term) => term && !stopWords.has(term.toLowerCase()))
  .slice(0, 12)
  .map((term) => `"${term.replace(/"/g, '')}"`)
  .join(' OR ')

export const retrieveDocumentPassages = (db, userId, query, limit = 8, documentId = null) => {
  const normalized = normalizeSearchQuery(query)
  if (!normalized) return []
  return db.prepare(`
    SELECT d.id AS document_id, d.title, d.original_name, d.media_type,
      c.id AS chunk_id, c.chunk_index, c.page_number, c.content,
      bm25(document_search) AS relevance
    FROM document_search
    JOIN document_chunks c ON c.id = document_search.chunk_id
    JOIN documents d ON d.id = c.document_id
    WHERE document_search MATCH ? AND d.user_id = ? AND d.status = 'ready'
      AND (? IS NULL OR d.id = ?)
    ORDER BY relevance LIMIT ?
  `).all(normalized, userId, documentId, documentId, Math.min(12, Math.max(1, limit)))
}

export const groundedPrompt = (question, passages) => [
  'Answer the learner question using only the supplied academic passages.',
  'If the passages do not contain enough information, say that the uploaded notes do not establish the answer.',
  'Do not invent facts, citations, page numbers, quotations, or document access.',
  'Explain the reasoning clearly and keep the answer appropriate for the learner.',
  'Cite supporting passages inline using [Source 1], [Source 2], etc.',
  '',
  `Learner question: ${question}`,
  '',
  ...passages.map((passage, index) => `[Source ${index + 1}] ${passage.title} (${passage.original_name}, chunk ${passage.chunk_index + 1}${passage.page_number ? `, page ${passage.page_number}` : ''})\n${passage.content}`),
].join('\n')
