import test from 'node:test'
import assert from 'node:assert/strict'
import { apparatusCatalog } from '../src/laboratory/apparatus-catalog.ts'

test('all modeled chemistry, physics, and electronics apparatus have usable inspection guidance', () => {
  const requiredIds = [
    'flask', 'burette', 'goggles', 'beaker', 'test-tube', 'measuring-cylinder',
    'pipette', 'reagent-bottle', 'thermometer', 'burner', 'test-tube-rack',
    'battery', 'resistor', 'resistor2', 'switch', 'bulb', 'ammeter', 'voltmeter',
    'launcher', 'projectile', 'block', 'weight', 'lens', 'mirror', 'stand',
  ]

  for (const id of requiredIds) {
    const item = apparatusCatalog[id]
    assert.ok(item, `${id} has inspection metadata`)
    for (const field of ['name', 'purpose', 'principle', 'operation', 'safety', 'calibration']) {
      assert.ok(item[field].trim(), `${id} has ${field} guidance`)
    }
    assert.ok(item.practicals.length > 0, `${id} has related practicals`)
  }
})
