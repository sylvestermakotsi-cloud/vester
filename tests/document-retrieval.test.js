import test from 'node:test'
import assert from 'node:assert/strict'
import { groundedPrompt, normalizeSearchQuery } from '../server/document-retrieval.js'

test('normalizes document search input into bounded FTS terms', () => {
  assert.equal(normalizeSearchQuery('  photosynthesis; light energy! plants '), '"photosynthesis" OR "light" OR "energy" OR "plants"')
})

test('grounded prompts require source-only answers and explicit citations', () => {
  const prompt = groundedPrompt('What is photosynthesis?', [{
    title: 'Biology Revision',
    original_name: 'biology.txt',
    chunk_index: 0,
    page_number: null,
    content: 'Photosynthesis converts light energy into chemical energy.',
  }])
  assert.match(prompt, /only the supplied academic passages/)
  assert.match(prompt, /\[Source 1\]/)
  assert.match(prompt, /biology\.txt/)
})
