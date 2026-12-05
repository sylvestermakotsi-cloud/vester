import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCatShortAnswerAiDraft, normalizeTimedCatShortAnswer } from '../server/cat-marking.js'

test('normalizes simple equivalent short answers without guessing semantic equivalence', () => {
  assert.equal(normalizeTimedCatShortAnswer('  A. '), normalizeTimedCatShortAnswer('a'))
  assert.equal(normalizeTimedCatShortAnswer('3'), normalizeTimedCatShortAnswer('three'))
  assert.equal(normalizeTimedCatShortAnswer('Twenty-one'), normalizeTimedCatShortAnswer('twenty one'))
  assert.notEqual(normalizeTimedCatShortAnswer('computer'), normalizeTimedCatShortAnswer('calculator'))
})

test('accepts AI suggestions only with exact evidence from the learner response', () => {
  const candidates = [{ questionIndex: 2, response: 'A computer processes data into useful information.' }]
  const draft = normalizeCatShortAnswerAiDraft({
    suggestions: [{
      questionIndex: 2,
      awardPoint: true,
      confidence: 0.88,
      evidence: 'processes data into useful information',
      rationale: 'This expresses the expected purpose in equivalent words.',
    }],
  }, candidates)
  assert.equal(draft.suggestedScore, 1)
  assert.equal(draft.suggestions[0].questionIndex, 2)

  assert.throws(() => normalizeCatShortAnswerAiDraft({
    suggestions: [{
      questionIndex: 2,
      awardPoint: true,
      confidence: 0.88,
      evidence: 'stores files',
      rationale: 'This would be correct.',
    }],
  }, candidates), /not present in the learner response/)
})

test('rejects duplicate or incomplete AI question suggestions', () => {
  const candidates = [{ questionIndex: 0, response: 'A circuit connects components.' }, { questionIndex: 1, response: 'A switch opens a circuit.' }]
  const suggestion = (questionIndex) => ({
    questionIndex,
    awardPoint: false,
    confidence: 0.4,
    evidence: '',
    rationale: 'The answer does not establish the core concept.',
  })
  assert.throws(() => normalizeCatShortAnswerAiDraft({ suggestions: [suggestion(0), suggestion(0)] }, candidates), /unknown or duplicate/)
  assert.throws(() => normalizeCatShortAnswerAiDraft({ suggestions: [suggestion(0)] }, candidates), /cover every unanswered/)
})
