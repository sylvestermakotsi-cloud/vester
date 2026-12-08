export type ExperimentMeasurement = {
  key: string
  label: string
  value: number
  unit: string
}

export type ExperimentTrial = {
  id: string
  number: number
  recordedAt: string
  measurements: ExperimentMeasurement[]
}

export type ExperimentDesign = {
  title: string
  hypothesis: string
  independentVariable: string
  dependentVariables: string[]
  controlledVariables: string
  trials: ExperimentTrial[]
}

export type TrialSummary = {
  key: string
  label: string
  unit: string
  count: number
  mean: number
  standardDeviation: number
  standardError: number
}

export function createExperimentTrial(
  measurements: readonly ExperimentMeasurement[],
  number: number,
  id = crypto.randomUUID(),
  recordedAt = new Date().toISOString(),
): ExperimentTrial {
  if (!Number.isInteger(number) || number < 1) throw new RangeError('Trial number must be a positive integer.')
  if (!id.trim() || !Number.isFinite(Date.parse(recordedAt))) throw new RangeError('A valid trial ID and timestamp are required.')
  if (!measurements.length) throw new RangeError('At least one measurement is required.')
  const keys = new Set<string>()
  const copied = measurements.map((measurement) => {
    if (!measurement.key.trim() || !measurement.label.trim() || !measurement.unit.trim()) {
      throw new RangeError('Measurement keys, labels and units are required.')
    }
    if (!Number.isFinite(measurement.value)) throw new RangeError('Measurement values must be finite.')
    if (keys.has(measurement.key)) throw new RangeError('Measurement keys must be unique within a trial.')
    keys.add(measurement.key)
    return { ...measurement }
  })
  return { id, number, recordedAt, measurements: copied }
}

export function summarizeTrials(trials: readonly ExperimentTrial[]): TrialSummary[] {
  const valuesByKey = new Map<string, { label: string; unit: string; values: number[] }>()
  for (const trial of trials) {
    for (const measurement of trial.measurements) {
      if (!Number.isFinite(measurement.value)) throw new RangeError('Cannot summarize non-finite trial measurements.')
      const current = valuesByKey.get(measurement.key) || { label: measurement.label, unit: measurement.unit, values: [] }
      current.values.push(measurement.value)
      valuesByKey.set(measurement.key, current)
    }
  }
  return [...valuesByKey].map(([key, result]) => {
    const count = result.values.length
    const mean = result.values.reduce((sum, value) => sum + value, 0) / count
    const variance = count > 1
      ? result.values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (count - 1)
      : 0
    const standardDeviation = Math.sqrt(variance)
    return {
      key,
      label: result.label,
      unit: result.unit,
      count,
      mean,
      standardDeviation,
      standardError: standardDeviation / Math.sqrt(count),
    }
  })
}

export function isExperimentDesign(value: unknown): value is ExperimentDesign {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const design = value as Record<string, unknown>
  if (typeof design.title !== 'string' || design.title.length > 120 ||
    typeof design.hypothesis !== 'string' || design.hypothesis.length > 1000 ||
    typeof design.independentVariable !== 'string' ||
    typeof design.controlledVariables !== 'string' || design.controlledVariables.length > 1200 ||
    !Array.isArray(design.dependentVariables) || design.dependentVariables.length > 20 ||
    design.dependentVariables.some((item) => typeof item !== 'string') ||
    !Array.isArray(design.trials) || design.trials.length > 100) return false
  return design.trials.every((trial) => {
    if (!trial || typeof trial !== 'object') return false
    const record = trial as Record<string, unknown>
    return typeof record.id === 'string' && record.id.length > 0 &&
      typeof record.number === 'number' && Number.isInteger(record.number) && record.number > 0 &&
      typeof record.recordedAt === 'string' && Number.isFinite(Date.parse(record.recordedAt)) &&
      Array.isArray(record.measurements) && record.measurements.length > 0 &&
      record.measurements.every((measurement) => {
        if (!measurement || typeof measurement !== 'object') return false
        const reading = measurement as Record<string, unknown>
        return typeof reading.key === 'string' && reading.key.length > 0 &&
          typeof reading.label === 'string' && reading.label.length > 0 &&
          typeof reading.value === 'number' && Number.isFinite(reading.value) &&
          typeof reading.unit === 'string'
      })
  })
}
