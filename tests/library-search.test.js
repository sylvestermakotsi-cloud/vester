import test from 'node:test'
import assert from 'node:assert/strict'
import { rankLibraryResults } from '../server/library-search.js'

const book = (title, extra = {}) => ({
  id: title,
  title,
  authors: [],
  publishedYear: null,
  source: 'Open Library',
  coverUrl: '',
  readerUrl: '',
  externalUrl: '',
  availability: 'View availability',
  format: 'Catalog link',
  publicDomain: false,
  ...extra,
})

test('prioritizes school set books and revision materials', () => {
  const ranked = rankLibraryResults([
    book('General Biology Reference'),
    book('Fathers of Nations'),
    book('KCSE Made Familiar English'),
  ], 'English', 'English')

  assert.equal(ranked[0].title, 'KCSE Made Familiar English')
  assert.equal(ranked[1].title, 'Fathers of Nations')
  assert.equal(ranked[0].schoolPriority, true)
  assert.equal(ranked[1].schoolPriority, true)
})

test('matches the selected subject against result titles', () => {
  const ranked = rankLibraryResults([
    book('World Literature Guide'),
    book('KCSE Physics Revision'),
  ], 'Motion', 'Physics')

  assert.equal(ranked[0].title, 'KCSE Physics Revision')
})
