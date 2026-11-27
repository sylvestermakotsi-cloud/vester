const timeZone = 'Africa/Nairobi'
const ignoredQueryWords = new Set([
  'a', 'am', 'an', 'and', 'are', 'class', 'classes', 'do', 'does', 'for', 'have',
  'having', 'hey', 'i', 'in', 'is', 'it', 'lecture', 'lectures', 'me', 'my', 'of',
  'on', 'please', 'tell', 'the', 'to', 'today', 'tomorrow', 'up', 'what', 'when',
  'will', 'with', 'whats', 'who', 'would', 'you', 'your', 'studied', 'study',
  'about', 'note', 'notes', 'saved', 'remember', 'explain', 'show', 'list',
  'course', 'courses', 'subject', 'subjects', 'grade', 'grades', 'score',
  'scores', 'result', 'results', 'doing', 'how', 'much', 'many',
])

const eatParts = (date = new Date()) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
}).formatToParts(date).filter((part) => part.type !== 'literal').map(({ type, value }) => [type, value]))

export const dueTimetableReminders = (entries, now = new Date()) => {
  const parts = eatParts(now)
  const today = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12))
  const due = []
  for (const entry of entries) {
    if (!Number.isInteger(Number(entry.weekday)) || Number(entry.weekday) < 0 || Number(entry.weekday) > 6 ||
        typeof entry.start_time !== 'string' || typeof entry.end_time !== 'string') continue
    const [startHour, startMinute] = entry.start_time.split(':').map(Number)
    const [endHour, endMinute] = entry.end_time.split(':').map(Number)
    if (![startHour, startMinute, endHour, endMinute].every(Number.isFinite) ||
        startHour < 0 || startHour > 23 || startMinute < 0 || startMinute > 59 ||
        endHour < 0 || endHour > 23 || endMinute < 0 || endMinute > 59 ||
        entry.start_time >= entry.end_time) continue
    const daysUntil = (Number(entry.weekday) - today.getUTCDay() + 7) % 7
    let startsAt = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + daysUntil, startHour - 3, startMinute)
    let endsAt = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + daysUntil, endHour - 3, endMinute)
    if (endsAt + 2 * 60_000 < now.getTime()) {
      startsAt += 7 * 24 * 60 * 60 * 1000
      endsAt += 7 * 24 * 60 * 60 * 1000
    }
    const date = new Date(startsAt)
    const eatDateParts = eatParts(date)
    const dateKey = `${eatDateParts.year}-${eatDateParts.month}-${eatDateParts.day}`
    const reminderMinutes = Math.min(60, Math.max(0, Number(entry.reminder_minutes) || 0))
    const reminderAt = startsAt - reminderMinutes * 60_000
    const addReminder = (phase, at, windowMs) => {
      if (now.getTime() < at || now.getTime() > at + windowMs) return
      due.push({
        entry,
        phase,
        at,
        startsAt,
        endsAt,
        minutes: Math.max(0, Math.ceil((startsAt - now.getTime()) / 60_000)),
        dateKey,
      })
    }
    if (reminderMinutes > 0 && now.getTime() < startsAt) {
      addReminder('advance', reminderAt, startsAt - reminderAt)
    }
    addReminder('start', startsAt, 2 * 60_000)
    addReminder('end', endsAt, 2 * 60_000)
  }
  return due.sort((left, right) => left.at - right.at)
}

const normalize = (value) => value
  .toLocaleLowerCase()
  .replace(/\bcalculus\s+one\b/g, 'calculus 1')
  .replace(/\bcalculus\s+i\b/g, 'calculus 1')
  .replace(/\belectronic\b/g, 'electronics')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

const displayDate = (date) => new Intl.DateTimeFormat('en-GB', {
  timeZone,
  weekday: 'long',
  month: 'long',
  day: 'numeric',
}).format(date)

const dateForEatDay = (parts, daysFromToday = 0) => {
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + daysFromToday, 12))
  return {
    date,
    weekday: date.getUTCDay(),
    dateKey: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`,
  }
}

const formatTime = (time) => {
  const [hour, minute] = time.split(':').map(Number)
  const suffix = hour < 12 ? 'AM' : 'PM'
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`
}

const eventOccurrence = (entry, parts, startDay = 0) => {
  for (let offset = startDay; offset <= 7; offset += 1) {
    const day = dateForEatDay(parts, offset)
    if (day.weekday !== Number(entry.weekday)) continue
    if (offset === 0 && entry.start_time <= `${parts.hour}:${parts.minute}`) continue
    return { ...day, offset, entry }
  }
  return null
}

const relativeDate = (occurrence) => occurrence.offset === 0
  ? 'today'
  : occurrence.offset === 1
    ? 'tomorrow'
    : displayDate(occurrence.date)

const eventSummary = (occurrence) => {
  const { entry } = occurrence
  const label = entry.entry_type === 'rest' ? 'rest break' : 'class'
  const subject = entry.subject_name && normalize(entry.subject_name) !== normalize(entry.title)
    ? ` (${entry.subject_name})`
    : ''
  return `${entry.title}${subject} is ${relativeDate(occurrence)} at ${formatTime(entry.start_time)} EAT${label === 'rest break' ? ' (a rest break)' : ''}`
}

const findSubjectEntries = (question, entries) => {
  const words = normalize(question).split(' ').filter((word) => word && !ignoredQueryWords.has(word))
  if (!words.length) return []
  return entries
    .map((entry) => {
      const searchable = normalize(`${entry.title} ${entry.subject_name || ''} ${entry.subject_code || ''}`)
      const score = new Set(words.filter((word) => searchable.split(' ').includes(word))).size
      return { entry, score }
    })
    .filter(({ entry, score }) => score > 0 && entry.entry_type === 'class')
    .sort((left, right) => right.score - left.score)
}

const answerToday = (parts, entries, tasks, name) => {
  const day = dateForEatDay(parts)
  const events = entries
    .filter((entry) => Number(entry.weekday) === day.weekday)
    .filter((entry) => entry.end_time > `${parts.hour}:${parts.minute}`)
    .sort((left, right) => left.start_time.localeCompare(right.start_time))
  const todayTasks = tasks.filter((task) => !task.completed && task.due_date === day.dateKey)
  const pieces = []
  if (events.length) pieces.push(`For the rest of today, ${events.slice(0, 3).map((entry) => (
    `${entry.title} at ${formatTime(entry.start_time)}${entry.subject_name ? ` (${entry.subject_name})` : ''}`
  )).join('; ')}.`)
  else pieces.push('You have no more classes or rest periods on your saved timetable today.')
  if (todayTasks.length) pieces.push(`Your tasks due today: ${todayTasks.slice(0, 3).map((task) => task.title).join(', ')}.`)
  else pieces.push('You have no unfinished tasks due today.')
  return `Here is your day, ${name}: ${pieces.join(' ')}`
}

const answerPlan = (tasks, name) => {
  const openTasks = tasks
    .filter((task) => !task.completed)
    .sort((left, right) => (left.due_date || '9999-12-31').localeCompare(right.due_date || '9999-12-31'))
  if (!openTasks.length) return `Your study plan is clear, ${name}. You have no unfinished tasks saved right now.`
  const upcoming = openTasks.slice(0, 4).map((task) => (
    task.due_date ? `${task.title}, due ${task.due_date}` : `${task.title}, no due date set`
  ))
  return `Here are your next plan items, ${name}: ${upcoming.join('; ')}.`
}

const relevance = (question, text) => {
  const queryWords = [...new Set(normalize(question).split(' ').filter((word) => word.length > 1 && !ignoredQueryWords.has(word)))]
  const textWords = new Set(normalize(text).split(' '))
  return queryWords.filter((word) => textWords.has(word)).length
}

const answerNotes = (question, notes, subjects, name) => {
  const matches = notes
    .map((note) => ({ note, score: relevance(question, `${note.title} ${note.subject_name || ''} ${note.content || ''}`) }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
  if (!matches.length) return null
  const { note } = matches[0]
  const subject = note.subject_name || subjects.find((item) => item.id === note.subject_id)?.name
  const excerpt = (note.content || '').replace(/\s+/g, ' ').trim().slice(0, 800)
  return excerpt
    ? `I found your note “${note.title}”${subject ? ` under ${subject}` : ''}, ${name}: ${excerpt}`
    : `I found your note “${note.title}”${subject ? ` under ${subject}` : ''}, but it has no saved note text yet.`
}

const answerProgress = (dashboard, attempts, name) => {
  const metrics = dashboard?.metrics
  const recent = attempts.slice(0, 3).map((attempt) => (
    `${attempt.title}${attempt.subject_name ? ` in ${attempt.subject_name}` : ''}: ${attempt.score}/${attempt.total}`
  ))
  const summary = metrics
    ? `You have ${metrics.subjects} subjects, ${metrics.activeTasks} unfinished plan items, and an average assessment score of ${metrics.averageScore} percent`
    : 'I could not find your dashboard summary'
  return recent.length
    ? `${summary}, ${name}. Your recent results are ${recent.join('; ')}.`
    : `${summary}, ${name}. I could not find any submitted practice results yet.`
}

export function normalizeDashboardContext(payloads, histories = []) {
  const list = (resource, field) => Array.isArray(payloads[resource]?.[field]) ? payloads[resource][field] : []
  const conversations = list('conversations', 'conversations')
  const historyById = new Map(histories
    .filter(({ conversation }) => conversation?.id)
    .map(({ conversation, messages }) => [conversation.id, { conversation, messages }]))

  return {
    profile: payloads.profile?.user || null,
    dashboard: payloads.dashboard || null,
    subjects: list('subjects', 'subjects'),
    notes: list('notes', 'notes').slice(0, 40).map((note) => ({
      ...note,
      content: typeof note.content === 'string' ? note.content.slice(0, 3000) : '',
    })),
    tasks: list('tasks', 'tasks'),
    entries: list('timetable', 'entries'),
    assessments: list('assessments', 'assessments'),
    attempts: list('progress', 'attempts'),
    conversations: conversations.slice(0, 8).map((summary) => {
      const history = historyById.get(summary.id)
      const conversation = history?.conversation || summary
      const messages = history?.messages || summary.messages
      return {
        ...conversation,
        messages: Array.isArray(messages)
          ? messages.slice(-12).map((message) => ({
            ...message,
            content: typeof message.content === 'string' ? message.content.slice(0, 1000) : '',
          }))
          : [],
      }
    }),
  }
}

const answerFromConversation = (question, conversations) => {
  const matches = conversations
    .flatMap((conversation) => (conversation.messages || []).map((message) => ({
      conversation,
      message,
      score: relevance(question, message.content || ''),
    })))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score || Number(right.message.role === 'assistant') - Number(left.message.role === 'assistant'))
  if (!matches.length) return null
  const { conversation, message } = matches[0]
  const excerpt = (message.content || '').replace(/\s+/g, ' ').trim().slice(0, 800)
  return excerpt
    ? `From your saved tutor conversation “${conversation.title}”${conversation.subject_name ? ` about ${conversation.subject_name}` : ''}: ${excerpt}`
    : null
}

export function answerLocalQuestion(question, {
  entries = [],
  tasks = [],
  subjects = [],
  notes = [],
  assessments = [],
  attempts = [],
  conversations = [],
  dashboard = null,
  profile = null,
  name = 'there',
  tutorName = 'your tutor',
  battery = null,
  batteryError = '',
  online = true,
  dataErrors = [],
  now = new Date(),
} = {}) {
  const prompt = normalize(question)
  const parts = eatParts(now)
  const today = dateForEatDay(parts)
  const hasDataError = (...resources) => resources.some((resource) => dataErrors.includes(resource))
  const upcomingEvents = entries
    .map((entry) => eventOccurrence(entry, parts))
    .filter(Boolean)
    .sort((left, right) => left.offset - right.offset || left.entry.start_time.localeCompare(right.entry.start_time))
  const student = name.split(/\s+/)[0] || 'there'
  const tutor = tutorName.trim() || 'your tutor'

  if (!prompt) return `I'm listening, ${student}. Ask me about today's classes, your plan, or a subject in your timetable.`
  if (/\b(?:teacher|lecturer|admin(?:istrator)?|staff member|classmate|another student|other student)\b/i.test(question) &&
      /\b(?:details?|names?|identity|who|whose|which|about|information|info|profile|email|phone|contact|address|password|credentials|account|personal|private|records?|grades?|marks|attendance|timetable|schedule)\b/i.test(question)) {
    return 'I can’t provide private details about teachers, administrators, staff, or other students. I can help with your own learning or point you to an official directory.'
  }
  if (/\b(subjects|courses)\b/.test(prompt) && /\b(list|which|what|how many|my)\b/.test(prompt)) {
    if (hasDataError('subjects')) return 'I could not load your saved subjects just now. Please try again shortly.'
    return subjects.length
      ? `Your saved subjects are ${subjects.map((subject) => `${subject.name}${subject.code ? ` (${subject.code})` : ''}`).join(', ')}.`
      : 'You have not added any subjects to your dashboard yet.'
  }
  if (/\b(progress|average|grades|grade|score|scores|results)\b/.test(prompt)) {
    if (hasDataError('dashboard', 'progress')) return 'I could not load your saved results just now. Please try again shortly.'
    return answerProgress(dashboard, attempts, student)
  }
  if (/\b(how did i do|how am i doing|how have i done)\b/.test(prompt)) {
    const matches = attempts
      .map((attempt) => ({ attempt, score: relevance(question, `${attempt.title} ${attempt.topic || ''} ${attempt.subject_name || ''}`) }))
      .filter(({ score }) => score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, 3)
      .map(({ attempt }) => `${attempt.title}${attempt.subject_name ? ` in ${attempt.subject_name}` : ''}: ${attempt.score}/${attempt.total}`)
    if (matches.length) return `Your matching results are ${matches.join('; ')}.`
    return answerProgress(dashboard, attempts, student)
  }
  if (/\b(assessment|assessments|practice|practices|quiz|quizzes|exam|exams|cat)\b/.test(prompt)) {
    if (hasDataError('assessments')) return 'I could not load your saved practice assessments just now. Please try again shortly.'
    if (!assessments.length) return 'You do not have any saved practice assessments yet.'
    return `Your saved practice includes ${assessments.slice(0, 5).map((assessment) => (
      `${assessment.title}${assessment.subject_name ? ` (${assessment.subject_name})` : ''}${assessment.topic ? ` on ${assessment.topic}` : ''}`
    )).join('; ')}.`
  }
  if (/\b(battery|charge|charging)\b/.test(prompt)) {
    return battery
      ? `Your computer battery is at ${battery.percentage} percent and ${battery.charging ? 'charging' : 'not charging'}.`
      : batteryError
        ? `I could not read the computer battery status: ${batteryError}`
        : 'I cannot read a battery status right now. This computer may not have a battery.'
  }
  if (/\b(network|internet|wifi|wi fi|online|offline)\b/.test(prompt)) {
    return online
      ? 'Your computer reports an active network connection. This check cannot confirm that the internet is reachable.'
      : 'Your computer reports that it is offline.'
  }
  if (/\b(what|whats|what is|how is|how are)\b/.test(prompt) && /\b(today|day|schedule|plan)\b/.test(prompt)) {
    if (hasDataError('timetable', 'tasks')) return 'I could not load part of your saved day plan just now. Please try again shortly.'
    return answerToday(parts, entries, tasks, student)
  }
  if (/\b(tomorrow)\b/.test(prompt)) {
    if (hasDataError('timetable')) return 'I could not load your timetable just now. Please try again shortly.'
    const tomorrow = dateForEatDay(parts, 1)
    const events = entries
      .filter((entry) => Number(entry.weekday) === tomorrow.weekday)
      .sort((left, right) => left.start_time.localeCompare(right.start_time))
    return events.length
      ? `Tomorrow, ${student}, you have ${events.slice(0, 4).map((entry) => `${entry.title} at ${formatTime(entry.start_time)}${entry.subject_name ? ` (${entry.subject_name})` : ''}`).join('; ')}.`
      : `You have no classes or rest periods saved for tomorrow, ${student}.`
  }
  if (/\b(plan|tasks|assignment|assignments|deadline|deadlines)\b/.test(prompt)) {
    if (hasDataError('tasks')) return 'I could not load your saved study plan just now. Please try again shortly.'
    return answerPlan(tasks, student)
  }
  if (/\b(note|notes|remember|wrote|write|saved)\b/.test(prompt)) {
    if (hasDataError('notes')) return 'I could not load your saved notes just now. Please try again shortly.'
    const noteAnswer = answerNotes(question, notes, subjects, student)
    if (noteAnswer) return noteAnswer
    if (!notes.length) return 'There are no notes saved on your dashboard yet.'
  }
  if (/\b(conversation|conversations|chatted|chat|discussed|asked)\b/.test(prompt)) {
    if (hasDataError('conversations')) return 'I could not load your saved tutor conversations just now. Please try again shortly.'
    const match = conversations
      .map((conversation) => ({ conversation, score: relevance(question, `${conversation.title} ${conversation.subject_name || ''} ${(conversation.messages || []).map((message) => message.content).join(' ')}`) }))
      .filter(({ score }) => score > 0)
      .sort((left, right) => right.score - left.score)[0]
    const savedAnswer = answerFromConversation(question, conversations)
    if (savedAnswer) return savedAnswer
    return match
      ? `I found the conversation “${match.conversation.title}”${match.conversation.subject_name ? ` about ${match.conversation.subject_name}` : ''}.`
      : conversations.length
        ? `You have ${conversations.length} recent saved tutor conversations. Ask me about a subject or phrase from one and I’ll look for a match.`
        : 'You do not have any saved tutor conversations yet.'
  }
  if (/\b(lunch)\b/.test(prompt)) {
    if (hasDataError('timetable')) return 'I could not load your timetable to check lunch just now. Please try again shortly.'
    const lunch = entries.find((entry) => Number(entry.weekday) === today.weekday &&
      (/\blunch\b/i.test(entry.title) || (entry.entry_type === 'rest' && entry.start_time >= '11:00' && entry.start_time < '14:00')))
    return lunch
      ? `Your lunch or rest break is ${relativeDate({ offset: 0, date: today.date })} at ${formatTime(lunch.start_time)} EAT.`
      : 'I do not see a lunch break on today’s timetable. I can remind you at noon EAT.'
  }

  if (/\b(which subject|what subject|what should i study|what should i learn|study now|learn now)\b/.test(prompt)) {
    if (hasDataError('timetable', 'tasks')) return 'I could not load part of your timetable or study plan just now. Please try again shortly.'
    const currentClass = entries.find((entry) => entry.entry_type === 'class' &&
      Number(entry.weekday) === today.weekday &&
      entry.start_time <= `${parts.hour}:${parts.minute}` &&
      entry.end_time > `${parts.hour}:${parts.minute}`)
    if (currentClass) return `You have ${currentClass.title}${currentClass.subject_name ? `, ${currentClass.subject_name}` : ''} now.`
    const nextClass = upcomingEvents.find(({ entry }) => entry.entry_type === 'class')
    if (nextClass) return `Your next scheduled subject is ${nextClass.entry.subject_name || nextClass.entry.title}, ${relativeDate(nextClass)} at ${formatTime(nextClass.entry.start_time)} EAT.`
    const plannedTask = tasks.find((task) => !task.completed && task.subject_name)
    if (plannedTask) return `Your plan next includes ${plannedTask.title} for ${plannedTask.subject_name}.`
    return `I do not see a class or subject-specific task coming up, ${student}. Check your saved timetable or plan to choose what to study.`
  }

  const scheduleQuestion = /\b(when|time|next|upcoming|class|classes|lecture|lectures|timetable|schedule)\b/.test(prompt)
  if (scheduleQuestion && hasDataError('timetable')) return 'I could not load your timetable just now. Please try again shortly.'
  const matches = scheduleQuestion ? findSubjectEntries(question, entries) : []
  if (matches.length) {
    const bestScore = matches[0].score
    const bestMatches = matches.filter(({ score }) => score === bestScore)
    const occurrences = bestMatches
      .map(({ entry }) => eventOccurrence(entry, parts))
      .filter(Boolean)
      .sort((left, right) => left.offset - right.offset || left.entry.start_time.localeCompare(right.entry.start_time))
    if (occurrences.length) {
      const matchesList = occurrences.slice(0, 3).map(eventSummary)
      return `I found this on your timetable, ${student}: ${matchesList.join('; ')}.`
    }
    return `I found ${bestMatches[0].entry.title} in your timetable, but its next class time is not in the coming week.`
  }
  const subjectMatches = subjects
    .map((subject) => ({ subject, score: relevance(question, `${subject.name} ${subject.code || ''}`) }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
  if (subjectMatches.length) {
    const exactNotes = answerNotes(question, notes, subjects, student)
    if (exactNotes) return exactNotes
    const subject = subjectMatches[0].subject
    const subjectAssessments = assessments.filter((assessment) => assessment.subject_name === subject.name)
    return subjectAssessments.length
      ? `${subject.name} is one of your saved subjects. Your practice topics include ${subjectAssessments.slice(0, 4).map((assessment) => assessment.topic || assessment.title).join(', ')}.`
      : `${subject.name}${subject.code ? ` (${subject.code})` : ''} is in your subjects. I do not see a matching note or practice topic saved yet.`
  }
  if (/\b(profile|programme|program|university|year)\b/.test(prompt)) {
    return profile
      ? `Your dashboard profile lists ${profile.programme || 'no programme yet'} at ${profile.university || 'no university yet'}${profile.yearOfStudy ? `, year ${profile.yearOfStudy}` : ''}.`
      : 'I could not read your profile details right now.'
  }
  if (/\b(setting|settings|preference|preferences|account)\b/.test(prompt)) {
    return profile
      ? `Your tutor is ${profile.tutorName || tutor}, your teaching style is ${profile.personality || 'not set'}, and your preferred mode is ${profile.teachingMode || 'not set'}.`
      : `I can use your dashboard settings once you are signed in, ${student}.`
  }
  const savedNote = answerNotes(question, notes, subjects, student)
  if (savedNote) return savedNote
  const savedAnswer = answerFromConversation(question, conversations)
  if (savedAnswer) return savedAnswer
  if (scheduleQuestion) {
    return upcomingEvents.length
      ? `Your next timetable event is ${eventSummary(upcomingEvents[0])}.`
      : `I do not see any upcoming classes in your saved timetable, ${student}.`
  }
  if (/\b(whats up|what is up|how are you)\b/.test(prompt) ||
      /^(hi|hello|hey|good morning|good afternoon|good evening)$/.test(prompt)) {
    return `Hi ${student}! I'm ${tutor}. I'm here with your timetable and study plan. Ask me what you have today or when your next class is.`
  }
  if (/\b(who are you|what can you do|help)\b/.test(prompt)) {
    return `I'm ${tutor}, ${student}. I can answer from your saved timetable and study plan, tell you the next class, and share this computer's battery and network status. I answer these questions locally without OpenAI.`
  }
  if (/\b(computer|process|running|notification|notifications|screen|apps)\b/.test(prompt)) {
    return `I can see Tutor AI, your saved plan and timetable, and basic battery and network status. I do not monitor other apps, read their notifications, or inspect your screen.`
  }
  return null
}
