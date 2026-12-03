import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'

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

test('registration, resend, verification, expiry, and password reset use the email service securely', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-email-verification-'))
  const port = await availablePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const capturePath = join(directory, 'sent-emails.jsonl')
  const mockEmailModule = join(directory, 'mock-email.mjs')
  await writeFile(capturePath, '')
  await writeFile(mockEmailModule, `
    import { appendFile } from 'node:fs/promises'
    const fetch = globalThis.fetch
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      if (url !== 'https://api.resend.com/emails') return fetch(input, init)
      await appendFile(process.env.EMAIL_CAPTURE_FILE, JSON.stringify(JSON.parse(init.body)) + '\\n')
      return new Response(JSON.stringify({ id: 'mock-email-id' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  `)

  const server = spawn(process.execPath, ['--import', pathToFileURL(mockEmailModule).href, join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(port),
      JWT_SECRET: 'isolated-email-verification-test-secret',
      APP_URL: baseUrl,
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'data', 'test.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      RESEND_API_KEY: 'test-resend-key',
      EMAIL_CAPTURE_FILE: capturePath,
      OPENAI_API_KEY: '',
      TIMED_CAT_MAINTENANCE_INTERVAL_MS: '300000',
      ACTIVITY_ANALYSIS_WORKER_INTERVAL_MS: '300000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let serverOutput = ''
  server.stdout.on('data', (chunk) => { serverOutput += chunk })
  server.stderr.on('data', (chunk) => { serverOutput += chunk })
  const databasePath = join(directory, 'data', 'test.sqlite')
  const apiRequest = (path, method = 'GET', body, cookie) => fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const sentEmails = async () => (await readFile(capturePath, 'utf8'))
    .split('\n').filter(Boolean).map((line) => JSON.parse(line))
  const tokenFrom = (email, page) => {
    const match = email.html.match(new RegExp(`${page}\\?token=([^\"&<]+)`))
    assert.ok(match, `Expected a ${page} link in the email`)
    return decodeURIComponent(match[1])
  }

  try {
    let ready = false
    for (let attempt = 0; attempt < 160; attempt += 1) {
      if (server.exitCode !== null) throw new Error(`API exited before becoming ready: ${serverOutput}`)
      try {
        const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })
        if (response.ok) {
          ready = true
          break
        }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)

    const shortPasswordRegistration = await apiRequest('/auth/register', 'POST', {
      email: 'short-password@example.test',
      password: 'elevenchars',
      displayName: 'Short Password',
    })
    assert.equal(shortPasswordRegistration.status, 400)

    const registration = await apiRequest('/auth/register', 'POST', {
      email: 'verification@example.test',
      password: 'secure-test-password',
      displayName: 'Verification Test',
    })
    assert.equal(registration.status, 201)
    const registrationPayload = await registration.json()
    assert.equal(registrationPayload.emailVerificationSent, true)
    const cookie = registration.headers.get('set-cookie').split(';', 1)[0]
    const registrationEmail = (await sentEmails())[0]
    const registrationToken = tokenFrom(registrationEmail, '/verify-email')

    const database = new DatabaseSync(databasePath)
    database.prepare("UPDATE users SET education_sector = 'secondary' WHERE id = ?").run(registrationPayload.user.id)
    database.close()

    assert.equal((await apiRequest('/auth/verify-email/resend', 'POST', {})).status, 401)
    const resend = await apiRequest('/auth/verify-email/resend', 'POST', {}, cookie)
    const resendPayload = await resend.json()
    assert.equal(resend.status, 200, JSON.stringify(resendPayload))
    assert.deepEqual(resendPayload, { sent: true })
    const emailsAfterResend = await sentEmails()
    assert.equal(emailsAfterResend.length, 2)
    const firstResendToken = tokenFrom(emailsAfterResend[1], '/verify-email')
    const secondResend = await apiRequest('/auth/verify-email/resend', 'POST', {}, cookie)
    assert.equal(secondResend.status, 200)
    const thirdResend = await apiRequest('/auth/verify-email/resend', 'POST', {}, cookie)
    assert.equal(thirdResend.status, 200)
    const rateLimitedResend = await apiRequest('/auth/verify-email/resend', 'POST', {}, cookie)
    assert.equal(rateLimitedResend.status, 429)
    const emailsAfterRateLimit = await sentEmails()
    assert.equal(emailsAfterRateLimit.length, 4)
    const verificationToken = tokenFrom(emailsAfterRateLimit[3], '/verify-email')

    const tokenDatabase = new DatabaseSync(databasePath)
    const registrationRow = tokenDatabase.prepare('SELECT used_at FROM auth_tokens WHERE token_hash = ?')
      .get(createHash('sha256').update(registrationToken).digest('hex'))
    const resendRow = tokenDatabase.prepare('SELECT used_at, expires_at FROM auth_tokens WHERE token_hash = ?')
      .get(createHash('sha256').update(firstResendToken).digest('hex'))
    assert.equal(registrationRow.used_at, null)
    assert.equal(resendRow.used_at, null)
    assert.ok(Date.parse(`${resendRow.expires_at.replace(' ', 'T')}Z`) > Date.now())
    tokenDatabase.close()

    const invalidTokenResponse = await apiRequest('/auth/verify-email', 'POST', { token: 'invalid-verification-token' })
    assert.equal(invalidTokenResponse.status, 400)

    const verified = await apiRequest('/auth/verify-email', 'POST', { token: firstResendToken })
    assert.equal(verified.status, 200, await verified.text())
    const verifiedDatabase = new DatabaseSync(databasePath)
    assert.equal(verifiedDatabase.prepare('SELECT email_verified FROM users WHERE id = ?').get(registrationPayload.user.id).email_verified, 1)
    assert.equal(verifiedDatabase.prepare(`SELECT COUNT(*) AS count FROM auth_tokens
      WHERE user_id = ? AND token_type = 'email_verification' AND used_at IS NULL`).get(registrationPayload.user.id).count, 0)
    assert.ok(verifiedDatabase.prepare("SELECT used_at FROM auth_tokens WHERE token_type = 'email_verification' AND used_at IS NOT NULL AND token_hash = ?")
      .get(createHash('sha256').update(firstResendToken).digest('hex')).used_at)
    verifiedDatabase.close()

    const reusedToken = await apiRequest('/auth/verify-email', 'POST', { token: firstResendToken })
    assert.equal(reusedToken.status, 400)
    const invalidatedRegistrationToken = await apiRequest('/auth/verify-email', 'POST', { token: registrationToken })
    assert.equal(invalidatedRegistrationToken.status, 400)
    const invalidatedLatestResendToken = await apiRequest('/auth/verify-email', 'POST', { token: verificationToken })
    assert.equal(invalidatedLatestResendToken.status, 400)
    const alreadyVerified = await apiRequest('/auth/verify-email/resend', 'POST', {}, cookie)
    assert.equal(alreadyVerified.status, 200)
    assert.deepEqual(await alreadyVerified.json(), { sent: false, alreadyVerified: true })
    assert.equal((await sentEmails()).length, 4)

    const expiredRegistration = await apiRequest('/auth/register', 'POST', {
      email: 'expired-verification@example.test',
      password: 'secure-test-password',
      displayName: 'Expired Verification Test',
    })
    assert.equal(expiredRegistration.status, 201)
    const expiredAccount = await expiredRegistration.json()
    const expiredEmail = (await sentEmails())[4]
    const expiredToken = tokenFrom(expiredEmail, '/verify-email')
    const expireDatabase = new DatabaseSync(databasePath)
    expireDatabase.prepare("UPDATE auth_tokens SET expires_at = datetime('now', '-1 second') WHERE token_hash = ?")
      .run(createHash('sha256').update(expiredToken).digest('hex'))
    expireDatabase.close()
    const expired = await apiRequest('/auth/verify-email', 'POST', { token: expiredToken })
    assert.equal(expired.status, 400)
    const stillUnverified = new DatabaseSync(databasePath)
    assert.equal(stillUnverified.prepare('SELECT email_verified FROM users WHERE id = ?').get(expiredAccount.user.id).email_verified, 0)
    stillUnverified.close()

    const passwordReset = await apiRequest('/auth/password-reset/request', 'POST', { email: 'verification@example.test' })
    assert.equal(passwordReset.status, 200)
    assert.match((await passwordReset.json()).message, /if an account exists/i)
    const resetEmail = (await sentEmails())[5]
    const resetToken = tokenFrom(resetEmail, '/reset-password')
    const shortPasswordConfirmation = await apiRequest('/auth/password-reset/confirm', 'POST', {
      token: resetToken,
      password: 'elevenchars',
    })
    assert.equal(shortPasswordConfirmation.status, 400)
    const passwordConfirmation = await apiRequest('/auth/password-reset/confirm', 'POST', {
      token: resetToken,
      password: 'new-secure-test-password',
    })
    assert.equal(passwordConfirmation.status, 200, await passwordConfirmation.text())
    const login = await apiRequest('/auth/login', 'POST', {
      email: 'verification@example.test',
      password: 'new-secure-test-password',
    })
    assert.equal(login.status, 200)
  } finally {
    server.kill()
    if (server.exitCode === null) await new Promise((resolve) => server.once('exit', resolve))
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
})
