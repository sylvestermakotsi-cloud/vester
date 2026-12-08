import test from 'node:test'
import assert from 'node:assert/strict'
import {
  circuitConnectionStatus,
  createCircuitConnection,
  createPresetCircuitConnections,
  isCircuitConnectionList,
  labelCircuitTerminal,
} from '../src/laboratory/circuit-connections.ts'

test('preset circuit topologies contain valid labeled terminal connections', () => {
  for (const topology of ['single', 'series', 'parallel']) {
    const connections = createPresetCircuitConnections(topology)
    const status = circuitConnectionStatus(topology, connections)
    assert.equal(status.complete, true)
    assert.equal(status.connectedCount, status.requiredCount)
    assert.equal(isCircuitConnectionList(connections), true)
  }
  assert.equal(labelCircuitTerminal('battery.positive'), 'Battery +')
})

test('connection validation detects missing, extra, duplicate, and invalid terminal links', () => {
  const preset = createPresetCircuitConnections('single')
  const openCircuit = preset.filter((connection) => connection.to !== 'battery.negative')
  assert.equal(circuitConnectionStatus('single', openCircuit).complete, false)
  assert.equal(circuitConnectionStatus('single', openCircuit).connectedCount, 3)

  const extra = [...preset, createCircuitConnection('battery.positive', 'battery.negative')]
  assert.equal(circuitConnectionStatus('single', extra).extraCount, 1)
  assert.throws(() => createCircuitConnection('resistor.left', 'resistor.left'), /itself/)
  assert.throws(() => createCircuitConnection('battery.positive', 'unknown'), /supported/)
  assert.equal(isCircuitConnectionList([...preset, preset[0]]), false)
})
