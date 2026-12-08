import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateMicroscopeFieldOfView } from '../src/laboratory/biology/biology-model.ts'

test('microscope field of view decreases with objective magnification', () => {
  assert.equal(calculateMicroscopeFieldOfView(40), 4.5)
  assert.equal(calculateMicroscopeFieldOfView(100), 1.8)
  assert.equal(calculateMicroscopeFieldOfView(400), 0.45)
})

test('microscope field-of-view calculation rejects invalid eyepiece values', () => {
  assert.throws(() => calculateMicroscopeFieldOfView(100, 0), /positive and finite/)
  assert.throws(() => calculateMicroscopeFieldOfView(100, Number.POSITIVE_INFINITY), /positive and finite/)
})
