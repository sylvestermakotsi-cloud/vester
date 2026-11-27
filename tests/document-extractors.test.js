import test from 'node:test'
import assert from 'node:assert/strict'
import { extractAcademicDocument, documentNeedsOcr } from '../server/document-extractors.js'

test('extracts plain academic text as a single source page', async () => {
  const pages = await extractAcademicDocument(Buffer.from('A short revision note.'), 'text/plain')
  assert.deepEqual(pages, [{ pageNumber: null, text: 'A short revision note.' }])
  assert.equal(documentNeedsOcr(pages), false)
})

test('marks empty extracted content as requiring OCR', async () => {
  const pages = await extractAcademicDocument(Buffer.alloc(0), 'text/plain')
  assert.equal(documentNeedsOcr(pages), true)
})
