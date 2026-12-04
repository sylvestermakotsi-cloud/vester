import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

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

test('completed practice attempts persist private question history and mastery provenance once', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-learning-records-'))
  const port = await availablePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const databasePath = join(directory, 'data', 'test.sqlite')
  const api = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(port),
      JWT_SECRET: 'isolated-learning-records-secret',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: databasePath,
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      DOCUMENT_WORKER_INTERVAL_MS: '300000',
      TIMED_CAT_MAINTENANCE_INTERVAL_MS: '300000',
      PERSONAL_ASSESSMENT_MAINTENANCE_INTERVAL_MS: '300000',
      ACTIVITY_ANALYSIS_WORKER_INTERVAL_MS: '300000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverOutput = ''
  api.stdout.on('data', (chunk) => { serverOutput += chunk })
  api.stderr.on('data', (chunk) => { serverOutput += chunk })
  const request = async (path, cookie, method = 'GET', body) => fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

  try {
    let ready = false
    for (let attempt = 0; attempt < 160; attempt += 1) {
      if (api.exitCode !== null) throw new Error(`API exited before becoming ready: ${serverOutput}`)
      try {
        const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) { ready = true; break }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)

    const registration = await request('/auth/register', '', 'POST', {
      email: 'learning-records@example.test',
      password: 'secure-test-password',
      displayName: 'Learning Records',
    })
    assert.equal(registration.status, 201)
    const account = await registration.json()
    const cookie = registration.headers.get('set-cookie').split(';', 1)[0]
    const database = new DatabaseSync(databasePath)
    const assessmentId = 'learning-records-assessment'
    database.prepare(`UPDATE subscription_entitlements SET state = 'TRIAL_ACTIVE',
      trial_started_at = ?, trial_ends_at = ? WHERE user_id = ?`)
      .run(new Date().toISOString(), new Date(Date.now() + 60 * 60 * 1000).toISOString(), account.user.id)
    database.prepare('INSERT INTO subjects (id, user_id, name) VALUES (?, ?, ?)')
      .run('learning-records-subject', account.user.id, 'Biology')
    database.prepare(`INSERT INTO assessments
      (id, user_id, subject_id, title, topic, difficulty, duration_minutes, questions_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(assessmentId, account.user.id, 'learning-records-subject', 'Cell Biology Practice', 'Cell structure', 'easy', 60,
        JSON.stringify([
          {
            prompt: 'Which structure contains genetic material?',
            options: ['Nucleus', 'Ribosome', 'Cell wall', 'Vacuole'],
            answer: 0,
            explanation: 'The nucleus contains most of a eukaryotic cell’s genetic material.',
          },
          {
            prompt: 'Which structure makes proteins?',
            options: ['Ribosome', 'Chloroplast', 'Vacuole', 'Cell membrane'],
            answer: 0,
            explanation: 'Ribosomes synthesize proteins.',
          },
        ]))
    database.close()

    const startResponse = await request(`/assessments/${assessmentId}/attempts`, cookie, 'POST', {})
    assert.equal(startResponse.status, 201, await startResponse.clone().text())
    const attempt = (await startResponse.json()).attempt
    const answers = Object.fromEntries(attempt.questions.map((_, index) => [String(index), index]))
    const answerResponse = await request(`/attempts/${attempt.id}`, cookie, 'PATCH', { answers })
    assert.equal(answerResponse.status, 200)
    const submitResponse = await request(`/attempts/${attempt.id}/submit`, cookie, 'POST', {})
    assert.equal(submitResponse.status, 200)
    const submitted = await submitResponse.json()

    const progressResponse = await request('/progress', cookie)
    assert.equal(progressResponse.status, 200)
    const progress = await progressResponse.json()
    assert.equal(progress.questionHistory.length, 2)
    assert.equal(progress.masteryEvidence.length, 1)
    assert.equal(progress.masteryEvidence[0].source_id, attempt.id)
    const storedByPrompt = new Map(progress.questionHistory.map((entry) => [entry.question.prompt, entry]))
    for (const result of submitted.review) {
      assert.equal(storedByPrompt.get(result.prompt).isCorrect, result.correct)
    }
    assert.deepEqual(
      [...storedByPrompt.keys()].sort(),
      ['Which structure contains genetic material?', 'Which structure makes proteins?'].sort(),
    )
    assert.ok(progress.questionHistory.every((entry) => entry.attemptId === attempt.id))
    assert.ok(progress.questionHistory.every((entry) => Number.isInteger(entry.selectedAnswer)))
    assert.ok(progress.questionHistory.every((entry) => typeof entry.isCorrect === 'boolean'))

    const duplicateSubmit = await request(`/attempts/${attempt.id}/submit`, cookie, 'POST', {})
    assert.equal(duplicateSubmit.status, 200)
    const repeatedProgress = await (await request('/progress', cookie)).json()
    assert.equal(repeatedProgress.questionHistory.length, 2)
    assert.equal(repeatedProgress.masteryEvidence.length, 1)

    const otherRegistration = await request('/auth/register', '', 'POST', {
      email: 'other-learning-records@example.test',
      password: 'secure-test-password',
      displayName: 'Other Learner',
    })
    assert.equal(otherRegistration.status, 201)
    const otherCookie = otherRegistration.headers.get('set-cookie').split(';', 1)[0]
    const patternAssessmentId = 'repeated-error-assessment'
    const patternDatabase = new DatabaseSync(databasePath)
    patternDatabase.prepare(`INSERT INTO assessments
      (id, user_id, subject_id, title, topic, difficulty, duration_minutes, questions_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(patternAssessmentId, account.user.id, 'learning-records-subject', 'Repeated Question Check', 'Cell structure', 'easy', 60,
        JSON.stringify([{ prompt: 'Which organelle stores genetic material?', options: ['Nucleus', 'Ribosome', 'Vacuole', 'Cell wall'], answer: 0, explanation: 'The nucleus stores genetic material.' }]))
    patternDatabase.close()
    const completePatternAttempt = async (correct) => {
      const start = await request(`/assessments/${patternAssessmentId}/attempts`, cookie, 'POST', {})
      assert.equal(start.status, 201, await start.clone().text())
      const patternAttempt = (await start.json()).attempt
      const randomizedDatabase = new DatabaseSync(databasePath, { readOnly: true })
      const randomizedQuestions = JSON.parse(randomizedDatabase.prepare('SELECT form_json FROM attempts WHERE id = ?')
        .get(patternAttempt.id).form_json)
      randomizedDatabase.close()
      const answerIndex = randomizedQuestions[0].answer
      const selected = correct ? answerIndex : (answerIndex + 1) % patternAttempt.questions[0].options.length
      const saved = await request(`/attempts/${patternAttempt.id}`, cookie, 'PATCH', { answers: { '0': selected } })
      assert.equal(saved.status, 200)
      const submittedAttempt = await request(`/attempts/${patternAttempt.id}/submit`, cookie, 'POST', {})
      assert.equal(submittedAttempt.status, 200)
    }
    await completePatternAttempt(false)
    await completePatternAttempt(false)
    let gapsResponse = await request('/learning/gaps', cookie)
    assert.equal(gapsResponse.status, 200)
    let gaps = await gapsResponse.json()
    assert.equal(gaps.advisoryOnly, true)
    assert.equal(gaps.patterns.length, 1)
    assert.equal(gaps.patterns[0].wrong_count, 2)
    assert.equal(gaps.patterns[0].topic, 'Cell structure')
    assert.deepEqual((await (await request('/learning/gaps', otherCookie)).json()).patterns, [])
    await completePatternAttempt(true)
    gaps = await (await request('/learning/gaps', cookie)).json()
    assert.deepEqual(gaps.patterns, [])
    await completePatternAttempt(false)
    await completePatternAttempt(false)
    gaps = await (await request('/learning/gaps', cookie)).json()
    const reviewedPattern = gaps.patterns[0]
    assert.equal((await request(`/learning/gaps/${reviewedPattern.id}/review`, cookie, 'POST', {
      outcome: 'disputed', note: 'I understood the concept; the wording was confusing.',
    })).status, 200)
    assert.deepEqual((await (await request('/learning/gaps', cookie)).json()).patterns, [])

    const exportResponse = await request('/privacy/export', cookie)
    assert.equal(exportResponse.status, 200)
    const exported = (await exportResponse.json()).data
    assert.equal(exported.questionAttempts.length, 7)
    assert.equal(exported.masteryEvidence.length, 6)

    const privateProgress = await (await request('/progress', otherCookie)).json()
    assert.deepEqual(privateProgress.questionHistory, [])
    assert.deepEqual(privateProgress.masteryEvidence, [])
    const deletedAccount = await request('/privacy/delete-account', cookie, 'POST', { confirmation: 'DELETE MY ACCOUNT' })
    assert.equal(deletedAccount.status, 200, await deletedAccount.clone().text())
  } finally {
    api.kill()
    if (api.exitCode === null) await new Promise((resolve) => api.once('exit', resolve))
    await rm(directory, { recursive: true, force: true })
  }
})
