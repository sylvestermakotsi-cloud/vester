export type CircuitTopology = 'single' | 'series' | 'parallel'

export function finitePositive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${label} must be positive and finite.`)
  return value
}

export function calculateSeriesCircuit(voltage: number, resistances: number[]) {
  finitePositive(voltage, 'Voltage')
  if (!resistances.length) throw new RangeError('At least one resistor is required.')
  const equivalentResistance = resistances.reduce((sum, resistance) => sum + finitePositive(resistance, 'Resistance'), 0)
  const current = voltage / equivalentResistance
  return { equivalentResistance, current, power: voltage * current }
}

export function calculateParallelCircuit(voltage: number, resistances: number[]) {
  finitePositive(voltage, 'Voltage')
  if (!resistances.length) throw new RangeError('At least one resistor is required.')
  const conductance = resistances.reduce((sum, resistance) => sum + 1 / finitePositive(resistance, 'Resistance'), 0)
  const equivalentResistance = 1 / conductance
  const current = voltage / equivalentResistance
  return { equivalentResistance, current, power: voltage * current }
}

export function calculateCircuit(topology: CircuitTopology, voltage: number, resistance: number, secondResistance: number) {
  if (topology === 'single') return calculateSeriesCircuit(voltage, [resistance])
  if (topology === 'series') return calculateSeriesCircuit(voltage, [resistance, secondResistance])
  return calculateParallelCircuit(voltage, [resistance, secondResistance])
}

export function measureCircuit(
  circuit: { equivalentResistance: number; current: number; power: number },
  switchClosed: boolean,
  returnLeadDisconnected = false,
) {
  const conducting = switchClosed && !returnLeadDisconnected
  return {
    equivalentResistance: circuit.equivalentResistance,
    current: conducting ? circuit.current : 0,
    power: conducting ? circuit.power : 0,
  }
}

export function calculateProjectile(speed: number, angleDegrees: number, gravity = 9.81) {
  finitePositive(speed, 'Speed')
  if (!Number.isFinite(angleDegrees) || angleDegrees <= 0 || angleDegrees >= 90) {
    throw new RangeError('Angle must be between 0 and 90 degrees.')
  }
  finitePositive(gravity, 'Gravity')
  const radians = angleDegrees * Math.PI / 180
  const time = 2 * speed * Math.sin(radians) / gravity
  const range = speed * speed * Math.sin(2 * radians) / gravity
  const maximumHeight = (speed * Math.sin(radians)) ** 2 / (2 * gravity)
  return { time, range, maximumHeight, radians }
}

export function calculateQuadratic(a: number, b: number, c: number) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    throw new RangeError('Quadratic coefficients must be finite.')
  }
  if (a === 0) return { discriminant: b * b - 4 * a * c, roots: [] as number[], linear: true }
  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) return { discriminant, roots: [] as number[], linear: false }
  if (discriminant === 0) return { discriminant, roots: [-b / (2 * a)], linear: false }
  const squareRoot = Math.sqrt(discriminant)
  return {
    discriminant,
    roots: [(-b - squareRoot) / (2 * a), (-b + squareRoot) / (2 * a)],
    linear: false,
  }
}

export function calculateVoltageDivider(source: number, r1: number, r2: number) {
  if (!Number.isFinite(source) || source < 0) throw new RangeError('Source voltage must be finite and non-negative.')
  finitePositive(r1, 'R1')
  finitePositive(r2, 'R2')
  const current = source / (r1 + r2)
  return { outputVoltage: source * r2 / (r1 + r2), current, power: source * current }
}

export function calculateStatistics(values: number[]) {
  if (!values.length) return { count: 0, mean: 0, median: 0, variance: 0, standardDeviation: 0, modes: [] as number[] }
  if (values.some((value) => !Number.isFinite(value))) throw new RangeError('Dataset values must be finite numbers.')
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  const frequency = new Map<number, number>()
  values.forEach((value) => frequency.set(value, (frequency.get(value) || 0) + 1))
  const maxFrequency = Math.max(...frequency.values())
  const modes = maxFrequency > 1
    ? [...frequency].filter(([, count]) => count === maxFrequency).map(([value]) => value)
    : []
  return { count: values.length, mean, median, variance, standardDeviation: Math.sqrt(variance), modes }
}

export function calculatePunnett(first: 'BB' | 'Bb' | 'bb', second: 'BB' | 'Bb' | 'bb') {
  const allelesA = [first[0], first[1]]
  const allelesB = [second[0], second[1]]
  const normalize = (a: string, b: string) => {
    if (a === b) return a === 'B' ? 'BB' : 'bb'
    return [a, b].sort((left, right) => left === 'B' ? -1 : right === 'B' ? 1 : 0).join('')
  }
  const outcomes = allelesA.flatMap((a) => allelesB.map((b) => normalize(a, b)))
  const dominantCount = outcomes.filter((item) => item.includes('B')).length
  return {
    outcomes,
    dominantPercent: dominantCount / outcomes.length * 100,
    recessivePercent: (outcomes.length - dominantCount) / outcomes.length * 100,
  }
}
