const teachingStyles = {
  early_childhood: {
    label: 'early childhood',
    guidance: 'Use very short sentences, familiar objects, play-based examples, and one small idea at a time. Avoid abstract terminology and invite the learner to explain or demonstrate what they noticed.',
  },
  primary: {
    label: 'primary school',
    guidance: 'Use concrete, familiar examples and plain language. Break explanations into small steps, model one worked example, then give a short supported practice question. Introduce subject terms gently and define them.',
  },
  secondary: {
    label: 'secondary or high school',
    guidance: 'Use age-respectful language and the relevant subject vocabulary. Connect concepts to worked examples, show reasoning step by step, then move toward independent practice and exam-style application when useful. Do not oversimplify.',
  },
  tvet: {
    label: 'technical and vocational training',
    guidance: 'Connect concepts to practical tasks, tools, workplace situations, and observable competencies. Explain the procedure and why each step matters, include troubleshooting and safety considerations where relevant, then ask the learner to apply the skill.',
  },
  higher_ed: {
    label: 'college, polytechnic, or university',
    guidance: 'Use discipline-appropriate terminology and build from core principles to application. Show assumptions and reasoning, compare relevant approaches, and support independent analysis rather than defaulting to school-level summaries.',
  },
  postgraduate: {
    label: 'postgraduate study',
    guidance: 'Engage at advanced depth: make assumptions explicit, compare methods and interpretations, evaluate evidence and limitations, and distinguish established findings from uncertainty. Avoid introductory explanations unless requested.',
  },
  professional: {
    label: 'professional or continuing education',
    guidance: 'Respect prior experience and connect concepts to practical decisions, current responsibilities, and realistic cases. Keep explanations efficient, identify trade-offs, and offer an actionable application or reflection.',
  },
  independent: {
    label: 'independent learning',
    guidance: "Do not assume the learner's age, curriculum, or prior knowledge. Start with a clear explanation and a simple example; if the right depth depends on an unknown level, ask one brief clarifying question.",
  },
}

export function educationTeachingStyle({ educationSector = '', pathway = '', academicLevel = '' } = {}) {
  const sector = String(educationSector).trim().toLowerCase()
  const educationPathway = String(pathway).trim().toLowerCase()
  const selectedStyle = sector === 'early_childhood'
    ? teachingStyles.early_childhood
    : sector === 'primary'
      ? teachingStyles.primary
      : sector === 'secondary'
        ? teachingStyles.secondary
        : ['cbe', 'legacy_8_4_4'].includes(educationPathway)
          ? teachingStyles.primary
          : sector === 'technical_vocational' || educationPathway === 'tvet'
            ? teachingStyles.tvet
            : sector === 'postgraduate'
              ? teachingStyles.postgraduate
              : ['college', 'polytechnic', 'university'].includes(sector)
                || ['college', 'polytechnic', 'university'].includes(educationPathway)
                ? teachingStyles.higher_ed
                : ['professional', 'adult_continuing'].includes(sector) || educationPathway === 'lifelong'
                  ? teachingStyles.professional
                  : teachingStyles.independent
  const level = typeof academicLevel === 'string' ? academicLevel.trim() : ''
  return `Education level: ${selectedStyle.label}${level ? `; learner's class, year, or academic level: ${level}` : ''}. ${selectedStyle.guidance} Calibrate depth to this stated context, not stereotypes; preserve accuracy and respect, and increase or reduce detail when the learner asks.`
}