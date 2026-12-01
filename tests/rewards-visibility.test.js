import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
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

test('students can see their awards after AI access expires and after class unlinking', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-rewards-visibility-'))
  const port = await availablePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const server = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(port),
      JWT_SECRET: 'isolated-rewards-visibility-test-secret',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'data', 'test.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      OPENAI_API_KEY: '',
      RESEND_API_KEY: '',
      AI_ACCESS_MODE: 'hosted',
      TIMED_CAT_MAINTENANCE_INTERVAL_MS: '300000',
      ACTIVITY_ANALYSIS_WORKER_INTERVAL_MS: '300000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverOutput = ''
  server.stdout.on('data', (chunk) => { serverOutput += chunk })
  server.stderr.on('data', (chunk) => { serverOutput += chunk })
  const databasePath = join(directory, 'data', 'test.sqlite')
  const apiRequest = (path, cookie, method = 'GET', body) => fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      Cookie: cookie,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

  let database
  try {
    let ready = false
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`API exited before becoming ready: ${serverOutput}`)
      try {
        const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) {
          ready = true
          break
        }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)
    database = new DatabaseSync(databasePath)

    const registerUser = async (email) => {
      const response = await apiRequest('/auth/register', '', 'POST', { email, password: 'secure-test-password' })
      assert.equal(response.status, 201)
      const payload = await response.json()
      return { id: payload.user.id, cookie: response.headers.get('set-cookie').split(';', 1)[0] }
    }
    const student = await registerUser('awards-student@example.test')
    const teacher = await registerUser('awards-teacher@example.test')

    const institutionId = randomUUID()
    const classId = randomUUID()
    const programId = randomUUID()
    const periodId = randomUUID()
    const allocationId = randomUUID()
    const now = Date.now()
    database.prepare(`INSERT INTO institutions (id, name, country_code, timezone, education_sector)
      VALUES (?, 'Secondary School', 'KE', 'Africa/Nairobi', 'secondary')`).run(institutionId)
    database.prepare('INSERT INTO institution_memberships (institution_id, user_id, role) VALUES (?, ?, ?)')
      .run(institutionId, student.id, 'student')
    database.prepare('INSERT INTO institution_memberships (institution_id, user_id, role) VALUES (?, ?, ?)')
      .run(institutionId, teacher.id, 'teacher')
    database.prepare("UPDATE users SET education_sector = 'secondary' WHERE id = ?").run(student.id)
    database.prepare(`INSERT INTO institution_classes (id, institution_id, name, teacher_user_id, created_by)
      VALUES (?, ?, 'Awards Class', ?, ?)`).run(classId, institutionId, teacher.id, teacher.id)
    database.prepare(`INSERT INTO institution_class_students (class_id, student_user_id, assigned_by)
      VALUES (?, ?, ?)`).run(classId, student.id, teacher.id)
    database.prepare(`INSERT INTO class_reward_programs (id, class_id, institution_id, created_by)
      VALUES (?, ?, ?, ?)`).run(programId, classId, institutionId, teacher.id)
    database.prepare(`INSERT INTO reward_periods (id, program_id, class_id, institution_id, period_start, period_end)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      periodId,
      programId,
      classId,
      institutionId,
      new Date(now - 7 * 86400000).toISOString(),
      new Date(now - 86400000).toISOString(),
    )
    database.prepare(`INSERT INTO reward_allocations
      (id, period_id, class_id, student_user_id, award_type, coin_units, status)
      VALUES (?, ?, ?, ?, 'academic_excellence', 25, 'payable')`)
      .run(allocationId, periodId, classId, student.id)
    database.prepare("UPDATE subscription_entitlements SET state = 'EXPIRED' WHERE user_id = ?").run(student.id)

    const linkedStudentAwards = await apiRequest('/rewards/student', student.cookie)
    const linkedAwardsPayload = await linkedStudentAwards.json()
    assert.equal(linkedStudentAwards.status, 200, JSON.stringify(linkedAwardsPayload))
    assert.ok(linkedAwardsPayload.allocations.some((item) => item.id === allocationId))

    database.prepare('DELETE FROM institution_class_students WHERE class_id = ? AND student_user_id = ?')
      .run(classId, student.id)
    const unlinkedStudentAwards = await apiRequest('/rewards/student', student.cookie)
    const unlinkedAwardsPayload = await unlinkedStudentAwards.json()
    assert.equal(unlinkedStudentAwards.status, 200, JSON.stringify(unlinkedAwardsPayload))
    assert.ok(unlinkedAwardsPayload.allocations.some((item) => item.id === allocationId))
  } finally {
    database?.close()
    server.kill()
    if (server.exitCode === null) await new Promise((resolve) => server.once('exit', resolve))
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
