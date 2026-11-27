import test from 'node:test'
import assert from 'node:assert/strict'
import {
  answerLocalQuestion,
  dueTimetableReminders,
  normalizeDashboardContext,
} from '../public/desktop-local-tutor.js'

const now = new Date('2026-11-08T04:30:00.000Z')

const payloads = {
  profile: { user: { programme: 'Electrical Engineering', university: 'Example University', yearOfStudy: 2 } },
  dashboard: { metrics: { subjects: 1, activeTasks: 1, averageScore: 80 } },
  subjects: { subjects: [{ id: 'subject-1', name: 'Calculus 1', code: 'MAT101' }] },
  notes: { notes: [{ id: 'note-1', title: 'Limits', content: 'A limit describes the value a function approaches.' }] },
  tasks: { tasks: [{ id: 'task-1', title: 'Review derivatives', due_date: '2026-11-08', completed: 0 }] },
  timetable: { entries: [{ id: 'class-1', title: 'Calculus I', subject_name: 'Calculus 1', entry_type: 'class', weekday: 1, start_time: '08:00', end_time: '09:00' }] },
  assessments: { assessments: [{ id: 'assessment-1', title: 'Limits practice', subject_name: 'Calculus 1', topic: 'Limits' }] },
  progress: { attempts: [{ id: 'attempt-1', title: 'Limits practice', subject_name: 'Calculus 1', score: 4, total: 5 }] },
  conversations: { conversations: [{ id: 'conversation-1', title: 'Limits discussion' }] },
}

test('normalizes API envelopes into the arrays and profile expected by the local tutor', () => {
  const context = normalizeDashboardContext(payloads, [{
    conversation: { id: 'conversation-1', title: 'Limits discussion' },
    messages: [{ role: 'assistant', content: 'A limit describes the value a function approaches.' }],
  }])

  assert.equal(context.profile.programme, 'Electrical Engineering')
  assert.equal(context.subjects[0].name, 'Calculus 1')
  assert.equal(context.entries[0].title, 'Calculus I')
  assert.equal(context.tasks[0].title, 'Review derivatives')
  assert.equal(context.notes[0].content, 'A limit describes the value a function approaches.')
  assert.equal(context.assessments[0].title, 'Limits practice')
  assert.equal(context.attempts[0].score, 4)
  assert.equal(context.conversations[0].messages[0].content, 'A limit describes the value a function approaches.')

  const bundledHistory = normalizeDashboardContext({
    ...payloads,
    conversations: {
      conversations: [{
        id: 'conversation-1',
        title: 'Limits discussion',
        messages: [{ role: 'assistant', content: 'Bundled conversation history.' }],
      }],
    },
  })
  assert.equal(bundledHistory.conversations[0].messages[0].content, 'Bundled conversation history.')
})

test('answers timetable, study-plan, and subject questions using normalized dashboard data', () => {
  const context = normalizeDashboardContext(payloads)

  assert.match(answerLocalQuestion('When is Calculus 1?', { ...context, name: 'Sylvester', now }), /Calculus I is tomorrow at 8:00 AM EAT/)
  assert.match(answerLocalQuestion('What subjects do I have?', { ...context, now }), /Calculus 1 \(MAT101\)/)
  assert.match(answerLocalQuestion('What is my plan?', { ...context, now }), /Review derivatives/)
})

test('isolates unavailable battery status and reports unavailable dashboard resources accurately', () => {
  assert.match(answerLocalQuestion('What is my battery status?', {
    batteryError: 'Timed out while reading the Windows battery status.',
    now,
  }), /could not read the computer battery status: Timed out/)

  assert.match(answerLocalQuestion('What subjects do I have?', {
    dataErrors: ['subjects'],
    now,
  }), /could not load your saved subjects/)
})

test('answers battery and connection questions without claiming internet reachability', () => {
  assert.match(answerLocalQuestion('What is my battery status?', {
    battery: { percentage: 72, charging: true },
    now,
  }), /72 percent and charging/)
  assert.match(answerLocalQuestion('Do I have internet?', { online: true, now }), /cannot confirm that the internet is reachable/)
})

test('returns no local answer for questions that need general AI knowledge', () => {
  const context = normalizeDashboardContext(payloads)

  assert.equal(answerLocalQuestion('Explain photosynthesis', { ...context, now }), null)
  assert.match(answerLocalQuestion('What subjects do I have?', { ...context, now }), /Calculus 1/)
})

test('refuses private details about teachers and other students before searching saved notes', () => {
  const context = normalizeDashboardContext({
    ...payloads,
    notes: { notes: [{ title: 'Teacher details', content: 'Private phone number: 555-0100' }] },
  })

  assert.match(answerLocalQuestion('What are my teacher details and email?', { ...context, now }), /can’t provide private details/i)
})

test('schedules timetable advance, class-start, and class-end reminders in East Africa Time', () => {
  const entry = {
    id: 'class-1',
    title: 'Calculus I',
    entry_type: 'class',
    weekday: 0,
    start_time: '08:00',
    end_time: '09:00',
    reminder_minutes: 10,
  }

  assert.deepEqual(
    dueTimetableReminders([entry], new Date('2026-11-08T04:50:00.000Z')).map(({ phase, minutes, dateKey }) => ({
      phase,
      minutes,
      dateKey,
    })),
    [{ phase: 'advance', minutes: 10, dateKey: '2026-11-08' }],
  )
  assert.deepEqual(
    dueTimetableReminders([entry], new Date('2026-11-08T05:00:00.000Z')).map(({ phase }) => phase),
    ['start'],
  )
  assert.deepEqual(
    dueTimetableReminders([entry], new Date('2026-11-08T06:00:00.000Z')).map(({ phase }) => phase),
    ['end'],
  )
})

test('does not repeat expired classes or schedule malformed timetable entries', () => {
  const entry = {
    id: 'class-1',
    title: 'Calculus I',
    entry_type: 'class',
    weekday: 0,
    start_time: '08:00',
    end_time: '09:00',
    reminder_minutes: 10,
  }

  assert.deepEqual(dueTimetableReminders([entry], new Date('2026-11-08T06:10:00.000Z')), [])
  assert.deepEqual(dueTimetableReminders([{ ...entry, start_time: 'invalid' }], now), [])
})

test('keeps reminder dates aligned with EAT for late-night classes', () => {
  const lateClass = {
    id: 'late-class',
    title: 'Evening class',
    entry_type: 'class',
    weekday: 0,
    start_time: '23:40',
    end_time: '23:55',
    reminder_minutes: 0,
  }

  assert.deepEqual(
    dueTimetableReminders([lateClass], new Date('2026-11-08T20:40:00.000Z'))
      .map(({ phase, dateKey }) => ({ phase, dateKey })),
    [{ phase: 'start', dateKey: '2026-11-08' }],
  )
  assert.deepEqual(
    dueTimetableReminders([lateClass], new Date('2026-11-08T20:55:00.000Z'))
      .map(({ phase, dateKey }) => ({ phase, dateKey })),
    [{ phase: 'end', dateKey: '2026-11-08' }],
  )
})
