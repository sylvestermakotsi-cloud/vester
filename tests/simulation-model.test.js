import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateCircuit,
  measureCircuit,
  calculateProjectile,
  calculateQuadratic,
  calculateVoltageDivider,
  calculateStatistics,
  calculatePunnett,
} from '../src/laboratory/simulation-model.ts'

test('calculates series and parallel circuit readings', () => {
  assert.deepEqual(calculateCircuit('series', 12, 4, 6), {
    equivalentResistance: 10,
    current: 1.2,
    power: 14.399999999999999,
  })
  const parallel = calculateCircuit('parallel', 12, 6, 6)
  assert.equal(parallel.equivalentResistance, 3)
  assert.equal(parallel.current, 4)
  assert.equal(parallel.power, 48)
})

test('open-circuit faults suppress current until the return lead is restored', () => {
  const circuit = calculateCircuit('single', 12, 4, 6)
  assert.deepEqual(measureCircuit(circuit, true, true), {
    equivalentResistance: 4,
    current: 0,
    power: 0,
  })
  assert.deepEqual(measureCircuit(circuit, true, false), circuit)
  assert.equal(measureCircuit(circuit, false, false).current, 0)
})

test('calculates projectile range, height and flight time', () => {
  const result = calculateProjectile(20, 45)
  assert.ok(Math.abs(result.range - 40.7747196738) < 1e-8)
  assert.ok(Math.abs(result.maximumHeight - 10.1936799184) < 1e-8)
  assert.ok(Math.abs(result.time - 2.8832080952) < 1e-6)
})

test('calculates quadratic roots and rejects no-real-root roots correctly', () => {
  assert.deepEqual(calculateQuadratic(1, -5, 6).roots, [2, 3])
  assert.deepEqual(calculateQuadratic(1, 0, 1).roots, [])
  assert.equal(calculateQuadratic(0, 2, 4).linear, true)
})

test('calculates voltage-divider, population statistics and Punnett outcomes', () => {
  assert.deepEqual(calculateVoltageDivider(12, 100, 100), {
    outputVoltage: 6,
    current: 0.06,
    power: 0.72,
  })
  assert.deepEqual(calculateStatistics([12, 18, 15, 22, 18, 20, 18]), {
    count: 7,
    mean: 123 / 7,
    median: 18,
    variance: 9.102040816326532,
    standardDeviation: Math.sqrt(9.102040816326532),
    modes: [18],
  })
  const punnett = calculatePunnett('Bb', 'Bb')
  assert.equal(punnett.dominantPercent, 75)
  assert.equal(punnett.recessivePercent, 25)
  assert.deepEqual(punnett.outcomes, ['BB', 'Bb', 'Bb', 'bb'])
})
