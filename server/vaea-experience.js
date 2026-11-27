const SCHOOL_SECTORS = new Set(['early_childhood', 'primary', 'secondary'])

export function resolveEducationPathway({ user, institution, membership, context }) {
  if (context?.education_pathway) return context.education_pathway

  const institutionType = context?.institution_type || institution?.institution_type || user?.institution_type || ''
  const sector = context?.education_level || institution?.education_sector || user?.education_sector || ''
  const programmeCode = String(context?.programme_code || '').toUpperCase()

  if (programmeCode.includes('TVET') || ['technical_vocational', 'technical_vocational_institute'].includes(institutionType) ||
      ['technical_vocational'].includes(sector)) return 'tvet'
  if (['polytechnic'].includes(institutionType) || institutionType === 'polytechnic') return 'polytechnic'
  if (['college'].includes(institutionType) || institutionType === 'college') return 'college'
  if (['university', 'university_college'].includes(institutionType) || ['university', 'postgraduate'].includes(sector)) return 'university'
  if (['professional', 'professional_institute', 'adult_learning_centre', 'independent'].includes(institutionType) ||
      ['professional', 'adult_continuing', 'independent'].includes(sector)) return 'lifelong'
  if (SCHOOL_SECTORS.has(sector)) {
    const framework = String(context?.curriculum_framework || '').toUpperCase()
    if (framework.includes('844') || framework.includes('8-4-4')) return 'legacy_8_4_4'
    return 'cbe'
  }
  return 'independent'
}

export function educationExperience(pathway) {
  const experiences = {
    cbe: { framework: 'CBE', dashboard: 'school-cbe', showCompetencies: true, showStrands: true, showInstitutionalUnits: false },
    legacy_8_4_4: { framework: 'LEGACY_8_4_4', dashboard: 'school-legacy', showCompetencies: false, showStrands: false, showInstitutionalUnits: false },
    tvet: { framework: 'TVET', dashboard: 'tvet', showCompetencies: true, showStrands: false, showInstitutionalUnits: true },
    college: { framework: 'HIGHER_ED', dashboard: 'higher-ed', showCompetencies: false, showStrands: false, showInstitutionalUnits: true },
    polytechnic: { framework: 'HIGHER_ED', dashboard: 'higher-ed', showCompetencies: false, showStrands: false, showInstitutionalUnits: true },
    university: { framework: 'HIGHER_ED', dashboard: 'higher-ed', showCompetencies: false, showStrands: false, showInstitutionalUnits: true },
    lifelong: { framework: 'PROFESSIONAL', dashboard: 'professional', showCompetencies: true, showStrands: false, showInstitutionalUnits: true },
    independent: { framework: 'PERSONAL', dashboard: 'personal', showCompetencies: false, showStrands: false, showInstitutionalUnits: false },
  }
  return experiences[pathway] || experiences.independent
}
