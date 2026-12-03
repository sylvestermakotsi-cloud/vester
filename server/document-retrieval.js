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
    WHERE document_search MATCH ? AND d.status = 'ready'
      AND (
        (d.user_id = ? AND d.course_offering_id IS NULL)
        OR EXISTS (
          SELECT 1 FROM course_offering_staff staff
          JOIN institution_memberships membership
            ON membership.institution_id = staff.institution_id
           AND membership.user_id = staff.user_id
           AND membership.role IN ('teacher', 'lecturer', 'tutor')
          WHERE staff.course_offering_id = d.course_offering_id
            AND staff.user_id = ? AND staff.status = 'active'
        )
        OR EXISTS (
          SELECT 1 FROM student_enrolments enrolment
          JOIN institution_memberships membership
            ON membership.institution_id = enrolment.institution_id
           AND membership.user_id = enrolment.user_id
           AND membership.role = 'student'
          WHERE enrolment.course_offering_id = d.course_offering_id
            AND enrolment.user_id = ? AND enrolment.status IN ('registered', 'active')
        )
      )
      AND (? IS NULL OR d.id = ?)
      AND (? IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM document_versions older
        JOIN document_versions newer
          ON newer.series_id = older.series_id
         AND newer.version_number > older.version_number
        WHERE older.document_id = d.id
      ))
    ORDER BY relevance LIMIT ?
  `).all(normalized, userId, userId, userId, documentId, documentId, documentId, Math.min(12, Math.max(1, limit)))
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

export const verifyDocumentCitations = (answer, passages) => {
  const citedIndexes = new Set(
    [...answer.matchAll(/\[Source\s+(\d+)\]/gi)]
      .map((match) => Number(match[1]))
      .filter((index) => Number.isInteger(index) && index >= 1 && index <= passages.length),
  )
  if (!citedIndexes.size) {
    return {
      answer: 'I found relevant passages in your notes, but I could not produce a tutor response with a verifiable source citation. Please rephrase your question or ask about a specific topic.',
      sources: [],
    }
  }
  const citedSources = [...citedIndexes].sort((a, b) => a - b).map((index) => {
    const passage = passages[index - 1]
    return {
      citation: `Source ${index}`,
      documentId: passage.document_id,
      title: passage.title,
      fileName: passage.original_name,
      chunkId: passage.chunk_id,
      chunkIndex: passage.chunk_index,
      pageNumber: passage.page_number,
    }
  })
  const validatedAnswer = answer.replace(/\[Source\s+(\d+)\]/gi, (label, rawIndex) => {
    const index = Number(rawIndex)
    return citedIndexes.has(index) ? `[Source ${index}]` : ''
  })
  const references = citedSources.map((source) =>
    `[${source.citation}] ${source.title} (${source.fileName}, passage ${source.chunkIndex + 1}${source.pageNumber ? `, page ${source.pageNumber}` : ''})`)
  return { answer: `${validatedAnswer}\n\n**Sources**\n${references.join('\n')}`, sources: citedSources }
}
