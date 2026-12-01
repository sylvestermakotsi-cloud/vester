import test from 'node:test'
import assert from 'node:assert/strict'
import { selectTeachingAgent, teachingCouncilPrompt } from '../server/teaching-council.js'

test('routes tutoring questions to the relevant specialist', () => {
  assert.equal(selectTeachingAgent('How do I set up a safe titration experiment?'), 'laboratory')
  assert.equal(selectTeachingAgent('Can you make me a practice quiz?'), 'examiner')
  assert.equal(selectTeachingAgent('Help me find sources for a literature review.'), 'researcher')
  assert.equal(selectTeachingAgent('I feel stuck with my revision plan.'), 'mentor')
  assert.equal(selectTeachingAgent('What careers use algebra?'), 'career')
  assert.equal(selectTeachingAgent('Explain how fractions work.'), 'lecturer')
})

test('adds quality assurance and avoids claiming independent agents or source checks', () => {
  const prompt = teachingCouncilPrompt('Can you explain this exam question?')
  assert.match(prompt, /lead: examiner/i)
  assert.match(prompt, /Quality Assurance specialist/)
  assert.match(prompt, /Do not claim that separate models/)
})
