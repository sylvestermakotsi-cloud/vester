const numberWords = new Map([
  ['zero', '0'], ['one', '1'], ['two', '2'], ['three', '3'], ['four', '4'],
  ['five', '5'], ['six', '6'], ['seven', '7'], ['eight', '8'], ['nine', '9'],
  ['ten', '10'], ['eleven', '11'], ['twelve', '12'], ['thirteen', '13'],
  ['fourteen', '14'], ['fifteen', '15'], ['sixteen', '16'], ['seventeen', '17'],
  ['eighteen', '18'], ['nineteen', '19'], ['twenty', '20'],
])

export const normalizeTimedCatShortAnswer = (value) => String(value)
  .normalize('NFKC')
  .toLocaleLowerCase()
  .trim()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .split(/\s+/)
  .map((word) => numberWords.get(word) || word)
  .join(' ')
  .trim()

export const normalizeCatShortAnswerAiDraft = (value, candidates) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.suggestions)) {
    throw new Error('The AI marking response is not a suggestion list.')
  }
  const expected = new Map(candidates.map((candidate) => [candidate.questionIndex, candidate]))
  if (value.suggestions.length !== expected.size) throw new Error('The AI marking response must cover every unanswered short-answer question.')
  const seen = new Set()
  const suggestions = value.suggestions.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('An AI marking suggestion is invalid.')
    const candidate = expected.get(item.questionIndex)
    if (!candidate || seen.has(item.questionIndex)) throw new Error('An AI marking suggestion refers to an unknown or duplicate question.')
    seen.add(item.questionIndex)
    if (typeof item.awardPoint !== 'boolean') throw new Error('An AI marking suggestion must make a reviewable point decision.')
    if (typeof item.evidence !== 'string' || item.evidence.length > 500) throw new Error('AI marking evidence is invalid.')
    const evidence = item.evidence.trim()
    if (evidence && !candidate.response.toLocaleLowerCase().includes(evidence.toLocaleLowerCase())) {
      throw new Error('AI marking evidence is not present in the learner response.')
    }
    if (item.awardPoint && !evidence) throw new Error('A suggested mark needs a direct evidence quote.')
    const confidence = Number(item.confidence)
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new Error('AI marking confidence must be between zero and one.')
    if (typeof item.rationale !== 'string' || !item.rationale.trim() || item.rationale.length > 800) {
      throw new Error('AI marking rationale is invalid.')
    }
    return {
      questionIndex: item.questionIndex,
      awardPoint: item.awardPoint,
      confidence,
      evidence,
      rationale: item.rationale.trim(),
    }
  })
  return {
    suggestions,
    suggestedScore: suggestions.filter((suggestion) => suggestion.awardPoint).length,
  }
}
