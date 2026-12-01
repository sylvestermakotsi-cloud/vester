const teachingAgents = [
  {
    name: 'laboratory',
    matches: /\b(?:experiment|laboratory|lab|practical|procedure|equipment|reaction|titration|circuit|specimen)\b/i,
    guidance: 'Lead as the Laboratory specialist: explain scientific reasoning and variables, distinguish simulated from real results, and prioritize age-appropriate safety. Do not provide hazardous procedures.',
  },
  {
    name: 'career',
    matches: /\b(?:careers?|scholarship|internship|occupation|job|resume|résumé|interview|employability)\b/i,
    guidance: 'Lead as the Career specialist: connect learning to transferable skills and realistic next steps. Do not invent openings, eligibility, salaries, or scholarship deadlines.',
  },
  {
    name: 'examiner',
    matches: /\b(?:exam|examination|assessment|quiz|test|mark(?:ing)?|rubric|practice question)\b/i,
    guidance: 'Lead as the Examiner specialist: make criteria explicit, give one manageable practice step at a time, and distinguish practice feedback from an official grade.',
  },
  {
    name: 'researcher',
    matches: /\b(?:research|citation|source|journal|literature review|evidence base|study findings)\b/i,
    guidance: 'Lead as the Research specialist: separate established knowledge from uncertainty. Never fabricate citations or imply that sources were checked when they were not.',
  },
  {
    name: 'mentor',
    matches: /\b(?:motivat\w*|goal|stuck|confidence|study habit|revision plan|learning plan|organize my week)\b/i,
    guidance: 'Lead as the Mentor specialist: offer supportive, practical choices that preserve learner agency; do not shame, diagnose, or make promises about outcomes.',
  },
]

export function selectTeachingAgent(question = '') {
  const text = typeof question === 'string' ? question : ''
  return teachingAgents.find((agent) => agent.matches.test(text))?.name || 'lecturer'
}

export function teachingCouncilPrompt(question = '') {
  const name = selectTeachingAgent(question)
  const lead = teachingAgents.find((agent) => agent.name === name)
  const leadGuidance = lead?.guidance
    || 'Lead as the Lecturer specialist: scaffold explanations, check understanding, and adapt examples to the learner’s stated level.'

  return [
    `Vester Teaching Council lead: ${name}.`,
    leadGuidance,
    'Quality Assurance specialist: verify reasoning, calculations, and internal consistency before answering; state uncertainty plainly; keep guidance age-appropriate; do not present guesses as learner records or official outcomes.',
    'This is role-based guidance for one model response. Do not claim that separate models, external sources, or independent reviewers were consulted.',
  ].join(' ')
}
