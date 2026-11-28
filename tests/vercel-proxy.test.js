import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import apiProxy from '../api/proxy.js'

function invokeProxy({ method = 'GET', url = '/api/health', headers = {}, body = '' } = {}) {
  return new Promise((resolve, reject) => {
    const req = Readable.from(body ? [Buffer.from(body)] : [])
    req.method = method
    req.url = url
    req.headers = headers
    const res = {
      headersSent: false,
      writeHead(statusCode, responseHeaders) {
        this.statusCode = statusCode
        this.responseHeaders = responseHeaders
      },
      end(responseBody) {
        this.headersSent = true
        resolve({ statusCode: this.statusCode, headers: this.responseHeaders, body: responseBody?.toString() || '' })
      },
    }
    Promise.resolve(apiProxy(req, res)).catch(reject)
  })
}

test('Vercel API proxy forwards API requests and session cookies to the backend', async (t) => {
  const backend = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    res.writeHead(201, {
      'Content-Type': 'application/json',
      'Set-Cookie': 'tutor_session=test-session; HttpOnly; SameSite=Strict; Path=/',
    })
    res.end(JSON.stringify({
      method: req.method,
      url: req.url,
      cookie: req.headers.cookie,
      body: Buffer.concat(chunks).toString(),
    }))
  })
  await new Promise((resolve) => backend.listen(0, '127.0.0.1', resolve))
  const address = backend.address()
  const previousBackendUrl = process.env.BACKEND_URL
  const previousNodeEnv = process.env.NODE_ENV
  process.env.BACKEND_URL = `http://127.0.0.1:${address.port}`
  process.env.NODE_ENV = 'test'
  t.after(async () => {
    if (previousBackendUrl === undefined) delete process.env.BACKEND_URL
    else process.env.BACKEND_URL = previousBackendUrl
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousNodeEnv
    await new Promise((resolve, reject) => backend.close((error) => error ? reject(error) : resolve()))
  })

  const result = await invokeProxy({
    method: 'POST',
    url: '/api/proxy?__vesterProxyPath=auth%2Flogin&from=vercel',
    headers: { 'content-type': 'application/json', cookie: 'existing=value' },
    body: '{"email":"learner@example.test"}',
  })

  assert.equal(result.statusCode, 201)
  assert.match(result.headers['Set-Cookie'][0], /tutor_session=test-session/)
  assert.deepEqual(JSON.parse(result.body), {
    method: 'POST',
    url: '/api/auth/login?from=vercel',
    cookie: 'existing=value',
    body: '{"email":"learner@example.test"}',
  })

  const getResult = await invokeProxy({
    method: 'GET',
    url: '/api/proxy?__vesterProxyPath=chat%2Fpeople&cursor=next',
  })

  assert.equal(getResult.statusCode, 201)
  assert.deepEqual(JSON.parse(getResult.body), {
    method: 'GET',
    url: '/api/chat/people?cursor=next',
    body: '',
  })

  const registration = await invokeProxy({
    method: 'POST',
    url: '/api/proxy?__vesterProxyPath=auth%2Fregister',
    headers: { 'content-type': 'application/json' },
    body: '{"email":"new-learner@example.test","password":"test-only-password","displayName":"Test Learner","role":"student"}',
  })

  assert.equal(registration.statusCode, 201)
  assert.deepEqual(JSON.parse(registration.body), {
    method: 'POST',
    url: '/api/auth/register',
    body: '{"email":"new-learner@example.test","password":"test-only-password","displayName":"Test Learner","role":"student"}',
  })
})

test('Vercel API proxy reports missing backend configuration explicitly', async (t) => {
  const previousBackendUrl = process.env.BACKEND_URL
  delete process.env.BACKEND_URL
  t.after(() => {
    if (previousBackendUrl !== undefined) process.env.BACKEND_URL = previousBackendUrl
  })

  const result = await invokeProxy()

  assert.equal(result.statusCode, 503)
  assert.match(JSON.parse(result.body).error, /Set BACKEND_URL/)
})
