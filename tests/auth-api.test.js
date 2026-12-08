import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createHash, createHmac } from 'node:crypto'

async function availablePort() {
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolve)
  })
  const { port } = probe.address()
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()))
  return port
}

test('auth routes, video search, and SPA links work without optional providers', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-auth-api-'))
  const port = await availablePort()
  const ocrPort = await availablePort()
  const baseUrl = `http://127.0.0.1:${port}`
  let ocrRequestPayload = null
  const ocrProvider = createHttpServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    ocrRequestPayload = JSON.parse(body)
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ pages: [{ pageNumber: 1, text: 'Recognized handwritten response.' }] }))
  })
  await new Promise((resolve) => ocrProvider.listen(ocrPort, '127.0.0.1', resolve))
  const insecureProductionServer = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      JWT_SECRET: 'isolated-auth-api-test-secret',
      APP_URL: 'http://example.test',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'production-check.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'production-check-documents'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let productionCheckOutput = ''
  insecureProductionServer.stdout.on('data', (chunk) => { productionCheckOutput += chunk })
  insecureProductionServer.stderr.on('data', (chunk) => { productionCheckOutput += chunk })
  const productionExitCode = await new Promise((resolve) => insecureProductionServer.once('close', resolve))
  assert.notEqual(productionExitCode, 0)
  assert.match(productionCheckOutput, /APP_URL must be an HTTPS URL in production/)
  const server = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(port),
      JWT_SECRET: 'isolated-auth-api-test-secret',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'data', 'test.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      OPENAI_API_KEY: '',
      RESEND_API_KEY: '',
      CHAT_ICE_TURN_URLS: 'turns:turn.example.test:5349',
      CHAT_ICE_TURN_SHARED_SECRET: 'test-turn-shared-secret',
      OCR_API_URL: `http://127.0.0.1:${ocrPort}/extract`,
      TIMED_CAT_MAINTENANCE_INTERVAL_MS: '50',
      PERSONAL_ASSESSMENT_MAINTENANCE_INTERVAL_MS: '50',
      ACTIVITY_ANALYSIS_WORKER_INTERVAL_MS: '300000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverOutput = ''
  server.stdout.on('data', (chunk) => { serverOutput += chunk })
  server.stderr.on('data', (chunk) => { serverOutput += chunk })

  try {
    let ready = false
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`API exited before becoming ready: ${serverOutput}`)
      try {
        const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) {
          ready = true
          const health = await response.json()
          assert.equal(health.features.communityChat, true)
          assert.equal(health.features.superAdminSchoolProvisioning, true)
          break
        }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)
    const appResponse = await fetch(baseUrl)
    assert.equal(appResponse.status, 200)
    const csp = Object.fromEntries((appResponse.headers.get('content-security-policy') || '')
      .split(';')
      .map((directive) => {
        const [name, ...sources] = directive.trim().split(/\s+/)
        return [name, sources]
      }))
    assert.ok(csp['frame-src'].includes('https://phet.colorado.edu'))
    assert.ok(csp['connect-src'].includes('https://wandbox.org'))
    assert.ok(csp['img-src'].includes('https://upload.wikimedia.org'))

    const unauthenticatedVideoSearch = await fetch(`${baseUrl}/api/videos/search?q=biology`)
    assert.equal(unauthenticatedVideoSearch.status, 401)
    assert.equal((await fetch(`${baseUrl}/api/visual-resources/search?q=circuits`)).status, 401)
    assert.equal((await fetch(`${baseUrl}/api/companion/context`)).status, 401)
    assert.equal((await fetch(`${baseUrl}/api/companion/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'What is my study plan?' }),
    })).status, 401)

    const registration = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'learner@example.test', password: 'secure-test-password', displayName: 'Test Learner' }),
    })
    assert.equal(registration.status, 201)
    const account = await registration.json()
    assert.equal(account.user.emailVerified, false)
    assert.equal(account.emailVerificationSent, false)
    assert.match(account.emailVerificationMessage, /not configured/i)

    const sessionCookie = registration.headers.get('set-cookie').split(';', 1)[0]
    const careerUpdate = await fetch(`${baseUrl}/api/careers/profile`, {
      method: 'PUT',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ interests: ['science'], skills: ['communication'], goals: ['research'], preferredRegion: 'Nairobi', availability: 'Weekends' }),
    })
    assert.equal(careerUpdate.status, 200)
    const accessibilityUpdate = await fetch(`${baseUrl}/api/accessibility/preferences`, {
      method: 'PUT',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ high_contrast: true, large_text: true, reduced_motion: true, screen_reader_mode: false, captions_required: true }),
    })
    assert.equal(accessibilityUpdate.status, 200)
    const accessibilityResult = await fetch(`${baseUrl}/api/accessibility/preferences`, { headers: { Cookie: sessionCookie } })
    assert.equal((await accessibilityResult.json()).preferences.high_contrast, 1)
    const offlineBundle = await fetch(`${baseUrl}/api/offline/bundles`, {
      method: 'POST',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Test offline revision', items: [{ entityType: 'note', entityId: 'note-1', revision: '1', contentHash: 'testhash' }] }),
    })
    assert.equal(offlineBundle.status, 201)
    assert.equal((await (await fetch(`${baseUrl}/api/offline/bundles`, { headers: { Cookie: sessionCookie } })).json()).bundles.length, 1)
    const apiRequest = async (path, cookie, method = 'GET', body) => {
      try {
        return await fetch(`${baseUrl}/api${path}`, {
          method,
          headers: {
            Cookie: cookie,
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        })
      } catch (error) {
        throw new Error(`${method} ${path} failed: ${error instanceof Error ? error.message : String(error)}\n${serverOutput}`)
      }
    }
    const uploadAsset = (cookie, name, contentType, content) => fetch(`${baseUrl}/api/learning-assets`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': contentType, 'X-File-Name': name },
      body: content,
    })
    const savedMemoryResponse = await apiRequest('/intelligence/memory', sessionCookie, 'POST', {
      memoryType: 'goal',
      content: 'Review algebra with worked examples.',
      sourceType: 'learner_saved',
    })
    assert.equal(savedMemoryResponse.status, 201)
    const savedMemory = (await savedMemoryResponse.json()).memory
    const learnerProfile = await apiRequest('/intelligence/profile', sessionCookie)
    assert.equal(learnerProfile.status, 200)
    assert.ok((await learnerProfile.json()).memory.some((item) => item.id === savedMemory.id))

    const chemistrySessions = await apiRequest('/laboratories/sessions?code=chemistry', sessionCookie)
    assert.equal(chemistrySessions.status, 200)
    assert.deepEqual((await chemistrySessions.json()).sessions, [])
    const startedLab = await apiRequest('/laboratories/sessions', sessionCookie, 'POST', { laboratoryDefinitionId: 'chemistry' })
    const startedLabPayload = await startedLab.json()
    assert.equal(startedLab.status, 201, JSON.stringify(startedLabPayload))
    const labSessionId = startedLabPayload.session.id
    const labEntryId = 'c5a5a9a4-60cb-4ea6-8a48-3899ef8ab654'
    const measurementPayload = {
      clientEntryId: labEntryId,
      measurementType: 'Volume of titrant at the colour change',
      value: { measurement: '12.5 mL' },
      source: 'simulation',
    }
    const firstMeasurement = await apiRequest(`/laboratories/sessions/${labSessionId}/measurements`, sessionCookie, 'POST', measurementPayload)
    assert.equal(firstMeasurement.status, 201)
    const duplicateMeasurement = await apiRequest(`/laboratories/sessions/${labSessionId}/measurements`, sessionCookie, 'POST', measurementPayload)
    assert.equal(duplicateMeasurement.status, 200)
    const evidencePayload = { clientEntryId: labEntryId, title: 'Find an acid concentration', observation: 'Endpoint at 12.5 mL.', conclusion: 'The titrant volume determines the concentration.' }
    const firstEvidence = await apiRequest(`/laboratories/sessions/${labSessionId}/evidence`, sessionCookie, 'POST', evidencePayload)
    assert.equal(firstEvidence.status, 201)
    const linkedLabEvidenceDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    assert.equal(linkedLabEvidenceDatabase.prepare(`SELECT COUNT(*) AS count
      FROM laboratory_evidence_measurements WHERE evidence_id = ? AND measurement_id = ?`)
      .get(labEntryId, labEntryId).count, 1)
    linkedLabEvidenceDatabase.close()
    const duplicateEvidence = await apiRequest(`/laboratories/sessions/${labSessionId}/evidence`, sessionCookie, 'POST', evidencePayload)
    assert.equal(duplicateEvidence.status, 200)
    const submittedLab = await apiRequest(`/laboratories/sessions/${labSessionId}`, sessionCookie, 'PATCH', { status: 'submitted' })
    assert.equal(submittedLab.status, 200)
    const persistedLab = await apiRequest('/laboratories/sessions?code=chemistry', sessionCookie)
    const persistedLabSession = (await persistedLab.json()).sessions[0]
    assert.equal(persistedLabSession.notebookEntries.length, 1)
    assert.equal(persistedLabSession.notebookEntries[0].measurement, '12.5 mL')

    const profileImageData = 'data:image/jpeg;base64,/9j/2Q=='
    const profileUpdate = await apiRequest('/profile', sessionCookie, 'PATCH', { profileImageData })
    const profileUpdatePayload = await profileUpdate.text()
    assert.equal(profileUpdate.status, 200, profileUpdatePayload)
    assert.equal((await apiRequest('/me', sessionCookie)).status, 200)
    assert.equal((await (await apiRequest('/me', sessionCookie)).json()).user.profileImageData, profileImageData)
    assert.equal((await apiRequest('/profile', sessionCookie, 'PATCH', { profileImageData: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400)
    const secondSession = await apiRequest('/auth/login', '', 'POST', { email: 'learner@example.test', password: 'secure-test-password' })
    assert.equal(secondSession.status, 200)
    const secondSessionCookie = secondSession.headers.get('set-cookie').split(';', 1)[0]
    const passwordBeforeChangeDb = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    const passwordBeforeChange = passwordBeforeChangeDb.prepare('SELECT password_hash FROM users WHERE email = ?').get('learner@example.test').password_hash
    passwordBeforeChangeDb.close()
    const passwordUpdate = await apiRequest('/auth/password/change', sessionCookie, 'POST', { currentPassword: 'secure-test-password', newPassword: 'new-secure-password' })
    const passwordUpdatePayload = await passwordUpdate.text()
    assert.equal(passwordUpdate.status, 200, passwordUpdatePayload)
    assert.equal((await apiRequest('/access', sessionCookie)).status, 200)
    assert.equal((await apiRequest('/access', secondSessionCookie)).status, 401)
    const updatedPassword = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    assert.notEqual(updatedPassword.prepare('SELECT password_hash FROM users WHERE email = ?').get('learner@example.test').password_hash, passwordBeforeChange)
    updatedPassword.close()
    const librarySearch = await apiRequest('/library/search?q=biology', sessionCookie)
    assert.equal(librarySearch.status, 200)
    assert.equal((await librarySearch.json()).query, 'biology')
    const selfReportedActivity = await apiRequest('/progress/activities', sessionCookie, 'POST', {
      activityType: 'study_practice',
      title: 'Cell biology practice',
      score: 3,
      maxScore: 4,
      itemCount: 4,
      sourceId: 'practice-session-1',
      completed: true,
    })
    assert.equal(selfReportedActivity.status, 201)
    assert.equal((await selfReportedActivity.json()).activities[0].verification_status, 'recorded')
    const invalidActivity = await apiRequest('/progress/activities', sessionCookie, 'POST', {
      activityType: 'study_practice',
      score: 5,
      maxScore: 4,
    })
    assert.equal(invalidActivity.status, 400)
    const registerUser = async (email, role) => {
      const rateLimitDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
      rateLimitDatabase.prepare("DELETE FROM rate_limits WHERE bucket = 'auth'").run()
      rateLimitDatabase.close()
      const response = await apiRequest('/auth/register', '', 'POST', { email, password: 'secure-test-password', displayName: role, role })
      assert.equal(response.status, 201)
      const payload = await response.json()
      return {
        user: payload.user,
        role: payload.role,
        cookie: response.headers.get('set-cookie').split(';', 1)[0],
      }
    }

    const teacher = await registerUser('teacher@example.test', 'teacher')
    const otherTeacher = await registerUser('other-teacher@example.test', 'teacher')
    const parent = await registerUser('parent@example.test', 'parent')
    const administrator = await registerUser('school-admin@example.test', 'student')
    const unlinkedStudent = await registerUser('unlinked-student@example.test', 'student')
    const classmate = await registerUser('classmate@example.test', 'student')
    const practiceDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    practiceDatabase.prepare('INSERT INTO subjects (id, user_id, name) VALUES (?, ?, ?)')
      .run('phase-2-practice-subject', account.user.id, 'Phase Two Practice')
    practiceDatabase.prepare(`
      INSERT INTO assessments (id, user_id, subject_id, title, topic, difficulty, duration_minutes, questions_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'phase-2-practice-assessment',
      account.user.id,
      'phase-2-practice-subject',
      'Reliability practice',
      'Expiry and recovery',
      'Intermediate',
      1,
      JSON.stringify([
        { prompt: 'Which saved answer is correct?', options: ['Wrong', 'Right'], answer: 1, explanation: 'The second answer is correct.' },
        { prompt: 'Which fallback answer is correct?', options: ['Right', 'Wrong'], answer: 0, explanation: 'The first answer is correct.' },
      ]),
    )
    practiceDatabase.prepare(`
      INSERT INTO attempts (id, assessment_id, user_id, answers_json, total, started_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', '-30 seconds'))
    `).run('phase-2-practice-attempt', 'phase-2-practice-assessment', account.user.id, '{"0":1}', 2)
    practiceDatabase.close()

    const practiceList = await apiRequest('/assessments', sessionCookie)
    assert.equal(practiceList.status, 200)
    assert.equal((await practiceList.json()).assessments.find((item) => item.id === 'phase-2-practice-assessment').has_active_attempt, 1)
    const privateAssessment = await apiRequest('/assessments/phase-2-practice-assessment', sessionCookie)
    const privateAssessmentPayload = await privateAssessment.json()
    assert.equal(privateAssessment.status, 200)
    assert.equal('questions_json' in privateAssessmentPayload.assessment, false)
    assert.equal(privateAssessmentPayload.assessment.questions.some((question) => 'answer' in question), false)
    const resumedPractice = await apiRequest('/assessments/phase-2-practice-assessment/attempts', sessionCookie, 'POST')
    assert.equal(resumedPractice.status, 200)
    const resumedPayload = await resumedPractice.json()
    assert.equal(resumedPayload.attempt.id, 'phase-2-practice-attempt')
    assert.deepEqual(resumedPayload.attempt.answers, { 0: 1 })
    assert.deepEqual(resumedPayload.attempt.questions.map((question) => question.prompt), ['Which saved answer is correct?', 'Which fallback answer is correct?'])
    assert.equal(resumedPayload.attempt.questions.some((question) => 'answer' in question), false)
    assert.equal((await apiRequest('/attempts/phase-2-practice-attempt', unlinkedStudent.cookie, 'PATCH', { answers: { 0: 1, 1: 0 } })).status, 404)
    assert.equal((await apiRequest('/attempts/phase-2-practice-attempt', sessionCookie, 'PATCH', { answers: { 0: 1, 1: 0 } })).status, 200)

    const expirePracticeDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    expirePracticeDatabase.prepare("UPDATE attempts SET started_at = datetime('now', '-2 minutes') WHERE id = ?")
      .run('phase-2-practice-attempt')
    expirePracticeDatabase.close()
    const expiredSubmission = await apiRequest('/attempts/phase-2-practice-attempt/submit', sessionCookie, 'POST')
    assert.equal(expiredSubmission.status, 200)
    const expiredPayload = await expiredSubmission.json()
    assert.equal(expiredPayload.submissionReason, 'time_expired')
    assert.equal(expiredPayload.score, 2)
    assert.deepEqual(expiredPayload.review.map((item) => item.selected), [1, 0])
    const duplicateSubmission = await apiRequest('/attempts/phase-2-practice-attempt/submit', sessionCookie, 'POST')
    assert.equal(duplicateSubmission.status, 200)
    assert.equal((await duplicateSubmission.json()).submissionReason, 'time_expired')
    const persistedPracticeDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'), { readOnly: true })
    const persistedPractice = persistedPracticeDatabase.prepare(`
      SELECT submitted_at, submission_reason, answers_json, score
      FROM attempts WHERE id = ?
    `).get('phase-2-practice-attempt')
    persistedPracticeDatabase.close()
    assert.ok(persistedPractice.submitted_at)
    assert.equal(persistedPractice.submission_reason, 'time_expired')
    assert.equal(persistedPractice.score, 2)
    assert.deepEqual(JSON.parse(persistedPractice.answers_json), { 0: 1, 1: 0 })

    const randomizedPracticeDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    randomizedPracticeDatabase.prepare(`
      INSERT INTO assessments (id, user_id, subject_id, title, topic, difficulty, duration_minutes, questions_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run('phase-3-random-practice', account.user.id, 'phase-2-practice-subject', 'Randomized practice', 'Stable form', 'Intermediate', 20, JSON.stringify([
      { prompt: 'Choose a blue item.', options: ['Red', 'Green', 'Blue', 'Yellow'], answer: 2, explanation: 'Blue is correct.' },
      { prompt: 'Choose a warm item.', options: ['Warm', 'Cold', 'Wet', 'Dry'], answer: 0, explanation: 'Warm is correct.' },
    ]))
    randomizedPracticeDatabase.close()
    const randomPracticeStart = await apiRequest('/assessments/phase-3-random-practice/attempts', sessionCookie, 'POST')
    assert.equal(randomPracticeStart.status, 201)
    const randomPracticeAttempt = (await randomPracticeStart.json()).attempt
    assert.equal(randomPracticeAttempt.questions.length, 2)
    assert.equal(randomPracticeAttempt.questions.some((question) => 'answer' in question), false)
    const repeatedRandomPracticeStart = await apiRequest('/assessments/phase-3-random-practice/attempts', sessionCookie, 'POST')
    const repeatedRandomPractice = (await repeatedRandomPracticeStart.json()).attempt
    assert.equal(repeatedRandomPractice.id, randomPracticeAttempt.id)
    assert.deepEqual(repeatedRandomPractice.questions, randomPracticeAttempt.questions)
    const rightAnswers = Object.fromEntries(randomPracticeAttempt.questions.map((question, index) => [
      String(index),
      question.options.indexOf(question.prompt.includes('blue') ? 'Blue' : 'Warm'),
    ]))
    assert.equal((await apiRequest(`/attempts/${randomPracticeAttempt.id}`, sessionCookie, 'PATCH', { answers: rightAnswers })).status, 200)
    const randomPracticeResult = await apiRequest(`/attempts/${randomPracticeAttempt.id}/submit`, sessionCookie, 'POST')
    assert.equal((await randomPracticeResult.json()).score, 2)
    const randomizedPracticePersisted = new DatabaseSync(join(directory, 'data', 'test.sqlite'), { readOnly: true })
    const randomForm = randomizedPracticePersisted.prepare('SELECT form_json FROM attempts WHERE id = ?').get(randomPracticeAttempt.id)
    assert.ok(randomForm.form_json)
    assert.equal(randomizedPracticePersisted.prepare("SELECT COUNT(*) AS count FROM assessment_versions WHERE assessment_type = 'personal' AND assessment_id = ?").get('phase-3-random-practice').count, 1)
    randomizedPracticePersisted.close()
    const cleanupPracticeDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    cleanupPracticeDatabase.prepare('DELETE FROM assessments WHERE id IN (?, ?)').run('phase-2-practice-assessment', 'phase-3-random-practice')
    cleanupPracticeDatabase.close()
    assert.equal(teacher.role, 'teacher')
    assert.equal(parent.role, 'parent')
    assert.equal((await apiRequest(`/laboratories/sessions/${labSessionId}`, classmate.cookie)).status, 404)
    assert.equal((await apiRequest(`/laboratories/sessions/${labSessionId}/evidence/${labEntryId}`, classmate.cookie, 'DELETE')).status, 404)
    assert.equal((await apiRequest(`/intelligence/memory/${savedMemory.id}`, classmate.cookie, 'DELETE')).status, 404)
    assert.equal((await apiRequest(`/intelligence/memory/${savedMemory.id}`, sessionCookie, 'DELETE')).status, 200)
    const profileAfterDeactivation = await apiRequest('/intelligence/profile', sessionCookie)
    assert.equal((await profileAfterDeactivation.json()).memory.some((item) => item.id === savedMemory.id), false)
    assert.equal((await apiRequest(`/laboratories/sessions/${labSessionId}/evidence/${labEntryId}`, sessionCookie, 'DELETE')).status, 200)
    const labAfterRemoval = await apiRequest('/laboratories/sessions?code=chemistry', sessionCookie)
    assert.deepEqual((await labAfterRemoval.json()).sessions[0].notebookEntries, [])
    const privateNote = await apiRequest('/notes', classmate.cookie, 'POST', {
      title: 'Private classmate note',
      content: 'This note belongs only to the classmate.',
    })
    assert.equal(privateNote.status, 201)
    const learnerContext = await apiRequest('/companion/context', sessionCookie)
    assert.equal(learnerContext.status, 200)
    assert.equal(JSON.stringify(await learnerContext.json()).includes('Private classmate note'), false)

    assert.equal((await apiRequest('/intelligence/profile', sessionCookie)).status, 200)
    const evidenceResponse = await apiRequest('/intelligence/evidence', sessionCookie, 'POST', {
      evidenceType: 'assessment', title: 'Fractions assessment', summary: 'Demonstrated fraction comparison.', score: 8, maxScore: 10, confidence: 0.8,
    })
    assert.equal(evidenceResponse.status, 201)
    const memoryResponse = await apiRequest('/intelligence/memory', sessionCookie, 'POST', {
      memoryType: 'goal', content: 'Improve fractions accuracy.', confidence: 0.9,
    })
    assert.equal(memoryResponse.status, 201)
    const taskResponse = await apiRequest('/intelligence/tasks', sessionCookie, 'POST', {
      taskType: 'revision', title: 'Review fractions', details: { durationMinutes: 15 },
    })
    assert.equal(taskResponse.status, 201)
    const studyTaskResponse = await apiRequest('/tasks', sessionCookie, 'POST', { title: 'Offline completion test' })
    assert.equal(studyTaskResponse.status, 201)
    const { task: studyTask } = await studyTaskResponse.json()
    assert.equal(studyTask.revision, 1)
    const syncRequest = {
      syncId: 'offline-task-sync-001',
      deviceId: 'test-device',
      operation: 'set_completed',
      entityType: 'task',
      entityId: studyTask.id,
      baseRevision: 1,
      payload: { completed: true },
    }
    const syncResponse = await apiRequest('/intelligence/sync', sessionCookie, 'POST', syncRequest)
    assert.equal(syncResponse.status, 202)
    assert.deepEqual((await syncResponse.json()).operation, {
      syncId: syncRequest.syncId, status: 'applied', serverRevision: 2, conflict: null,
    })
    const syncRetry = await apiRequest('/intelligence/sync', sessionCookie, 'POST', syncRequest)
    assert.equal((await syncRetry.json()).operation.serverRevision, 2)
    const syncedTaskResponse = await apiRequest('/tasks', sessionCookie)
    const syncedTask = (await syncedTaskResponse.json()).tasks.find(({ id }) => id === studyTask.id)
    assert.equal(syncedTask.completed, 1)
    assert.equal(syncedTask.revision, 2)

    const staleSyncRequest = {
      ...syncRequest,
      syncId: 'offline-task-sync-002',
      baseRevision: 1,
      payload: { completed: false },
    }
    const conflictResponse = await apiRequest('/intelligence/sync', sessionCookie, 'POST', staleSyncRequest)
    const conflictOperation = (await conflictResponse.json()).operation
    assert.equal(conflictResponse.status, 202)
    assert.equal(conflictOperation.status, 'conflict')
    assert.equal(conflictOperation.conflict.current.revision, 2)
    assert.equal((await apiRequest('/intelligence/sync', classmate.cookie)).status, 200)
    assert.deepEqual((await (await apiRequest('/intelligence/sync', classmate.cookie)).json()).operations, [])
    assert.equal((await apiRequest('/intelligence/sync', classmate.cookie, 'POST', syncRequest)).status, 409)

    const differentPayloadRetry = await apiRequest('/intelligence/sync', sessionCookie, 'POST', {
      ...syncRequest, payload: { completed: false },
    })
    assert.equal(differentPayloadRetry.status, 409)
    const resolvedSync = await apiRequest('/intelligence/sync', sessionCookie, 'POST', {
      ...staleSyncRequest,
      syncId: 'offline-task-sync-003',
      baseRevision: 2,
    })
    assert.equal((await resolvedSync.json()).operation.status, 'applied')
    assert.equal((await (await apiRequest('/tasks', sessionCookie)).json()).tasks.find(({ id }) => id === studyTask.id).revision, 3)
    const onlineTaskUpdate = await apiRequest(`/tasks/${studyTask.id}`, sessionCookie, 'PATCH', { completed: true })
    assert.equal((await onlineTaskUpdate.json()).task.revision, 4)
    const staleAfterOnlineEdit = await apiRequest('/intelligence/sync', sessionCookie, 'POST', {
      ...syncRequest,
      syncId: 'offline-task-sync-004',
      baseRevision: 3,
      payload: { completed: false },
    })
    const staleAfterOnlineEditOperation = (await staleAfterOnlineEdit.json()).operation
    assert.equal(staleAfterOnlineEditOperation.status, 'conflict')
    assert.equal(staleAfterOnlineEditOperation.conflict.current.revision, 4)
    const unsupportedSync = await apiRequest('/intelligence/sync', sessionCookie, 'POST', {
      ...syncRequest,
      syncId: 'offline-payment-sync',
      entityType: 'payment',
      entityId: 'payment-record',
    })
    assert.equal(unsupportedSync.status, 400)
    assert.match((await unsupportedSync.json()).error, /online-only/i)
    assert.equal((await apiRequest(`/tasks/${studyTask.id}`, classmate.cookie, 'DELETE')).status, 404)
    assert.equal((await apiRequest(`/tasks/${studyTask.id}`, sessionCookie, 'DELETE')).status, 200)
    assert.equal((await (await apiRequest('/tasks', sessionCookie)).json()).tasks.some(({ id }) => id === studyTask.id), false)
    assert.equal((await apiRequest('/intelligence/profile', sessionCookie)).status, 200)
    assert.equal((await apiRequest('/privacy/export', sessionCookie)).status, 200)
    const classmateContext = await apiRequest('/companion/context', classmate.cookie)
    assert.equal(JSON.stringify(await classmateContext.json()).includes('Private classmate note'), true)
    const ownStudyQuestion = await apiRequest('/companion/answer', sessionCookie, 'POST', {
      question: 'What is my study plan?',
    })
    assert.equal(ownStudyQuestion.status, 503)
    const privateDetailsRequest = await apiRequest('/companion/answer', sessionCookie, 'POST', {
      question: 'What are my teacher details and email?',
    })
    assert.equal(privateDetailsRequest.status, 200)
    assert.match((await privateDetailsRequest.json()).answer, /can’t provide private details/i)
    for (const accountWithRole of [teacher, parent, administrator, unlinkedStudent]) {
      const accessResponse = await apiRequest('/access', accountWithRole.cookie)
      assert.equal(accessResponse.status, 200)
      const access = await accessResponse.json()
      assert.ok(access.memberships.some((membership) => membership.institution_id === 'default-tutor-community' && membership.role === accountWithRole.role))
    }
    const invalidRoleRegistration = await apiRequest('/auth/register', '', 'POST', {
      email: 'invalid-role@example.test',
      password: 'secure-test-password',
      role: 'administrator',
    })
    assert.equal(invalidRoleRegistration.status, 400)
    const platformAdmin = await registerUser('platform-admin@example.test', 'student')
    const accessDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    accessDatabase.prepare("UPDATE institution_memberships SET role = 'super_admin' WHERE institution_id = 'default-tutor-community' AND user_id = ?").run(platformAdmin.user.id)
    accessDatabase.close()
    const testingAccess = await apiRequest('/access', sessionCookie)
    const testingAccessData = await testingAccess.json()
    assert.equal(testingAccessData.aiAccess.unrestricted, true)
    assert.equal(testingAccessData.aiAccess.trialDays, 30)
    assert.equal((await apiRequest('/assessments', sessionCookie)).status, 200)
    const hostedMode = await apiRequest('/super-admin/config', platformAdmin.cookie, 'PATCH', { ai_access_mode: 'hosted' })
    assert.equal(hostedMode.status, 200)
    assert.equal((await hostedMode.json()).aiAccess.mode, 'hosted')
    assert.equal((await apiRequest('/assessments', sessionCookie)).status, 402)
    assert.equal((await apiRequest('/chat/rooms', sessionCookie)).status, 402)
    assert.equal((await apiRequest('/student/class-cats', sessionCookie)).status, 402)
    assert.equal((await apiRequest('/chat/rooms', teacher.cookie)).status, 402)
    assert.equal((await apiRequest('/teacher/class-cats', teacher.cookie)).status, 402)
    const expiredTrialDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    expiredTrialDatabase.prepare("UPDATE subscription_entitlements SET state = 'TRIAL_ACTIVE', trial_started_at = ?, trial_ends_at = ? WHERE user_id = ?")
      .run(new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(), new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(), account.user.id)
    expiredTrialDatabase.close()
    assert.equal((await apiRequest('/assessments', sessionCookie)).status, 402)
    assert.equal((await apiRequest('/notes', sessionCookie)).status, 200)
    const testingMode = await apiRequest('/super-admin/config', platformAdmin.cookie, 'PATCH', { ai_access_mode: 'testing' })
    assert.equal(testingMode.status, 200)
    assert.equal((await apiRequest('/assessments', sessionCookie)).status, 200)
    assert.equal((await apiRequest('/chat/rooms', teacher.cookie)).status, 200)
    const managedTeacher = await apiRequest('/super-admin/users', platformAdmin.cookie, 'POST', {
      email: 'managed-teacher@example.test',
      password: 'secure-test-password',
      displayName: 'Managed Teacher',
      role: 'teacher',
    })
    assert.equal(managedTeacher.status, 201)
    const managedTeacherLogin = await apiRequest('/auth/login', '', 'POST', {
      email: 'managed-teacher@example.test',
      password: 'secure-test-password',
    })
    assert.equal(managedTeacherLogin.status, 200)
    const managedTeacherCookie = managedTeacherLogin.headers.get('set-cookie').split(';', 1)[0]
    const managedTeacherAccess = await apiRequest('/access', managedTeacherCookie)
    assert.ok((await managedTeacherAccess.json()).memberships.some((membership) => membership.institution_id === 'default-tutor-community' && membership.role === 'teacher'))
    const invalidManagedRole = await apiRequest('/super-admin/users', platformAdmin.cookie, 'POST', {
      email: 'invalid-managed-role@example.test',
      password: 'secure-test-password',
      role: 'not-a-role',
    })
    assert.equal(invalidManagedRole.status, 400)
    const createdSchoolResponse = await apiRequest('/super-admin/institutions', platformAdmin.cookie, 'POST', {
      name: 'Super Admin Primary',
      educationSector: 'primary',
      countryCode: 'KE',
      timezone: 'Africa/Nairobi',
      adminName: 'Primary School Admin',
      adminEmail: 'primary-admin@example.test',
      adminPassword: 'secure-school-password',
    })
    assert.equal(createdSchoolResponse.status, 201)
    const createdSchool = await createdSchoolResponse.json()
    assert.equal(createdSchool.institution.education_sector, 'primary')
    assert.equal(createdSchool.administrator.email, 'primary-admin@example.test')
    const updatedSchoolResponse = await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}`, platformAdmin.cookie, 'PATCH', {
      name: 'Super Admin Primary Updated',
      educationSector: 'primary',
      countryCode: 'KE',
      timezone: 'Africa/Nairobi',
    })
    assert.equal(updatedSchoolResponse.status, 200)
    assert.equal((await updatedSchoolResponse.json()).institution.name, 'Super Admin Primary Updated')
    const addedSchoolMember = await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}/members`, platformAdmin.cookie, 'POST', {
      email: account.user.email,
      role: 'student',
    })
    assert.equal(addedSchoolMember.status, 201)
    const duplicateSchoolMember = await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}/members`, platformAdmin.cookie, 'POST', {
      email: account.user.email,
      role: 'student',
    })
    assert.equal(duplicateSchoolMember.status, 409)
    const updatedSchoolMember = await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}/members/${account.user.id}`, platformAdmin.cookie, 'PATCH', { role: 'parent' })
    assert.equal(updatedSchoolMember.status, 200)
    assert.equal((await updatedSchoolMember.json()).member.role, 'parent')
    await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}/members/${account.user.id}`, platformAdmin.cookie, 'PATCH', { role: 'student' })
    const schoolAdminLogin = await apiRequest('/auth/login', '', 'POST', {
      email: 'primary-admin@example.test',
      password: 'secure-school-password',
    })
    assert.equal(schoolAdminLogin.status, 200)
    const schoolAdminCookie = schoolAdminLogin.headers.get('set-cookie').split(';', 1)[0]
    const schoolAdminAccess = await apiRequest('/access', schoolAdminCookie)
    assert.equal(schoolAdminAccess.status, 200)
    assert.ok((await schoolAdminAccess.json()).memberships.some((membership) =>
      membership.institution_id === createdSchool.institution.id && membership.role === 'administrator'))
    const addedSchoolTeacher = await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}/members`, platformAdmin.cookie, 'POST', {
      email: teacher.user.email,
      role: 'teacher',
    })
    assert.equal(addedSchoolTeacher.status, 201)
    const grantClassResponse = await apiRequest(`/institutions/${createdSchool.institution.id}/classes`, schoolAdminCookie, 'POST', {
      name: 'AI Grant Access Class',
      teacherUserId: teacher.user.id,
    })
    assert.equal(grantClassResponse.status, 201)
    const grantClassId = (await grantClassResponse.json()).class.id
    const grantClassRoster = await apiRequest(`/institutions/${createdSchool.institution.id}/classes/${grantClassId}/students`, schoolAdminCookie, 'POST', {
      studentUserId: account.user.id,
    })
    assert.equal(grantClassRoster.status, 201)
    assert.equal((await apiRequest('/admin/ai-access', schoolAdminCookie)).status, 403)
    assert.equal((await apiRequest(`/super-admin/ai-access?institutionId=${createdSchool.institution.id}`, schoolAdminCookie)).status, 403)
    const hostedForGrant = await apiRequest('/super-admin/config', platformAdmin.cookie, 'PATCH', { ai_access_mode: 'hosted' })
    assert.equal(hostedForGrant.status, 200)
    const grantSubjectDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    grantSubjectDatabase.prepare('INSERT INTO subjects (id, user_id, name) VALUES (?, ?, ?)').run('ai-grant-subject', account.user.id, 'Grant test')
    grantSubjectDatabase.close()
    const aiGenerationRequest = () => apiRequest('/assessments/generate', sessionCookie, 'POST', {
      subjectId: 'ai-grant-subject',
      topic: 'Unit testing',
    })
    assert.equal((await aiGenerationRequest()).status, 402)
    const institutionAdminGrant = await apiRequest('/super-admin/ai-access', schoolAdminCookie, 'POST', {
      institutionId: createdSchool.institution.id,
      userId: account.user.id,
      days: 14,
      reason: 'Approved learning support',
    })
    assert.equal(institutionAdminGrant.status, 403)
    const aiGrant = await apiRequest('/super-admin/ai-access', platformAdmin.cookie, 'POST', {
      institutionId: createdSchool.institution.id,
      userId: account.user.id,
      days: 14,
      reason: 'Approved learning support',
    })
    assert.equal(aiGrant.status, 200)
    const grantedAccess = await apiRequest(`/super-admin/ai-access?institutionId=${createdSchool.institution.id}`, platformAdmin.cookie)
    assert.equal(grantedAccess.status, 200)
    assert.equal((await grantedAccess.json()).students.find((student) => student.user_id === account.user.id).grant_active, 1)
    assert.equal((await aiGenerationRequest()).status, 503)
    assert.equal((await apiRequest(`/super-admin/ai-access/${account.user.id}?institutionId=${createdSchool.institution.id}`, schoolAdminCookie, 'DELETE')).status, 403)
    const revokedGrant = await apiRequest(`/super-admin/ai-access/${account.user.id}?institutionId=${createdSchool.institution.id}`, platformAdmin.cookie, 'DELETE')
    assert.equal(revokedGrant.status, 200)
    assert.equal((await aiGenerationRequest()).status, 402)
    const restoreTestingMode = await apiRequest('/super-admin/config', platformAdmin.cookie, 'PATCH', { ai_access_mode: 'testing' })
    assert.equal(restoreTestingMode.status, 200)
    assert.equal((await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}/members/${account.user.id}`, platformAdmin.cookie, 'DELETE')).status, 200)
    assert.equal((await apiRequest('/super-admin/institutions/default-tutor-community', platformAdmin.cookie, 'DELETE')).status, 409)
    const deletedSchool = await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}`, platformAdmin.cookie, 'DELETE')
    assert.equal(deletedSchool.status, 200, await deletedSchool.text())
    assert.equal((await apiRequest(`/super-admin/institutions/${createdSchool.institution.id}`, platformAdmin.cookie)).status, 404)
    const superAdminOverviewResponse = await apiRequest('/super-admin/overview', platformAdmin.cookie)
    assert.equal(superAdminOverviewResponse.status, 200)
    const superAdminOverview = await superAdminOverviewResponse.json()
    assert.ok(superAdminOverview.metrics.users >= 5)
    assert.equal(superAdminOverview.operations.schemaVersion, '064')
    assert.ok(superAdminOverview.operations.databaseSizeBytes > 0)
    assert.equal(typeof superAdminOverview.operations.databaseWalSizeBytes, 'number')
    assert.ok(Array.isArray(superAdminOverview.activity))
    const searchedAccountsResponse = await apiRequest('/super-admin/users?q=managed-teacher%40example.test', platformAdmin.cookie)
    assert.equal(searchedAccountsResponse.status, 200)
    assert.equal((await searchedAccountsResponse.json()).users[0].email, 'managed-teacher@example.test')
    assert.equal((await apiRequest('/super-admin/users?q=managed-teacher%40example.test', managedTeacherCookie)).status, 403)
    const deletableAccount = await registerUser('permanent-delete@example.test', 'student')
    assert.equal((await apiRequest(`/super-admin/users/${deletableAccount.user.id}`, schoolAdminCookie, 'DELETE')).status, 403)
    assert.equal((await apiRequest(`/super-admin/users/${platformAdmin.user.id}`, platformAdmin.cookie, 'DELETE')).status, 400)
    assert.equal((await apiRequest('/super-admin/users/vester-ai', platformAdmin.cookie, 'DELETE')).status, 400)
    const deletedAccount = await apiRequest(`/super-admin/users/${deletableAccount.user.id}`, platformAdmin.cookie, 'DELETE')
    assert.equal(deletedAccount.status, 200)
    assert.deepEqual(await deletedAccount.json(), { ok: true, storageCleanupIncomplete: false })
    assert.equal((await apiRequest('/me', deletableAccount.cookie)).status, 401)

    const institutionResponse = await apiRequest('/institutions', administrator.cookie, 'POST', {
      name: 'Test Primary School',
      educationSector: 'primary',
    })
    assert.equal(institutionResponse.status, 201)
    const institutionId = (await institutionResponse.json()).institution.id
    const institutionSettings = await apiRequest(`/institutions/${institutionId}`, administrator.cookie, 'PATCH', { educationSector: 'primary' })
    assert.equal(institutionSettings.status, 200)
    assert.equal((await institutionSettings.json()).institution.education_sector, 'primary')
    assert.equal((await apiRequest(`/institutions/${institutionId}`, parent.cookie, 'PATCH', { studentChatEnabled: false })).status, 403)
    assert.equal((await apiRequest(`/institutions/${institutionId}`, parent.cookie, 'PATCH', { educationSector: 'university' })).status, 403)
    for (const [member, role] of [[teacher, 'teacher'], [parent, 'parent'], [{ user: account.user }, 'student'], [unlinkedStudent, 'student'], [classmate, 'student']]) {
      const memberResponse = await apiRequest(`/institutions/${institutionId}/members`, administrator.cookie, 'POST', { email: member.user.email, role })
      assert.equal(memberResponse.status, 201)
    }
    const invalidMembershipRole = await apiRequest(`/institutions/${institutionId}/members`, administrator.cookie, 'POST', {
      email: teacher.user.email,
      role: 'not-a-role',
    })
    assert.equal(invalidMembershipRole.status, 400)
    const financeScopeDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    const additionalFinanceMembership = financeScopeDatabase.prepare("UPDATE institution_memberships SET role = 'finance_officer' WHERE institution_id = 'default-tutor-community' AND user_id = ?")
      .run(administrator.user.id)
    assert.equal(additionalFinanceMembership.changes, 1)
    financeScopeDatabase.close()
    assert.equal((await apiRequest('/finance/overview', administrator.cookie)).status, 400)
    assert.equal((await apiRequest(`/finance/overview?institutionId=${institutionId}`, administrator.cookie)).status, 200)
    const authRateLimitDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    authRateLimitDatabase.prepare("DELETE FROM rate_limits WHERE bucket = 'auth'").run()
    authRateLimitDatabase.close()
    const removableMember = await registerUser('school-removable@example.test', 'student')
    const addedRemovableMember = await apiRequest(`/institutions/${institutionId}/members`, administrator.cookie, 'POST', {
      email: removableMember.user.email,
      role: 'student',
    })
    assert.equal(addedRemovableMember.status, 201)
    assert.equal((await apiRequest(`/institutions/${institutionId}/members/${administrator.user.id}`, administrator.cookie, 'DELETE')).status, 400)
    assert.equal((await apiRequest(`/institutions/${institutionId}/members/${removableMember.user.id}`, parent.cookie, 'DELETE')).status, 403)
    const removedInstitutionMember = await apiRequest(`/institutions/${institutionId}/members/${removableMember.user.id}`, administrator.cookie, 'DELETE')
    assert.equal(removedInstitutionMember.status, 200)
    assert.equal((await apiRequest('/access', removableMember.cookie).then((response) => response.json())).memberships
      .some((membership) => membership.institution_id === institutionId), false)
    const blockedLearning = await apiRequest('/dashboard', sessionCookie)
    assert.equal(blockedLearning.status, 403)
    assert.match((await blockedLearning.json()).error, /teacher access is required/i)
    assert.equal((await apiRequest('/me', sessionCookie)).status, 200)
    const classResponse = await apiRequest(`/institutions/${institutionId}/classes`, administrator.cookie, 'POST', {
      name: 'Primary Class 4',
      academicLevel: 'Class 4',
      teacherUserId: teacher.user.id,
    })
    assert.equal(classResponse.status, 201)
    const classId = (await classResponse.json()).class.id
    const institutionClasses = await apiRequest(`/institutions/${institutionId}/classes`, administrator.cookie)
    assert.equal((await institutionClasses.json()).classes[0].teacher_user_id, teacher.user.id)
    const reassignedClass = await apiRequest(`/institutions/${institutionId}/classes/${classId}`, administrator.cookie, 'PATCH', { teacherUserId: teacher.user.id })
    assert.equal(reassignedClass.status, 200)
    assert.equal((await reassignedClass.json()).class.teacher_user_id, teacher.user.id)
    const institutionStudentProgress = await apiRequest(`/institutions/${institutionId}/students/${account.user.id}/progress`, administrator.cookie)
    assert.equal(institutionStudentProgress.status, 200)
    assert.equal((await institutionStudentProgress.json()).learner.id, account.user.id)
    assert.equal((await apiRequest(`/institutions/${institutionId}/students/${unlinkedStudent.user.id}/progress`, parent.cookie)).status, 403)
    const rosterResponse = await apiRequest(`/institutions/${institutionId}/classes/${classId}/students`, administrator.cookie, 'POST', {
      studentUserId: account.user.id,
    })
    assert.equal(rosterResponse.status, 201)
    const secondRosterResponse = await apiRequest(`/institutions/${institutionId}/classes/${classId}/students`, administrator.cookie, 'POST', {
      studentUserId: classmate.user.id,
    })
    assert.equal(secondRosterResponse.status, 201)
    const otherClassResponse = await apiRequest(`/institutions/${institutionId}/classes`, administrator.cookie, 'POST', {
      name: 'Primary Class 5',
      academicLevel: 'Class 5',
      teacherUserId: teacher.user.id,
    })
    assert.equal(otherClassResponse.status, 201)
    const otherClassId = (await otherClassResponse.json()).class.id
    const createAssignment = (targetClassId, title, status = 'published') => apiRequest('/assignments', teacher.cookie, 'POST', {
      classId: targetClassId,
      title,
      instructions: `Instructions for ${title}`,
      status,
    })
    const visibleAssignmentResponse = await createAssignment(classId, 'Class 4 published work')
    assert.equal(visibleAssignmentResponse.status, 201)
    const visibleAssignment = (await visibleAssignmentResponse.json()).assignment
    assert.equal((await createAssignment(classId, 'Class 4 draft work', 'draft')).status, 201)
    const otherClassAssignmentResponse = await createAssignment(otherClassId, 'Class 5 published work')
    assert.equal(otherClassAssignmentResponse.status, 201)
    const otherClassAssignment = (await otherClassAssignmentResponse.json()).assignment
    const learnerAssignmentsResponse = await apiRequest('/assignments', sessionCookie)
    assert.equal(learnerAssignmentsResponse.status, 200)
    const learnerAssignments = (await learnerAssignmentsResponse.json()).assignments
    assert.deepEqual(learnerAssignments.map((assignment) => assignment.title), ['Class 4 published work'])
    assert.equal(learnerAssignments[0].submission_status, null)
    const classmateAssignments = await apiRequest('/assignments', classmate.cookie)
    assert.deepEqual((await classmateAssignments.json()).assignments.map((assignment) => assignment.title), ['Class 4 published work'])
    const parentAssignments = await apiRequest('/assignments', parent.cookie)
    assert.deepEqual((await parentAssignments.json()).assignments, [])
    const teacherAssignments = await apiRequest('/assignments', teacher.cookie)
    assert.deepEqual((await teacherAssignments.json()).assignments.map((assignment) => assignment.title).sort(), [
      'Class 4 draft work',
      'Class 4 published work',
      'Class 5 published work',
    ])
    const submittedAssignment = await apiRequest(`/assignments/${visibleAssignment.id}/submissions`, sessionCookie, 'POST', {
      content: 'My response for Class 4.',
    })
    assert.equal(submittedAssignment.status, 201)
    const ocrAssignmentResponse = await createAssignment(classId, 'Handwritten response review')
    assert.equal(ocrAssignmentResponse.status, 201)
    const ocrAssignment = (await ocrAssignmentResponse.json()).assignment
    const handwrittenScanResponse = await uploadAsset(sessionCookie, 'private-student-name.png', 'image/png',
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]))
    assert.equal(handwrittenScanResponse.status, 201)
    const handwrittenScan = (await handwrittenScanResponse.json()).asset
    const unsupportedOcrFileResponse = await uploadAsset(sessionCookie, 'response.txt', 'text/plain', 'typed response')
    assert.equal(unsupportedOcrFileResponse.status, 201)
    const unsupportedOcrFile = (await unsupportedOcrFileResponse.json()).asset
    const ocrSubmissionResponse = await apiRequest(`/assignments/${ocrAssignment.id}/submissions`, sessionCookie, 'POST', {
      content: '',
      assetIds: [handwrittenScan.id, unsupportedOcrFile.id],
    })
    assert.equal(ocrSubmissionResponse.status, 201)
    const ocrPath = `/assignments/${ocrAssignment.id}/submissions/${account.user.id}/ocr`
    assert.equal((await apiRequest(ocrPath, classmate.cookie, 'POST', {
      assetId: handwrittenScan.id,
      confirmedOcrProcessing: true,
    })).status, 403)
    assert.equal((await apiRequest(ocrPath, teacher.cookie, 'POST', { assetId: handwrittenScan.id })).status, 400)
    assert.equal((await apiRequest(ocrPath, teacher.cookie, 'POST', {
      assetId: unsupportedOcrFile.id,
      confirmedOcrProcessing: true,
    })).status, 415)
    const ocrResponse = await apiRequest(ocrPath, teacher.cookie, 'POST', {
      assetId: handwrittenScan.id,
      confirmedOcrProcessing: true,
    })
    assert.equal(ocrResponse.status, 201)
    const ocrDraft = (await ocrResponse.json()).draft
    assert.equal(ocrDraft.status, 'pending')
    assert.equal(ocrDraft.pages[0].text, 'Recognized handwritten response.')
    assert.equal(ocrRequestPayload.fileName, `assignment-${handwrittenScan.id}.png`)
    assert.equal(JSON.stringify(ocrRequestPayload).includes('private-student-name'), false)
    const unreviewedOcrAiMark = await apiRequest(`/assignments/${ocrAssignment.id}/submissions/${account.user.id}/ai-mark`, teacher.cookie, 'POST', {
      confirmedAiProcessing: true,
      ocrDraftId: ocrDraft.id,
    })
    assert.equal(unreviewedOcrAiMark.status, 409)
    const reviewedOcrResponse = await apiRequest(`${ocrPath}/${ocrDraft.id}`, teacher.cookie, 'PATCH', {
      status: 'reviewed',
      pages: [{ pageNumber: 1, text: 'Teacher-corrected handwritten response.' }],
    })
    assert.equal(reviewedOcrResponse.status, 200)
    assert.equal((await reviewedOcrResponse.json()).draft.status, 'reviewed')
    const ocrRubricResponse = await apiRequest(`/assignments/${ocrAssignment.id}/rubric`, teacher.cookie, 'PUT', {
      criteria: [
        { name: 'Understanding', description: 'Understanding of the key idea.', maxPoints: 60 },
        { name: 'Evidence', description: 'Relevant evidence and explanation.', maxPoints: 40 },
      ],
    })
    assert.equal(ocrRubricResponse.status, 200)
    const reviewedOcrAiMark = await apiRequest(`/assignments/${ocrAssignment.id}/submissions/${account.user.id}/ai-mark`, teacher.cookie, 'POST', {
      confirmedAiProcessing: true,
      ocrDraftId: ocrDraft.id,
    })
    assert.equal(reviewedOcrAiMark.status, 503)
    const ocrReviewList = await apiRequest(`/assignments/${ocrAssignment.id}/submissions`, teacher.cookie)
    const ocrListedSubmission = (await ocrReviewList.json()).submissions[0]
    assert.equal(ocrListedSubmission.ocrDrafts[0].status, 'reviewed')
    assert.equal(ocrListedSubmission.ocrDrafts[0].pages[0].text, 'Teacher-corrected handwritten response.')
    assert.equal(ocrListedSubmission.score, null)
    const invalidAssignmentRubric = await apiRequest(`/assignments/${visibleAssignment.id}/rubric`, teacher.cookie, 'PUT', {
      criteria: [
        { name: 'Understanding', description: 'Understanding of the key idea.', maxPoints: 60 },
        { name: 'Evidence', description: 'Relevant evidence and explanation.', maxPoints: 30 },
      ],
    })
    assert.equal(invalidAssignmentRubric.status, 400)
    const assignmentRubricResponse = await apiRequest(`/assignments/${visibleAssignment.id}/rubric`, teacher.cookie, 'PUT', {
      criteria: [
        { name: 'Understanding', description: 'Understanding of the key idea.', maxPoints: 60 },
        { name: 'Evidence', description: 'Relevant evidence and explanation.', maxPoints: 40 },
      ],
    })
    assert.equal(assignmentRubricResponse.status, 200)
    const assignmentRubric = (await assignmentRubricResponse.json()).rubric
    assert.equal(assignmentRubric.criteria.length, 2)
    assert.equal((await apiRequest(`/assignments/${visibleAssignment.id}/rubric`, classmate.cookie)).status, 403)
    assert.equal((await apiRequest(`/assignments/${visibleAssignment.id}/submissions/${account.user.id}/ai-mark`, classmate.cookie, 'POST', { confirmedAiProcessing: true })).status, 403)
    assert.equal((await apiRequest(`/assignments/${visibleAssignment.id}/submissions/${account.user.id}/ai-mark`, teacher.cookie, 'POST', {})).status, 400)
    const aiWithoutProvider = await apiRequest(`/assignments/${visibleAssignment.id}/submissions/${account.user.id}/ai-mark`, teacher.cookie, 'POST', { confirmedAiProcessing: true })
    assert.equal(aiWithoutProvider.status, 503)
    const stillUnmarked = await apiRequest(`/assignments/${visibleAssignment.id}/submissions`, teacher.cookie)
    assert.equal((await stillUnmarked.json()).submissions[0].score, null)

    const markingDraftDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    const submissionHash = createHash('sha256').update('My response for Class 4.').digest('hex')
    const aiMarkDraftId = '9c214020-e4b1-4d3e-83af-c32d5bb342b1'
    const savedRubric = markingDraftDatabase.prepare('SELECT id, criteria_json FROM assignment_rubrics WHERE assignment_id = ?').get(visibleAssignment.id)
    const rubricHash = createHash('sha256').update(savedRubric.criteria_json).digest('hex')
    const rubricCriteria = JSON.parse(savedRubric.criteria_json)
    const aiDraftContent = JSON.stringify({
      criteria: rubricCriteria.map((criterion, index) => ({
        criterionId: criterion.id,
        name: criterion.name,
        maxPoints: criterion.maxPoints,
        points: index === 0 ? 50 : 30,
        evidence: 'Class 4',
        rationale: 'Teacher-reviewable supporting evidence.',
      })),
      suggestedScore: 80,
      confidence: 0.8,
      feedback: 'Add more explanation to strengthen the response.',
      uncertainties: [],
    })
    markingDraftDatabase.prepare(`
      INSERT INTO assignment_ai_mark_drafts
        (id, assignment_id, student_user_id, rubric_id, generated_by, submission_sha256, rubric_sha256, draft_json, suggested_score, confidence)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 80, 0.8)
    `).run(aiMarkDraftId, visibleAssignment.id, account.user.id, savedRubric.id, teacher.user.id, 'stale-hash', rubricHash, aiDraftContent)
    markingDraftDatabase.close()
    const staleDraftApproval = await apiRequest(`/assignments/${visibleAssignment.id}/submissions/${account.user.id}`, teacher.cookie, 'PATCH', {
      score: 85,
      feedback: 'Teacher-reviewed feedback.',
      aiMarkDraftId,
    })
    assert.equal(staleDraftApproval.status, 409)
    const refreshDraftHashDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    refreshDraftHashDatabase.prepare('UPDATE assignment_ai_mark_drafts SET submission_sha256 = ?, rubric_sha256 = ? WHERE id = ?')
      .run(submissionHash, 'stale-rubric-hash', aiMarkDraftId)
    refreshDraftHashDatabase.close()
    const staleRubricApproval = await apiRequest(`/assignments/${visibleAssignment.id}/submissions/${account.user.id}`, teacher.cookie, 'PATCH', {
      score: 85,
      feedback: 'Teacher-reviewed feedback.',
      aiMarkDraftId,
    })
    assert.equal(staleRubricApproval.status, 409)
    const restoreCurrentRubricDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    restoreCurrentRubricDatabase.prepare('UPDATE assignment_ai_mark_drafts SET rubric_sha256 = ? WHERE id = ?').run(rubricHash, aiMarkDraftId)
    restoreCurrentRubricDatabase.close()
    const approvedAiMark = await apiRequest(`/assignments/${visibleAssignment.id}/submissions/${account.user.id}`, teacher.cookie, 'PATCH', {
      score: 85,
      feedback: 'Teacher-reviewed feedback.',
      aiMarkDraftId,
    })
    assert.equal(approvedAiMark.status, 200)
    assert.equal((await approvedAiMark.json()).submission.score, 85)
    const approvedDraftDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    const approvedDraft = approvedDraftDatabase.prepare('SELECT status, reviewed_by, final_score, final_feedback FROM assignment_ai_mark_drafts WHERE id = ?').get(aiMarkDraftId)
    approvedDraftDatabase.close()
    assert.equal(approvedDraft.status, 'applied')
    assert.equal(approvedDraft.reviewed_by, teacher.user.id)
    assert.equal(approvedDraft.final_score, 85)
    assert.equal(approvedDraft.final_feedback, 'Teacher-reviewed feedback.')
    const blockedOtherClassSubmission = await apiRequest(`/assignments/${otherClassAssignment.id}/submissions`, classmate.cookie, 'POST', {
      content: 'This learner is not in Class 5.',
    })
    assert.equal(blockedOtherClassSubmission.status, 403)
    const assignmentsAfterSubmission = await apiRequest('/assignments', sessionCookie)
    const savedSubmission = (await assignmentsAfterSubmission.json()).assignments[0]
    assert.equal(savedSubmission.submission_status, 'submitted')
    assert.ok(savedSubmission.submitted_at)
    const teacherAttachmentResponse = await uploadAsset(teacher.cookie, 'assignment-guide.pdf', 'application/pdf', '%PDF-1.4\nTeacher guide')
    assert.equal(teacherAttachmentResponse.status, 201)
    const teacherAttachment = (await teacherAttachmentResponse.json()).asset
    const timedAssignmentResponse = await apiRequest('/assignments', teacher.cookie, 'POST', {
      classId,
      title: 'Timed practical submission',
      instructions: 'Upload your completed practical record.',
      dueAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      timeLimitMinutes: 20,
      assetIds: [teacherAttachment.id],
    })
    assert.equal(timedAssignmentResponse.status, 201)
    const timedAssignment = (await timedAssignmentResponse.json()).assignment
    const visibleTimedAssignment = (await apiRequest('/assignments', sessionCookie).then((response) => response.json())).assignments
      .find((item) => item.id === timedAssignment.id)
    assert.equal(visibleTimedAssignment.time_limit_minutes, 20)
    assert.equal(visibleTimedAssignment.attachments[0].id, teacherAttachment.id)
    assert.equal((await apiRequest(`/learning-assets/${teacherAttachment.id}`, sessionCookie)).status, 200)
    const studentAttachmentResponse = await uploadAsset(sessionCookie, 'practical-record.pdf', 'application/pdf', '%PDF-1.4\nStudent record')
    assert.equal(studentAttachmentResponse.status, 201)
    const studentAttachment = (await studentAttachmentResponse.json()).asset
    assert.equal((await apiRequest(`/assignments/${timedAssignment.id}/start`, sessionCookie, 'POST')).status, 200)
    const savedTimedDraft = await apiRequest(`/assignments/${timedAssignment.id}/submissions/draft`, sessionCookie, 'PATCH', {
      content: 'Draft observation.',
      assetIds: [studentAttachment.id],
    })
    assert.equal(savedTimedDraft.status, 200)
    const submittedTimedAssignment = await apiRequest(`/assignments/${timedAssignment.id}/submissions`, sessionCookie, 'POST', {
      content: '',
      assetIds: [studentAttachment.id],
    })
    assert.equal(submittedTimedAssignment.status, 201)
    const timedRubricResponse = await apiRequest(`/assignments/${timedAssignment.id}/rubric`, teacher.cookie, 'PUT', {
      criteria: [
        { name: 'Method', description: 'Uses an appropriate practical method.', maxPoints: 50 },
        { name: 'Evidence', description: 'Records relevant practical evidence.', maxPoints: 50 },
      ],
    })
    assert.equal(timedRubricResponse.status, 200)
    const fileOnlyAiMark = await apiRequest(`/assignments/${timedAssignment.id}/submissions/${account.user.id}/ai-mark`, teacher.cookie, 'POST', { confirmedAiProcessing: true })
    assert.equal(fileOnlyAiMark.status, 409)
    assert.equal((await apiRequest(`/learning-assets/${studentAttachment.id}`, teacher.cookie)).status, 200)
    const timedSubmissionList = await apiRequest(`/assignments/${timedAssignment.id}/submissions`, teacher.cookie)
    assert.equal(timedSubmissionList.status, 200)
    assert.equal((await timedSubmissionList.json()).submissions[0].attachments[0].id, studentAttachment.id)
    const markedSubmission = await apiRequest(`/assignments/${timedAssignment.id}/submissions/${account.user.id}`, teacher.cookie, 'PATCH', {
      score: 83,
      feedback: 'Clear practical evidence.',
    })
    assert.equal(markedSubmission.status, 200)
    assert.equal((await markedSubmission.json()).submission.score, 83)
    assert.equal((await apiRequest(`/assignments/${timedAssignment.id}/submissions/${account.user.id}`, classmate.cookie, 'PATCH', { score: 80 })).status, 403)
    const expiringAssignmentResponse = await apiRequest('/assignments', teacher.cookie, 'POST', {
      classId,
      title: 'Expiring timed work',
      instructions: 'Complete before time runs out.',
      dueAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      timeLimitMinutes: 1,
    })
    assert.equal(expiringAssignmentResponse.status, 201)
    const expiringAssignment = (await expiringAssignmentResponse.json()).assignment
    assert.equal((await apiRequest(`/assignments/${expiringAssignment.id}/start`, sessionCookie, 'POST')).status, 200)
    const expiredDraftDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    expiredDraftDatabase.prepare("UPDATE assignment_submissions SET started_at = datetime('now', '-2 minutes') WHERE assignment_id = ? AND student_user_id = ?")
      .run(expiringAssignment.id, account.user.id)
    expiredDraftDatabase.close()
    assert.equal((await apiRequest(`/assignments/${expiringAssignment.id}/submissions/draft`, sessionCookie, 'PATCH', { content: 'Too late' })).status, 409)
    const lateTimedSubmission = await apiRequest(`/assignments/${expiringAssignment.id}/submissions`, sessionCookie, 'POST', { content: 'Too late' })
    assert.equal(lateTimedSubmission.status, 200)
    assert.equal((await lateTimedSubmission.json()).submission.submission_reason, 'time_expired')
    const portfolioImageResponse = await uploadAsset(sessionCookie, 'prototype-photo.jpg', 'image/jpeg', Buffer.from([255, 216, 255, 0]))
    assert.equal(portfolioImageResponse.status, 201)
    const portfolioImage = (await portfolioImageResponse.json()).asset
    const portfolioResponse = await apiRequest('/portfolios', sessionCookie, 'POST', {
      title: 'Solar prototype',
      description: 'A collaborative classroom project.',
      prototypeHtml: '<h1>Solar energy</h1>',
      assetIds: [portfolioImage.id],
      submit: true,
    })
    assert.equal(portfolioResponse.status, 201)
    const portfolio = (await portfolioResponse.json()).portfolio
    assert.equal(portfolio.reflection, '')
    const portfolioInvite = await apiRequest(`/portfolios/${portfolio.id}/invitations`, sessionCookie, 'POST', { email: classmate.user.email })
    assert.equal(portfolioInvite.status, 201)
    const classmateInvitations = await apiRequest('/portfolio-invitations', classmate.cookie)
    assert.equal((await classmateInvitations.json()).invitations[0].portfolio_id, portfolio.id)
    assert.equal((await apiRequest(`/portfolio-invitations/${portfolio.id}`, classmate.cookie, 'PATCH', { status: 'accepted' })).status, 200)
    const sharedPortfolios = await apiRequest('/portfolios', classmate.cookie)
    const sharedPortfolio = (await sharedPortfolios.json()).portfolios.find((item) => item.id === portfolio.id)
    assert.equal(sharedPortfolio.is_owner, 0)
    assert.equal(sharedPortfolio.assets[0].id, portfolioImage.id)
    assert.equal(sharedPortfolio.prototype_html, '<h1>Solar energy</h1>')
    const collaboratorUpdate = await apiRequest(`/portfolios/${portfolio.id}`, classmate.cookie, 'PATCH', {
      description: 'Updated together by the project team.',
      prototypeHtml: '<h1>Solar energy prototype</h1><button>Run</button>',
    })
    assert.equal(collaboratorUpdate.status, 200)
    const ownerPortfolio = (await (await apiRequest('/portfolios', sessionCookie)).json()).portfolios.find((item) => item.id === portfolio.id)
    assert.equal(ownerPortfolio.description, 'Updated together by the project team.')
    assert.equal(ownerPortfolio.prototype_html, '<h1>Solar energy prototype</h1><button>Run</button>')
    assert.equal((await apiRequest(`/portfolios/${portfolio.id}`, unlinkedStudent.cookie, 'PATCH', { prototypeHtml: '<h1>Not authorized</h1>' })).status, 403)
    assert.equal((await apiRequest(`/learning-assets/${portfolioImage.id}`, classmate.cookie)).status, 200)
    assert.equal((await apiRequest(`/learning-assets/${portfolioImage.id}`, unlinkedStudent.cookie)).status, 403)
    const monthlyBills = await apiRequest(`/super-admin/monthly-bills?institutionId=${institutionId}`, platformAdmin.cookie)
    assert.equal(monthlyBills.status, 200)
    assert.equal((await monthlyBills.json()).eligibleStudentCount, 3)
    const unauthorizedBill = await apiRequest('/super-admin/monthly-bills', teacher.cookie, 'POST', {
      institutionId,
      billingMonth: '2026-11',
      title: 'November tuition',
      amountMinor: 250000,
      dueAt: '2026-11-30',
    })
    assert.equal(unauthorizedBill.status, 403)
    const invalidBillDate = await apiRequest('/super-admin/monthly-bills', platformAdmin.cookie, 'POST', {
      institutionId,
      billingMonth: '2026-11',
      title: 'Invalid due date',
      amountMinor: 250000,
      dueAt: '2026-02-31',
    })
    assert.equal(invalidBillDate.status, 400)
    const createdBillResponse = await apiRequest('/super-admin/monthly-bills', platformAdmin.cookie, 'POST', {
      institutionId,
      billingMonth: '2026-11',
      title: 'November tuition',
      description: 'November tuition charge',
      amountMinor: 250000,
      dueAt: '2026-11-30',
    })
    const createdBillPayload = await createdBillResponse.json()
    assert.equal(createdBillResponse.status, 201, JSON.stringify(createdBillPayload))
    const duplicateBill = await apiRequest('/super-admin/monthly-bills', platformAdmin.cookie, 'POST', {
      institutionId,
      billingMonth: '2026-11',
      title: 'Duplicate November tuition',
      amountMinor: 250000,
      dueAt: '2026-11-30',
    })
    assert.equal(duplicateBill.status, 409)
    const postedBillResponse = await apiRequest(`/super-admin/monthly-bills/${createdBillPayload.bill.id}/post`, platformAdmin.cookie, 'POST')
    const postedBill = await postedBillResponse.json()
    assert.equal(postedBillResponse.status, 200, JSON.stringify(postedBill))
    assert.equal(postedBill.studentCount, 3)
    assert.equal((await apiRequest(`/super-admin/monthly-bills/${createdBillPayload.bill.id}/post`, platformAdmin.cookie, 'POST')).status, 409)
    const individualBillResponse = await apiRequest('/super-admin/monthly-bills', platformAdmin.cookie, 'POST', {
      institutionId,
      billingMonth: '2026-11',
      title: 'Individual materials fee',
      description: 'Materials for one learner',
      amountMinor: 12500,
      dueAt: '2026-11-30',
      audienceType: 'individual',
      targetStudentId: classmate.user.id,
    })
    const individualBill = (await individualBillResponse.json()).bill
    assert.equal(individualBillResponse.status, 201)
    assert.equal(individualBill.audience_type, 'individual')
    assert.equal(individualBill.target_student_user_id, classmate.user.id)
    const invalidIndividualBill = await apiRequest('/super-admin/monthly-bills', platformAdmin.cookie, 'POST', {
      institutionId,
      billingMonth: '2026-11',
      title: 'Wrong recipient',
      amountMinor: 12500,
      dueAt: '2026-11-30',
      audienceType: 'individual',
      targetStudentId: parent.user.id,
    })
    assert.equal(invalidIndividualBill.status, 404)
    const postedIndividualBill = await apiRequest(`/super-admin/monthly-bills/${individualBill.id}/post`, platformAdmin.cookie, 'POST')
    assert.equal(postedIndividualBill.status, 200)
    assert.equal((await postedIndividualBill.json()).studentCount, 1)
    const studentStatement = await apiRequest(`/billing/overview?institutionId=${institutionId}`, sessionCookie)
    assert.equal(studentStatement.status, 200)
    const statementPayload = await studentStatement.json()
    assert.equal(statementPayload.accounts.length, 1)
    assert.equal(statementPayload.accounts[0].assessed_minor, 250000)
    assert.match(statementPayload.accounts[0].category_name, /2026-11.*November tuition/)
    assert.equal((await apiRequest('/billing/overview', sessionCookie)).status, 400)
    assert.equal((await apiRequest('/billing/payments', sessionCookie, 'POST', {
      feeAccountId: statementPayload.accounts[0].id,
      feeCategoryId: statementPayload.accounts[0].fee_category_id,
      amountMinor: 1000,
      phoneNumber: '0712345678',
    })).status, 400)
    const classmateStatement = await apiRequest(`/billing/overview?institutionId=${institutionId}`, classmate.cookie)
    assert.equal((await classmateStatement.json()).accounts.length, 2)
    const extraAccountDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    extraAccountDatabase.prepare(`INSERT INTO fee_categories
      (id, institution_id, name, amount_minor, minimum_payment_minor, maximum_payment_minor)
      VALUES ('unposted-category', ?, 'Unposted fee', 5000, 1, 5000)`).run(institutionId)
    extraAccountDatabase.prepare(`INSERT INTO student_fee_accounts
      (id, institution_id, student_id, fee_category_id, assessed_minor, currency)
      VALUES ('unposted-account', ?, ?, 'unposted-category', 5000, 'KES')`).run(institutionId, account.user.id)
    extraAccountDatabase.close()
    const accountStatementWithUnposted = await apiRequest(`/billing/overview?institutionId=${institutionId}`, sessionCookie)
    assert.equal((await accountStatementWithUnposted.json()).accounts.length, 1)
    const attemptUnpostedPayment = await apiRequest(`/billing/payments?institutionId=${institutionId}`, sessionCookie, 'POST', {
      feeAccountId: 'unposted-account',
      feeCategoryId: 'unposted-category',
      amountMinor: 5000,
      phoneNumber: '0112345678',
    })
    assert.equal(attemptUnpostedPayment.status, 404)
    const postedBillList = await apiRequest(`/super-admin/monthly-bills?institutionId=${institutionId}`, platformAdmin.cookie)
    const listedBills = (await postedBillList.json()).bills
    const postedBillSummary = listedBills.find((bill) => bill.id === createdBillPayload.bill.id)
    const individualBillSummary = listedBills.find((bill) => bill.id === individualBill.id)
    assert.equal(postedBillSummary.status, 'posted')
    assert.equal(postedBillSummary.student_count, 3)
    assert.equal(postedBillSummary.outstanding_minor, 750000)
    assert.equal(individualBillSummary.student_count, 1)
    assert.equal(individualBillSummary.target_student_user_id, classmate.user.id)
    const linkStatus = await apiRequest('/school/link-status', sessionCookie)
    assert.deepEqual((await linkStatus.json()).teacherLinked, true)
    assert.equal((await apiRequest('/dashboard', sessionCookie)).status, 200)
    const classPeople = await apiRequest('/chat/people', sessionCookie)
    assert.deepEqual((await classPeople.json()).people.map((person) => person.id).sort(), [teacher.user.id, classmate.user.id].sort())
    assert.equal((await apiRequest('/chat/people', parent.cookie)).status, 403)
    const teacherClasses = await apiRequest('/teacher/classes', teacher.cookie)
    assert.equal(teacherClasses.status, 200)
    const assignedClasses = (await teacherClasses.json()).classes
    assert.equal(assignedClasses[0].student_count, 2)
    assert.equal(assignedClasses[0].students[0].display_name, 'Test Learner')
    const assignedClassId = assignedClasses[0].id
    const aiClassStart = new Date(Date.now() + 30 * 60_000).toISOString()
    const scheduledAiClassResponse = await apiRequest('/ai-classrooms', teacher.cookie, 'POST', {
      classId: assignedClassId,
      title: 'Vester AI fractions class',
      topic: 'Equivalent fractions and visual models',
      startsAt: aiClassStart,
      durationMinutes: 45,
    })
    assert.equal(scheduledAiClassResponse.status, 201)
    const scheduledAiClass = (await scheduledAiClassResponse.json()).session
    assert.equal(scheduledAiClass.status, 'scheduled')
    assert.equal((await apiRequest('/ai-classrooms', parent.cookie)).status, 403)
    const selfScheduledAiClass = await apiRequest('/ai-classrooms', sessionCookie, 'POST', {
      title: 'Vester AI revision lesson',
      topic: 'Practising equivalent fractions',
      startsAt: aiClassStart,
      durationMinutes: 30,
    })
    assert.equal(selfScheduledAiClass.status, 201)
    const assignedStudentAiClasses = await apiRequest('/ai-classrooms', sessionCookie).then((response) => response.json())
    const assignedStudentAiClass = assignedStudentAiClasses.sessions.find((session) => session.id === scheduledAiClass.id)
    assert.ok(assignedStudentAiClass)
    assert.equal(assignedStudentAiClass.conversation_id, null)
    assert.equal(assignedStudentAiClass.learner_count, 2)
    assert.equal((await apiRequest(`/ai-classrooms/${scheduledAiClass.id}`, sessionCookie, 'PATCH', { action: 'join' })).status, 409)
    assert.equal((await apiRequest(`/ai-classrooms/${scheduledAiClass.id}`, sessionCookie, 'PATCH', { status: 'live' })).status, 403)
    assert.equal((await apiRequest(`/ai-classrooms/${scheduledAiClass.id}`, unlinkedStudent.cookie, 'PATCH', { action: 'join' })).status, 403)
    const aiClassStartDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    aiClassStartDatabase.prepare('UPDATE ai_classroom_sessions SET starts_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 10_000).toISOString(), scheduledAiClass.id)
    aiClassStartDatabase.close()
    assert.equal((await apiRequest(`/ai-classrooms/${scheduledAiClass.id}`, teacher.cookie, 'PATCH', { status: 'live' })).status, 200)
    assert.equal((await apiRequest(`/ai-classrooms/${scheduledAiClass.id}`, sessionCookie, 'PATCH', { action: 'join' })).status, 200)
    const privateTutorConversation = await apiRequest('/conversations', sessionCookie, 'POST', {})
    assert.equal(privateTutorConversation.status, 201)
    const privateTutorConversationId = (await privateTutorConversation.json()).conversation.id
    assert.equal((await apiRequest(`/ai-classrooms/${scheduledAiClass.id}`, sessionCookie, 'PATCH', {
      conversationId: privateTutorConversationId,
    })).status, 200)
    const teacherAiClasses = await apiRequest('/ai-classrooms', teacher.cookie).then((response) => response.json())
    assert.equal(teacherAiClasses.sessions.find((session) => session.id === scheduledAiClass.id).conversation_id, null)
    const studentAiClassesAfterJoin = await apiRequest('/ai-classrooms', sessionCookie).then((response) => response.json())
    assert.equal(studentAiClassesAfterJoin.sessions.find((session) => session.id === scheduledAiClass.id).conversation_id, privateTutorConversationId)
    assert.equal((await apiRequest('/ai-classrooms', teacher.cookie, 'POST', {
      classId: assignedClassId,
      title: 'Invalid Vester session',
      topic: 'Algebra',
      startsAt: aiClassStart,
      durationMinutes: 5,
    })).status, 400)
    const commandCentreResponse = await apiRequest('/teacher/command-centre', teacher.cookie)
    assert.equal(commandCentreResponse.status, 200)
    const commandCentre = await commandCentreResponse.json()
    assert.equal(commandCentre.summary.assignedClasses, assignedClasses.length)
    assert.equal(commandCentre.summary.supportPromptCount, 0)
    assert.deepEqual(commandCentre.supportPrompts, [])
    const commandCentreDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    const expectedAssignedLearners = commandCentreDatabase.prepare(`
      SELECT COUNT(DISTINCT learner.user_id) AS count
      FROM institution_classes c
      LEFT JOIN institution_class_students cs ON cs.class_id = c.id
      LEFT JOIN institution_memberships learner ON learner.institution_id = c.institution_id
        AND learner.user_id = cs.student_user_id AND learner.role = 'student'
      WHERE c.teacher_user_id = ?
    `).get(teacher.user.id).count
    const expectedSubmissionsToMark = commandCentreDatabase.prepare(`
      SELECT COUNT(*) AS count
      FROM assignments a
      JOIN institution_classes c ON c.id = a.class_id
      JOIN assignment_submissions submission ON submission.assignment_id = a.id
        AND submission.status IN ('submitted', 'late') AND submission.score IS NULL
      JOIN institution_memberships learner ON learner.institution_id = c.institution_id
        AND learner.user_id = submission.student_user_id AND learner.role = 'student'
      WHERE c.teacher_user_id = ? AND a.status = 'published'
    `).get(teacher.user.id).count
    commandCentreDatabase.close()
    assert.equal(commandCentre.summary.learners, expectedAssignedLearners)
    assert.equal(commandCentre.summary.submissionsToMark, expectedSubmissionsToMark)
    const teacherCurriculaResponse = await apiRequest(`/teacher/curricula?classId=${encodeURIComponent(assignedClassId)}`, teacher.cookie)
    assert.equal(teacherCurriculaResponse.status, 200)
    const teacherCurricula = (await teacherCurriculaResponse.json()).curricula
    assert.ok(teacherCurricula.some((curriculum) => curriculum.id === 'kenya-cbe-curriculum'))
    assert.equal((await apiRequest(`/teacher/curricula/kenya-cbe-curriculum?classId=${encodeURIComponent(assignedClassId)}`, teacher.cookie)).status, 409)
    assert.equal((await apiRequest('/teacher/curricula/assignment', sessionCookie, 'POST', {
      classId: assignedClassId,
      curriculumId: 'kenya-cbe-curriculum',
    })).status, 403)
    const assignedCurriculumResponse = await apiRequest('/teacher/curricula/assignment', teacher.cookie, 'POST', {
      classId: assignedClassId,
      curriculumId: 'kenya-cbe-curriculum',
    })
    assert.equal(assignedCurriculumResponse.status, 200)
    assert.equal((await assignedCurriculumResponse.json()).assignment.curriculum_id, 'kenya-cbe-curriculum')
    const teacherCurriculumDetail = await apiRequest(`/teacher/curricula/kenya-cbe-curriculum?classId=${encodeURIComponent(assignedClassId)}`, teacher.cookie)
    assert.equal(teacherCurriculumDetail.status, 200)
    const teacherCurriculumPayload = await teacherCurriculumDetail.json()
    const lessonOutcomeId = teacherCurriculumPayload.learningAreas.find((area) => area.outcome_id)?.outcome_id
    assert.ok(lessonOutcomeId)
    const unavailableLessonGeneration = await apiRequest('/teacher/lesson-plans/generate', teacher.cookie, 'POST', {
      classId: assignedClassId,
      curriculumId: 'kenya-cbe-curriculum',
      outcomeId: lessonOutcomeId,
      durationMinutes: 45,
      title: '',
      lessonFocus: '',
      teacherContext: '',
    })
    assert.equal(unavailableLessonGeneration.status, 503)
    assert.equal((await apiRequest('/teacher/command-centre', sessionCookie)).status, 403)
    assert.equal((await apiRequest(`/teacher/curricula?classId=${encodeURIComponent(assignedClassId)}`, sessionCookie)).status, 403)
    const lessonPlanDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    const testOutcome = lessonPlanDatabase.prepare('SELECT id FROM curriculum_learning_outcomes LIMIT 1').get()
    const lessonPlanId = 'teacher-lesson-plan-api-test'
    lessonPlanDatabase.prepare(`
      INSERT INTO teacher_lesson_plans
        (id, created_by, institution_id, class_id, curriculum_id, outcome_id, title, duration_minutes, plan_json)
      VALUES (?, ?, ?, ?, 'kenya-cbe-curriculum', ?, 'Reviewable lesson', 45, ?)
    `).run(lessonPlanId, teacher.user.id, institutionId, assignedClassId, testOutcome.id, JSON.stringify({
      title: 'Reviewable lesson',
      objectives: ['Teach the selected outcome.'],
      materials: [],
      sequence: [],
      differentiation: { support: '', extension: '', inclusion: '' },
      formativeAssessment: [],
      followUp: '',
      teacherNotes: '',
    }))
    lessonPlanDatabase.close()
    const teacherPlansResponse = await apiRequest(`/teacher/lesson-plans?classId=${encodeURIComponent(assignedClassId)}`, teacher.cookie)
    assert.equal(teacherPlansResponse.status, 200)
    assert.equal((await teacherPlansResponse.json()).plans[0].status, 'draft')
    assert.equal((await apiRequest(`/teacher/lesson-plans/${lessonPlanId}`, sessionCookie, 'PATCH', { status: 'approved' })).status, 403)
    const approvedLessonResponse = await apiRequest(`/teacher/lesson-plans/${lessonPlanId}`, teacher.cookie, 'PATCH', {
      status: 'approved',
      teacherNotes: 'Reviewed for this class.',
    })
    assert.equal(approvedLessonResponse.status, 200)
    const approvedLesson = (await approvedLessonResponse.json()).plan
    assert.equal(approvedLesson.status, 'approved')
    assert.equal(approvedLesson.reviewed_by, teacher.user.id)
    assert.equal(approvedLesson.plan.teacherNotes, 'Reviewed for this class.')
    assert.equal((await apiRequest(`/teacher/lesson-plans/${lessonPlanId}`, teacher.cookie, 'PATCH', { status: 'invalid' })).status, 400)
    const directRoomResponse = await apiRequest('/chat/rooms', sessionCookie, 'POST', { memberIds: [teacher.user.id] })
    assert.equal(directRoomResponse.status, 201)
    const directRoom = (await directRoomResponse.json()).room
    const iceConfigResponse = await apiRequest('/chat/ice-config', sessionCookie)
    assert.equal(iceConfigResponse.status, 200)
    const iceConfig = await iceConfigResponse.json()
    assert.equal(iceConfig.iceServers[0].urls[0], 'stun:stun.l.google.com:19302')
    assert.equal(iceConfig.iceServers[1].urls[0], 'turns:turn.example.test:5349')
    const [turnExpiry] = iceConfig.iceServers[1].username.split(':')
    assert.ok(Number(turnExpiry) > Math.floor(Date.now() / 1000))
    assert.equal(
      iceConfig.iceServers[1].credential,
      createHmac('sha1', 'test-turn-shared-secret').update(iceConfig.iceServers[1].username).digest('base64'),
    )
    assert.equal((await apiRequest('/chat/ice-config', parent.cookie)).status, 403)
    const duplicateDirectRoom = await apiRequest('/chat/rooms', sessionCookie, 'POST', { memberIds: [teacher.user.id] })
    assert.equal((await duplicateDirectRoom.json()).room.id, directRoom.id)
    assert.equal((await apiRequest('/chat/rooms', sessionCookie, 'POST', { memberIds: [unlinkedStudent.user.id] })).status, 403)
    const sentChatMessage = await apiRequest(`/chat/rooms/${directRoom.id}/messages`, sessionCookie, 'POST', { content: 'Could you explain this topic?' })
    assert.equal(sentChatMessage.status, 201)
    const sentChatMessagePayload = await sentChatMessage.json()
    assert.equal(sentChatMessagePayload.message.read_count, 0)
    assert.equal(sentChatMessagePayload.message.recipient_count, 1)
    const teacherChatRooms = await apiRequest('/chat/rooms', teacher.cookie)
    assert.equal((await teacherChatRooms.json()).rooms[0].id, directRoom.id)
    assert.equal((await apiRequest('/chat/unread', teacher.cookie).then((response) => response.json())).unread, 1)
    const teacherMessages = await apiRequest(`/chat/rooms/${directRoom.id}/messages?after=0`, teacher.cookie)
    assert.equal((await teacherMessages.json()).messages[0].content, 'Could you explain this topic?')
    assert.equal((await apiRequest('/chat/unread', teacher.cookie).then((response) => response.json())).unread, 0)
    const uploadedChatFile = await fetch(`${baseUrl}/api/chat/rooms/${directRoom.id}/attachments`, {
      method: 'POST',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/pdf', 'X-File-Name': 'study-notes.pdf' },
      body: Buffer.from('%PDF-1.4 chat attachment'),
    })
    assert.equal(uploadedChatFile.status, 201, await uploadedChatFile.text())
    const studentChatMessages = await apiRequest(`/chat/rooms/${directRoom.id}/messages?after=0`, sessionCookie)
    const studentChatMessagesPayload = await studentChatMessages.json()
    const readReceipt = studentChatMessagesPayload.receiptUpdates.find((receipt) => receipt.message_id === sentChatMessagePayload.message.id)
    assert.equal(readReceipt.read_count, 1)
    assert.equal(readReceipt.recipient_count, 1)
    const attachmentMessage = studentChatMessagesPayload.messages.find((message) => message.attachment_name === 'study-notes.pdf')
    assert.ok(attachmentMessage, JSON.stringify(studentChatMessagesPayload))
    const sharedFile = await apiRequest(`/chat/attachments/${attachmentMessage.attachment_id}`, teacher.cookie)
    assert.equal(sharedFile.status, 200)
    assert.equal(await sharedFile.text(), '%PDF-1.4 chat attachment')
    assert.equal((await apiRequest(`/chat/attachments/${attachmentMessage.attachment_id}`, parent.cookie)).status, 403)
    const removableMessageResponse = await apiRequest(`/chat/rooms/${directRoom.id}/messages`, sessionCookie, 'POST', { content: 'Remove this message after sending.' })
    const removableMessageId = (await removableMessageResponse.json()).message.id
    assert.equal((await apiRequest(`/chat/rooms/${directRoom.id}/messages/${removableMessageId}`, teacher.cookie, 'DELETE')).status, 403)
    assert.equal((await apiRequest(`/chat/rooms/${directRoom.id}/messages/${removableMessageId}`, sessionCookie, 'DELETE')).status, 200)
    assert.equal((await (await apiRequest(`/chat/rooms/${directRoom.id}/messages?after=0`, teacher.cookie)).json()).messages.some((message) => message.id === removableMessageId), false)
    const groupRoomResponse = await apiRequest('/chat/rooms', teacher.cookie, 'POST', {
      memberIds: [account.user.id, classmate.user.id],
      title: 'Math study group',
    })
    assert.equal(groupRoomResponse.status, 201)
    const groupRoom = (await groupRoomResponse.json()).room
    const groupRoomsForStudent = await apiRequest('/chat/rooms', sessionCookie)
    assert.ok((await groupRoomsForStudent.json()).rooms.some((room) => room.id === groupRoom.id && room.title === 'Math study group'))
    assert.equal((await apiRequest(`/chat/rooms/${groupRoom.id}/messages`, parent.cookie)).status, 403)
    assert.equal((await apiRequest(`/chat/rooms/${directRoom.id}/members`, sessionCookie, 'POST', {
      memberIds: [unlinkedStudent.user.id],
    })).status, 403)
    const addedChatMembers = await apiRequest(`/chat/rooms/${directRoom.id}/members`, sessionCookie, 'POST', {
      memberIds: [classmate.user.id],
    })
    assert.equal(addedChatMembers.status, 200)
    assert.equal((await addedChatMembers.json()).room.room_type, 'group')
    assert.ok((await apiRequest('/chat/rooms', classmate.cookie).then((response) => response.json())).rooms.some((room) => room.id === directRoom.id))
    const unchangedOriginalRecipients = await apiRequest(`/chat/rooms/${directRoom.id}/messages?after=0`, sessionCookie)
    assert.equal((await unchangedOriginalRecipients.json()).messages.find((message) => message.id === sentChatMessagePayload.message.id).recipient_count, 1)
    const startedCall = await apiRequest(`/chat/rooms/${directRoom.id}/call`, teacher.cookie, 'POST', {})
    assert.equal(startedCall.status, 200)
    const studentCall = await apiRequest(`/chat/rooms/${directRoom.id}/call`, sessionCookie, 'POST', {})
    assert.ok((await studentCall.json()).participants.some((participant) => participant.id === teacher.user.id))
    const classmateCall = await apiRequest(`/chat/rooms/${directRoom.id}/call`, classmate.cookie, 'POST', {})
    assert.equal((await classmateCall.json()).participants.length, 3)
    const callOffer = await apiRequest(`/chat/rooms/${directRoom.id}/signals`, teacher.cookie, 'POST', {
      targetId: account.user.id,
      type: 'offer',
      payload: { type: 'offer', sdp: 'test-offer' },
    })
    assert.equal(callOffer.status, 201)
    const receivedSignal = await apiRequest(`/chat/rooms/${directRoom.id}/signals?after=0`, sessionCookie)
    assert.equal((await receivedSignal.json()).signals[0].sender_id, teacher.user.id)
    assert.equal((await apiRequest(`/chat/rooms/${directRoom.id}/call`, teacher.cookie, 'DELETE')).status, 200)
    assert.equal((await apiRequest(`/chat/rooms/${directRoom.id}/call`, sessionCookie, 'DELETE')).status, 200)
    const restrictedChatSettings = await apiRequest(`/institutions/${institutionId}`, administrator.cookie, 'PATCH', { studentChatEnabled: false })
    assert.equal(restrictedChatSettings.status, 200)
    assert.equal((await restrictedChatSettings.json()).institution.student_chat_enabled, 0)
    const studentAccessAfterRestriction = await apiRequest('/access', sessionCookie)
    assert.equal((await studentAccessAfterRestriction.json()).memberships.find((membership) => membership.institution_id === institutionId).student_chat_enabled, 0)
    assert.equal((await apiRequest('/chat/people', sessionCookie)).status, 403)
    assert.equal((await apiRequest(`/chat/rooms/${directRoom.id}/messages`, sessionCookie, 'POST', { content: 'This message must be blocked.' })).status, 403)
    assert.equal((await apiRequest('/chat/rooms', sessionCookie)).status, 403)
    const restoredChatSettings = await apiRequest(`/institutions/${institutionId}`, administrator.cookie, 'PATCH', { studentChatEnabled: true })
    assert.equal(restoredChatSettings.status, 200)
    assert.equal((await apiRequest('/chat/people', sessionCookie)).status, 200)
    const sessionStart = new Date(Date.now() + 60 * 60_000).toISOString()
    const scheduledClass = await apiRequest(`/classes/${classId}/online-classes`, teacher.cookie, 'POST', {
      title: 'Fractions review',
      description: 'Bring your workbook.',
      startsAt: sessionStart,
      durationMinutes: 45,
      meetingUrl: 'https://meet.example.test/fractions',
    })
    assert.equal(scheduledClass.status, 201)
    const scheduledClassPayload = await scheduledClass.json()
    assert.equal((await apiRequest(`/classes/${classId}/online-classes`, parent.cookie, 'POST', {
      title: 'Unauthorized class',
      startsAt: sessionStart,
      durationMinutes: 45,
      meetingUrl: 'https://meet.example.test/other',
    })).status, 403)
    const attendanceStudent = await registerUser('attendance-student@example.test', 'student')
    assert.equal((await apiRequest(`/institutions/${institutionId}/members`, administrator.cookie, 'POST', {
      email: attendanceStudent.user.email,
      role: 'student',
    })).status, 201)
    assert.equal((await apiRequest(`/institutions/${institutionId}/classes/${classId}/students`, administrator.cookie, 'POST', {
      studentUserId: attendanceStudent.user.id,
    })).status, 201)
    const attendanceDate = '2026-11-28'
    assert.equal((await apiRequest('/attendance/sessions', teacher.cookie, 'POST', {
      classId,
      sessionDate: '2026-02-31',
      title: 'Class attendance',
    })).status, 400)
    const attendanceSessionResponse = await apiRequest('/attendance/sessions', teacher.cookie, 'POST', {
      classId,
      sessionDate: attendanceDate,
      title: 'Class attendance',
    })
    assert.equal(attendanceSessionResponse.status, 201)
    const attendanceSession = (await attendanceSessionResponse.json()).session
    const attendanceSessionDetails = await apiRequest(`/attendance/sessions/${attendanceSession.id}`, teacher.cookie)
    assert.equal(attendanceSessionDetails.status, 200)
    assert.deepEqual((await attendanceSessionDetails.json()).records, [])
    assert.equal((await apiRequest(`/attendance/sessions/${attendanceSession.id}`, classmate.cookie)).status, 403)
    const savedAttendanceRecords = await apiRequest(`/attendance/sessions/${attendanceSession.id}`, teacher.cookie, 'PATCH', {
      records: {
        [account.user.id]: { status: 'present', note: 'Checked at roll call.' },
        [classmate.user.id]: { status: 'absent', note: '' },
        [attendanceStudent.user.id]: { status: 'late' },
      },
    })
    assert.equal(savedAttendanceRecords.status, 200)
    assert.equal((await savedAttendanceRecords.json()).records.length, 3)
    assert.equal((await apiRequest(`/attendance/sessions/${attendanceSession.id}`, teacher.cookie, 'PATCH', { records: {} })).status, 400)
    assert.equal((await apiRequest(`/attendance/sessions/${attendanceSession.id}`, teacher.cookie, 'PATCH', {
      records: {
        [account.user.id]: { status: 'absent' },
        'not-enrolled': { status: 'present' },
      },
    })).status, 400)
    const afterRejectedAttendance = await apiRequest(`/attendance/sessions/${attendanceSession.id}`, teacher.cookie)
    assert.equal((await afterRejectedAttendance.json()).records.find((record) => record.student_user_id === account.user.id).status, 'present')
    const filteredAttendanceSessions = await apiRequest(`/attendance/sessions?classId=${classId}&sessionDate=${attendanceDate}`, teacher.cookie)
    assert.equal(filteredAttendanceSessions.status, 200)
    assert.equal((await filteredAttendanceSessions.json()).sessions[0].id, attendanceSession.id)
    assert.equal((await apiRequest(`/attendance/sessions?classId=${classId}&sessionDate=not-a-date`, teacher.cookie)).status, 400)
    assert.equal((await apiRequest(`/attendance/sessions/${attendanceSession.id}`, classmate.cookie, 'PATCH', {
      records: { [account.user.id]: { status: 'absent' } },
    })).status, 403)
    const attendanceDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    attendanceDatabase.prepare('UPDATE institution_online_classes SET starts_at = ? WHERE id = ?')
      .run(new Date(Date.now() - 60_000).toISOString(), scheduledClassPayload.session.id)
    attendanceDatabase.close()
    const studentSessions = await apiRequest('/online-classes', sessionCookie)
    assert.equal((await studentSessions.json()).sessions[0].title, 'Fractions review')
    const onlineSessionId = scheduledClassPayload.session.id
    assert.equal((await apiRequest(`/online-classes/${onlineSessionId}/attendance/start`, parent.cookie, 'POST')).status, 403)
    assert.equal((await apiRequest(`/online-classes/${onlineSessionId}/attendance/join`, sessionCookie, 'POST')).status, 409)
    assert.equal((await apiRequest(`/online-classes/${onlineSessionId}/attendance/start`, teacher.cookie, 'POST')).status, 200)
    assert.equal((await apiRequest(`/online-classes/${onlineSessionId}/attendance/join`, sessionCookie, 'POST')).status, 200)
    assert.equal((await apiRequest(`/online-classes/${onlineSessionId}/attendance/join`, classmate.cookie, 'POST')).status, 200)
    const seededAttendance = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    seededAttendance.prepare(`UPDATE institution_online_classes SET teacher_seconds = 1000, teacher_last_seen_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), onlineSessionId)
    seededAttendance.prepare(`UPDATE institution_online_class_attendance SET attended_seconds = ?, last_seen_at = ?
      WHERE session_id = ? AND student_user_id = ?`)
      .run(700, new Date().toISOString(), onlineSessionId, account.user.id)
    seededAttendance.prepare(`UPDATE institution_online_class_attendance SET attended_seconds = ?, last_seen_at = ?
      WHERE session_id = ? AND student_user_id = ?`)
      .run(200, new Date().toISOString(), onlineSessionId, classmate.user.id)
    seededAttendance.close()
    assert.equal((await apiRequest(`/online-classes/${onlineSessionId}/attendance/end`, teacher.cookie, 'POST')).status, 200)
    const attendanceReportResponse = await apiRequest(`/online-classes/${onlineSessionId}/attendance`, teacher.cookie)
    assert.equal(attendanceReportResponse.status, 200)
    const attendanceReport = await attendanceReportResponse.json()
    assert.deepEqual(attendanceReport.summary, {
      total_students: 3,
      fully_attended: 1,
      partially_attended: 1,
      did_not_attend: 1,
    })
    const exactlySeventyPercent = attendanceReport.attendance.find((student) => student.student_user_id === account.user.id)
    assert.equal(exactlySeventyPercent.status, 'fully_attended')
    assert.equal(exactlySeventyPercent.percentage, 70)
    const exactlyTwentyPercent = attendanceReport.attendance.find((student) => student.student_user_id === classmate.user.id)
    assert.equal(exactlyTwentyPercent.status, 'partially_attended')
    assert.equal(exactlyTwentyPercent.percentage, 20)
    assert.equal(attendanceReport.attendance.find((student) => student.student_user_id === attendanceStudent.user.id).status, 'did_not_attend')
    assert.equal((await apiRequest(`/online-classes/${onlineSessionId}/attendance`, sessionCookie)).status, 403)
    const attendanceNotification = (await apiRequest('/notifications', teacher.cookie).then((response) => response.json())).notifications
      .find((notification) => notification.resource_id === onlineSessionId)
    assert.match(attendanceNotification.body, /1 fully attended, 1 partially attended, 1 did not attend/)

    const catQuestions = [
      { prompt: 'Question one?', options: ['A', 'B', 'C', 'D'], answer: 1, explanation: '' },
      { prompt: 'Question two?', options: ['A', 'B', 'C', 'D'], answer: 0, explanation: '' },
      { prompt: 'Question three?', options: ['A', 'B', 'C', 'D'], answer: 3, explanation: '' },
    ]
    const createdCat = await apiRequest(`/classes/${classId}/cats`, teacher.cookie, 'POST', {
      title: 'Fractions CAT',
      subject: 'Mathematics',
      topic: 'Fractions',
      instructions: 'Choose one answer per question.',
      durationMinutes: 30,
      opensAt: new Date(Date.now() - 60_000).toISOString(),
      questions: catQuestions,
    })
    const createdCatPayload = await createdCat.json()
    assert.equal(createdCat.status, 201, JSON.stringify(createdCatPayload))
    const catId = createdCatPayload.assessment.id
    const questionBank = await apiRequest('/assessment-questions', teacher.cookie)
    assert.equal(questionBank.status, 200)
    assert.equal((await questionBank.json()).questions.filter((item) => item.prompt.startsWith('Question ')).length >= 3, true)
    assert.equal((await apiRequest('/assessment-questions', sessionCookie)).status, 403)
    const studentCats = await apiRequest('/student/class-cats', sessionCookie)
    assert.equal((await studentCats.json()).assessments[0].state, 'available')
    const unlinkedCats = await apiRequest('/student/class-cats', unlinkedStudent.cookie)
    assert.equal(unlinkedCats.status, 403)
    const startedCat = await apiRequest(`/class-cats/${catId}/start`, sessionCookie, 'POST')
    assert.equal(startedCat.status, 201)
    const startedCatPayload = await startedCat.json()
    const attemptId = startedCatPayload.attempt.id
    assert.equal('form_json' in startedCatPayload.attempt, false)
    assert.equal('answer' in startedCatPayload.attempt, false)
    const activeCatArchive = await apiRequest(`/class-cats/${catId}/archive`, teacher.cookie, 'PATCH', { archived: true })
    assert.equal(activeCatArchive.status, 409)
    const activeCat = await apiRequest(`/class-cat-attempts/${attemptId}`, sessionCookie)
    const activeCatPayload = await activeCat.json()
    assert.equal(activeCatPayload.assessment.questions.length, 3)
    assert.equal('answer' in activeCatPayload.assessment.questions[0], false)
    assert.equal(activeCatPayload.attempt.integrity.status, 'verified')
    assert.equal(activeCatPayload.attempt.integrity.coverage, 'in_progress')
    assert.deepEqual(activeCatPayload.attempt.integrity.events.map((event) => event.eventType), ['attempt_started'])
    assert.equal((await apiRequest(`/class-cat-attempts/${attemptId}`, classmate.cookie)).status, 404)
    const resumedCat = await apiRequest(`/class-cats/${catId}/start`, sessionCookie, 'POST')
    assert.equal((await resumedCat.json()).attempt.id, attemptId)
    const resumedCatForm = await apiRequest(`/class-cat-attempts/${attemptId}`, sessionCookie)
    assert.deepEqual((await resumedCatForm.json()).assessment.questions, activeCatPayload.assessment.questions)
    assert.equal((await apiRequest(`/class-cats/${catId}/attempts`, otherTeacher.cookie)).status, 403)
    assert.equal((await apiRequest(`/class-cats/${catId}/attempts/${account.user.id}`, teacher.cookie)).status, 409)
    assert.equal((await apiRequest(`/class-cats/${catId}/attempts`, sessionCookie)).status, 403)
    const expectedAnswerByPrompt = {
      'Question one?': 'B',
      'Question two?': 'A',
      'Question three?': 'D',
    }
    const savedAnswers = Object.fromEntries(activeCatPayload.assessment.questions.map((question, index) => [
      String(index),
      question.options.indexOf(expectedAnswerByPrompt[question.prompt]),
    ]))
    const savedCat = await apiRequest(`/class-cat-attempts/${attemptId}`, sessionCookie, 'PATCH', { answers: savedAnswers })
    assert.equal(savedCat.status, 200)
    const savedCatTrail = await apiRequest(`/class-cat-attempts/${attemptId}`, sessionCookie).then((response) => response.json())
    assert.ok(savedCatTrail.attempt.integrity.events.some((event) => event.eventType === 'answer_saved'))
    assert.equal(JSON.stringify(savedCatTrail.attempt.integrity.events).includes('Question one?'), false)
    const database = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    database.prepare("UPDATE timed_class_attempts SET started_at = datetime('now', '-31 minutes') WHERE id = ?").run(attemptId)
    database.close()
    let markedInBackground = null
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const markedDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'), { readOnly: true })
      markedInBackground = markedDatabase.prepare('SELECT submitted_at, score, original_score FROM timed_class_attempts WHERE id = ?').get(attemptId)
      markedDatabase.close()
      if (markedInBackground.submitted_at) break
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.ok(markedInBackground.submitted_at)
    assert.equal(markedInBackground.score, 3)
    assert.equal(markedInBackground.original_score, 3)
    const autoMarkedCat = await apiRequest(`/class-cat-attempts/${attemptId}`, sessionCookie)
    const markedCatPayload = await autoMarkedCat.json()
    const markedAttempt = markedCatPayload.attempt
    assert.ok(markedAttempt.submittedAt)
    assert.equal(markedAttempt.score, 3)
    assert.equal(markedCatPayload.attempt.integrity.status, 'verified')
    assert.equal(markedCatPayload.attempt.integrity.coverage, 'complete')
    assert.ok(markedCatPayload.attempt.integrity.events.some((event) => event.eventType === 'attempt_timed_out'))
    assert.equal(markedCatPayload.attempt.integrity.events.some((event) => event.eventType === 'attempt_submitted'), false)
    assert.match(markedCatPayload.attempt.integrity.limitations, /do not prove misconduct/)
    assert.ok(markedCatPayload.assessment.questions[0].answer !== undefined)
    const teacherCatAttempts = await apiRequest(`/class-cats/${catId}/attempts`, teacher.cookie)
    assert.equal(teacherCatAttempts.status, 200)
    assert.equal((await teacherCatAttempts.json()).attempts[0].score, 3)
    const teacherCatReview = await apiRequest(`/class-cats/${catId}/attempts/${account.user.id}`, teacher.cookie)
    assert.equal(teacherCatReview.status, 200)
    const teacherCatReviewPayload = await teacherCatReview.json()
    assert.equal(teacherCatReviewPayload.review.length, 3)
    assert.equal(teacherCatReviewPayload.review.every((item) => item.correct), true)
    assert.equal(teacherCatReviewPayload.integrity.status, 'verified')
    assert.ok(teacherCatReviewPayload.integrity.events.some((event) => event.eventType === 'teacher_reviewed'))
    assert.equal((await apiRequest(`/class-cats/${catId}/attempts/${account.user.id}/ai-mark`, teacher.cookie, 'POST', { confirmedAiProcessing: false })).status, 400)
    assert.equal((await apiRequest(`/class-cats/${catId}/attempts/${account.user.id}/ai-mark`, teacher.cookie, 'POST', { confirmedAiProcessing: true })).status, 409)
    assert.equal((await apiRequest(`/class-cats/${catId}/attempts/${account.user.id}/ai-mark`, otherTeacher.cookie, 'POST', { confirmedAiProcessing: true })).status, 404)
    assert.equal((await apiRequest(`/class-cats/${catId}/attempts/${account.user.id}`, otherTeacher.cookie)).status, 403)
    const createdAppeal = await apiRequest(`/class-cat-attempts/${attemptId}/appeal`, sessionCookie, 'POST', {
      reason: 'Please check the last response.',
    })
    assert.equal(createdAppeal.status, 201)
    const appealId = (await createdAppeal.json()).appeal.id
    const studentAppealTrail = await apiRequest(`/class-cat-attempts/${attemptId}`, sessionCookie).then((response) => response.json())
    assert.ok(studentAppealTrail.attempt.integrity.events.some((event) => event.eventType === 'appeal_opened'))
    assert.equal((await apiRequest('/assessment-appeals/mine', sessionCookie).then((response) => response.json())).appeals.length, 1)
    assert.equal((await apiRequest('/assessment-appeals/mine', classmate.cookie).then((response) => response.json())).appeals.length, 0)
    assert.equal((await apiRequest('/assessment-appeals', teacher.cookie).then((response) => response.json())).appeals.length, 1)
    assert.equal((await apiRequest(`/assessment-appeals/${appealId}`, otherTeacher.cookie, 'POST', { status: 'declined', resolution: 'Not your class.' })).status, 403)
    const reviewAppeal = await apiRequest(`/assessment-appeals/${appealId}`, teacher.cookie, 'POST', {
      status: 'under_review',
      resolution: 'Checking the submitted work.',
    })
    assert.equal(reviewAppeal.status, 200)
    const pendingAppealTrail = await apiRequest(`/class-cat-attempts/${attemptId}`, sessionCookie).then((response) => response.json())
    assert.equal(pendingAppealTrail.attempt.score, 3)
    assert.ok(pendingAppealTrail.attempt.integrity.events.some((event) => event.eventType === 'appeal_decision' && event.details.status === 'under_review'))
    const resolveAppeal = await apiRequest(`/assessment-appeals/${appealId}`, teacher.cookie, 'POST', {
      status: 'resolved',
      revisionScore: 2,
      resolution: 'One response was mis-keyed.',
    })
    assert.equal(resolveAppeal.status, 200)
    const finalReview = await apiRequest(`/class-cats/${catId}/attempts/${account.user.id}`, teacher.cookie)
    const finalReviewPayload = await finalReview.json()
    const finalReviewAttempt = finalReviewPayload.attempt
    assert.equal(finalReviewAttempt.originalScore, 3)
    assert.equal(finalReviewAttempt.revisedScore, 2)
    assert.equal(finalReviewPayload.integrity.status, 'verified')
    assert.equal(finalReviewPayload.integrity.events.filter((event) => event.eventType === 'appeal_decision').length, 2)
    const revisedCatSummary = (await apiRequest('/student/class-cats', sessionCookie).then((response) => response.json())).assessments
      .find((assessment) => assessment.id === catId)
    assert.equal(revisedCatSummary.score, 2)
    const appealDecisionsDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'), { readOnly: true })
    assert.equal(appealDecisionsDatabase.prepare('SELECT COUNT(*) AS count FROM assessment_appeal_decisions WHERE appeal_id = ?').get(appealId).count, 2)
    const revisedMarks = appealDecisionsDatabase.prepare('SELECT score, original_score, revised_score FROM timed_class_attempts WHERE id = ?').get(attemptId)
    appealDecisionsDatabase.close()
    assert.deepEqual({ ...revisedMarks }, { score: 3, original_score: 3, revised_score: 2 })
    const duplicateSubmit = await apiRequest(`/class-cat-attempts/${attemptId}/submit`, sessionCookie, 'POST')
    assert.equal(duplicateSubmit.status, 200)
    assert.equal((await apiRequest('/teacher/class-cats', teacher.cookie).then((response) => response.json())).assessments[0].completed_attempts, 1)
    assert.equal((await apiRequest(`/class-cats/${catId}/archive`, teacher.cookie, 'PATCH', { archived: true })).status, 200)
    assert.equal((await apiRequest('/student/class-cats', sessionCookie).then((response) => response.json())).assessments.some((assessment) => assessment.id === catId), false)
    assert.equal((await apiRequest('/teacher/class-cats', teacher.cookie).then((response) => response.json())).assessments.some((assessment) => assessment.id === catId), false)
    const archivedCatList = await apiRequest('/teacher/class-cats?includeArchived=1', teacher.cookie)
    assert.ok((await archivedCatList.json()).assessments.some((assessment) => assessment.id === catId && assessment.archived_at))
    assert.equal((await apiRequest(`/class-cats/${catId}/archive`, teacher.cookie, 'PATCH', { archived: false })).status, 200)
    assert.equal((await apiRequest('/student/class-cats', sessionCookie).then((response) => response.json())).assessments.some((assessment) => assessment.id === catId), true)
    const eventDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    assert.throws(
      () => eventDatabase.prepare('UPDATE assessment_attempt_events SET details_json = ? WHERE attempt_id = ? AND sequence_no = 1').run('{}', attemptId),
      /append-only/,
    )
    assert.throws(
      () => eventDatabase.prepare('DELETE FROM assessment_attempt_events WHERE attempt_id = ? AND sequence_no = 1').run(attemptId),
      /append-only/,
    )
    eventDatabase.exec('DROP TRIGGER assessment_attempt_events_no_update')
    eventDatabase.prepare('UPDATE assessment_attempt_events SET details_json = ? WHERE attempt_id = ? AND sequence_no = 1')
      .run(JSON.stringify({ altered: true }), attemptId)
    eventDatabase.close()
    const alteredTrail = await apiRequest(`/class-cat-attempts/${attemptId}`, sessionCookie).then((response) => response.json())
    assert.equal(alteredTrail.attempt.integrity.status, 'tampered')
    assert.equal((await apiRequest(`/class-cats/${catId}/start`, unlinkedStudent.cookie, 'POST')).status, 403)
    const circuitImageResponse = await uploadAsset(teacher.cookie, 'circuit.png', 'image/png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]))
    assert.equal(circuitImageResponse.status, 201)
    const circuitImage = (await circuitImageResponse.json()).asset
    const mixedCatResponse = await apiRequest(`/classes/${classId}/cats`, teacher.cookie, 'POST', {
      title: 'Mixed question CAT',
      subject: 'Physics',
      topic: 'Circuits',
      instructions: 'Complete each question.',
      durationMinutes: 30,
      opensAt: new Date(Date.now() - 60_000).toISOString(),
      questions: [
        { type: 'matching', prompt: 'Match the circuit symbols.', imageAssetId: circuitImage.id, options: ['Resistor', 'Cell', 'Switch'], pairs: [{ prompt: 'Symbol A', answer: 0 }, { prompt: 'Symbol B', answer: 2 }] },
        { type: 'true-false', prompt: 'Current is measured in amperes.', answer: true },
        { type: 'short-answer', prompt: 'What is the unit of resistance?', answer: 'Ohm' },
      ],
    })
    assert.equal(mixedCatResponse.status, 201)
    const mixedCat = (await mixedCatResponse.json()).assessment
    const mixedAttemptResponse = await apiRequest(`/class-cats/${mixedCat.id}/start`, sessionCookie, 'POST')
    assert.equal(mixedAttemptResponse.status, 201)
    const mixedAttemptId = (await mixedAttemptResponse.json()).attempt.id
    const mixedAttempt = await apiRequest(`/class-cat-attempts/${mixedAttemptId}`, sessionCookie)
    const mixedAttemptPayload = await mixedAttempt.json()
    assert.deepEqual(mixedAttemptPayload.assessment.questions.map((question) => question.type).sort(), ['matching', 'short-answer', 'true-false'])
    const mixedQuestions = mixedAttemptPayload.assessment.questions
    const matchingIndex = mixedQuestions.findIndex((question) => question.type === 'matching')
    assert.equal(mixedQuestions[matchingIndex].pairs.some((pair) => 'answer' in pair), false)
    const mixedAnswers = Object.fromEntries(mixedQuestions.map((question, index) => [
      String(index),
      question.type === 'matching'
        ? question.pairs.map((pair) => question.options.indexOf(pair.prompt === 'Symbol A' ? 'Resistor' : 'Switch'))
        : question.type === 'true-false' ? true : 'ohm',
    ]))
    assert.equal((await apiRequest(`/learning-assets/${circuitImage.id}`, sessionCookie)).status, 200)
    assert.equal((await apiRequest(`/class-cat-attempts/${mixedAttemptId}`, sessionCookie, 'PATCH', { answers: { [matchingIndex]: 'wrong' } })).status, 400)
    assert.equal((await apiRequest(`/class-cat-attempts/${mixedAttemptId}`, sessionCookie, 'PATCH', { answers: mixedAnswers })).status, 200)
    const mixedCatResult = await apiRequest(`/class-cat-attempts/${mixedAttemptId}/submit`, sessionCookie, 'POST')
    assert.equal((await mixedCatResult.json()).score, 3)
    const retainedAttemptResponse = await apiRequest(`/class-cats/${mixedCat.id}/start`, classmate.cookie, 'POST')
    assert.equal(retainedAttemptResponse.status, 201)
    const retainedAttemptId = (await retainedAttemptResponse.json()).attempt.id
    const retentionDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    assert.equal(retentionDatabase.prepare('SELECT COUNT(*) AS count FROM assessment_attempt_events WHERE attempt_id = ?').get(retainedAttemptId).count, 1)
    assert.throws(
      () => retentionDatabase.prepare('DELETE FROM assessment_attempt_events WHERE attempt_id = ?').run(retainedAttemptId),
      /append-only/,
    )
    retentionDatabase.prepare('DELETE FROM timed_class_attempts WHERE id = ?').run(retainedAttemptId)
    assert.equal(retentionDatabase.prepare('SELECT COUNT(*) AS count FROM assessment_attempt_events WHERE attempt_id = ?').get(retainedAttemptId).count, 0)
    retentionDatabase.close()

    const progressDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    progressDatabase.prepare('INSERT INTO subjects (id, user_id, name) VALUES (?, ?, ?)').run('progress-subject', account.user.id, 'Mathematics')
    progressDatabase.prepare(`
      INSERT INTO assessments (id, user_id, subject_id, title, topic, difficulty, duration_minutes, questions_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run('progress-assessment', account.user.id, 'progress-subject', 'Fractions practice', 'Fractions', 'Foundational', 15, '[]')
    progressDatabase.prepare(`
      INSERT INTO attempts (id, assessment_id, user_id, score, total, submitted_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).run('progress-attempt', 'progress-assessment', account.user.id, 4, 5)
    progressDatabase.prepare('INSERT INTO learning_topics (id, subject_id, name) VALUES (?, ?, ?)').run('progress-topic', 'progress-subject', 'Fractions')
    progressDatabase.prepare(`
      INSERT INTO learner_mastery (id, user_id, subject_id, topic_id, mastery_score, attempts)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('progress-mastery', account.user.id, 'progress-subject', 'progress-topic', 80, 1)
    progressDatabase.prepare('INSERT INTO learning_topics (id, subject_id, name, objective) VALUES (?, ?, ?, ?)')
      .run('foundation-topic', 'progress-subject', 'Number sense', 'Review number relationships')
    progressDatabase.prepare('INSERT INTO learning_topics (id, subject_id, name, prerequisite_topic_id, objective) VALUES (?, ?, ?, ?, ?)')
      .run('support-topic', 'progress-subject', 'Fraction operations', 'foundation-topic', 'Add and subtract fractions')
    progressDatabase.prepare(`
      INSERT INTO learner_mastery (id, user_id, subject_id, topic_id, mastery_score, attempts)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('foundation-mastery', account.user.id, 'progress-subject', 'foundation-topic', 55, 2)
    progressDatabase.prepare(`
      INSERT INTO learner_mastery (id, user_id, subject_id, topic_id, mastery_score, attempts)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('support-mastery', account.user.id, 'progress-subject', 'support-topic', 22, 1)
    progressDatabase.close()

    const singleAttemptSupport = await apiRequest('/teacher/command-centre', teacher.cookie).then((response) => response.json())
    assert.equal(singleAttemptSupport.summary.supportPromptCount, 0)
    assert.equal((await apiRequest('/learning/plan', '')).status, 401)
    const learningPlanResponse = await apiRequest('/learning/plan', sessionCookie)
    assert.equal(learningPlanResponse.status, 200)
    const learningPlan = await learningPlanResponse.json()
    assert.equal(learningPlan.recommendations[0].topic, 'Number sense')
    const blockedRecommendation = learningPlan.recommendations.find((item) => item.topic === 'Fraction operations')
    assert.equal(blockedRecommendation.prerequisiteBlocked, true)
    assert.equal(blockedRecommendation.prerequisite.topic, 'Number sense')
    assert.equal(blockedRecommendation.nextAction, 'Review Number sense first')

    const repeatMasteryDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    repeatMasteryDatabase.prepare('UPDATE learner_mastery SET attempts = 3 WHERE id = ?').run('support-mastery')
    repeatMasteryDatabase.close()
    const teacherProgress = await apiRequest(`/teacher/students/${account.user.id}/progress`, teacher.cookie)
    assert.equal(teacherProgress.status, 200)
    const learnerReport = await teacherProgress.json()
    assert.equal(learnerReport.learner.id, account.user.id)
    assert.equal(learnerReport.metrics.completedAssessments, 3)
    assert.equal(learnerReport.metrics.averageScore, 82)
    assert.ok(learnerReport.recentResults.some((result) => result.title === 'Fractions practice'))
    assert.ok(learnerReport.recentResults.some((result) => result.title === 'Fractions CAT' && result.score === 2))
    assert.ok(learnerReport.mastery.some((item) => item.topic === 'Fractions'))
    assert.equal((await apiRequest(`/teacher/students/${unlinkedStudent.user.id}/progress`, teacher.cookie)).status, 403)
    const supportOverview = await apiRequest('/teacher/command-centre', teacher.cookie).then((response) => response.json())
    assert.equal(supportOverview.summary.supportPromptCount, 1)
    assert.equal(supportOverview.supportPrompts.length, 1)
    assert.deepEqual({
      studentUserId: supportOverview.supportPrompts[0].student_user_id,
      classId: supportOverview.supportPrompts[0].class_id,
      topic: supportOverview.supportPrompts[0].topic,
      mastery: supportOverview.supportPrompts[0].mastery_score,
      attempts: supportOverview.supportPrompts[0].attempts,
    }, {
      studentUserId: account.user.id,
      classId: assignedClassId,
      topic: 'Fraction operations',
      mastery: 22,
      attempts: 3,
    })
    assert.equal(supportOverview.supportPrompts[0].source, 'learner_mastery')
    assert.match(supportOverview.supportPrompts[0].recommended_follow_up, /review recent work/i)
    assert.equal('riskScore' in supportOverview.supportPrompts[0], false)
    const otherTeacherSupport = await apiRequest('/teacher/command-centre', otherTeacher.cookie).then((response) => response.json())
    assert.equal(otherTeacherSupport.supportPrompts.some((prompt) => prompt.student_user_id === account.user.id), false)

    const invitationResponse = await apiRequest('/guardian/invitations', sessionCookie, 'POST', {
      institutionId,
      guardianEmail: parent.user.email,
    })
    assert.equal(invitationResponse.status, 201)
    const invitationId = (await invitationResponse.json()).invitationId
    const wrongGuardianResponse = await apiRequest(`/guardian/invitations/${invitationId}`, teacher.cookie, 'POST', { accepted: true })
    assert.equal(wrongGuardianResponse.status, 404)
    const acceptedInvitation = await apiRequest(`/guardian/invitations/${invitationId}`, parent.cookie, 'POST', { accepted: true })
    assert.equal(acceptedInvitation.status, 200)
    const parentLinks = await apiRequest('/guardian/invitations', parent.cookie)
    assert.equal((await parentLinks.json()).links.length, 1)
    const parentProgress = await apiRequest(`/guardian/students/${account.user.id}/progress`, parent.cookie)
    assert.equal(parentProgress.status, 200)
    const guardianReport = await parentProgress.json()
    assert.equal(guardianReport.learner.id, account.user.id)
    assert.equal(guardianReport.metrics.averageScore, 82)
    assert.equal((await apiRequest(`/guardian/students/${unlinkedStudent.user.id}/progress`, parent.cookie)).status, 403)

    const parentRecipients = await apiRequest(`/teacher/parent-messages?classId=${classId}`, teacher.cookie)
    assert.equal(parentRecipients.status, 200)
    const recipient = (await parentRecipients.json()).recipients.find((item) => item.student_user_id === account.user.id && item.guardian_user_id === parent.user.id)
    assert.ok(recipient)
    const parentMessageDraft = await apiRequest('/teacher/parent-messages', teacher.cookie, 'POST', {
      classId,
      studentUserId: account.user.id,
      guardianUserId: parent.user.id,
      subject: 'Progress update',
      message: 'A short update for the family.',
    })
    assert.equal(parentMessageDraft.status, 201)
    const parentMessageId = (await parentMessageDraft.json()).message.id
    assert.equal((await apiRequest(`/teacher/parent-messages/${parentMessageId}`, teacher.cookie, 'PATCH', {})).status, 400)
    assert.equal((await apiRequest(`/teacher/parent-messages/${parentMessageId}`, teacher.cookie, 'PATCH', { send: true })).status, 200)
    const parentInbox = await apiRequest('/guardian/messages', parent.cookie)
    assert.equal(parentInbox.status, 200)
    assert.ok((await parentInbox.json()).messages.some((item) => item.id === parentMessageId))
    assert.equal((await apiRequest('/guardian/messages', teacher.cookie)).status, 403)

    const pulseResponse = await apiRequest('/classroom-pulses', teacher.cookie, 'POST', {
      classId, prompt: 'How confident are you?', options: ['Confident', 'Need help'],
    })
    assert.equal(pulseResponse.status, 201)
    const pulseId = (await pulseResponse.json()).pulse.id
    const activePulses = await apiRequest('/classroom-pulses/active', sessionCookie)
    assert.equal(activePulses.status, 200)
    assert.ok((await activePulses.json()).pulses.some((item) => item.id === pulseId))
    assert.equal((await apiRequest(`/classroom-pulses/${pulseId}/respond`, sessionCookie, 'POST', { optionIndex: 1 })).status, 201)
    assert.equal((await apiRequest(`/classroom-pulses/${pulseId}/respond`, sessionCookie, 'POST', { optionIndex: 1 })).status, 409)
    const teacherPulseList = await apiRequest(`/classroom-pulses?classId=${classId}`, teacher.cookie)
    assert.equal((await teacherPulseList.json()).pulses.find((item) => item.id === pulseId).counts[1], 1)
    assert.equal((await apiRequest(`/classroom-pulses/${pulseId}`, teacher.cookie, 'PATCH', {})).status, 200)

    const growthEntryResponse = await apiRequest('/teacher/professional-growth', teacher.cookie, 'POST', {
      institutionId, entryType: 'goal', title: 'Reflective teaching', content: 'Review learner feedback monthly.',
    })
    assert.equal(growthEntryResponse.status, 201)
    const growthEntry = (await growthEntryResponse.json()).entry
    const growthEntries = await apiRequest('/teacher/professional-growth', teacher.cookie)
    assert.ok((await growthEntries.json()).entries.some((item) => item.id === growthEntry.id))
    const completedGrowthEntry = await apiRequest(`/teacher/professional-growth/${growthEntry.id}`, teacher.cookie, 'PATCH', {
      baseRevision: growthEntry.revision, status: 'completed',
    })
    assert.equal((await completedGrowthEntry.json()).entry.status, 'completed')

    const resourceResponse = await apiRequest('/teacher/shared-resources', teacher.cookie, 'POST', {
      institutionId, title: 'Fractions worksheet', resourceType: 'worksheet',
      description: 'Practice equivalent fractions.', content: '1. Compare 1/2 and 2/4.',
    })
    assert.equal(resourceResponse.status, 201)
    const resourceId = (await resourceResponse.json()).resource.id
    assert.equal((await apiRequest(`/teacher/shared-resources?institutionId=${institutionId}`, teacher.cookie)).status, 200)
    assert.equal((await apiRequest(`/teacher/shared-resources/${resourceId}/publish`, teacher.cookie, 'POST')).status, 200)
    const resourceVersions = await apiRequest(`/teacher/shared-resources/${resourceId}/versions`, teacher.cookie)
    assert.equal((await resourceVersions.json()).versions.length, 2)

    const labCatalog = await apiRequest(`/teacher/lab-catalog?institutionId=${institutionId}`, teacher.cookie)
    assert.equal(labCatalog.status, 200)
    const labDefinition = (await labCatalog.json()).definitions[0]
    assert.ok(labDefinition)
    const catalogueVersionDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    catalogueVersionDatabase.prepare(`INSERT INTO education_curriculum_versions
      (id, framework_id, version_code, name, status)
      VALUES ('api-cbe-framework-version', 'framework-cbe', 'API-TEST-CBE', 'API test CBE version', 'active')`).run()
    catalogueVersionDatabase.prepare(`INSERT INTO education_curriculum_versions
      (id, framework_id, version_code, name, status)
      VALUES ('api-legacy-framework-version', 'framework-844', 'API-TEST-LEGACY', 'API test legacy version', 'active')`).run()
    catalogueVersionDatabase.close()
    const mismatchedFrameworkCatalogue = await apiRequest('/practical-catalogues', administrator.cookie, 'POST', {
      institutionId, curriculumId: 'kenya-cbe-curriculum', curriculumVersionId: 'api-legacy-framework-version',
      educationPathway: 'cbe', catalogueCode: 'TEST-CBE-MISMATCH',
      title: 'Mismatched framework catalogue',
    })
    assert.equal(mismatchedFrameworkCatalogue.status, 400)
    const practicalCatalogueResponse = await apiRequest('/practical-catalogues', administrator.cookie, 'POST', {
      institutionId, curriculumId: 'kenya-cbe-curriculum', curriculumVersionId: 'api-cbe-framework-version',
      educationPathway: 'cbe', catalogueCode: 'TEST-CBE-PRACTICALS',
      title: 'Test CBE practical catalogue',
    })
    assert.equal(practicalCatalogueResponse.status, 201)
    const practicalCatalogueId = (await practicalCatalogueResponse.json()).catalogue.id
    assert.equal((await apiRequest(`/practical-catalogues/${practicalCatalogueId}`, teacher.cookie, 'PATCH', {
      status: 'published',
    })).status, 403)
    assert.equal((await apiRequest(`/practical-catalogues/${practicalCatalogueId}`, administrator.cookie, 'PATCH', {
      status: 'published',
    })).status, 200)
    assert.equal((await apiRequest('/teacher/practicals', teacher.cookie)).status, 400)
    const practicalDraftResponse = await apiRequest('/teacher/practicals', teacher.cookie, 'POST', {
      classId, catalogueId: practicalCatalogueId, title: 'Compare sample behaviour',
      summary: 'Record a simulated observation and explain the result.',
      subjectCode: 'SCI', subjectName: 'Science', gradeOrProgramme: 'Class 4',
      topic: 'Observations', laboratoryDefinitionId: labDefinition.id,
      objectives: ['Record an observation.'], apparatus: ['Virtual apparatus'],
      hazards: ['The activity uses a computer simulation.'],
      safetyPrecautions: ['Do not handle real materials without teacher supervision.'],
      ppe: ['Follow the teacher laboratory safety instructions.'],
      procedure: ['Open the virtual laboratory.', 'Record the observed change.'],
      reportRequirements: ['Include an observation and conclusion.'],
    })
    assert.equal(practicalDraftResponse.status, 201, await practicalDraftResponse.clone().text())
    const practicalDraft = (await practicalDraftResponse.json()).practical
    assert.equal(practicalDraft.status, 'draft')
    assert.equal((await apiRequest(`/practicals/${practicalDraft.id}`, sessionCookie)).status, 404)
    const practicalSourceResponse = await apiRequest(`/teacher/practicals/${practicalDraft.id}/sources`, teacher.cookie, 'POST', {
      sourceKind: 'academic_reference', documentTitle: 'Teacher-selected background reference',
      sourceUrl: 'https://example.org/practical-reference', sourceReference: 'Relevant section',
    })
    assert.equal(practicalSourceResponse.status, 201)
    const practicalSourceId = (await practicalSourceResponse.json()).source.id
    assert.equal((await apiRequest(`/teacher/practicals/${practicalDraft.id}/submit`, teacher.cookie, 'POST', {})).status, 200)
    assert.equal((await apiRequest(`/practicals/revisions/${practicalDraft.id}/review`, teacher.cookie, 'POST', {
      decision: 'approve',
    })).status, 403)
    const sourcePermissionCheck = await apiRequest(`/practical-sources/${practicalSourceId}/verification`, administrator.cookie, 'POST', {
      verificationStatus: 'verified', permissionStatus: 'restricted',
    })
    assert.equal(sourcePermissionCheck.status, 200)
    assert.equal((await apiRequest(`/practicals/revisions/${practicalDraft.id}/review`, administrator.cookie, 'POST', {
      decision: 'approve',
    })).status, 409)
    assert.equal((await apiRequest(`/practical-sources/${practicalSourceId}/verification`, administrator.cookie, 'POST', {
      verificationStatus: 'verified', permissionStatus: 'reference_only',
    })).status, 200)
    assert.equal((await apiRequest(`/practicals/revisions/${practicalDraft.id}/review`, administrator.cookie, 'POST', {
      decision: 'approve',
    })).status, 200)
    const publishedPractical = await apiRequest(`/practicals/revisions/${practicalDraft.id}/review`, administrator.cookie, 'POST', {
      decision: 'publish',
    })
    assert.equal(publishedPractical.status, 200)
    const discoveredPracticals = await apiRequest(`/practicals?institutionId=${institutionId}`, sessionCookie)
    assert.ok((await discoveredPracticals.json()).practicals.some((item) => item.revision_id === practicalDraft.id))
    assert.equal((await apiRequest(`/practicals/${practicalDraft.id}`, sessionCookie)).status, 200)
    const labAssignmentResponse = await apiRequest('/teacher/lab-assignments', teacher.cookie, 'POST', {
      classId, laboratoryDefinitionId: labDefinition.id, title: 'Guided practical',
      instructions: 'Record one observation.', procedure: ['Run the virtual experiment.', 'Write down what changed.'],
      rubric: ['Observation is clear.'], practicalRevisionId: practicalDraft.id,
      assistanceMode: 'controlled_exam', examRestricted: true, maxAttempts: 1, allowReset: false, examDurationMinutes: 45,
    })
    assert.equal(labAssignmentResponse.status, 201)
    const labAssignment = (await labAssignmentResponse.json()).assignment
    const labAssignmentId = labAssignment.id
    assert.equal(labAssignment.practical_revision_id, practicalDraft.id)
    assert.equal(labAssignment.assistance_mode, 'controlled_exam')
    assert.equal(labAssignment.exam_restricted, 1)
    assert.equal(labAssignment.max_attempts, 1)
    assert.equal(labAssignment.allow_reset, 0)
    assert.equal(labAssignment.exam_duration_minutes, 45)
    assert.equal((await apiRequest(`/teacher/lab-assignments/${labAssignmentId}`, teacher.cookie, 'PATCH', { status: 'published' })).status, 200)
    const labCoverage = await apiRequest(`/teacher/lab-coverage?classId=${classId}`, teacher.cookie)
    assert.equal(labCoverage.status, 200)
    assert.equal((await labCoverage.json()).summary.published_assignments, 1)
    const studentLabAssignments = await apiRequest('/laboratories/assignments', sessionCookie)
    assert.ok((await studentLabAssignments.json()).assignments.some((item) => item.id === labAssignmentId))
    const practicalVersionDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    practicalVersionDatabase.prepare(`INSERT INTO practical_revisions
      (id, activity_id, revision, status, title, procedure_json, laboratory_definition_id, author_user_id)
      VALUES ('practical-revision-next', ?, 2, 'draft', 'Next practical version', '[]', ?, ?)`)
      .run(practicalDraft.activity_id, labDefinition.id, teacher.user.id)
    practicalVersionDatabase.prepare("UPDATE practical_revisions SET status = 'archived' WHERE id = ?").run(practicalDraft.id)
    practicalVersionDatabase.prepare("UPDATE practical_revisions SET status = 'published' WHERE id = 'practical-revision-next'").run()
    practicalVersionDatabase.close()
    const assignedLabSession = await apiRequest('/laboratories/sessions', sessionCookie, 'POST', { teacherLabAssignmentId: labAssignmentId })
    assert.equal(assignedLabSession.status, 201, await assignedLabSession.clone().text())
    const assignedSession = (await assignedLabSession.json()).session
    const assignedSessionId = assignedSession.id
    assert.equal(assignedSession.practical_revision_id, practicalDraft.id)
    assert.equal(assignedSession.assistance_mode, 'controlled_exam')
    assert.equal(assignedSession.exam_restricted, 1)
    assert.equal(assignedSession.attempt_number, 1)
    assert.ok(assignedSession.exam_started_at)
    assert.ok(assignedSession.exam_ends_at)
    const savedSimulationState = await apiRequest(`/laboratories/sessions/${assignedSessionId}/state`, sessionCookie, 'PUT', {
      state: { lab: 'chemistry', volumeMl: 12.5, paused: false },
    })
    assert.equal(savedSimulationState.status, 200)
    assert.equal((await apiRequest(`/laboratories/sessions/${assignedSessionId}/state`, sessionCookie)).status, 200)
    assert.equal((await apiRequest(`/laboratories/sessions/${assignedSessionId}/instructor`, sessionCookie, 'POST', {
      question: 'Explain this titration observation.',
      state: { lab: 'chemistry', volumeMl: 12.5 },
    })).status, 403)
    assert.equal((await apiRequest('/laboratories/sessions', sessionCookie, 'POST', { teacherLabAssignmentId: labAssignmentId })).status, 409)
    const invalidLabReport = await apiRequest(`/laboratories/sessions/${assignedSessionId}/report`, sessionCookie, 'PUT', {
      report: { aim: 'Test linkage.', measurementIds: [labEntryId] },
    })
    assert.equal(invalidLabReport.status, 400)
    const savedLabReport = await apiRequest(`/laboratories/sessions/${assignedSessionId}/report`, sessionCookie, 'PUT', {
      report: {
        aim: 'Observe the change in the virtual practical.',
        method: 'Follow the published procedure.',
        observations: ['A visible change followed the adjustment.'],
        results: ['The change was recorded in the simulator.'],
        conclusion: 'The result supports the recorded observation.',
        references: [],
        measurementIds: [],
      },
    })
    assert.equal(savedLabReport.status, 200)
    const labReportId = (await savedLabReport.json()).report.id
    assert.equal((await apiRequest(`/laboratories/sessions/${assignedSessionId}/report`, classmate.cookie)).status, 404)
    assert.equal((await apiRequest(`/laboratories/sessions/${assignedSessionId}/report/submit`, sessionCookie, 'POST', {})).status, 200)
    const labReflection = await apiRequest(`/laboratories/sessions/${assignedSessionId}/evidence`, sessionCookie, 'POST', {
      clientEntryId: '4a01a26d-7f28-48bd-8709-4051a7ef62b9',
      title: 'Guided practical', observation: 'The result changed after the adjustment.', conclusion: '',
    })
    assert.equal(labReflection.status, 201)
    assert.equal((await apiRequest(`/laboratories/sessions/${assignedSessionId}`, sessionCookie, 'PATCH', { status: 'submitted' })).status, 200)
    assert.equal((await apiRequest(`/laboratories/sessions/${assignedSessionId}`, classmate.cookie)).status, 404)
    const labReportsResponse = await apiRequest(`/teacher/lab-assignments/${labAssignmentId}/reports`, teacher.cookie)
    assert.equal(labReportsResponse.status, 200)
    assert.equal((await labReportsResponse.json()).reports.find((item) => item.id === labReportId).student_user_id, account.user.id)
    assert.equal((await apiRequest(`/teacher/lab-reports/${labReportId}/review`, classmate.cookie, 'POST', {
      decision: 'verified',
    })).status, 403)
    assert.equal((await apiRequest(`/teacher/lab-reports/${labReportId}/review`, teacher.cookie, 'POST', {
      decision: 'verified', feedback: 'Clear report.',
    })).status, 200)
    const labSubmissionsResponse = await apiRequest(`/teacher/lab-assignments/${labAssignmentId}/submissions`, teacher.cookie)
    assert.equal(labSubmissionsResponse.status, 200)
    const labSubmission = (await labSubmissionsResponse.json()).submissions[0]
    assert.equal(labSubmission.student_user_id, account.user.id)
    assert.equal((await apiRequest(`/teacher/lab-assignments/${labAssignmentId}/submissions`, classmate.cookie)).status, 403)
    assert.equal((await apiRequest(`/teacher/lab-evidence/${labSubmission.evidence_id}/review`, teacher.cookie, 'POST', {
      decision: 'needs_revision',
    })).status, 400)
    const labRevision = await apiRequest(`/teacher/lab-evidence/${labSubmission.evidence_id}/review`, teacher.cookie, 'POST', {
      decision: 'needs_revision', feedback: 'Explain why the endpoint colour changed.',
    })
    assert.equal(labRevision.status, 200)
    const labVerified = await apiRequest(`/teacher/lab-evidence/${labSubmission.evidence_id}/review`, teacher.cookie, 'POST', {
      decision: 'verified', feedback: 'Clear observation and conclusion.',
    })
    assert.equal(labVerified.status, 200)
    const immutableLabReviews = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    const labReviewId = immutableLabReviews.prepare('SELECT id FROM teacher_lab_evidence_reviews WHERE evidence_id = ? ORDER BY rowid DESC LIMIT 1')
      .get(labSubmission.evidence_id).id
    assert.throws(() => immutableLabReviews.prepare('UPDATE teacher_lab_evidence_reviews SET feedback = ? WHERE id = ?')
      .run('Changed history', labReviewId), /append-only/i)
    assert.throws(() => immutableLabReviews.prepare('DELETE FROM teacher_lab_evidence_reviews WHERE id = ?')
      .run(labReviewId), /append-only/i)
    immutableLabReviews.close()
    const reviewedLabSessions = await apiRequest('/laboratories/sessions', sessionCookie)
    const reviewedLabEvidence = (await reviewedLabSessions.json()).sessions
      .find((item) => item.id === assignedSessionId).evidence[0]
    assert.equal(reviewedLabEvidence.evidence_status, 'verified')
    assert.equal(reviewedLabEvidence.latest_review_feedback, 'Clear observation and conclusion.')
    const verifiedPracticalEvidence = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    assert.equal(verifiedPracticalEvidence.prepare(`SELECT COUNT(*) AS count FROM learner_evidence
      WHERE user_id = ? AND evidence_type = 'practical' AND source_id = ? AND evidence_status = 'verified'`)
      .get(account.user.id, assignedSessionId).count, 1)
    verifiedPracticalEvidence.close()

    const portfolioReviewImageResponse = await uploadAsset(sessionCookie, 'water-sample-photo.jpg', 'image/jpeg', Buffer.from([255, 216, 255, 1]))
    assert.equal(portfolioReviewImageResponse.status, 201)
    const portfolioReviewImage = (await portfolioReviewImageResponse.json()).asset
    const portfolioReviewEntryResponse = await apiRequest('/portfolios', sessionCookie, 'POST', {
      institutionId, title: 'Water quality study', description: 'Compared local water samples.',
      reflection: 'I learned to control the test conditions.', assetIds: [portfolioReviewImage.id], submit: true,
    })
    assert.equal(portfolioReviewEntryResponse.status, 201)
    const portfolioId = (await portfolioReviewEntryResponse.json()).portfolio.id
    const teacherPortfolioQueue = await apiRequest(`/teacher/portfolio-reviews?classId=${classId}`, teacher.cookie)
    assert.equal(teacherPortfolioQueue.status, 200)
    const teacherPortfolio = (await teacherPortfolioQueue.json()).portfolios.find((item) => item.id === portfolioId)
    assert.equal(teacherPortfolio.assets[0].id, portfolioReviewImage.id)
    assert.equal((await apiRequest(`/learning-assets/${portfolioReviewImage.id}`, teacher.cookie)).status, 200)
    assert.equal((await apiRequest(`/learning-assets/${portfolioReviewImage.id}`, unlinkedStudent.cookie)).status, 403)
    const returnedPortfolio = await apiRequest(`/teacher/portfolios/${portfolioId}/review`, teacher.cookie, 'POST', {
      classId, decision: 'needs_revision', feedback: 'Add a comparison of the sample measurements.',
    })
    assert.equal(returnedPortfolio.status, 200)
    const returnedPortfolioForLearner = (await (await apiRequest('/portfolios', sessionCookie)).json()).portfolios
      .find((item) => item.id === portfolioId)
    assert.equal(returnedPortfolioForLearner.latest_review_feedback, 'Add a comparison of the sample measurements.')
    const resubmittedPortfolio = await apiRequest(`/portfolios/${portfolioId}`, sessionCookie, 'PATCH', {
      description: 'Compared local water samples and documented each measurement.',
      submit: true,
    })
    assert.equal((await resubmittedPortfolio.json()).portfolio.status, 'submitted')
    const verifiedPortfolio = await apiRequest(`/teacher/portfolios/${portfolioId}/review`, teacher.cookie, 'POST', {
      classId, decision: 'verified', feedback: 'The comparison is complete.',
    })
    assert.equal((await verifiedPortfolio.json()).portfolio.status, 'verified')
    const learnerPortfolio = (await (await apiRequest('/portfolios', sessionCookie)).json()).portfolios
      .find((item) => item.id === portfolioId)
    assert.equal(learnerPortfolio.latest_review_feedback, 'The comparison is complete.')
    const portfolioEvidence = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    assert.equal(portfolioEvidence.prepare(`SELECT COUNT(*) AS count FROM learner_evidence
      WHERE user_id = ? AND evidence_type = 'portfolio' AND source_id = ? AND evidence_status = 'verified'`)
      .get(account.user.id, portfolioId).count, 1)
    const portfolioReviewId = portfolioEvidence.prepare('SELECT id FROM teacher_portfolio_reviews WHERE portfolio_id = ? ORDER BY rowid DESC LIMIT 1')
      .get(portfolioId).id
    assert.throws(() => portfolioEvidence.prepare('UPDATE teacher_portfolio_reviews SET feedback = ? WHERE id = ?')
      .run('Changed history', portfolioReviewId), /append-only/i)
    assert.throws(() => portfolioEvidence.prepare('DELETE FROM teacher_portfolio_reviews WHERE id = ?')
      .run(portfolioReviewId), /append-only/i)
    portfolioEvidence.close()

    const actionRequestPayload = {
      institutionId, classId, subjectUserId: account.user.id, actionType: 'create_study_task',
      idempotencyKey: 'teacher-task-request-0001',
      payload: { title: 'Review water quality notes', dueDate: '2026-12-20' },
    }
    const taskRequestResponse = await apiRequest('/agent/requests', teacher.cookie, 'POST', actionRequestPayload)
    assert.equal(taskRequestResponse.status, 202)
    const taskRequest = (await taskRequestResponse.json()).request
    const duplicateTaskRequest = await apiRequest('/agent/requests', teacher.cookie, 'POST', actionRequestPayload)
    assert.equal((await duplicateTaskRequest.json()).request.id, taskRequest.id)
    assert.equal((await apiRequest(`/agent/requests/${taskRequest.id}/approve`, teacher.cookie, 'POST', {})).status, 403)
    assert.equal((await apiRequest(`/agent/requests?institutionId=${institutionId}`, teacher.cookie)).status, 403)
    const actionQueueResponse = await apiRequest(`/agent/requests?institutionId=${institutionId}`, administrator.cookie)
    assert.equal(actionQueueResponse.status, 200)
    assert.ok((await actionQueueResponse.json()).requests.some((item) => item.id === taskRequest.id))
    assert.equal((await apiRequest(`/agent/requests?institutionId=${institutionId}`, sessionCookie)).status, 403)
    const learnerTasksBeforeApproval = (await (await apiRequest('/tasks', sessionCookie)).json()).tasks
    assert.equal(learnerTasksBeforeApproval.some((item) => item.title === 'Review water quality notes'), false)
    const approvedTaskRequest = await apiRequest(`/agent/requests/${taskRequest.id}/approve`, administrator.cookie, 'POST', {})
    assert.equal(approvedTaskRequest.status, 200)
    const approvedTaskRequestRow = (await approvedTaskRequest.json()).request
    assert.equal(approvedTaskRequestRow.status, 'executed')
    assert.ok(JSON.parse(approvedTaskRequestRow.result_json).taskId)
    const learnerTasksAfterApproval = (await (await apiRequest('/tasks', sessionCookie)).json()).tasks
    assert.equal(learnerTasksAfterApproval.filter((item) => item.title === 'Review water quality notes').length, 1)
    assert.equal((await apiRequest(`/agent/requests/${taskRequest.id}/approve`, administrator.cookie, 'POST', {})).status, 409)

    const tutorConversationResponse = await apiRequest('/conversations', sessionCookie, 'POST', {})
    assert.equal(tutorConversationResponse.status, 201)
    const tutorConversationId = (await tutorConversationResponse.json()).conversation.id
    const missingResearchContext = await apiRequest(`/conversations/${tutorConversationId}/messages`, sessionCookie, 'POST', {
      content: 'Explain photosynthesis using my notes.',
      useUploadedNotes: true,
    })
    assert.equal(missingResearchContext.status, 200)
    assert.match((await missingResearchContext.json()).assistantMessage.content, /could not find a relevant passage/i)

    const invalidVideoSearch = await fetch(`${baseUrl}/api/videos/search?q=a`, {
      headers: { Cookie: sessionCookie },
    })
    assert.equal(invalidVideoSearch.status, 400)
    assert.match((await invalidVideoSearch.json()).error, /at least two characters/i)

    const resend = await fetch(`${baseUrl}/api/auth/verify-email/resend`, {
      method: 'POST',
      headers: { Cookie: sessionCookie, 'Content-Type': 'application/json' },
      body: '{}',
    })
    assert.equal(resend.status, 503)
    assert.match((await resend.json()).error, /email delivery is not configured/i)

    const resetRequest = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'learner@example.test' }),
    })
    assert.equal(resetRequest.status, 503)

    const callback = await fetch(`${baseUrl}/api/payments/daraja/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    assert.equal(callback.status, 503)

    for (const path of ['/verify-email', '/reset-password', '/forgot-password']) {
      const page = await fetch(`${baseUrl}${path}`)
      assert.equal(page.status, 200)
      assert.match(await page.text(), /id="root"/)
    }
  } finally {
    server.kill()
    if (server.exitCode === null) await new Promise((resolve) => server.once('exit', resolve))
    ocrProvider.closeAllConnections()
    await new Promise((resolve) => ocrProvider.close(resolve))
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
