import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createExperimentTrial,
  isExperimentDesign,
  summarizeTrials,
} from '../src/laboratory/experiment-design.ts'

const reading = (value) => ({ key: 'current', label: 'Current', value, unit: 'A' })

test('records independent repeat trials and summarizes measured uncertainty', () => {
  const first = createExperimentTrial([reading(1)], 1, 'trial-1', '2026-01-01T10:00:00.000Z')
  const second = createExperimentTrial([reading(3)], 2, 'trial-2', '2026-01-01T10:01:00.000Z')
  assert.deepEqual(summarizeTrials([first, second]), [{
    key: 'current',
    label: 'Current',
    unit: 'A',
    count: 2,
    mean: 2,
    standardDeviation: Math.sqrt(2),
    standardError: 1,
  }])
})

test('rejects invalid experimental measurements and malformed restored designs', () => {
  assert.throws(() => createExperimentTrial([reading(Number.NaN)], 1), /finite/)
  assert.throws(() => createExperimentTrial([reading(1), reading(2)], 1), /unique/)
  assert.equal(isExperimentDesign({
    title: 'Circuit current',
    hypothesis: 'Current rises as voltage increases.',
    independentVariable: 'voltage',
    dependentVariables: ['current'],
    controlledVariables: 'Resistance and topology',
    trials: [{ id: 'trial-1', number: 1, recordedAt: 'bad-date', measurements: [reading(1)] }],
  }), false)
})
