import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { processTextDocument } from './document-processing.js'
import { indexExtractedPages } from './document-processing.js'
import { requestOcr, ocrJobId } from './document-ocr.js'

async function processOcrDocument(db, document, storagePath) {
  const queuedJob = db.prepare(`
    UPDATE document_ocr_jobs
    SET status = 'processing', attempts = attempts + 1, error_message = NULL, completed_at = NULL
    WHERE document_id = ? AND status = 'queued'
  `).run(document.id)
  if (!queuedJob.changes) {
    db.prepare(`
    INSERT INTO document_ocr_jobs (id, document_id, status, attempts)
    VALUES (?, ?, 'processing', 1)
    ON CONFLICT(document_id, status) WHERE status IN ('queued', 'processing')
    DO UPDATE SET attempts = attempts + 1, error_message = NULL, completed_at = NULL
    `).run(ocrJobId(), document.id)
  }
  const pages = await requestOcr(await readFile(storagePath), document)
  const chunkCount = indexExtractedPages(db, document, pages)
  db.prepare("UPDATE document_ocr_jobs SET status = 'completed', completed_at = CURRENT_TIMESTAMP, error_message = NULL WHERE document_id = ? AND status = 'processing'").run(document.id)
  if (!chunkCount) throw new Error('OCR returned no extractable text.')
}

export async function processNextDocument(db, storageRoot) {
  const document = db.prepare(`
    SELECT * FROM documents
    WHERE status = 'queued'
    ORDER BY created_at, id LIMIT 1
  `).get()
  if (!document) return false

  const claimed = db.prepare("UPDATE documents SET status = 'processing' WHERE id = ? AND status = 'queued'").run(document.id)
  if (!claimed.changes) return false

  try {
    const storagePath = resolve(storageRoot, document.storage_key)
    if (document.media_type === 'application/pdf') {
      await processTextDocument(db, document, storagePath, readFile)
      const extracted = db.prepare('SELECT status FROM documents WHERE id = ?').get(document.id)
      if (extracted.status === 'ready') return true
      await processOcrDocument(db, document, storagePath)
    } else if (document.media_type.startsWith('image/')) {
      await processOcrDocument(db, document, storagePath)
    } else {
      await processTextDocument(db, document, storagePath, readFile)
    }
  } catch (error) {
    console.error(`Document ${document.id} processing failed:`, error)
    db.prepare("UPDATE documents SET status = 'failed', processing_error = ? WHERE id = ?").run(error.message.slice(0, 500), document.id)
    db.prepare("UPDATE document_ocr_jobs SET status = 'failed', error_message = ? WHERE document_id = ? AND status = 'processing'").run(error.message.slice(0, 500), document.id)
  }
  return true
}

export function startDocumentWorker(db, storageRoot, intervalMs = 1000) {
  let running = false
  const drain = async () => {
    if (running) return
    running = true
    try {
      while (await processNextDocument(db, storageRoot)) {
        // Drain the small local queue before waiting for the next poll.
      }
    } finally {
      running = false
    }
  }
  const timer = setInterval(() => void drain(), intervalMs)
  timer.unref()
  void drain()
  return () => clearInterval(timer)
}
