import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { applyMigrations } from '../server/migrations.js'
import { listLearnerActivities, recordLearnerActivity, startActivityAnalysisWorker } from '../server/activity-analysis.js'

test('records activity once, updates changed evidence, and generates an advisory overview', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-activity-'))
  const database = new DatabaseSync(join(directory, 'test.sqlite'))
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '', university TEXT NOT NULL DEFAULT '',
      programme TEXT NOT NULL DEFAULT '', year_of_study TEXT NOT NULL DEFAULT '',
      tutor_name TEXT NOT NULL DEFAULT 'Alex', personality TEXT NOT NULL DEFAULT 'Encouraging',
      teaching_mode TEXT NOT NULL DEFAULT 'University lecturer',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE subjects (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '#5b59d6',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, name)
    );
  `)

  try {
    await applyMigrations(database, join(process.cwd(), 'server', 'migrations'))
    database.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)').run('learner-1', 'learner@example.test', 'salt:hash')
    const activity = {
      userId: 'learner-1',
      activityType: 'practice_assessment',
      sourceType: 'assessment_attempt',
      sourceId: 'attempt-1',
      title: 'Fractions practice',
      score: 4,
      maxScore: 5,
      verificationStatus: 'verified',
      facts: { topic: 'Fractions', score: 4, maximumScore: 5 },
    }
    const eventId = recordLearnerActivity(database, activity)
    assert.equal(recordLearnerActivity(database, activity), eventId)
    assert.equal(listLearnerActivities(database, 'learner-1').length, 1)

    let receivedMessages
    const stopWorker = startActivityAnalysisWorker(database, async (messages) => {
      receivedMessages = messages
      return JSON.stringify({
        overview: 'The learner answered four of five questions correctly.',
        strengths: ['Four answers were correct.'],
        focusAreas: ['Review the missed item.'],
        nextSteps: ['Try another fractions exercise.'],
      })
    }, 1000)
    try {
      const deadline = Date.now() + 1500
      while (Date.now() < deadline && database.prepare("SELECT status FROM activity_ai_overviews WHERE activity_event_id = ?").get(eventId).status !== 'ready') {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
    } finally {
      stopWorker()
    }

    const [overview] = listLearnerActivities(database, 'learner-1')
    assert.equal(overview.overview_status, 'ready')
    assert.equal(overview.overview_text, 'The learner answered four of five questions correctly.')
    assert.deepEqual(overview.strengths, ['Four answers were correct.'])
    assert.match(receivedMessages[0].content, /do not infer mastery/i)
    assert.equal(database.prepare('SELECT score FROM learner_activity_events WHERE id = ?').get(eventId).score, 4)

    recordLearnerActivity(database, { ...activity, score: 3, facts: { topic: 'Fractions', score: 3, maximumScore: 5 } })
    assert.equal(listLearnerActivities(database, 'learner-1').length, 1)
    assert.equal(listLearnerActivities(database, 'learner-1')[0].overview_status, 'pending')
    assert.equal(database.prepare('SELECT score FROM learner_activity_events WHERE id = ?').get(eventId).score, 3)
  } finally {
    database.close()
    await rm(directory, { recursive: true, force: true })
  }
})
