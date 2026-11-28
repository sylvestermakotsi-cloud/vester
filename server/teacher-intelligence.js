import { randomUUID } from 'node:crypto'

const text = (value, maxLength) => {
  if (typeof value !== 'string') throw new Error('Lesson plan text fields must be strings.')
  const normalized = value.trim()
  if (!normalized || normalized.length > maxLength) throw new Error('A lesson plan text field is empty or too long.')
  return normalized
}

const textList = (value, { min = 0, max, itemLength }) => {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new Error('A lesson plan list has an invalid number of items.')
  }
  return value.map((item) => text(item, itemLength))
}

export function normalizeTeacherLessonPlan(value, durationMinutes) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('The generated lesson plan is not a structured object.')
  }

  const objectives = textList(value.objectives, { min: 1, max: 8, itemLength: 500 })
  const materials = textList(value.materials, { max: 12, itemLength: 300 })
  if (!Array.isArray(value.sequence) || value.sequence.length < 2 || value.sequence.length > 12) {
    throw new Error('The lesson plan needs between 2 and 12 teaching steps.')
  }
  const sequence = value.sequence.map((step) => {
    if (!step || typeof step !== 'object' || Array.isArray(step)) throw new Error('A teaching step is invalid.')
    const minutes = Number(step.minutes)
    if (!Number.isInteger(minutes) || minutes < 1) throw new Error('Teaching step duration must be a positive whole number.')
    return {
      title: text(step.title, 120),
      minutes,
      teacherActions: text(step.teacherActions, 1000),
      studentActions: text(step.studentActions, 1000),
      checkForUnderstanding: text(step.checkForUnderstanding, 500),
    }
  })
  if (sequence.reduce((total, step) => total + step.minutes, 0) > durationMinutes) {
    throw new Error('Teaching step durations exceed the lesson duration.')
  }

  if (!value.differentiation || typeof value.differentiation !== 'object' || Array.isArray(value.differentiation)) {
    throw new Error('Differentiated teaching guidance is missing.')
  }
  const differentiation = {
    support: text(value.differentiation.support, 1000),
    extension: text(value.differentiation.extension, 1000),
    inclusion: text(value.differentiation.inclusion, 1000),
  }

  return {
    title: text(value.title, 180),
    objectives,
    materials,
    sequence,
    differentiation,
    formativeAssessment: textList(value.formativeAssessment, { min: 1, max: 8, itemLength: 500 }),
    followUp: text(value.followUp, 1000),
    teacherNotes: typeof value.teacherNotes === 'string' ? value.teacherNotes.trim().slice(0, 2000) : '',
  }
}

export function normalizeAssignmentRubric(value, maxScore) {
  if (!Array.isArray(value) || value.length < 2 || value.length > 12) {
    throw new Error('A rubric must contain between 2 and 12 criteria.')
  }
  const ids = new Set()
  const criteria = value.map((criterion) => {
    if (!criterion || typeof criterion !== 'object' || Array.isArray(criterion)) throw new Error('A rubric criterion is invalid.')
    const id = typeof criterion.id === 'string' && criterion.id.trim() ? criterion.id.trim().slice(0, 180) : randomUUID()
    if (ids.has(id)) throw new Error('Rubric criterion IDs must be unique.')
    ids.add(id)
    const points = Number(criterion.maxPoints)
    if (!Number.isFinite(points) || points <= 0 || points > maxScore) throw new Error('Criterion points must be positive and within the assignment maximum.')
    return {
      id,
      name: text(criterion.name, 120),
      description: text(criterion.description, 500),
      maxPoints: points,
    }
  })
  const totalPoints = criteria.reduce((total, criterion) => total + criterion.maxPoints, 0)
  if (Math.abs(totalPoints - maxScore) > 0.000001) {
    throw new Error('Rubric criterion points must add up to the assignment maximum score.')
  }
  return criteria
}

export function normalizeTeacherMarkDraft(value, rubric, submissionText) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('The generated marking draft is not a structured object.')
  }
  if (!Array.isArray(value.criteria) || value.criteria.length !== rubric.length) {
    throw new Error('The generated marking draft does not cover every rubric criterion.')
  }
  const criteriaById = new Map(rubric.map((criterion) => [criterion.id, criterion]))
  const seen = new Set()
  const normalizedSubmission = submissionText.toLocaleLowerCase().replace(/\s+/g, ' ').trim()
  const criteria = value.criteria.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('A criterion result is invalid.')
    const criterion = criteriaById.get(item.criterionId)
    if (!criterion || seen.has(criterion.id)) throw new Error('The generated marking draft contains an unknown or duplicate criterion.')
    seen.add(criterion.id)
    const points = Number(item.points)
    if (!Number.isFinite(points) || points < 0 || points > criterion.maxPoints) {
      throw new Error(`The score for "${criterion.name}" is outside its allowed range.`)
    }
    if (typeof item.evidence !== 'string' || item.evidence.length > 600) throw new Error('Criterion evidence is invalid.')
    const evidence = item.evidence.trim()
    const normalizedEvidence = evidence.toLocaleLowerCase().replace(/\s+/g, ' ').trim()
    if (normalizedEvidence && !normalizedSubmission.includes(normalizedEvidence)) {
      throw new Error(`Evidence for "${criterion.name}" is not present in the submitted text.`)
    }
    return {
      criterionId: criterion.id,
      name: criterion.name,
      maxPoints: criterion.maxPoints,
      points,
      evidence,
      rationale: text(item.rationale, 800),
    }
  })
  const confidence = Number(value.confidence)
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error('Marking confidence must be between zero and one.')
  }
  const uncertainties = textList(value.uncertainties, { max: 10, itemLength: 300 })
  return {
    criteria,
    suggestedScore: Math.round(criteria.reduce((total, criterion) => total + criterion.points, 0) * 100) / 100,
    confidence,
    feedback: text(value.feedback, 3000),
    uncertainties,
  }
}
