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
