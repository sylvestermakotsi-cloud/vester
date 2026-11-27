import { createHash } from 'node:crypto'
import { extractAcademicDocument, documentNeedsOcr } from './document-extractors.js'

export const chunkText = (text, maxCharacters = 1800, overlap = 240) => {
  const normalized = text.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').trim()
  if (!normalized) return []
  const chunks = []
  let start = 0
  while (start < normalized.length) {
    const end = Math.min(normalized.length, start + maxCharacters)
    const content = normalized.slice(start, end).trim()
    if (content) chunks.push({ content, startOffset: start, endOffset: end })
    if (end === normalized.length) break
    start = Math.max(start + 1, end - overlap)
  }
  return chunks
}

export const indexExtractedPages = (db, document, pages) => {
  const chunks = pages.flatMap((page) => chunkText(page.text).map((chunk) => ({ ...chunk, pageNumber: page.pageNumber })))
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM document_chunks WHERE document_id = ?').run(document.id)
    db.prepare('DELETE FROM document_search WHERE document_id = ?').run(document.id)
    const insertChunk = db.prepare(`
      INSERT INTO document_chunks (id, document_id, chunk_index, content, page_number, start_offset, end_offset)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    const insertSearch = db.prepare('INSERT INTO document_search (chunk_id, document_id, title, content) VALUES (?, ?, ?, ?)')
    chunks.forEach((chunk, index) => {
      const id = createHash('sha256').update(`${document.id}:${index}:${chunk.content}`).digest('hex')
      insertChunk.run(id, document.id, index, chunk.content, chunk.pageNumber, chunk.startOffset, chunk.endOffset)
      insertSearch.run(id, document.id, document.title, chunk.content)
    })
    db.prepare("UPDATE documents SET status = 'ready', processing_error = NULL WHERE id = ?").run(document.id)
    db.exec('COMMIT')
    return chunks.length
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export const processTextDocument = async (db, document, storagePath, readFile) => {
  const pages = await extractAcademicDocument(await readFile(storagePath), document.media_type)
  if (documentNeedsOcr(pages)) {
    db.prepare("UPDATE documents SET status = 'queued', processing_error = ? WHERE id = ?")
      .run('No extractable text found; OCR is required for this document.', document.id)
    return 0
  }
  try {
    return indexExtractedPages(db, document, pages)
  } catch (error) {
    db.prepare("UPDATE documents SET status = 'failed', processing_error = ? WHERE id = ?").run(error.message.slice(0, 500), document.id)
    throw error
  }
}
