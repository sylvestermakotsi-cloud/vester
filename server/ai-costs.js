const nonNegativeRate = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

export function estimateAiCostMicros({ inputTokens, outputTokens, env = process.env }) {
  const inputRate = nonNegativeRate(env.AI_INPUT_USD_PER_MILLION_TOKENS)
  const outputRate = nonNegativeRate(env.AI_OUTPUT_USD_PER_MILLION_TOKENS)
  if (inputRate === null || outputRate === null) return null
  const safeInputTokens = Number.isFinite(Number(inputTokens)) ? Math.max(0, Number(inputTokens)) : 0
  const safeOutputTokens = Number.isFinite(Number(outputTokens)) ? Math.max(0, Number(outputTokens)) : 0
  return Math.round(safeInputTokens * inputRate + safeOutputTokens * outputRate)
}

export function aiPricingVersion(env = process.env) {
  return String(env.AI_PRICING_VERSION || env.OPENAI_MODEL || 'unversioned').trim().slice(0, 80)
}