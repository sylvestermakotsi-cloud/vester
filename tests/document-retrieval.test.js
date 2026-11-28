import test from 'node:test'
import assert from 'node:assert/strict'
import { groundedPrompt, normalizeSearchQuery, retrieveDocumentPassages } from '../server/document-retrieval.js'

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

test('document passage retrieval can be restricted to the selected source', () => {
  let boundParameters
  const db = {
    prepare(sql) {
      assert.match(sql, /d\.id = \?/)
      return { all: (...parameters) => { boundParameters = parameters; return [] } }
    },
  }
  assert.deepEqual(retrieveDocumentPassages(db, 'learner-id', 'photosynthesis', 8, 'document-id'), [])
  assert.deepEqual(boundParameters, ['"photosynthesis"', 'learner-id', 'document-id', 'document-id', 8])
})
