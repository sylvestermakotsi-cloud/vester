import test from 'node:test'
import assert from 'node:assert/strict'
import { educationTeachingStyle } from '../server/education-teaching-style.js'

test('adapts explanations for early childhood, primary, and secondary learners', () => {
  const early = educationTeachingStyle({ educationSector: 'early_childhood', academicLevel: 'Kindergarten' })
  const primary = educationTeachingStyle({ educationSector: 'primary', pathway: 'cbe', academicLevel: 'Class 4' })
  const secondary = educationTeachingStyle({ educationSector: 'secondary', pathway: 'cbe', academicLevel: 'Form 2' })

  assert.match(early, /play-based examples/)
  assert.match(primary, /Class 4/)
  assert.match(primary, /supported practice/)
  assert.match(secondary, /do not oversimplify/i)
  assert.notEqual(primary, secondary)
})

test('uses applied guidance for vocational and analytical guidance for higher education', () => {
  const vocational = educationTeachingStyle({ educationSector: 'technical_vocational', pathway: 'tvet' })
  const university = educationTeachingStyle({ educationSector: 'university', pathway: 'university', academicLevel: 'Year 2' })
  const postgraduate = educationTeachingStyle({ educationSector: 'postgraduate', pathway: 'university' })

  assert.match(vocational, /practical tasks/)
  assert.match(university, /independent analysis/)
  assert.match(university, /Year 2/)
  assert.match(postgraduate, /evaluate evidence and limitations/)
})

test('does not assume a level for independent learners', () => {
  const guidance = educationTeachingStyle({ educationSector: 'independent' })

  assert.match(guidance, /Do not assume the learner's age, curriculum, or prior knowledge/)
  assert.match(guidance, /clarifying question/)
})