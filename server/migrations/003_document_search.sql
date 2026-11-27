CREATE TABLE document_chunks (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  page_number INTEGER,
  start_offset INTEGER NOT NULL,
  end_offset INTEGER NOT NULL,
  UNIQUE(document_id, chunk_index)
);

CREATE VIRTUAL TABLE document_search USING fts5(
  chunk_id UNINDEXED,
  document_id UNINDEXED,
  title,
  content
);

CREATE INDEX idx_document_chunks_document_order ON document_chunks(document_id, chunk_index);
