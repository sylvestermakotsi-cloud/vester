import test from 'node:test'
import assert from 'node:assert/strict'
import { aiPricingVersion, estimateAiCostMicros } from '../server/ai-costs.js'

test('estimates usage only when both operator-configured rates are valid', () => {
  assert.equal(estimateAiCostMicros({ inputTokens: 1000, outputTokens: 500, env: {} }), null)
  assert.equal(estimateAiCostMicros({
    inputTokens: 1000,
    outputTokens: 500,
    env: { AI_INPUT_USD_PER_MILLION_TOKENS: '2', AI_OUTPUT_USD_PER_MILLION_TOKENS: '8' },
  }), 6000)
  assert.equal(estimateAiCostMicros({
    inputTokens: 1000,
    outputTokens: 500,
    env: { AI_INPUT_USD_PER_MILLION_TOKENS: '-1', AI_OUTPUT_USD_PER_MILLION_TOKENS: '8' },
  }), null)
})

test('labels estimates with an explicit pricing version or the active model', () => {
  assert.equal(aiPricingVersion({ AI_PRICING_VERSION: 'provider-contract-2026-12', OPENAI_MODEL: 'model-a' }), 'provider-contract-2026-12')
  assert.equal(aiPricingVersion({ OPENAI_MODEL: 'model-a' }), 'model-a')
  assert.equal(aiPricingVersion({}), 'unversioned')
})