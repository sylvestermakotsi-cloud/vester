import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createServer as createPortProbe } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

async function availablePort() {
  const probe = createPortProbe()
  await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolve)
  })
  const { port } = probe.address()
  await new Promise((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()))
  return port
}

test('question papers produce validated guided laboratory steps', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-lab-guide-'))
  const apiPort = await availablePort()
  const aiPort = await availablePort()
  const guide = {
    title: 'Projectile investigation',
    objective: 'Investigate how launch speed and angle affect horizontal range.',
    steps: [
      { title: 'Set a baseline', explanation: 'A controlled baseline lets you compare later changes.', action: 'Use a speed of 20 m/s and angle of 45 degrees.', question: 'What range does the simulator calculate?', expectedObservation: 'The range is about 40.77 m.', calculation: 'R = u² sin(2θ) / g', controls: { speed: 20, angle: 45, voltage: 999 } },
      { title: 'Change the angle', explanation: 'Compare complementary angles at the same speed.', action: 'Set the launch angle to 60 degrees.', question: 'How does the range compare with the baseline?', expectedObservation: 'The range decreases.', calculation: '', controls: { angle: 60, speed: 999 } },
      { title: 'Record a conclusion', explanation: 'Use the results to describe the relationship.', action: 'Compare the two recorded ranges.', question: 'Which angle gave the greater range?', expectedObservation: 'At 20 m/s, 45 degrees gives a greater range than 60 degrees.', calculation: '', controls: { angle: 45 } },
    ],
  }
  const mockAi = createServer(async (req, res) => {
    for await (const _chunk of req) {}
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(guide) } }], usage: { prompt_tokens: 10, completion_tokens: 20 } }))
  })
  await new Promise((resolve) => mockAi.listen(aiPort, '127.0.0.1', resolve))
  const api = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(apiPort),
      JWT_SECRET: 'isolated-lab-guide-test-secret',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'data', 'test.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      OPENAI_API_KEY: 'isolated-test-key',
      OPENAI_BASE_URL: `http://127.0.0.1:${aiPort}/v1`,
      DOCUMENT_WORKER_INTERVAL_MS: '50',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverOutput = ''
  api.stdout.on('data', (chunk) => { serverOutput += chunk })
  api.stderr.on('data', (chunk) => { serverOutput += chunk })
  const baseUrl = `http://127.0.0.1:${apiPort}`

  try {
    let ready = false
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (api.exitCode !== null) throw new Error(`API exited before becoming ready: ${serverOutput}`)
      try {
        const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) { ready = true; break }
      } catch { await new Promise((resolve) => setTimeout(resolve, 500)) }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)

    const registration = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'lab-learner@example.test', password: 'secure-test-password', displayName: 'Lab Learner' }),
    })
    assert.equal(registration.status, 201)
    const account = await registration.json()
    const cookie = registration.headers.get('set-cookie').split(';', 1)[0]
    const database = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    database.prepare("UPDATE subscription_entitlements SET state = 'TRIAL_ACTIVE', trial_started_at = ?, trial_ends_at = ? WHERE user_id = ?")
      .run(new Date().toISOString(), new Date(Date.now() + 60 * 60 * 1000).toISOString(), account.user.id)
    database.close()
    const uploaded = await fetch(`${baseUrl}/api/documents`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'text/plain', 'X-File-Name': 'projectile-question.txt' },
      body: 'A projectile is launched at 20 m/s at 45 degrees. Calculate its maximum height, range and flight time. Compare the range at 60 degrees.',
    })
    const uploadedPayload = await uploaded.json()
    assert.equal(uploaded.status, 201, JSON.stringify(uploadedPayload))
    const { document } = uploadedPayload

    let processed = false
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const response = await fetch(`${baseUrl}/api/documents/${document.id}/passages`, { headers: { Cookie: cookie } })
      const result = await response.json()
      if (result.document.status === 'ready') { processed = true; break }
      if (result.document.status === 'failed') throw new Error(result.document.processing_error)
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.equal(processed, true, 'Question paper was not extracted in time')

    const generated = await fetch(`${baseUrl}/api/documents/generate`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId: document.id, tool: 'lab-guide', labId: 'physics' }),
    })
    const payload = await generated.json()
    assert.equal(generated.status, 200, JSON.stringify(payload))
    assert.equal(payload.material.title, guide.title)
    assert.equal(payload.material.steps.length, 3)
    assert.deepEqual(payload.material.steps[0].controls, { speed: 20, angle: 45 })
    assert.deepEqual(payload.material.steps[1].controls, { angle: 60 })

    const unsupportedLab = await fetch(`${baseUrl}/api/documents/generate`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId: document.id, tool: 'lab-guide', labId: 'unknown' }),
    })
    assert.equal(unsupportedLab.status, 400)
  } finally {
    api.kill()
    if (api.exitCode === null) await new Promise((resolve) => api.once('exit', resolve))
    await new Promise((resolve) => mockAi.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})