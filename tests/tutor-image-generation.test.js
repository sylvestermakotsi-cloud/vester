import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { createServer as createHttpServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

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

test('generates, persists, and scopes optional tutor illustrations', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'vester-tutor-image-'))
  const appPort = await availablePort()
  const providerPort = await availablePort()
  const baseUrl = `http://127.0.0.1:${appPort}`
  const providerUrl = `http://127.0.0.1:${providerPort}`
  let chatRequests = 0
  let imageRequests = 0
  let failNextImage = false
  let uploadedVisionMessage = null
  const provider = createHttpServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/v1/chat/completions') {
      chatRequests += 1
      const request = JSON.parse(body)
      uploadedVisionMessage = request.messages.find((message) => Array.isArray(message.content)) || uploadedVisionMessage
      const content = chatRequests === 1
        ? 'Photosynthesis converts light into chemical energy.\n\n[[ILLUSTRATION: A clear, age-appropriate educational diagram of a green leaf absorbing sunlight and taking in carbon dioxide and water.]]'
        : chatRequests === 2
          ? 'Photosynthesis is how plants convert light into stored chemical energy.'
          : chatRequests === 3
            ? 'A cell contains structures with distinct roles.\n\n[[ILLUSTRATION: A clear educational cross-section of a typical plant cell.]]'
            : 'The image shows an educational diagram.'
      res.end(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 20 } }))
    } else if (req.url === '/v1/images/generations') {
      const payload = JSON.parse(body)
      imageRequests += 1
      assert.equal(payload.model, 'gpt-image-2.5-flare')
      assert.equal(payload.quality, 'low')
      assert.equal(typeof payload.safety_identifier, 'string')
      if (failNextImage) {
        failNextImage = false
        res.statusCode = 429
        res.end(JSON.stringify({ error: 'Rate limited' }))
      } else {
        res.end(JSON.stringify({ data: [{ b64_json: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l3sAAAAASUVORK5CYII=' }] }))
      }
    } else {
      res.statusCode = 404
      res.end(JSON.stringify({ error: 'Not found' }))
    }
  })
  await new Promise((resolve) => provider.listen(providerPort, '127.0.0.1', resolve))
  const server = spawn(process.execPath, [join(process.cwd(), 'server', 'index.js')], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(appPort),
      JWT_SECRET: 'isolated-tutor-image-test-secret',
      TUTOR_ENV_FILE: join(directory, 'missing.env'),
      DATABASE_PATH: join(directory, 'data', 'test.sqlite'),
      DOCUMENT_STORAGE_PATH: join(directory, 'documents'),
      OPENAI_API_KEY: 'test-provider-key',
      OPENAI_BASE_URL: `${providerUrl}/v1`,
      OPENAI_MODEL: 'test-chat-model',
      OPENAI_IMAGE_MODEL: 'gpt-image-2.5-flare',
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
        if (response.ok) { ready = true; break }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250))
      }
    }
    assert.equal(ready, true, `API did not become ready: ${serverOutput}`)
    const apiRequest = (path, cookie, method = 'GET', body) => fetch(`${baseUrl}/api${path}`, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const registerUser = async (email) => {
      const response = await apiRequest('/auth/register', '', 'POST', { email, password: 'secure-test-password', displayName: email })
      const payload = await response.json()
      assert.equal(response.status, 201, JSON.stringify(payload))
      return response.headers.get('set-cookie').split(';', 1)[0]
    }
    const ownerCookie = await registerUser('image-owner@example.test')
    const otherCookie = await registerUser('image-other@example.test')
    const conversationResponse = await apiRequest('/conversations', ownerCookie, 'POST', {})
    assert.equal(conversationResponse.status, 201)
    const { conversation } = await conversationResponse.json()
    const firstMessageResponse = await apiRequest(`/conversations/${conversation.id}/messages`, ownerCookie, 'POST', { content: 'Explain photosynthesis with a visual.' })
    const firstMessagePayload = await firstMessageResponse.json()
    assert.equal(firstMessageResponse.status, 200, JSON.stringify(firstMessagePayload))
    const firstMessage = firstMessagePayload.assistantMessage
    const imagePath = firstMessage.content.match(/!\[[^\]]+\]\((\/api\/tutor\/images\/[0-9a-f-]{36})\)/i)?.[1]
    assert.ok(imagePath, firstMessage.content)
    assert.equal(imageRequests, 1)

    const imageResponse = await fetch(`${baseUrl}${imagePath}`, { headers: { Cookie: ownerCookie } })
    assert.equal(imageResponse.status, 200)
    assert.equal(imageResponse.headers.get('content-type'), 'image/png')
    assert.ok((await imageResponse.arrayBuffer()).byteLength > 8)
    assert.equal((await fetch(`${baseUrl}${imagePath}`, { headers: { Cookie: otherCookie } })).status, 404)
    assert.equal((await fetch(`${baseUrl}${imagePath}`)).status, 401)

    const historyResponse = await apiRequest(`/conversations/${conversation.id}`, ownerCookie)
    const history = await historyResponse.json()
    assert.equal(historyResponse.status, 200)
    assert.ok(history.messages.some((message) => message.id === firstMessage.id && message.content.includes(imagePath)))

    const secondMessageResponse = await apiRequest(`/conversations/${conversation.id}/messages`, ownerCookie, 'POST', { content: 'What does chlorophyll do?' })
    assert.equal(secondMessageResponse.status, 200)
    assert.equal(imageRequests, 1)

    failNextImage = true
    const thirdMessageResponse = await apiRequest(`/conversations/${conversation.id}/messages`, ownerCookie, 'POST', { content: 'Show me a cell diagram.' })
    const thirdMessage = (await thirdMessageResponse.json()).assistantMessage
    assert.equal(thirdMessageResponse.status, 200)
    assert.match(thirdMessage.content, /couldn't create the optional illustration/i)

    const uploadedMessageResponse = await apiRequest(`/conversations/${conversation.id}/messages`, ownerCookie, 'POST', {
      content: 'Please explain this image.',
      imageDataUrl: 'data:image/jpeg;base64,/9j/2Q==',
    })
    const uploadedMessagePayload = await uploadedMessageResponse.json()
    assert.equal(uploadedMessageResponse.status, 200, JSON.stringify(uploadedMessagePayload))
    assert.match(uploadedMessagePayload.userMessage.imageUrl, /^\/api\/tutor\/message-images\//)
    assert.ok(uploadedVisionMessage.content.some((part) => part.type === 'image_url' && part.image_url.url === 'data:image/jpeg;base64,/9j/2Q=='))
    const uploadedImageResponse = await fetch(`${baseUrl}${uploadedMessagePayload.userMessage.imageUrl}`, { headers: { Cookie: ownerCookie } })
    assert.equal(uploadedImageResponse.status, 200)
    assert.equal(uploadedImageResponse.headers.get('content-type'), 'image/jpeg')
    assert.deepEqual([...new Uint8Array(await uploadedImageResponse.arrayBuffer())], [0xff, 0xd8, 0xff, 0xd9])
    assert.equal((await fetch(`${baseUrl}${uploadedMessagePayload.userMessage.imageUrl}`, { headers: { Cookie: otherCookie } })).status, 404)
    assert.equal((await apiRequest(`/conversations/${conversation.id}/messages`, ownerCookie, 'POST', {
      content: 'invalid file',
      imageDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
    })).status, 400)
    const uploadedHistory = await apiRequest(`/conversations/${conversation.id}`, ownerCookie)
    assert.ok((await uploadedHistory.json()).messages.some((message) => message.imageUrl === uploadedMessagePayload.userMessage.imageUrl))
  } finally {
    if (server.exitCode === null) {
      server.kill()
      await new Promise((resolve) => server.once('exit', resolve))
    }
    await new Promise((resolve) => provider.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})
