import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseDailyMotivation, hasUpcomingAssessment, shouldAutoPlayMotivation } from '../src/daily-motivation.js'

const now = new Date(2026, 11, 5, 9)

test('daily message is personalized, time-aware, and emphasizes discipline and consistency', () => {
  const message = chooseDailyMotivation({ displayName: 'Amina Noor', now })
  assert.equal(message.context, 'daily')
  assert.equal(message.period, 'morning')
  assert.match(message.text, /Good morning, Amina\./)
  assert.match(message.text, /discipline and consistency/i)
})

test('supports Kiswahili messages and a name-free learner greeting', () => {
  const message = chooseDailyMotivation({ language: 'sw', now: new Date(2026, 11, 5, 14) })
  assert.equal(message.period, 'afternoon')
  assert.match(message.text, /Habari za mchana, rafiki\./)
  assert.match(message.text, /nidhamu/)
})

test('prioritizes an upcoming assessment, then evidence-based achievement and recent activity', () => {
  const examTasks = [{ title: 'Biology CAT', task_type: 'Exam', due_date: '2026-12-10', completed: 0 }]
  assert.equal(hasUpcomingAssessment(examTasks, now), true)
  assert.equal(chooseDailyMotivation({ tasks: examTasks, now }).context, 'exam')
  assert.equal(hasUpcomingAssessment([{ ...examTasks[0], completed: 1 }], now), false)
  assert.equal(hasUpcomingAssessment([{ ...examTasks[0], due_date: '2026-12-25' }], now), false)

  const achievement = chooseDailyMotivation({
    now,
    attempts: [{ score: 8, total: 10, submitted_at: '2026-12-04 10:00:00' }],
  })
  assert.equal(achievement.context, 'achievement')

  const activity = chooseDailyMotivation({
    now,
    attempts: [{ score: 4, total: 10, submitted_at: '2026-12-04 10:00:00' }],
  })
  assert.equal(activity.context, 'activity')
})

test('uses returning-session encouragement only when no stronger recent evidence exists', () => {
  assert.equal(chooseDailyMotivation({ returning: true, now }).context, 'returning')
  assert.equal(chooseDailyMotivation({
    returning: true,
    now,
    attempts: [{ score: 6, total: 10, submitted_at: '2026-11-20 10:00:00' }],
  }).context, 'returning')
})

test('automatic playback requires an available, visible, ready, idle session and is one-shot', () => {
  const readyState = {
    enabled: true, ready: true, visible: true, canPlay: true,
    alreadyAttempted: false, otherAudioActive: false,
  }
  assert.equal(shouldAutoPlayMotivation(readyState), true)
  for (const disabled of [
    { enabled: false },
    { ready: false },
    { visible: false },
    { canPlay: false },
    { alreadyAttempted: true },
    { otherAudioActive: true },
  ]) {
    assert.equal(shouldAutoPlayMotivation({ ...readyState, ...disabled }), false)
  }
})
