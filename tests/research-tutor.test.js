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

test('tutor research mode retrieves private notes and persists only valid source citations', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-research-tutor-'))
  const apiPort = await availablePort()
  const aiPort = await availablePort()
  const baseUrl = `http://127.0.0.1:${apiPort}`
  const providerRequests = []
  let providerAnswer = 'Photosynthesis stores light energy as chemical energy [Source 1]. [Source 99]'
  let providerFailureStatus = 0
  const mockAi = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    providerRequests.push(JSON.parse(body))
    if (providerFailureStatus) {
      res.writeHead(providerFailureStatus, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'isolated provider failure' }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      choices: [{ message: { content: providerAnswer } }],
      usage: { prompt_tokens: 25, completion_tokens: 12 },
    }))
  })
  await new Promise((resolve) => mockAi.listen(aiPort, '127.0.0.1', resolve))
  const api = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(apiPort),
      JWT_SECRET: 'isolated-research-test-secret',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'data', 'test.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      OPENAI_API_KEY: 'isolated-test-key',
      OPENAI_BASE_URL: `http://127.0.0.1:${aiPort}/v1`,
      AI_INPUT_USD_PER_MILLION_TOKENS: '2',
      AI_OUTPUT_USD_PER_MILLION_TOKENS: '8',
      AI_PRICING_VERSION: 'isolated-test-pricing-v1',
      DOCUMENT_WORKER_INTERVAL_MS: '50',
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
      } catch { await new Promise((resolve) => setTimeout(resolve, 500)) }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)

    const registration = await request('/auth/register', '', 'POST', {
      email: 'research-learner@example.test',
      password: 'secure-test-password',
      displayName: 'Research Learner',
    })
    assert.equal(registration.status, 201)
    const account = await registration.json()
    const cookie = registration.headers.get('set-cookie').split(';', 1)[0]
    const database = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    database.prepare(`UPDATE subscription_entitlements SET state = 'TRIAL_ACTIVE',
      trial_started_at = ?, trial_ends_at = ? WHERE user_id = ?`)
      .run(new Date().toISOString(), new Date(Date.now() + 60 * 60 * 1000).toISOString(), account.user.id)
    database.prepare("UPDATE users SET academic_level = 'Class 4' WHERE id = ?").run(account.user.id)
    database.prepare(`INSERT INTO learner_education_contexts
      (id, user_id, institution_id, education_pathway, institution_type, education_level, source)
      VALUES ('primary-context', ?, 'default-tutor-community', 'cbe', 'primary_school', 'primary', 'profile')`)
      .run(account.user.id)
    database.close()

    const upload = await fetch(`${baseUrl}/api/documents`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'text/plain', 'X-File-Name': 'photosynthesis-notes.txt' },
      body: 'Photosynthesis is the process by which plants use light energy to convert carbon dioxide and water into glucose and oxygen.',
    })
    assert.equal(upload.status, 201)
    const document = (await upload.json()).document
    let processed = false
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const response = await request(`/documents/${document.id}/passages`, cookie)
      const result = await response.json()
      if (result.document.status === 'ready') { processed = true; break }
      if (result.document.status === 'failed') throw new Error(result.document.processing_error)
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    assert.equal(processed, true, 'Uploaded notes were not processed')

    const documentAnswerResponse = await request('/documents/ask', cookie, 'POST', {
      question: 'What does photosynthesis do?',
      documentId: document.id,
    })
    assert.equal(documentAnswerResponse.status, 200, await documentAnswerResponse.clone().text())
    const documentAnswer = await documentAnswerResponse.json()
    assert.equal(documentAnswer.grounded, true)
    assert.equal(documentAnswer.sources.length, 1)
    assert.match(documentAnswer.answer, /\[Source 1\]/)
    assert.doesNotMatch(documentAnswer.answer, /\[Source 99\]/)

    providerAnswer = 'Photosynthesis stores light energy as chemical energy.'
    const uncitedDocumentAnswerResponse = await request('/documents/ask', cookie, 'POST', {
      question: 'What does photosynthesis do?',
      documentId: document.id,
    })
    assert.equal(uncitedDocumentAnswerResponse.status, 200)
    const uncitedDocumentAnswer = await uncitedDocumentAnswerResponse.json()
    assert.equal(uncitedDocumentAnswer.grounded, false)
    assert.deepEqual(uncitedDocumentAnswer.sources, [])
    assert.match(uncitedDocumentAnswer.answer, /could not produce a tutor response with a verifiable source citation/)

    providerAnswer = 'Photosynthesis stores light energy as chemical energy [Source 1]. [Source 99]'
    const conversationResponse = await request('/conversations', cookie, 'POST', {})
    assert.equal(conversationResponse.status, 201)
    const conversationId = (await conversationResponse.json()).conversation.id
    const answerResponse = await request(`/conversations/${conversationId}/messages`, cookie, 'POST', {
      content: 'What does photosynthesis do?',
      useUploadedNotes: true,
    })
    assert.equal(answerResponse.status, 200, await answerResponse.clone().text())
    const answer = (await answerResponse.json()).assistantMessage.content
    assert.match(answer, /\[Source 1\]/)
    assert.match(answer, /photosynthesis-notes\.txt, passage 1/)
    assert.doesNotMatch(answer, /\[Source 99\]/)
    assert.match(providerRequests[2].messages[0].content, /Photosynthesis is the process/)
    assert.match(providerRequests[2].messages[0].content, /Education level: primary school/)
    assert.match(providerRequests[2].messages[0].content, /Class 4/)

    const recovered = await request(`/conversations/${conversationId}`, cookie)
    assert.equal(recovered.status, 200)
    const messages = (await recovered.json()).messages
    assert.ok(messages.some((message) => message.role === 'assistant' && message.content === answer))

    const secondRegistration = await request('/auth/register', '', 'POST', {
      email: 'other-research-learner@example.test',
      password: 'secure-test-password',
      displayName: 'Other Learner',
    })
    assert.equal(secondRegistration.status, 201)
    const secondAccount = await secondRegistration.json()
    const secondCookie = secondRegistration.headers.get('set-cookie').split(';', 1)[0]
    const secondDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'))
    secondDatabase.prepare(`UPDATE subscription_entitlements SET state = 'TRIAL_ACTIVE',
      trial_started_at = ?, trial_ends_at = ? WHERE user_id = ?`)
      .run(new Date().toISOString(), new Date(Date.now() + 60 * 60 * 1000).toISOString(), secondAccount.user.id)
    secondDatabase.close()
    const secondConversationResponse = await request('/conversations', secondCookie, 'POST', {})
    assert.equal(secondConversationResponse.status, 201)
    const secondConversationId = (await secondConversationResponse.json()).conversation.id
    const privateSourceResponse = await request(`/conversations/${secondConversationId}/messages`, secondCookie, 'POST', {
      content: 'Explain photosynthesis from my notes.',
      useUploadedNotes: true,
    })
    assert.equal(privateSourceResponse.status, 200)
    assert.match((await privateSourceResponse.json()).assistantMessage.content, /could not find a relevant passage/i)
    assert.equal(providerRequests.length, 3, 'Another learner must not retrieve private uploaded notes')
    const telemetryDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'), { readOnly: true })
    const successfulUsage = telemetryDatabase.prepare('SELECT latency_ms, estimated_cost_micros, pricing_version FROM ai_usage ORDER BY created_at LIMIT 1').get()
    assert.ok(successfulUsage.latency_ms >= 0)
    assert.ok(successfulUsage.estimated_cost_micros > 0)
    assert.equal(successfulUsage.pricing_version, 'isolated-test-pricing-v1')
    telemetryDatabase.close()

    const failureConversation = await request('/conversations', secondCookie, 'POST', {})
    const failureConversationId = (await failureConversation.json()).conversation.id
    providerFailureStatus = 503
    const providerFailure = await request(`/conversations/${failureConversationId}/messages`, secondCookie, 'POST', { content: 'Explain a new topic.' })
    assert.equal(providerFailure.status, 502)
    const failureDatabase = new DatabaseSync(join(directory, 'data', 'test.sqlite'), { readOnly: true })
    const recordedFailure = failureDatabase.prepare('SELECT purpose, error_status, latency_ms FROM ai_request_failures').get()
    assert.equal(recordedFailure.purpose, 'conversation')
    assert.equal(recordedFailure.error_status, 503)
    assert.ok(recordedFailure.latency_ms >= 0)
    assert.equal(failureDatabase.prepare('SELECT COUNT(*) AS count FROM ai_request_failures WHERE error_code LIKE ?').get('%Explain a new topic%').count, 0)
    failureDatabase.close()
  } finally {
    api.kill()
    if (api.exitCode === null) await new Promise((resolve) => api.once('exit', resolve))
    await new Promise((resolve) => mockAi.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})
