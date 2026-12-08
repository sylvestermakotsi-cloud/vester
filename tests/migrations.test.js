import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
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
  const priorMigrations = join(directory, 'prior-migrations')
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
    CREATE TABLE tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id TEXT,
      title TEXT NOT NULL,
      task_type TEXT NOT NULL DEFAULT 'Study session',
      due_date TEXT,
      completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE subjects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL
    );
  `)
  database.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)')
    .run('existing-task-owner', 'existing-task-owner@example.test', 'salt:hash')
  database.prepare('INSERT INTO tasks (id, user_id, title) VALUES (?, ?, ?)')
    .run('existing-study-task', 'existing-task-owner', 'Existing task')

  try {
    const sourceMigrations = join(process.cwd(), 'server', 'migrations')
    await mkdir(priorMigrations)
    for (const file of (await readdir(sourceMigrations)).filter((name) => /^\d+_.+\.sql$/.test(name) && Number(name.slice(0, 3)) <= 51)) {
      await copyFile(join(sourceMigrations, file), join(priorMigrations, file))
    }
    await applyMigrations(database, priorMigrations)
    database.prepare(`INSERT INTO documents
      (id, user_id, title, original_name, media_type, storage_key, byte_size, sha256, status)
      VALUES ('legacy-document', 'existing-task-owner', 'Legacy Notes', 'legacy.txt', 'text/plain', 'legacy-document.txt', 12, 'legacy-hash', 'ready')`).run()
    await applyMigrations(database, sourceMigrations)
    await applyMigrations(database, sourceMigrations)
    const versions = database.prepare('SELECT version FROM schema_migrations').all().map(({ version }) => version)
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('institutions', 'academic_courses', 'grading_schemes', 'institution_classes', 'institution_class_students', 'guardian_link_invitations', 'student_guardians', 'institution_online_classes', 'institution_online_class_attendance', 'timed_class_assessments', 'timed_class_attempts', 'chat_rooms', 'chat_room_members', 'chat_messages', 'chat_message_receipts', 'chat_attachments', 'chat_active_calls', 'chat_call_participants', 'chat_call_signals', 'monthly_bills', 'monthly_bill_students', 'class_reward_programs', 'institution_reward_settings', 'reward_periods', 'reward_evidence', 'reward_student_scores', 'class_reward_accounts', 'reward_ledger_entries', 'reward_contributions', 'reward_allocations', 'reward_appeals', 'class_reward_deposits', 'reward_payout_requests', 'reward_payout_allocations', 'tutor_generated_images', 'tutor_message_images', 'learner_activity_events', 'activity_ai_overviews', 'learning_assets', 'assignment_assets', 'portfolio_assets', 'portfolio_collaborators', 'class_cat_assets', 'user_ai_access_grants', 'teacher_lesson_plans', 'assignment_rubrics', 'assignment_ai_mark_drafts', 'teacher_class_curricula', 'assignment_submission_ocr', 'teacher_parent_messages', 'classroom_pulses', 'classroom_pulse_responses', 'teacher_growth_entries', 'teacher_shared_resources', 'teacher_shared_resource_versions', 'teacher_lab_assignments', 'ai_classroom_sessions', 'institution_campuses', 'institution_faculties', 'institution_departments', 'learner_question_attempts', 'learner_mastery_evidence', 'course_offering_staff', 'document_series', 'document_versions', 'institution_class_subject_teachers', 'institution_teacher_subscription_seats') ORDER BY name").all()
    assert.deepEqual(versions, ['001', '002', '003', '004', '005', '006', '007', '008', '009', '010', '011', '012', '013', '014', '015', '016', '017', '018', '019', '020', '021', '022', '023', '024', '025', '026', '027', '028', '029', '030', '031', '032', '033', '034', '035', '036', '037', '038', '039', '040', '041', '042', '043', '044', '045', '046', '047', '048', '049', '050', '051', '052', '053', '054', '055', '056', '057', '058', '059', '060', '061', '062', '063', '064'])
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'task_sync_revisions'").get())
    assert.equal(database.prepare('SELECT COALESCE((SELECT revision FROM task_sync_revisions WHERE task_id = ?), 1) AS revision').get('existing-study-task').revision, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'index' AND name = 'idx_platform_sync_user_recent'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'ai_request_failures'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'teacher_work_tasks'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'teacher_behavior_records'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'teacher_academic_reports'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'teacher_question_banks'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'teacher_question_bank_items'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'timed_cat_ai_mark_drafts'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'institution_class_subject_teachers'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'institution_teacher_subscription_seats'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'curriculum_coverage_records'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'career_profiles'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'offline_content_bundles'").get().count, 1)
    const aiUsageColumns = database.prepare('PRAGMA table_info(ai_usage)').all().map(({ name }) => name)
    assert.ok(aiUsageColumns.includes('latency_ms'))
    assert.ok(aiUsageColumns.includes('estimated_cost_micros'))
    assert.deepEqual(tables.map(({ name }) => name), ['academic_courses', 'activity_ai_overviews', 'ai_classroom_sessions', 'assignment_ai_mark_drafts', 'assignment_assets', 'assignment_rubrics', 'assignment_submission_ocr', 'chat_active_calls', 'chat_attachments', 'chat_call_participants', 'chat_call_signals', 'chat_message_receipts', 'chat_messages', 'chat_room_members', 'chat_rooms', 'class_cat_assets', 'class_reward_accounts', 'class_reward_deposits', 'class_reward_programs', 'classroom_pulse_responses', 'classroom_pulses', 'course_offering_staff', 'document_series', 'document_versions', 'grading_schemes', 'guardian_link_invitations', 'institution_campuses', 'institution_class_students', 'institution_class_subject_teachers', 'institution_classes', 'institution_departments', 'institution_faculties', 'institution_online_class_attendance', 'institution_online_classes', 'institution_reward_settings', 'institution_teacher_subscription_seats', 'institutions', 'learner_activity_events', 'learner_mastery_evidence', 'learner_question_attempts', 'learning_assets', 'monthly_bill_students', 'monthly_bills', 'portfolio_assets', 'portfolio_collaborators', 'reward_allocations', 'reward_appeals', 'reward_contributions', 'reward_evidence', 'reward_ledger_entries', 'reward_payout_allocations', 'reward_payout_requests', 'reward_periods', 'reward_student_scores', 'student_guardians', 'teacher_class_curricula', 'teacher_growth_entries', 'teacher_lab_assignments', 'teacher_lesson_plans', 'teacher_parent_messages', 'teacher_shared_resource_versions', 'teacher_shared_resources', 'timed_class_assessments', 'timed_class_attempts', 'tutor_generated_images', 'tutor_message_images', 'user_ai_access_grants'])
    const documentVersion = database.prepare(`SELECT series.title, version.version_number, version.uploaded_by
      FROM document_versions version JOIN document_series series ON series.id = version.series_id
      WHERE version.document_id = ?`).get('legacy-document')
    assert.deepEqual({ ...documentVersion }, { title: 'Legacy Notes', version_number: 1, uploaded_by: 'existing-task-owner' })
    assert.ok(database.prepare('PRAGMA table_info(documents)').all().some(({ name }) => name === 'course_offering_id'))
    const notificationColumns = database.prepare('PRAGMA table_info(notifications)').all().map(({ name }) => name)
    assert.ok(notificationColumns.includes('resource_id'))
    const institutionColumns = database.prepare('PRAGMA table_info(institutions)').all().map(({ name }) => name)
    assert.ok(institutionColumns.includes('education_sector'))
    assert.ok(institutionColumns.includes('student_chat_enabled'))
    assert.ok(database.prepare('PRAGMA table_info(assignments)').all().some(({ name }) => name === 'time_limit_minutes'))
    assert.ok(database.prepare('PRAGMA table_info(assignments)').all().some(({ name }) => name === 'subject_name'))
    assert.ok(database.prepare('PRAGMA table_info(assignment_submissions)').all().some(({ name }) => name === 'started_at'))
    assert.ok(database.prepare('PRAGMA table_info(attempts)').all().some(({ name }) => name === 'submission_reason'))
    assert.ok(database.prepare('PRAGMA table_info(assignment_submissions)').all().some(({ name }) => name === 'submission_reason'))
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assessment_questions'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assessment_versions'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assessment_appeals'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assessment_appeal_decisions'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assessment_attempt_events'").get())
    const catAiMarkColumns = database.prepare('PRAGMA table_info(timed_cat_ai_mark_drafts)').all().map(({ name }) => name)
    assert.ok(catAiMarkColumns.includes('approved_question_indexes_json'))
    const catAttemptColumns = database.prepare('PRAGMA table_info(timed_class_attempts)').all().map(({ name }) => name)
    assert.ok(catAttemptColumns.includes('form_json'))
    assert.ok(catAttemptColumns.includes('original_score'))
    assert.ok(catAttemptColumns.includes('revised_score'))
    database.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)')
      .run('immutable-owner', 'immutable-owner@example.test', 'salt:hash')
    database.prepare(`
      INSERT INTO assessment_versions (id, assessment_type, assessment_id, owner_user_id, version, questions_json)
      VALUES ('immutable-version', 'personal', 'legacy-assessment', 'immutable-owner', 1, '[]')
    `).run()
    assert.throws(
      () => database.prepare('UPDATE assessment_versions SET questions_json = ? WHERE id = ?').run('[1]', 'immutable-version'),
      /immutable/,
    )
    const versionOwnerForeignKey = database.prepare('PRAGMA foreign_key_list(assessment_versions)').all()
      .find(({ from }) => from === 'owner_user_id')
    assert.equal(versionOwnerForeignKey.on_delete, 'CASCADE')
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
    const curriculumColumns = database.prepare('PRAGMA table_info(curricula)').all().map(({ name }) => name)
    assert.ok(curriculumColumns.includes('education_framework_id'))
    assert.equal(database.prepare("SELECT education_framework_id FROM curricula WHERE id = 'kenya-cbe-curriculum'").get().education_framework_id, 'framework-cbe')
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'learner_evidence'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'learner_digital_twin'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'autonomous_academic_tasks'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'platform_sync_outbox'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'attendance_sessions'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'attendance_records'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assignments'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'assignment_submissions'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'learner_portfolios'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'teacher_lab_evidence_reviews'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'teacher_portfolio_reviews'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'payment_callback_events'").get())
    assert.ok(database.prepare('PRAGMA table_info(agent_action_requests)').all().some(({ name }) => name === 'result_json'))
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'learner_activity_events'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'activity_ai_overviews'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'tutor_message_images'").get())
    assert.ok(database.prepare('PRAGMA table_info(users)').all().some(({ name }) => name === 'profile_image_data'))
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'virtual_classroom_sessions'").get())
    assert.ok(database.prepare('PRAGMA table_info(classroom_participants)').all().some(({ name }) => name === 'conversation_id'))
    const monthlyBillColumns = database.prepare('PRAGMA table_info(monthly_bills)').all().map(({ name }) => name)
    assert.ok(monthlyBillColumns.includes('audience_type'))
    assert.ok(monthlyBillColumns.includes('target_student_user_id'))
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'index' AND name = 'idx_monthly_bills_school_month'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'index' AND name = 'idx_chat_messages_sender_date'").get().count, 1)
    assert.equal(database.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'index' AND name IN ('idx_attempts_expiration', 'idx_assignment_submissions_expiration')").get().count, 2)
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'whiteboard_pages'").get())
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'teacher_lab_assignment_id'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'practical_revision_id'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'completion_mode'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'assistance_mode'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'exam_restricted'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'attempt_number'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'state_json'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'exam_started_at'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'exam_ends_at'))
    assert.ok(database.prepare('PRAGMA table_info(laboratory_sessions)').all().some(({ name }) => name === 'exam_locked_at'))
    assert.ok(database.prepare('PRAGMA table_info(teacher_lab_assignments)').all().some(({ name }) => name === 'practical_revision_id'))
    assert.ok(database.prepare('PRAGMA table_info(teacher_lab_assignments)').all().some(({ name }) => name === 'assistance_mode'))
    assert.ok(database.prepare('PRAGMA table_info(teacher_lab_assignments)').all().some(({ name }) => name === 'exam_restricted'))
    assert.ok(database.prepare('PRAGMA table_info(teacher_lab_assignments)').all().some(({ name }) => name === 'max_attempts'))
    assert.ok(database.prepare('PRAGMA table_info(teacher_lab_assignments)').all().some(({ name }) => name === 'exam_duration_minutes'))
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'institution_collaboration_requests'").get())
    assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cross_institution_projects'").get())
    assert.ok(database.prepare("SELECT name FROM curricula WHERE code = 'KENYA-CBE'").get())
    assert.ok(database.prepare("SELECT title FROM curriculum_learning_outcomes WHERE code LIKE 'MAT-%' LIMIT 1").get())
    assert.ok(database.prepare("SELECT name FROM curriculum_competencies WHERE code = 'CRITICAL_THINKING'").get())
    assert.deepEqual(database.prepare("SELECT code FROM laboratory_definitions WHERE institution_id IS NULL ORDER BY code").all().map(({ code }) => code), ['biology', 'chemistry', 'electronics', 'engineering', 'mathematics', 'physics', 'programming', 'statistics'])
    for (const table of [
      'practical_catalogues', 'practical_sources', 'practical_activities', 'practical_revisions',
      'practical_source_review_events', 'practical_revision_sources', 'practical_revision_curriculum_links', 'practical_review_events',
      'laboratory_evidence_measurements', 'laboratory_reports', 'laboratory_report_reviews',
      'laboratory_simulation_states', 'laboratory_ai_interactions', 'laboratory_attempt_events',
    ]) {
      assert.ok(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table), `${table} should be created`)
    }

    database.prepare(`INSERT INTO education_curriculum_versions
      (id, framework_id, version_code, name, status)
      VALUES ('cbe-framework-version-test', 'framework-cbe', 'TEST', 'CBE test version', 'active')`).run()
    database.prepare(`INSERT INTO education_curriculum_versions
      (id, framework_id, version_code, name, status)
      VALUES ('legacy-framework-version-test', 'framework-844', 'TEST', 'Legacy test version', 'active')`).run()
    database.prepare(`INSERT INTO practical_catalogues
      (id, country_code, education_pathway, curriculum_id, curriculum_version_id, catalogue_code, title)
      VALUES ('matching-framework-catalogue-test', 'KE', 'cbe', 'kenya-cbe-curriculum',
        'cbe-framework-version-test', 'KE-CBE-MATCH-TEST', 'Matching framework test')`).run()
    assert.throws(
      () => database.prepare(`INSERT INTO practical_catalogues
        (id, country_code, education_pathway, curriculum_id, curriculum_version_id, catalogue_code, title)
        VALUES ('mismatched-framework-catalogue-test', 'KE', 'cbe', 'kenya-cbe-curriculum',
          'legacy-framework-version-test', 'KE-CBE-MISMATCH-TEST', 'Mismatched framework test')`).run(),
      /framework version must match/i,
    )
    assert.throws(
      () => database.prepare("UPDATE curricula SET education_framework_id = 'framework-844' WHERE id = 'kenya-cbe-curriculum'").run(),
      /linked to a practical catalogue/i,
    )
    assert.throws(
      () => database.prepare("UPDATE education_curriculum_versions SET framework_id = 'framework-844' WHERE id = 'cbe-framework-version-test'").run(),
      /linked to a practical catalogue/i,
    )

    database.prepare(`INSERT INTO practical_catalogues
      (id, country_code, education_pathway, catalogue_code, title, created_by)
      VALUES ('catalogue-test', 'KE', 'cbe', 'KE-CBE-TEST', 'Kenya CBE test catalogue', 'existing-task-owner')`).run()
    database.prepare(`INSERT INTO practical_sources
      (id, catalogue_id, source_kind, authority_name, document_title, source_reference, permission_status)
      VALUES ('source-test', 'catalogue-test', 'platform_internal', 'Vester', 'Test simulator source',
        'test fixture', 'not_applicable')`).run()
    database.prepare(`INSERT INTO practical_source_review_events
      (id, source_id, verification_status, permission_status, review_note)
      VALUES ('source-review-test', 'source-test', 'verified', 'not_applicable', 'Internal test fixture')`).run()
    assert.throws(
      () => database.prepare("UPDATE practical_source_review_events SET review_note = 'Edited' WHERE id = 'source-review-test'").run(),
      /append-only/i,
    )
    assert.throws(
      () => database.prepare("DELETE FROM practical_source_review_events WHERE id = 'source-review-test'").run(),
      /append-only/i,
    )
    database.prepare(`INSERT INTO practical_activities
      (id, catalogue_id, activity_code, classification, created_by)
      VALUES ('activity-test', 'catalogue-test', 'TEST-001', 'supplementary', 'existing-task-owner')`).run()
    database.prepare(`INSERT INTO practical_revisions
      (id, activity_id, revision, title, subject_code, grade_or_programme, procedure_json, laboratory_definition_id, author_user_id)
      VALUES ('revision-test', 'activity-test', 1, 'Test practical', 'CHEM', 'Grade 10', '[]',
        'lab-chemistry-v1', 'existing-task-owner')`).run()
    database.prepare(`INSERT INTO practical_revision_sources
      (id, revision_id, source_id, page_reference, section_reference)
      VALUES ('revision-source-test', 'revision-test', 'source-test', '1', 'Test section')`).run()
    database.prepare("UPDATE practical_revisions SET status = 'published' WHERE id = 'revision-test'").run()
    assert.throws(
      () => database.prepare("UPDATE practical_revisions SET title = 'Changed after publication' WHERE id = 'revision-test'").run(),
      /new draft revision/i,
    )
    assert.throws(
      () => database.prepare("UPDATE practical_sources SET document_title = 'Changed source' WHERE id = 'source-test'").run(),
      /new source record/i,
    )
    assert.throws(
      () => database.prepare(`INSERT INTO practical_revision_sources
        (id, revision_id, source_id) VALUES ('late-source-test', 'revision-test', 'source-test')`).run(),
      /immutable/i,
    )
    database.prepare(`INSERT INTO practical_review_events
      (id, revision_id, to_status, decision) VALUES ('review-event-test', 'revision-test', 'published', 'published')`).run()
    assert.throws(
      () => database.prepare("UPDATE practical_review_events SET feedback = 'Edited' WHERE id = 'review-event-test'").run(),
      /append-only/i,
    )
    assert.throws(
      () => database.prepare("DELETE FROM practical_review_events WHERE id = 'review-event-test'").run(),
      /append-only/i,
    )

    database.prepare(`INSERT INTO practical_revisions
      (id, activity_id, revision, title, author_user_id)
      VALUES ('revision-test-2', 'activity-test', 2, 'Second draft', 'existing-task-owner')`).run()
    assert.throws(
      () => database.prepare("UPDATE practical_revisions SET status = 'published' WHERE id = 'revision-test-2'").run(),
      /UNIQUE constraint failed/i,
    )
    assert.throws(
      () => database.prepare(`INSERT INTO practical_revision_curriculum_links
        (id, revision_id) VALUES ('invalid-curriculum-link-test', 'revision-test-2')`).run(),
      /CHECK constraint failed/i,
    )

    database.prepare("UPDATE practical_catalogues SET status = 'published' WHERE id = 'catalogue-test'").run()
    database.prepare(`INSERT INTO laboratory_sessions (id, user_id, laboratory_definition_id)
      VALUES ('lab-session-test', 'existing-task-owner', 'lab-chemistry-v1')`).run()
    database.prepare(`INSERT INTO laboratory_sessions (id, user_id, laboratory_definition_id)
      VALUES ('lab-session-other-test', 'existing-task-owner', 'lab-chemistry-v1')`).run()
    assert.throws(
      () => database.prepare(`INSERT INTO laboratory_sessions
        (id, user_id, laboratory_definition_id, assistance_mode, exam_restricted)
        VALUES ('controlled-mismatch-test', 'existing-task-owner', 'lab-chemistry-v1', 'controlled_exam', 0)`).run(),
      /disable AI assistance/i,
    )
    database.prepare(`INSERT INTO laboratory_measurements
      (id, session_id, measurement_type, value_json) VALUES
      ('measurement-test', 'lab-session-test', 'volume', '{"value":12.5}')`).run()
    database.prepare(`INSERT INTO laboratory_measurements
      (id, session_id, measurement_type, value_json) VALUES
      ('measurement-other-test', 'lab-session-other-test', 'volume', '{"value":15}')`).run()
    database.prepare(`INSERT INTO laboratory_evidence
      (id, session_id, title) VALUES ('evidence-test', 'lab-session-test', 'Recorded observation')`).run()
    database.prepare(`INSERT INTO laboratory_evidence_measurements
      (evidence_id, measurement_id) VALUES ('evidence-test', 'measurement-test')`).run()
    assert.throws(
      () => database.prepare(`INSERT INTO laboratory_evidence_measurements
        (evidence_id, measurement_id) VALUES ('evidence-test', 'measurement-other-test')`).run(),
      /same laboratory session/i,
    )
    assert.throws(
      () => database.prepare(`UPDATE laboratory_evidence_measurements SET measurement_id = 'measurement-other-test'
        WHERE evidence_id = 'evidence-test' AND measurement_id = 'measurement-test'`).run(),
      /same laboratory session/i,
    )

    database.prepare(`INSERT INTO laboratory_simulation_states
      (session_id, state_json, revision) VALUES ('lab-session-test', '{"lab":"chemistry"}', 1)`).run()
    database.prepare(`INSERT INTO laboratory_attempt_events
      (id, session_id, user_id, event_type, attempt_number, event_json)
      VALUES ('attempt-event-test', 'lab-session-test', 'existing-task-owner', 'started', 1, '{}')`).run()
    assert.throws(
      () => database.prepare("UPDATE laboratory_attempt_events SET event_json = '{}' WHERE id = 'attempt-event-test'").run(),
      /append-only/i,
    )
    assert.throws(
      () => database.prepare("DELETE FROM laboratory_attempt_events WHERE id = 'attempt-event-test'").run(),
      /append-only/i,
    )
    database.prepare(`INSERT INTO laboratory_ai_interactions
      (id, session_id, user_id, assistance_mode, request_hash, response_json)
      VALUES ('lab-ai-interaction-test', 'lab-session-test', 'existing-task-owner', 'guided',
        'test-request-hash', '{"guidance":"Test guidance"}')`).run()
    assert.throws(
      () => database.prepare("UPDATE laboratory_ai_interactions SET response_json = '{}' WHERE id = 'lab-ai-interaction-test'").run(),
      /append-only/i,
    )

    database.prepare(`UPDATE laboratory_sessions SET practical_revision_id = 'revision-test' WHERE id = 'lab-session-test'`).run()
    database.prepare(`INSERT INTO laboratory_reports
      (id, session_id, user_id, practical_revision_id, version, report_json)
      VALUES ('report-test', 'lab-session-test', 'existing-task-owner', 'revision-test', 1, '{"conclusion":"Observed"}')`).run()
    database.prepare(`UPDATE laboratory_reports SET status = 'submitted' WHERE id = 'report-test'`).run()
    assert.throws(
      () => database.prepare(`UPDATE laboratory_reports SET report_json = '{"conclusion":"Changed"}' WHERE id = 'report-test'`).run(),
      /new draft report version/i,
    )
    database.prepare(`INSERT INTO laboratory_report_reviews
      (id, report_id, reviewer_user_id, decision, feedback)
      VALUES ('report-review-test', 'report-test', 'existing-task-owner', 'needs_revision', 'Add the measurement units.')`).run()
    assert.throws(
      () => database.prepare("UPDATE laboratory_report_reviews SET feedback = 'Edited' WHERE id = 'report-review-test'").run(),
      /append-only/i,
    )
    assert.equal(database.prepare("SELECT setting_value FROM platform_settings WHERE setting_key = 'ai_access_mode'").get().setting_value, 'testing')
    assert.equal(database.prepare("SELECT email FROM users WHERE id = 'vester-ai'").get().email, 'vester-ai@system.local')
  } finally {
    database.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('restores Vester AI when an existing database is missing its system user', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-ai-user-migration-'))
  const migrationDirectory = join(directory, 'migrations')
  const database = new DatabaseSync(join(directory, 'existing.sqlite'))
  const migrationFile = '058_restore_vester_ai_system_user.sql'
  await mkdir(migrationDirectory)
  await copyFile(join(process.cwd(), 'server', 'migrations', migrationFile), join(migrationDirectory, migrationFile))
  database.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      tutor_name TEXT NOT NULL DEFAULT 'Alex',
      personality TEXT NOT NULL DEFAULT 'Encouraging',
      teaching_mode TEXT NOT NULL DEFAULT 'University lecturer',
      account_status TEXT,
      education_sector TEXT,
      institution_type TEXT
    );
    CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO schema_migrations (version) VALUES ('057');
  `)

  try {
    await applyMigrations(database, migrationDirectory)
    assert.equal(database.prepare("SELECT email FROM users WHERE id = 'vester-ai'").get().email, 'vester-ai@system.local')
    assert.ok(database.prepare("SELECT version FROM schema_migrations WHERE version = '058'").get())
  } finally {
    database.close()
    await rm(directory, { recursive: true, force: true })
  }
})

test('preserves existing posted bills and assignments when bill audiences are added', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-bill-migration-'))
  const migrationDirectory = join(directory, 'prior-migrations')
  const database = new DatabaseSync(join(directory, 'test.sqlite'))
  const sourceMigrations = join(process.cwd(), 'server', 'migrations')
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
    CREATE TABLE subjects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT '#5b59d6',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, name)
    );
  `)

  try {
    database.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?), (?, ?, ?)')
      .run('bill-creator', 'bill-creator@example.test', 'salt:hash', 'bill-student', 'bill-student@example.test', 'salt:hash')
    await mkdir(migrationDirectory)
    const files = await readdir(sourceMigrations)
    for (const file of files.filter((name) => /^\d+_.+\.sql$/.test(name) && Number(name.slice(0, 3)) <= 41)) {
      await copyFile(join(sourceMigrations, file), join(migrationDirectory, file))
    }
    await applyMigrations(database, migrationDirectory)
    database.prepare(`INSERT INTO monthly_bills
      (id, institution_id, billing_month, title, amount_minor, currency, due_at, status, created_by)
      VALUES ('legacy-bill', 'default-tutor-community', '2026-10', 'Legacy tuition', 1000, 'KES', '2026-10-30', 'posted', 'bill-creator')`).run()
    database.prepare(`INSERT INTO fee_categories
      (id, institution_id, name, amount_minor, minimum_payment_minor, maximum_payment_minor)
      VALUES ('legacy-fee', 'default-tutor-community', 'Legacy migration fee', 1000, 1, 1000)`).run()
    database.prepare(`INSERT INTO student_fee_accounts
      (id, institution_id, student_id, fee_category_id, assessed_minor, currency)
      VALUES ('legacy-account', 'default-tutor-community', 'bill-student', 'legacy-fee', 1000, 'KES')`).run()
    database.prepare(`INSERT INTO monthly_bill_students (monthly_bill_id, student_user_id, fee_account_id)
      VALUES ('legacy-bill', 'bill-student', 'legacy-account')`).run()

    await applyMigrations(database, sourceMigrations)

    const bill = { ...database.prepare('SELECT audience_type, target_student_user_id, status FROM monthly_bills WHERE id = ?').get('legacy-bill') }
    assert.deepEqual(bill, { audience_type: 'school', target_student_user_id: null, status: 'posted' })
    assert.deepEqual(
      { ...database.prepare('SELECT monthly_bill_id, student_user_id, fee_account_id FROM monthly_bill_students WHERE monthly_bill_id = ?').get('legacy-bill') },
      { monthly_bill_id: 'legacy-bill', student_user_id: 'bill-student', fee_account_id: 'legacy-account' },
    )
    assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    database.close()
    await rm(directory, { recursive: true, force: true })
  }
})
