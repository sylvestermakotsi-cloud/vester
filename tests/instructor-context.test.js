import test from 'node:test'
import assert from 'node:assert/strict'
import { buildInstructorContext } from '../src/laboratory/instructor-context.ts'

test('bounds simulator history and includes only the selected practical for its lab', () => {
  const context = buildInstructorContext({
    lab: 'chemistry',
    procedureStep: 42,
    snapshot: { readings: Array.from({ length: 20 }, (_, index) => ({ volume: index, ph: index / 2 })) },
    practical: {
      id: 'revision-1',
      lab: 'chemistry',
      title: 'Titration',
      objectives: ['Measure endpoint'],
      apparatus: ['Burette'],
      hazards: [],
      safetyPrecautions: ['Wear goggles'],
      procedure: ['Prepare', 'Titrate'],
      ppe: ['Goggles'],
    },
    observations: Array.from({ length: 15 }, (_, index) => `Observation ${index}`),
  })

  assert.equal(context.procedureStep, 30)
  assert.deepEqual(context.state.snapshot.readings.map((reading) => reading.volume), [12, 13, 14, 15, 16, 17, 18, 19])
  assert.deepEqual(context.state.practical.procedure, ['Prepare', 'Titrate'])
  assert.equal(context.observations.length, 10)
  assert.ok(JSON.stringify(context).length < 20000)

  const unrelated = buildInstructorContext({
    lab: 'physics',
    practical: {
      id: 'revision-1',
      lab: 'chemistry',
      title: 'Titration',
      objectives: [],
      apparatus: [],
      hazards: [],
      safetyPrecautions: [],
      procedure: [],
      ppe: [],
    },
  })
  assert.equal(unrelated.state.practical, null)
})
