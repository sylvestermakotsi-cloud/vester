type PracticalContext = {
  id: string
  lab: string
  title: string
  objectives: string[]
  apparatus: string[]
  hazards: string[]
  safetyPrecautions: string[]
  procedure: string[]
  ppe: string[]
}

type InstructorContextInput = {
  lab: string
  snapshot?: Record<string, unknown>
  assignedPracticalId?: string | null
  parameters?: string
  practical?: PracticalContext | null
  procedureStep?: number
  observations?: string[]
}

type Budget = { nodes: number; characters: number }

function compactValue(value: unknown, budget: Budget, depth = 0): unknown {
  budget.nodes -= 1
  if (budget.nodes < 0) return undefined
  if (typeof value === 'string') {
    const text = value.slice(0, Math.min(600, Math.max(0, budget.characters)))
    budget.characters -= text.length
    return text
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean' || value === null) return value
  if (Array.isArray(value)) {
    const recent = value.slice(-8)
    return recent.map((item) => compactValue(item, budget, depth + 1)).filter((item) => item !== undefined)
  }
  if (!value || typeof value !== 'object' || depth >= 5) return undefined
  const result: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value).slice(0, 24)) {
    const compacted = compactValue(item, budget, depth + 1)
    if (compacted !== undefined) result[key] = compacted
    if (budget.nodes < 0 || budget.characters <= 0) break
  }
  return result
}

function boundedStrings(values: string[], count: number, length: number) {
  return values.slice(0, count).map((value) => value.slice(0, length))
}

export function buildInstructorContext(input: InstructorContextInput) {
  const procedureStep = Number.isInteger(input.procedureStep)
    ? Math.max(0, Math.min(30, input.procedureStep as number))
    : 0
  const budget: Budget = { nodes: 180, characters: 4200 }
  const snapshot = compactValue(input.snapshot || {}, budget) || {}
  const practical = input.practical?.lab === input.lab
    ? {
        id: input.practical.id.slice(0, 120),
        title: input.practical.title.slice(0, 240),
        objectives: boundedStrings(input.practical.objectives, 5, 240),
        apparatus: boundedStrings(input.practical.apparatus, 10, 160),
        hazards: boundedStrings(input.practical.hazards, 5, 240),
        safetyPrecautions: boundedStrings(input.practical.safetyPrecautions, 5, 240),
        ppe: boundedStrings(input.practical.ppe, 8, 120),
        procedureStepCount: input.practical.procedure.length,
        procedure: boundedStrings(input.practical.procedure, 8, 400),
      }
    : null
  const context = {
    procedureStep,
    state: {
      lab: input.lab,
      assignedPracticalId: input.assignedPracticalId || null,
      parameters: (input.parameters || '{}').slice(0, 1000),
      snapshot,
      practical,
    },
    observations: boundedStrings(input.observations || [], 10, 350),
  }
  const serializedLength = JSON.stringify(context).length
  if (serializedLength > 18000) {
    throw new RangeError('The compacted laboratory context exceeds the instructor request limit.')
  }
  return context
}
