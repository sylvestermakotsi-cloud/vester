#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const validClassifications = new Set([
  'official_curriculum', 'official_exam', 'supplementary', 'teacher_created', 'advanced_research',
])
const validSourceKinds = new Set([
  'official_curriculum', 'official_exam', 'teacher_upload', 'academic_reference', 'platform_internal',
])
const validPermissions = new Set([
  'reference_only', 'open_license', 'permission_granted', 'not_applicable',
])
const validModes = new Set([
  'simulation', 'physical_practical', 'data_investigation', 'guided_demonstration', 'other',
])
const datePattern = /^\d{4}-\d{2}-\d{2}$/

const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0
const asArray = (value) => Array.isArray(value) ? value : []
const normalizeDuplicateKey = (practical) => [
  practical.subjectCode,
  practical.gradeOrProgramme,
  practical.topic,
  practical.title,
].map((value) => String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()).join('|')

function isValidDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function safeUrl(value) {
  if (!isNonEmptyString(value)) return false
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

export function validatePracticalCatalogueBundle(bundle, database) {
  const errors = []
  const warnings = []
  const addError = (path, message) => errors.push({ path, message })
  const addWarning = (path, message) => warnings.push({ path, message })

  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    return { errors: [{ path: '$', message: 'Bundle must be a JSON object.' }], warnings, readyToPublish: false }
  }
  if (typeof database?.prepare !== 'function') {
    return { errors: [{ path: '$database', message: 'A read-only SQLite database is required.' }], warnings, readyToPublish: false }
  }

  const hasMigrationTable = database.prepare(`SELECT 1 FROM sqlite_master
    WHERE type = 'table' AND name = 'schema_migrations'`).get()
  if (!hasMigrationTable) {
    addError('$database', 'The supplied SQLite database has not been migrated.')
    return { errors, warnings, readyToPublish: false }
  }
  const migration = database.prepare(`SELECT MAX(CAST(version AS INTEGER)) AS version
    FROM schema_migrations`).get()
  if (!migration?.version || migration.version < 63) {
    addError('$database', 'Database schema version 063 or later is required.')
    return { errors, warnings, readyToPublish: false }
  }

  const catalogueId = bundle.catalogueId
  if (!isNonEmptyString(catalogueId)) {
    addError('catalogueId', 'Choose an existing catalogue by ID.')
  }
  const catalogue = isNonEmptyString(catalogueId)
    ? database.prepare(`SELECT * FROM practical_catalogues WHERE id = ?`).get(catalogueId)
    : null
  if (isNonEmptyString(catalogueId) && !catalogue) {
    addError('catalogueId', 'Catalogue does not exist in the supplied database.')
  } else if (catalogue?.status === 'archived') {
    addError('catalogueId', 'Archived catalogues cannot receive imported practicals.')
  }
  if (catalogue) {
    const curriculum = catalogue.curriculum_id
      ? database.prepare(`SELECT id, country_code, institution_id, education_framework_id, status
          FROM curricula WHERE id = ?`).get(catalogue.curriculum_id)
      : null
    if (catalogue.curriculum_id && !curriculum) {
      addError('catalogueId', 'Catalogue curriculum does not exist.')
    } else if (curriculum && (
      !['active', 'draft'].includes(curriculum.status)
      || (curriculum.country_code && curriculum.country_code !== catalogue.country_code)
      || (curriculum.institution_id && curriculum.institution_id !== catalogue.institution_id)
    )) {
      addError('catalogueId', 'Catalogue curriculum is not available in this country and institution scope.')
    }
    const version = catalogue.curriculum_version_id
      ? database.prepare(`SELECT version.framework_id, version.status
          FROM education_curriculum_versions version WHERE version.id = ?`)
        .get(catalogue.curriculum_version_id)
      : null
    if (catalogue.curriculum_version_id && !version) {
      addError('catalogueId', 'Catalogue curriculum version does not exist.')
    } else if (version && !['active', 'draft'].includes(version.status)) {
      addError('catalogueId', 'Catalogue curriculum version is not active or in draft.')
    } else if (curriculum && version
      && (!curriculum.education_framework_id || curriculum.education_framework_id !== version.framework_id)) {
      addError('catalogueId', 'Catalogue curriculum and framework version are not explicitly linked.')
    }
  }

  if (!Array.isArray(bundle.practicals) || bundle.practicals.length === 0) {
    addError('practicals', 'Include at least one practical draft.')
    return { errors, warnings, readyToPublish: false }
  }

  const activityCodes = new Set()
  const duplicateKeys = new Set()
  const existingRows = catalogue ? database.prepare(`
    SELECT activity.activity_code, revision.revision, revision.title, revision.subject_code,
      revision.grade_or_programme, revision.topic
    FROM practical_activities activity
    LEFT JOIN practical_revisions revision ON revision.activity_id = activity.id
    WHERE activity.catalogue_id = ?
    ORDER BY activity.activity_code, revision.revision
  `).all(catalogue.id) : []
  const latestRevisionByCode = new Map()
  for (const row of existingRows) {
    const latest = latestRevisionByCode.get(row.activity_code)
    if (!latest || (row.revision || 0) > (latest.revision || 0)) latestRevisionByCode.set(row.activity_code, row)
  }

  for (const [index, practical] of bundle.practicals.entries()) {
    const path = `practicals[${index}]`
    if (!practical || typeof practical !== 'object' || Array.isArray(practical)) {
      addError(path, 'Practical must be an object.')
      continue
    }

    if (!Number.isInteger(practical.revision) || practical.revision < 1) {
      addError(`${path}.revision`, 'Revision must be a positive integer.')
    }
    if (!isNonEmptyString(practical.activityCode)) {
      addError(`${path}.activityCode`, 'Activity code is required.')
    } else {
      if (activityCodes.has(practical.activityCode)) {
        addError(`${path}.activityCode`, 'Activity code is duplicated inside this bundle.')
      }
      activityCodes.add(practical.activityCode)
      const existing = latestRevisionByCode.get(practical.activityCode)
      const expectedRevision = existing ? (existing.revision || 0) + 1 : 1
      if (practical.revision !== expectedRevision) {
        addError(`${path}.revision`, `Next revision for this activity must be ${expectedRevision}.`)
      }
    }
    for (const field of ['title', 'subjectCode', 'subjectName', 'gradeOrProgramme', 'topic']) {
      if (!isNonEmptyString(practical[field])) addError(`${path}.${field}`, 'This field is required for catalogue discovery.')
    }

    if (!validClassifications.has(practical.classification)) {
      addError(`${path}.classification`, 'Choose a supported practical classification.')
    }
    if (practical.status !== undefined && practical.status !== 'draft') {
      addError(`${path}.status`, 'Imported practicals cannot be pre-verified, published or archived.')
    }

    const duplicateKey = normalizeDuplicateKey(practical)
    const existingDuplicate = existingRows.some((row) => row.activity_code !== practical.activityCode
      && row.title
      && normalizeDuplicateKey({
        subjectCode: row.subject_code,
        gradeOrProgramme: row.grade_or_programme,
        topic: row.topic,
        title: row.title,
      }) === duplicateKey)
    if (duplicateKeys.has(duplicateKey) || existingDuplicate) {
      addError(path, 'Practical duplicates an entry with the same subject, programme, topic and title.')
    }
    duplicateKeys.add(duplicateKey)

    for (const field of ['objectives', 'apparatus', 'hazards', 'safetyPrecautions', 'ppe', 'procedure']) {
      if (!Array.isArray(practical[field]) || practical[field].filter(isNonEmptyString).length === 0) {
        addError(`${path}.${field}`, 'Provide complete practical and safety information.')
      }
    }
    for (const field of ['expectedObservations', 'analysisQuestions', 'assessmentRubric']) {
      if (!Array.isArray(practical[field]) || practical[field].filter(isNonEmptyString).length === 0) {
        addWarning(`${path}.${field}`, 'Consider providing this learner/report component before review.')
      }
    }

    if (!Array.isArray(practical.supportedModes) || practical.supportedModes.length === 0
      || practical.supportedModes.some((mode) => !validModes.has(mode))) {
      addError(`${path}.supportedModes`, 'List at least one supported practical mode.')
    }

    const laboratoryDefinitionId = practical.laboratoryDefinitionId
    const hasSimulationMode = asArray(practical.supportedModes).includes('simulation')
    if (laboratoryDefinitionId) {
      const definition = database.prepare(`SELECT id, institution_id, status FROM laboratory_definitions WHERE id = ?`)
        .get(laboratoryDefinitionId)
      if (!definition || definition.status !== 'active') {
        addError(`${path}.laboratoryDefinitionId`, 'Simulator definition is missing or inactive.')
      } else if (catalogue?.institution_id && definition.institution_id
        && definition.institution_id !== catalogue.institution_id) {
        addError(`${path}.laboratoryDefinitionId`, 'Simulator belongs to a different institution.')
      }
    } else if (hasSimulationMode) {
      addError(`${path}.laboratoryDefinitionId`, 'Simulation mode requires an active laboratory definition.')
    }

    const sources = asArray(practical.sources)
    if (sources.length === 0) addError(`${path}.sources`, 'At least one attributable source is required.')
    let hasClassificationSource = false
    for (const [sourceIndex, source] of sources.entries()) {
      const sourcePath = `${path}.sources[${sourceIndex}]`
      if (!source || typeof source !== 'object' || Array.isArray(source)) {
        addError(sourcePath, 'Source must be an object.')
        continue
      }
      if (!validSourceKinds.has(source.sourceKind)) addError(`${sourcePath}.sourceKind`, 'Choose a supported source type.')
      if (source.sourceKind === practical.classification) hasClassificationSource = true
      for (const field of ['authorityName', 'documentTitle', 'sourceReference']) {
        if (!isNonEmptyString(source[field])) addError(`${sourcePath}.${field}`, 'Source authority, title and reference are required.')
      }
      if (source.sourceKind !== 'platform_internal'
        && !isNonEmptyString(source.sourceUrl) && !isNonEmptyString(source.sourceDocumentId)) {
        addError(`${sourcePath}.sourceUrl`, 'Provide a safe HTTP(S) source URL or an uploaded document ID.')
      }
      if (source.sourceUrl && !safeUrl(source.sourceUrl)) {
        addError(`${sourcePath}.sourceUrl`, 'Source URLs must use HTTP or HTTPS.')
      }
      if (!validPermissions.has(source.permissionStatus)) {
        addError(`${sourcePath}.permissionStatus`, 'Explicitly state the source reuse permission; unknown or restricted sources cannot be imported.')
      }
      if (source.permissionStatus === 'not_applicable' && source.sourceKind !== 'platform_internal') {
        addError(`${sourcePath}.permissionStatus`, 'Not-applicable permission is reserved for platform-internal provenance.')
      }
      if (source.permissionStatus === 'open_license' && !isNonEmptyString(source.licenseName)) {
        addError(`${sourcePath}.licenseName`, 'Name the open license before importing source material.')
      }
      if (source.verificationStatus && source.verificationStatus !== 'unreviewed') {
        addError(`${sourcePath}.verificationStatus`, 'Imported sources must remain unreviewed until a human reviewer verifies them.')
      }
      if (source.sourceKind === 'official_curriculum' || source.sourceKind === 'official_exam') {
        if (!isValidDate(source.publicationDate)) {
          addError(`${sourcePath}.publicationDate`, 'Official source publication date must use YYYY-MM-DD.')
        }
        addWarning(sourcePath, 'Official provenance and reuse permissions still require independent human verification.')
      }
      if (source.sourceKind === 'official_exam' && source.publicReleaseVerified !== true) {
        addError(`${sourcePath}.publicReleaseVerified`, 'Official examination material must be confirmed as publicly released.')
      }
      if (source.permissionStatus === 'reference_only') {
        addWarning(sourcePath, 'Reference-only permission supports attribution, not copying source text or media.')
      }
      if (source.sourceDocumentId) {
        const document = database.prepare(`SELECT id, institution_id, status FROM documents WHERE id = ?`)
          .get(source.sourceDocumentId)
        if (!document) addError(`${sourcePath}.sourceDocumentId`, 'Uploaded source document is not present in the supplied database.')
        else if (document.status !== 'ready') addError(`${sourcePath}.sourceDocumentId`, 'Uploaded source document must finish processing before review.')
        else if (!catalogue?.institution_id || document.institution_id !== catalogue.institution_id) {
          addError(`${sourcePath}.sourceDocumentId`, 'Uploaded source document is outside this catalogue institution scope.')
        }
      }
      if (source.pageReference || source.sectionReference) continue
      addWarning(sourcePath, 'Add a page or section reference so reviewers can verify the exact source passage.')
    }

    if (practical.classification === 'official_curriculum' && !hasClassificationSource) {
      addError(`${path}.sources`, 'Official-curriculum practicals require an official-curriculum source.')
    }
    if (practical.classification === 'official_exam' && !hasClassificationSource) {
      addError(`${path}.sources`, 'Official-exam practicals require a publicly released official-exam source.')
    }

    const links = asArray(practical.curriculumLinks)
    if (practical.curriculumLinks !== undefined && !Array.isArray(practical.curriculumLinks)) {
      addError(`${path}.curriculumLinks`, 'Curriculum links must be an array.')
    }
    if (practical.classification === 'official_curriculum' && links.length === 0) {
      addError(`${path}.curriculumLinks`, 'Official-curriculum practicals need at least one curriculum mapping.')
    }
    for (const [linkIndex, link] of links.entries()) {
      const linkPath = `${path}.curriculumLinks[${linkIndex}]`
      const hasOutcome = isNonEmptyString(link?.outcomeId)
      const hasUnit = isNonEmptyString(link?.academicUnitId)
      if (hasOutcome === hasUnit) {
        addError(linkPath, 'Choose exactly one curriculum outcome or academic unit.')
        continue
      }
      if (link.mappingStatus && link.mappingStatus !== 'unverified') {
        addError(`${linkPath}.mappingStatus`, 'Imported curriculum mappings must remain unverified until reviewed.')
      }
      if (hasOutcome) {
        const outcome = database.prepare(`SELECT curriculum.id AS curriculum_id, curriculum.institution_id
          FROM curriculum_learning_outcomes outcome
          JOIN curriculum_sub_strands sub_strand ON sub_strand.id = outcome.sub_strand_id
          JOIN curriculum_strands strand ON strand.id = sub_strand.strand_id
          JOIN learning_areas area ON area.id = strand.learning_area_id
          JOIN curricula curriculum ON curriculum.id = area.curriculum_id
          WHERE outcome.id = ?`).get(link.outcomeId)
        if (!outcome) addError(`${linkPath}.outcomeId`, 'Curriculum outcome does not exist.')
        else if (catalogue?.curriculum_id && outcome.curriculum_id !== catalogue.curriculum_id) {
          addError(`${linkPath}.outcomeId`, 'Curriculum outcome belongs to a different catalogue curriculum.')
        } else if (catalogue?.institution_id && outcome.institution_id
          && outcome.institution_id !== catalogue.institution_id) {
          addError(`${linkPath}.outcomeId`, 'Curriculum outcome belongs to a different institution.')
        }
      } else if (hasUnit) {
        const unit = database.prepare(`SELECT course.institution_id
          FROM academic_units unit
          JOIN academic_courses course ON course.id = unit.course_id
          WHERE unit.id = ?`).get(link.academicUnitId)
        if (!unit) addError(`${linkPath}.academicUnitId`, 'Academic unit does not exist.')
        else if (catalogue?.institution_id && unit.institution_id !== catalogue.institution_id) {
          addError(`${linkPath}.academicUnitId`, 'Academic unit belongs to a different institution.')
        }
      }
    }
  }

  warnings.push({
    path: '$',
    message: 'Validation never publishes content. All sources, curriculum mappings, safety information and official classifications require authorized human review.',
  })
  return { errors, warnings, readyToPublish: false }
}

function parseArguments(args) {
  const values = new Map()
  for (let index = 0; index < args.length; index += 1) {
    const name = args[index]
    if (!['--bundle', '--database'].includes(name) || !args[index + 1] || args[index + 1].startsWith('--')) {
      throw new Error('Usage: node scripts/validate-practical-catalogue.js --bundle <draft.json> --database <copied.sqlite>')
    }
    values.set(name, args[index + 1])
    index += 1
  }
  if (!values.has('--bundle') || !values.has('--database')) {
    throw new Error('Usage: node scripts/validate-practical-catalogue.js --bundle <draft.json> --database <copied.sqlite>')
  }
  return values
}

async function runCli() {
  const args = parseArguments(process.argv.slice(2))
  const bundle = JSON.parse(await readFile(resolve(args.get('--bundle')), 'utf8'))
  const database = new DatabaseSync(resolve(args.get('--database')), { readOnly: true })
  try {
    const result = validatePracticalCatalogueBundle(bundle, database)
    for (const issue of result.errors) console.error(`ERROR ${issue.path}: ${issue.message}`)
    for (const issue of result.warnings) console.warn(`REVIEW ${issue.path}: ${issue.message}`)
    console.log(`Catalogue intake validation: ${result.errors.length} error(s), ${result.warnings.length} review note(s).`)
    if (result.errors.length) process.exitCode = 1
  } finally {
    database.close()
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  runCli().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
}
