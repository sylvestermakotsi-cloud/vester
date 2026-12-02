import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { applyMigrations } from '../server/migrations.js'
import { calculateRewardPeriod } from '../server/rewards-service.js'

test('reward metrics include scored CATs, teacher-marked assignments, and recorded attendance', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-reward-evidence-'))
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
    database.exec(`
      CREATE TABLE conversations (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), subject_id TEXT,
        title TEXT NOT NULL DEFAULT 'New conversation', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE messages (
        id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id),
        user_id TEXT NOT NULL REFERENCES users(id), role TEXT NOT NULL, content TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `)
    database.prepare('INSERT INTO users (id, email, password_hash, display_name) VALUES (?, ?, ?, ?)').run('teacher', 'teacher@example.test', 'salt:hash', 'Teacher')
    database.prepare('INSERT INTO users (id, email, password_hash, display_name) VALUES (?, ?, ?, ?)').run('learner', 'learner@example.test', 'salt:hash', 'Learner')
    database.prepare("INSERT INTO institutions (id, name) VALUES ('institution', 'Test Institution')").run()
    database.prepare("INSERT INTO institution_memberships (institution_id, user_id, role) VALUES ('institution', 'learner', 'student')").run()
    database.prepare(`
      INSERT INTO institution_classes (id, institution_id, name, teacher_user_id, created_by)
      VALUES ('class', 'institution', 'Test Class', 'teacher', 'teacher')
    `).run()
    database.prepare(`
      INSERT INTO institution_class_students (class_id, student_user_id, assigned_by)
      VALUES ('class', 'learner', 'teacher')
    `).run()
    const activityDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
    database.prepare("INSERT INTO chat_rooms (id, title, room_type, created_by) VALUES ('room', '', 'direct', 'learner')").run()
    database.prepare(`INSERT INTO chat_messages (id, room_id, sender_id, content, created_at)
      VALUES ('chat-message', 'room', 'learner', 'Message text is not part of reward evidence.', ?)`).run(activityDate)
    database.prepare("INSERT INTO conversations (id, user_id, title) VALUES ('conversation', 'learner', 'Study question')").run()
    database.prepare(`INSERT INTO messages (id, conversation_id, user_id, role, content, created_at) VALUES
      ('tutor-question', 'conversation', 'learner', 'user', 'How do I solve this?', ?),
      ('tutor-reply', 'conversation', 'learner', 'assistant', 'Start with the first step.', ?)`).run(activityDate, activityDate)
    database.prepare(`
      INSERT INTO class_reward_programs (id, class_id, institution_id, created_by)
      VALUES ('program', 'class', 'institution', 'teacher')
    `).run()
    const periodStart = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    const periodEnd = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    database.prepare(`
      INSERT INTO reward_periods (id, program_id, class_id, institution_id, period_start, period_end)
      VALUES ('period', 'program', 'class', 'institution', ?, ?)
    `).run(periodStart, periodEnd)
    database.prepare(`
      INSERT INTO class_reward_accounts (class_id, institution_id, available_coins, reserved_coins)
      VALUES ('class', 'institution', 0, 0)
    `).run()

    database.prepare(`
      INSERT INTO timed_class_assessments (id, class_id, teacher_user_id, title, topic, duration_minutes, opens_at, questions_json)
      VALUES ('cat', 'class', 'teacher', 'Unit CAT', 'Fractions', 30, ?, '[]')
    `).run(periodStart)
    database.prepare(`
      INSERT INTO timed_class_attempts (id, assessment_id, student_user_id, score, total, submitted_at)
      VALUES ('cat-attempt', 'cat', 'learner', 8, 10, ?)
    `).run(activityDate)
    database.prepare(`INSERT INTO learner_activity_events
      (id, user_id, institution_id, class_id, activity_type, source_type, source_id, title, score, max_score, verification_status, created_at)
      VALUES ('class-cat-event', 'learner', 'institution', 'class', 'class_cat', 'timed_class_attempt', 'cat-attempt', 'Unit CAT', 8, 10, 'verified', ?),
        ('ai-cat-event', 'learner', 'institution', 'class', 'practice_assessment', 'assessment_attempt', 'practice-attempt', 'AI-generated CAT', 4, 5, 'verified', ?),
        ('system-use-event', 'learner', 'institution', 'class', 'laboratory_session', 'laboratory_session', 'lab-1', 'Virtual Lab', NULL, NULL, 'recorded', ?)`)
      .run(activityDate, activityDate, activityDate)
    database.prepare(`INSERT INTO activity_ai_overviews
      (id, activity_event_id, status, overview_text) VALUES ('activity-note', 'ai-cat-event', 'ready', 'The learner answered four out of five questions correctly.')`).run()

    database.prepare(`
      INSERT INTO assignments (id, institution_id, class_id, title, max_score, created_by)
      VALUES ('assignment', 'institution', 'class', 'Marked assignment', 20, 'teacher')
    `).run()
    database.prepare(`
      INSERT INTO assignment_submissions
        (id, assignment_id, student_user_id, submitted_at, score, marked_at, status)
      VALUES ('submission', 'assignment', 'learner', ?, 10, ?, 'marked')
    `).run(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(), new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString())

    database.prepare(`
      INSERT INTO attendance_sessions (id, institution_id, class_id, session_date, opened_by)
      VALUES ('attendance-session', 'institution', 'class', ?, 'teacher')
    `).run(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))
    database.prepare(`
      INSERT INTO attendance_records (id, session_id, student_user_id, status, recorded_by)
      VALUES ('attendance-record', 'attendance-session', 'learner', 'present', 'teacher')
    `).run()
    database.prepare(`
      INSERT INTO learner_activity_events
        (id, user_id, institution_id, class_id, activity_type, source_type, source_id, title,
         score, max_score, verification_status, facts_json, created_at)
      VALUES ('online-event', 'learner', 'institution', 'class', 'online_class_attendance',
        'online_class', 'online-1', 'Online lesson', 0, 100, 'verified', '{}', ?)
    `).run(new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString())

    const result = calculateRewardPeriod(database, 'period')
    const indicators = result.indicators.find((item) => item.studentId === 'learner')
    assert.equal(indicators.excellenceScore, 65)
    assert.equal(indicators.indicators.assessmentPerformance, 65)
    assert.equal(indicators.indicators.attendance, 50)
    assert.equal(indicators.activityEvidence.classChatMessages, 1)
    assert.equal(indicators.activityEvidence.tutorQuestions, 1)
    assert.equal(indicators.activityEvidence.tutorReplies, 1)
    assert.equal(indicators.activityEvidence.activitiesByType.class_cat, 1)
    assert.equal(indicators.activityEvidence.activitiesByType.practice_assessment, 1)
    assert.equal(indicators.activityEvidence.activitiesByType.online_class_attendance, 1)
    assert.equal(indicators.activityEvidence.activitiesByType.laboratory_session, 1)
    assert.equal(indicators.activityEvidence.verifiedActivityCount, 3)
    assert.equal(indicators.activityEvidence.aiOverview, 'The learner answered four out of five questions correctly.')
    assert.equal(result.actuals.assessmentParticipationPct, 100)
    assert.equal(result.actuals.attendancePct, 50)
    assert.equal(result.status, 'awaiting_approval')
    assert.equal(database.prepare("SELECT status FROM reward_periods WHERE id = 'period'").get().status, 'awaiting_approval')
  } finally {
    database.close()
    await rm(directory, { recursive: true, force: true })
  }
})
