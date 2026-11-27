import test from 'node:test'
import assert from 'node:assert/strict'
import { chunkText } from '../server/document-processing.js'

test('chunks academic text with bounded overlap and preserves content', () => {
  const source = 'A'.repeat(2100)
  const chunks = chunkText(source, 1000, 100)
  assert.equal(chunks.length, 3)
  assert.equal(chunks[0].content.length, 1000)
  assert.equal(chunks[1].startOffset, 900)
  assert.equal(chunks.at(-1).endOffset, source.length)
})
