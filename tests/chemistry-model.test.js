import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateStrongAcidBasePH,
  calculateStrongMonoproticAcidConcentration,
} from '../src/laboratory/chemistry/chemistry-model.js'

test('models strong acid and base pH before, at, and after equivalence', () => {
  assert.ok(Math.abs(calculateStrongAcidBasePH(0.1, 25, 0.1, 0) - 1) < 1e-12)
  assert.equal(calculateStrongAcidBasePH(0.1, 25, 0.1, 25), 7)
  assert.ok(Math.abs(calculateStrongAcidBasePH(0.1, 25, 0.1, 30) - 11.9586073148) < 1e-9)
})

test('calculates monoprotic acid concentration from equal-volume units and 1:1 stoichiometry', () => {
  assert.equal(calculateStrongMonoproticAcidConcentration(0.1, 18.75, 25), 0.075)
  assert.equal(calculateStrongMonoproticAcidConcentration(0.1, 25, 25), 0.1)
  assert.equal(calculateStrongMonoproticAcidConcentration(0.1, 31.25, 25), 0.125)
})

test('rejects invalid titration concentrations and volumes', () => {
  assert.throws(() => calculateStrongAcidBasePH(0, 25, 0.1, 0), /Acid concentration/)
  assert.throws(() => calculateStrongAcidBasePH(0.1, -25, 0.1, 0), /Acid volume/)
  assert.throws(() => calculateStrongAcidBasePH(0.1, 25, 0.1, Number.NaN), /Base volume/)
  assert.throws(() => calculateStrongMonoproticAcidConcentration(0.1, 25, 0), /Acid volume/)
  assert.throws(() => calculateStrongMonoproticAcidConcentration(0.1, 0, 25), /Base volume/)
})
