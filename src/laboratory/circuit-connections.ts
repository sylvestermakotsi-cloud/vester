import type { CircuitTopology } from './simulation-model.js'

export type CircuitTerminalId =
  | 'battery.positive' | 'battery.negative'
  | 'resistor.left' | 'resistor.right'
  | 'resistor2.left' | 'resistor2.right'
  | 'switch.left' | 'switch.right'
  | 'bulb.left' | 'bulb.right'

export type CircuitConnection = {
  id: string
  from: CircuitTerminalId
  to: CircuitTerminalId
}

const terminalLabels: Record<CircuitTerminalId, string> = {
  'battery.positive': 'Battery +',
  'battery.negative': 'Battery -',
  'resistor.left': 'R1 left',
  'resistor.right': 'R1 right',
  'resistor2.left': 'R2 left',
  'resistor2.right': 'R2 right',
  'switch.left': 'Switch left',
  'switch.right': 'Switch right',
  'bulb.left': 'Bulb left',
  'bulb.right': 'Bulb right',
}

const presetConnections: Record<CircuitTopology, Array<[CircuitTerminalId, CircuitTerminalId]>> = {
  single: [
    ['battery.positive', 'resistor.left'],
    ['resistor.right', 'switch.left'],
    ['switch.right', 'bulb.left'],
    ['bulb.right', 'battery.negative'],
  ],
  series: [
    ['battery.positive', 'resistor.left'],
    ['resistor.right', 'resistor2.left'],
    ['resistor2.right', 'switch.left'],
    ['switch.right', 'bulb.left'],
    ['bulb.right', 'battery.negative'],
  ],
  parallel: [
    ['battery.positive', 'resistor.left'],
    ['battery.positive', 'resistor2.left'],
    ['resistor.right', 'resistor2.right'],
    ['resistor.right', 'switch.left'],
    ['switch.right', 'bulb.left'],
    ['bulb.right', 'battery.negative'],
  ],
}

const terminalIds = new Set(Object.keys(terminalLabels))

export function labelCircuitTerminal(id: CircuitTerminalId) {
  return terminalLabels[id]
}

export function createCircuitConnection(from: string, to: string): CircuitConnection {
  if (!terminalIds.has(from) || !terminalIds.has(to)) {
    throw new RangeError('Choose two supported circuit terminals.')
  }
  if (from === to) throw new RangeError('A terminal cannot be wired to itself.')
  const first = from as CircuitTerminalId
  const second = to as CircuitTerminalId
  return {
    id: [first, second].sort().join('--'),
    from: first,
    to: second,
  }
}

export function createPresetCircuitConnections(topology: CircuitTopology): CircuitConnection[] {
  return presetConnections[topology].map(([from, to]) => createCircuitConnection(from, to))
}

export function circuitConnectionStatus(topology: CircuitTopology, connections: readonly CircuitConnection[]) {
  const expected = new Set(createPresetCircuitConnections(topology).map((connection) => connection.id))
  const actual = new Set(connections.map((connection) => connection.id))
  const connectedCount = [...expected].filter((id) => actual.has(id)).length
  const extraCount = [...actual].filter((id) => !expected.has(id)).length
  return {
    connectedCount,
    requiredCount: expected.size,
    extraCount,
    complete: connectedCount === expected.size && extraCount === 0,
  }
}

export function isCircuitConnectionList(value: unknown): value is CircuitConnection[] {
  if (!Array.isArray(value) || value.length > 30) return false
  const seen = new Set<string>()
  return value.every((item) => {
    if (!item || typeof item !== 'object') return false
    const connection = item as Record<string, unknown>
    if (typeof connection.from !== 'string' || typeof connection.to !== 'string' || typeof connection.id !== 'string') return false
    try {
      const expected = createCircuitConnection(connection.from, connection.to)
      if (expected.id !== connection.id || seen.has(expected.id)) return false
      seen.add(expected.id)
      return true
    } catch {
      return false
    }
  })
}
