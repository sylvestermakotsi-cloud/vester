import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { processNextDocument } from '../server/document-worker.js'

test('processes one queued text document and indexes its passages', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-worker-'))
  const db = new DatabaseSync(join(directory, 'worker.sqlite'))
  const storage = join(directory, 'documents')
  await mkdir(join(storage, 'user-1'), { recursive: true })
  await writeFile(join(storage, 'user-1', 'doc.txt'), 'A learner studies algebra.')
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE documents (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, original_name TEXT NOT NULL,
      media_type TEXT NOT NULL, storage_key TEXT NOT NULL, byte_size INTEGER NOT NULL, sha256 TEXT NOT NULL,
      status TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, processing_error TEXT
    );
    CREATE TABLE document_chunks (
      id TEXT PRIMARY KEY, document_id TEXT NOT NULL, chunk_index INTEGER NOT NULL, content TEXT NOT NULL,
      page_number INTEGER, start_offset INTEGER NOT NULL, end_offset INTEGER NOT NULL
    );
    CREATE VIRTUAL TABLE document_search USING fts5(chunk_id UNINDEXED, document_id UNINDEXED, title, content);
    INSERT INTO documents (id, user_id, title, original_name, media_type, storage_key, byte_size, sha256, status)
      VALUES ('doc-1', 'user-1', 'Algebra', 'doc.txt', 'text/plain', 'user-1/doc.txt', 25, 'hash', 'queued');
  `)
  try {
    assert.equal(await processNextDocument(db, storage), true)
    assert.equal(db.prepare('SELECT status FROM documents WHERE id = ?').get('doc-1').status, 'ready')
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM document_chunks WHERE document_id = ?').get('doc-1').count, 1)
  } finally {
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('processes an image document through the configured OCR provider', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-image-worker-'))
  const db = new DatabaseSync(join(directory, 'worker.sqlite'))
  const storage = join(directory, 'documents')
  const originalFetch = globalThis.fetch
  const originalOcrUrl = process.env.OCR_API_URL
  await mkdir(join(storage, 'user-1'), { recursive: true })
  await writeFile(join(storage, 'user-1', 'scan.png'), Buffer.from('image bytes'))
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE documents (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, original_name TEXT NOT NULL,
      media_type TEXT NOT NULL, storage_key TEXT NOT NULL, byte_size INTEGER NOT NULL, sha256 TEXT NOT NULL,
      status TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, processing_error TEXT
    );
    CREATE TABLE document_chunks (
      id TEXT PRIMARY KEY, document_id TEXT NOT NULL, chunk_index INTEGER NOT NULL, content TEXT NOT NULL,
      page_number INTEGER, start_offset INTEGER NOT NULL, end_offset INTEGER NOT NULL
    );
    CREATE VIRTUAL TABLE document_search USING fts5(chunk_id UNINDEXED, document_id UNINDEXED, title, content);
    CREATE TABLE document_ocr_jobs (
      id TEXT PRIMARY KEY, document_id TEXT NOT NULL, status TEXT NOT NULL, error_message TEXT,
      attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT
    );
    CREATE UNIQUE INDEX idx_document_ocr_active ON document_ocr_jobs(document_id, status)
      WHERE status IN ('queued', 'processing');
    INSERT INTO documents (id, user_id, title, original_name, media_type, storage_key, byte_size, sha256, status)
      VALUES ('image-doc', 'user-1', 'Scanned Notes', 'scan.png', 'image/png', 'user-1/scan.png', 11, 'image-hash', 'queued');
  `)
  process.env.OCR_API_URL = 'https://ocr.example.test/extract'
  globalThis.fetch = async (_url, options) => {
    const requestBody = JSON.parse(options.body)
    assert.equal(requestBody.fileName, 'scan.png')
    assert.equal(requestBody.mediaType, 'image/png')
    return new Response(JSON.stringify({ pages: [{ pageNumber: 2, text: 'Scanned notes about quadratic equations.' }] }), { status: 200 })
  }
  try {
    assert.equal(await processNextDocument(db, storage), true)
    assert.equal(db.prepare('SELECT status FROM documents WHERE id = ?').get('image-doc').status, 'ready')
    assert.deepEqual(
      { ...db.prepare('SELECT page_number, content FROM document_chunks WHERE document_id = ?').get('image-doc') },
      { page_number: 2, content: 'Scanned notes about quadratic equations.' },
    )
    assert.equal(db.prepare('SELECT status FROM document_ocr_jobs WHERE document_id = ?').get('image-doc').status, 'completed')
  } finally {
    globalThis.fetch = originalFetch
    if (originalOcrUrl === undefined) delete process.env.OCR_API_URL
    else process.env.OCR_API_URL = originalOcrUrl
    db.close()
    await rm(directory, { recursive: true, force: true })
  }
})
