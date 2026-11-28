const normalizeBaseUrl = (value) => String(value || 'https://api.openai.com/v1').replace(/\/+$/, '')

export class OpenAiCompatibleProvider {
  constructor(env = process.env) {
    this.env = env
  }

  async chat({ messages, purpose = 'tutoring', json = false, timeoutMs = 60_000 }) {
    const apiKey = this.env.OPENAI_API_KEY
    if (!apiKey) {
      const error = new Error('AI tutoring is not configured.')
      error.code = 'AI_NOT_CONFIGURED'
      throw error
    }
    const baseUrl = normalizeBaseUrl(this.env.OPENAI_BASE_URL)
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.env.OPENAI_MODEL || 'gpt-6-luna',
        messages,
        reasoning_effort: 'medium',
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) {
      await response.body?.cancel()
      const error = new Error(`AI provider returned HTTP ${response.status}.`)
      error.code = 'AI_PROVIDER_ERROR'
      error.status = response.status
      throw error
    }
    const payload = await response.json()
    const content = payload.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) {
      const error = new Error('The AI provider returned an empty response.')
      error.code = 'AI_EMPTY_RESPONSE'
      throw error
    }
    return {
      content: content.trim(),
      provider: baseUrl,
      model: this.env.OPENAI_MODEL || 'gpt-6-luna',
      usage: payload.usage || {},
    }
  }

  async image({ prompt, userId, timeoutMs = 90_000 }) {
    const apiKey = this.env.OPENAI_API_KEY
    if (!apiKey) throw new Error('Image generation is not configured.')
    const baseUrl = normalizeBaseUrl(this.env.OPENAI_BASE_URL)
    const response = await fetch(`${baseUrl}/images/generations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.5-flare',
        prompt: `Create a safe, age-appropriate educational illustration. Do not include words or labels in the image. ${prompt}`,
        size: '1024x1024',
        quality: 'low',
        output_format: 'png',
        safety_identifier: userId,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) throw new Error(`Image provider returned HTTP ${response.status}.`)
    return response.json()
  }
}

export function createAiProvider(env = process.env) {
  return new OpenAiCompatibleProvider(env)
}
