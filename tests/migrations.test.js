import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { applyMigrations } from '../server/migrations.js'
import { resolveEducationPathway, educationExperience } from '../server/vaea-experience.js'

test('resolves separate CBE, 8-4-4, TVET and higher-education experiences', () => {
  const cbe = resolveEducationPathway({ user: { education_sector: 'primary', institution_type: 'primary_school' }, institution: { education_sector: 'primary' } })
  const legacy = resolveEducationPathway({ user: { education_sector: 'secondary' }, institution: { education_sector: 'secondary' }, context: { curriculum_framework: 'LEGACY_8-4-4' } })
  const tvet = resolveEducationPathway({ user: { education_sector: 'technical_vocational' }, institution: { education_sector: 'technical_vocational' } })
  const university = resolveEducationPathway({ user: { education_sector: 'university', institution_type: 'university' }, institution: { education_sector: 'university' } })
  assert.equal(cbe, 'cbe')
  assert.equal(legacy, 'legacy_8_4_4')
  assert.equal(tvet, 'tvet')
  assert.equal(university, 'university')
  assert.equal(educationExperience('university').showStrands, false)
  assert.equal(educationExperience('university').showInstitutionalUnits, true)
  assert.equal(educationExperience('cbe').showStrands, true)
})

test('applies platform migrations once and preserves relational constraints', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-migrations-'))
  const database = new DatabaseSync(join(directory, 'test.sqlite'))
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      university TEXT NOT NULL DEFAULT '',
      programme TEXT NOT NULL DEFAULT '',
      year_of_study TEXT NOT NULL DEFAULT '',
      tutor_name TEXT NOT NULL DEFAULT 'Alex',
      personality TEXT NOT NULL DEFAULT 'Encouraging',
      teaching_mode TEXT NOT NULL DEFAULT 'University lecturer',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  try {
    await applyMigrations(database, join(process.cwd(), 'server', 'migrations'))
    await applyMigrations(database, join(process.cwd(), 'server', 'migrations'))
    const versions = database.prepare('SELECT version FROM schema_migrations').all().map(({ version }) => version)
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('institutions', 'academic_courses', 'grading_schemes', 'institution_classes', 'institution_class_students', 'guardian_link_invitations', 'student_guardians', 'institution_online_classes', 'institution_online_class_attendance', 'timed_class_assessments', 'timed_class_attempts', 'chat_rooms', 'chat_room_members', 'chat_messages', 'chat_message_receipts', 'chat_attachments', 'chat_active_calls', 'chat_call_participants', 'chat_call_signals', 'monthly_bills', 'monthly_bill_students', 'class_reward_programs', 'institution_reward_settings', 'reward_periods', 'reward_evidence', 'reward_student_scores', 'class_reward_accounts', 'reward_ledger_entries', 'reward_contributions', 'reward_allocations', 'reward_appeals', 'class_reward_deposits', 'reward_payout_requests', 'reward_payout_allocations', 'tutor_generated_images', 'tutor_message_images', 'learner_activity_events', 'activity_ai_overviews', 'learning_assets', 'assignment_assets', 'portfolio_assets', 'portfolio_collaborators', 'class_cat_assets', 'user_ai_access_grants', 'teacher_lesson_plans', 'assignment_rubrics', 'assignment_ai_mark_drafts', 'teacher_class_curricula', 'assignment_submission_ocr', 'teacher_parent_messages', 'classroom_pulses', 'classroom_pulse_responses', 'teacher_growth_entries', 'teacher_shared_resources', 'teacher_shared_resource_versions', 'teacher_lab_assignments') ORDER BY name").all()
    assert.deepEqual(versions, ['001', '002', '003', '004', '005', '006', '007', '008', '009', '010', '011', '012', '013', '014', '015', '016', '017', '018', '019', '020', '021', '022', '023', '024', '025', '026', '027', '028', '029', '030', '031', '032', '033', '034', '035', '036', '037', '038', '039', '040'])
    assert.deepEqual(tables.map(({ name }) => name), ['academic_courses', 'activity_ai_overviews', 'assignment_ai_mark_drafts', 'assignment_assets', 'assignment_rubrics', 'assignment_submission_ocr', 'chat_active_calls', 'chat_attachments', 'chat_call_participants', 'chat_call_signals', 'chat_message_receipts', 'chat_messages', 'chat_room_members', 'chat_rooms', 'class_cat_assets', 'class_reward_accounts', 'class_reward_deposits', 'class_reward_programs', 'classroom_pulse_responses', 'classroom_pulses', 'grading_schemes', 'guardian_link_invitations', 'institution_class_students', 'institution_classes', 'institution_online_class_attendance', 'institution_online_classes', 'institution_reward_settings', 'institutions', 'learner_activity_events', 'learning_assets', 'monthly_bill_students', 'monthly_bills', 'portfolio_assets', 'portfolio_collaborators', 'reward_allocations', 'reward_appeals', 'reward_contributions', 'reward_evidence', 'reward_ledger_entries', 'reward_payout_allocations', 'reward_payout_requests', 'reward_periods', 'reward_student_scores', 'student_guardians', 'teacher_class_curricula', 'teacher_growth_entries', 'teacher_lab_assignments', 'teacher_lesson_plans', 'teacher_parent_messages', 'teacher_shared_resource_versions', 'teacher_shared_resources', 'timed_class_assessments', 'timed_class_attempts', 'tutor_generated_images', 'tutor_message_images', 'user_ai_access_grants'])
    const notificationColumns = database.prepare('PRAGMA table_info(notifications)').all().map(({ name }) => name)
    assert.ok(notificationColumns.includes('resource_id'))
    const institutionColumns = database.prepare('PRAGMA table_info(institutions)').all().map(({ name }) => name)
    assert.ok(institutionColumns.includes('education_sector'))
    assert.ok(institutionColumns.includes('student_chat_enabled'))
    assert.ok(database.prepare('PRAGMA table_info(assignments)').all().some(({ name }) => name === 'time_limit_minutes'))
    assert.ok(database.prepare('PRAGMA table_info(assignment_submissions)').all().some(({ name }) => name === 'started_at'))
    const aiDraftColumns = database.prepare('PRAGMA table_info(assignment_ai_mark_drafts)').all().map(({ name }) => name)
    assert.ok(aiDraftColumns.includes('source_type'))
    assert.ok(aiDraftColumns.includes('source_id'))
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'index' AND name = 'idx_assignment_assets_teacher_unique'").get().count, 1)
    const invitationColumns = database.prepare('PRAGMA table_info(guardian_link_invitations)').all().map(({ name }) => name)
    assert.ok(invitationColumns.includes('guardian_user_id'))
    assert.ok(invitationColumns.includes('accepted_at'))
    const plans = database.prepare("SELECT name, amount_minor FROM subscription_plans WHERE id IN ('plan-free', 'plan-basic', 'plan-pro', 'plan-institutional') ORDER BY amount_minor").all().map(({ name, amount_minor }) => ({ name, amount_minor }))
    assert.deepEqual(plans, [
      { name: 'VESTER FREE', amount_minor: 0 },
      { name: 'VESTER BASIC', amount_minor: 10000 },
      { name: 'VESTER PREMIUM', amount_minor: 15000 },
      { name: 'VESTER ULTIMATE', amount_minor: 20000 },
    ])
    const lifecycleColumns = database.prepare('PRAGMA table_info(subscription_entitlements)').all().map(({ name }) => name)
    assert.ok(lifecycleColumns.includes('trial_ends_at'))
    assert.ok(lifecycleColumns.includes('grace_ends_at'))
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'curricula'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'learner_evidence'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'learner_digital_twin'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'autonomous_academic_tasks'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'platform_sync_outbox'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'attendance_sessions'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'attendance_records'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assignments'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assignment_submissions'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'learner_portfolios'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'learner_activity_events'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'activity_ai_overviews'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tutor_message_images'").get())
    assert.ok(database.prepare('PRAGMA table_info(users)').all().some(({ name }) => name === 'profile_image_data'))
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'virtual_classroom_sessions'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'whiteboard_pages'").get())
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'teacher_lab_assignment_id'))
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'institution_collaboration_requests'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cross_institution_projects'").get())
    assert.ok(database.prepare("SELECT name FROM curricula WHERE code = 'KENYA-CBE'").get())
    assert.ok(database.prepare("SELECT title FROM curriculum_learning_outcomes WHERE code LIKE 'MAT-%' LIMIT 1").get())
    assert.ok(database.prepare("SELECT name FROM curriculum_competencies WHERE code = 'CRITICAL_THINKING'").get())
    assert.deepEqual(database.prepare("SELECT code FROM laboratory_definitions WHERE institution_id IS NULL ORDER BY code").all().map(({ code }) => code), ['biology', 'chemistry', 'electronics', 'engineering', 'mathematics', 'physics', 'programming', 'statistics'])
    assert.equal(database.prepare("SELECT setting_value FROM platform_settings WHERE setting_key = 'ai_access_mode'").get().setting_value, 'testing')
  } finally {
    database.close()
    await rm(directory, { recursive: true, force: true })
  }
})
