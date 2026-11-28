import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeTeacherLessonPlan } from '../server/teacher-intelligence.js'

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
