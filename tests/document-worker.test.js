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
