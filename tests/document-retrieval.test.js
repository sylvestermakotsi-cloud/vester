import test from 'node:test'
import assert from 'node:assert/strict'
import { groundedPrompt, normalizeSearchQuery, retrieveDocumentPassages, verifyDocumentCitations } from '../server/document-retrieval.js'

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
      assert.match(sql, /student_enrolments/)
      assert.match(sql, /document_versions/)
      assert.match(sql, /\(d\.user_id = \? AND d\.course_offering_id IS NULL\)/)
      return { all: (...parameters) => { boundParameters = parameters; return [] } }
    },
  }
  assert.deepEqual(retrieveDocumentPassages(db, 'learner-id', 'photosynthesis', 8, 'document-id'), [])
  assert.deepEqual(boundParameters, ['"photosynthesis"', 'learner-id', 'learner-id', 'learner-id', 'document-id', 'document-id', 'document-id', 8])
})

test('research tutor citations include only verified retrieved passages', () => {
  const passages = [
    { document_id: 'doc-1', title: 'Biology Revision', original_name: 'biology.txt', chunk_id: 'chunk-1', chunk_index: 2, page_number: 4 },
    { document_id: 'doc-2', title: 'Plant Notes', original_name: 'plants.pdf', chunk_id: 'chunk-2', chunk_index: 0, page_number: null },
  ]
  const result = verifyDocumentCitations('Light becomes chemical energy [Source 1]. [Source 8] [Source 2]', passages)
  assert.deepEqual(result.sources.map((source) => source.documentId), ['doc-1', 'doc-2'])
  assert.match(result.answer, /\[Source 1\].*\[Source 2\]/)
  assert.doesNotMatch(result.answer, /\[Source 8\]/)
  assert.match(result.answer, /biology\.txt, passage 3, page 4/)
})

test('research tutor does not present an uncited answer as grounded', () => {
  const result = verifyDocumentCitations('A response without references.', [{
    document_id: 'doc-1', title: 'Biology Revision', original_name: 'biology.txt', chunk_id: 'chunk-1', chunk_index: 0, page_number: null,
  }])
  assert.deepEqual(result.sources, [])
  assert.match(result.answer, /could not produce a tutor response with a verifiable source citation/)
})
