import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeAssignmentRubric,
  normalizeTeacherLessonPlan,
  normalizeTeacherMarkDraft,
} from '../server/teacher-intelligence.js'

const draft = {
  title: 'Fractions with visual models',
  objectives: ['Represent a fraction using an area model.'],
  materials: ['Paper fraction strips'],
  sequence: [
    { title: 'Model', minutes: 10, teacherActions: 'Demonstrate equal parts.', studentActions: 'Observe and describe the model.', checkForUnderstanding: 'Ask how many equal parts are shown.' },
    { title: 'Practice', minutes: 20, teacherActions: 'Guide pairs through examples.', studentActions: 'Build fraction strips and compare representations.', checkForUnderstanding: 'Ask learners to explain one comparison.' },
  ],
  differentiation: { support: 'Use pre-divided strips.', extension: 'Compare non-unit fractions.', inclusion: 'Offer tactile and high-contrast materials.' },
  formativeAssessment: ['Ask learners to label one model.'],
  followUp: 'Review the exit response before the next lesson.',
}

test('normalizes structured teacher lesson plans and preserves teacher notes', () => {
  const result = normalizeTeacherLessonPlan({ ...draft, teacherNotes: '  Adjust the paired task.  ' }, 45)
  assert.equal(result.title, draft.title)
  assert.equal(result.sequence.length, 2)
  assert.equal(result.teacherNotes, 'Adjust the paired task.')
})

test('rejects generated lesson steps that exceed the scheduled lesson duration', () => {
  assert.throws(() => normalizeTeacherLessonPlan({
    ...draft,
    sequence: draft.sequence.map((step) => ({ ...step, minutes: 30 })),
  }, 45), /exceed the lesson duration/)
})

test('normalizes assignment rubrics and requires their points to match the assignment maximum', () => {
  const rubric = normalizeAssignmentRubric([
    { id: 'concept', name: 'Concept accuracy', description: 'Correctly states the key concept.', maxPoints: 6 },
    { id: 'evidence', name: 'Evidence', description: 'Supports the response with relevant evidence.', maxPoints: 4 },
  ], 10)
  assert.equal(rubric.length, 2)
  assert.throws(() => normalizeAssignmentRubric([
    { name: 'Concept accuracy', description: 'Correct concept.', maxPoints: 6 },
    { name: 'Evidence', description: 'Relevant evidence.', maxPoints: 3 },
  ], 10), /add up to the assignment maximum/)
})

test('normalizes AI marking drafts only when criterion scores and evidence are reviewable', () => {
  const rubric = [
    { id: 'concept', name: 'Concept accuracy', description: 'Correctly states the key concept.', maxPoints: 6 },
    { id: 'evidence', name: 'Evidence', description: 'Supports the response with relevant evidence.', maxPoints: 4 },
  ]
  const submission = 'Plants use sunlight to make food through photosynthesis.'
  const result = normalizeTeacherMarkDraft({
    criteria: [
      { criterionId: 'concept', points: 5, evidence: 'photosynthesis', rationale: 'Names the process accurately.' },
      { criterionId: 'evidence', points: 3, evidence: 'use sunlight to make food', rationale: 'Provides relevant supporting detail.' },
    ],
    feedback: 'Explain how the process uses carbon dioxide.',
    confidence: 0.84,
    uncertainties: [],
  }, rubric, submission)
  assert.equal(result.suggestedScore, 8)
  assert.equal(result.criteria.length, 2)
  assert.throws(() => normalizeTeacherMarkDraft({
    criteria: [
      { criterionId: 'concept', points: 5, evidence: 'not in response', rationale: 'Unsupported evidence.' },
      { criterionId: 'evidence', points: 3, evidence: '', rationale: 'Missing evidence.' },
    ],
    feedback: 'Review the response.',
    confidence: 0.5,
    uncertainties: [],
  }, rubric, submission), /not present in the submitted text/)
})
