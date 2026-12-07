import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { validatePracticalCatalogueBundle } from '../scripts/validate-practical-catalogue.js'

function createDatabase() {
  const database = new DatabaseSync(':memory:')
  database.exec(`
    CREATE TABLE schema_migrations (version TEXT PRIMARY KEY);
    INSERT INTO schema_migrations VALUES ('063');
    CREATE TABLE practical_catalogues (
      id TEXT PRIMARY KEY, institution_id TEXT, country_code TEXT, education_pathway TEXT,
      curriculum_id TEXT, curriculum_version_id TEXT, status TEXT, catalogue_code TEXT
    );
    CREATE TABLE practical_activities (id TEXT PRIMARY KEY, catalogue_id TEXT, activity_code TEXT);
    CREATE TABLE practical_revisions (
      id TEXT PRIMARY KEY, activity_id TEXT, revision INTEGER, title TEXT,
      subject_code TEXT, grade_or_programme TEXT, topic TEXT, status TEXT
    );
    CREATE TABLE laboratory_definitions (id TEXT PRIMARY KEY, institution_id TEXT, status TEXT);
    CREATE TABLE documents (id TEXT PRIMARY KEY, institution_id TEXT, status TEXT);
    CREATE TABLE curricula (
      id TEXT PRIMARY KEY, institution_id TEXT, country_code TEXT, education_framework_id TEXT, status TEXT
    );
    CREATE TABLE education_curriculum_versions (id TEXT PRIMARY KEY, framework_id TEXT, status TEXT);
    CREATE TABLE education_frameworks (id TEXT PRIMARY KEY, metadata_json TEXT);
    CREATE TABLE curriculum_learning_outcomes (id TEXT PRIMARY KEY, sub_strand_id TEXT);
    CREATE TABLE curriculum_sub_strands (id TEXT PRIMARY KEY, strand_id TEXT);
    CREATE TABLE curriculum_strands (id TEXT PRIMARY KEY, learning_area_id TEXT);
    CREATE TABLE learning_areas (id TEXT PRIMARY KEY, curriculum_id TEXT);
    CREATE TABLE academic_units (id TEXT PRIMARY KEY, course_id TEXT);
    CREATE TABLE academic_courses (id TEXT PRIMARY KEY, institution_id TEXT);
    INSERT INTO practical_catalogues
      VALUES ('catalogue-1', 'institution-1', 'KE', 'cbe', 'curriculum-1', NULL, 'draft', 'KE-CBE');
    INSERT INTO laboratory_definitions VALUES ('chemistry-lab', 'institution-1', 'active');
    INSERT INTO curricula VALUES ('curriculum-1', 'institution-1', 'KE', 'framework-cbe', 'active');
    INSERT INTO education_frameworks VALUES ('framework-cbe', '{}');
    INSERT INTO education_curriculum_versions VALUES ('version-cbe', 'framework-cbe', 'active');
    INSERT INTO education_frameworks VALUES ('framework-other', '{}');
    INSERT INTO education_curriculum_versions VALUES ('version-other', 'framework-other', 'active');
    INSERT INTO curriculum_learning_outcomes VALUES ('outcome-1', 'sub-strand-1');
    INSERT INTO curriculum_sub_strands VALUES ('sub-strand-1', 'strand-1');
    INSERT INTO curriculum_strands VALUES ('strand-1', 'area-1');
    INSERT INTO learning_areas VALUES ('area-1', 'curriculum-1');
  `)
  return database
}

function validBundle(overrides = {}) {
  return {
    catalogueId: 'catalogue-1',
    practicals: [{
      activityCode: 'CHEM-001',
      revision: 1,
      classification: 'teacher_created',
      title: 'Model acid-base titration',
      subjectCode: 'CHEM',
      subjectName: 'Chemistry',
      gradeOrProgramme: 'Grade 10',
      topic: 'Acids and bases',
      supportedModes: ['simulation', 'physical_practical'],
      laboratoryDefinitionId: 'chemistry-lab',
      objectives: ['Estimate acid concentration.'],
      apparatus: ['Burette', 'Conical flask'],
      hazards: ['Sodium hydroxide is corrosive.'],
      safetyPrecautions: ['Avoid skin contact.'],
      ppe: ['Goggles', 'Gloves'],
      procedure: ['Add titrant slowly while swirling.'],
      sources: [{
        sourceKind: 'teacher_upload',
        authorityName: 'Teacher',
        documentTitle: 'Teacher-created titration notes',
        sourceReference: 'Author-created',
        sourceUrl: 'https://example.test/titration',
        permissionStatus: 'reference_only',
        verificationStatus: 'unreviewed',
        sectionReference: 'Procedure',
      }],
      curriculumLinks: [],
      ...overrides.practical,
    }],
    ...overrides.bundle,
  }
}

test('validates a draft bundle without marking it publishable', () => {
  const database = createDatabase()
  try {
    const result = validatePracticalCatalogueBundle(validBundle(), database)
    assert.deepEqual(result.errors, [])
    assert.equal(result.readyToPublish, false)
    assert.ok(result.warnings.some(({ message }) => /reference-only/i.test(message)))
    assert.ok(result.warnings.some(({ message }) => /never publishes/i.test(message)))
  } finally {
    database.close()
  }
})

test('rejects invalid mappings, unsupported simulations and incomplete safety information', () => {
  const database = createDatabase()
  try {
    const bundle = validBundle({
      practical: {
        laboratoryDefinitionId: 'missing-lab',
        curriculumLinks: [{ outcomeId: 'missing-outcome', mappingStatus: 'verified' }],
        ppe: [],
      },
    })
    const result = validatePracticalCatalogueBundle(bundle, database)
    assert.ok(result.errors.some(({ path }) => path.endsWith('.laboratoryDefinitionId')))
    assert.ok(result.errors.some(({ path }) => path.endsWith('.outcomeId')))
    assert.ok(result.errors.some(({ path }) => path.endsWith('.mappingStatus')))
    assert.ok(result.errors.some(({ path }) => path.endsWith('.ppe')))
  } finally {
    database.close()
  }
})

test('rejects unverified or confidential official examination content', () => {
  const database = createDatabase()
  try {
    const bundle = validBundle({
      practical: {
        classification: 'official_exam',
        sources: [{
          sourceKind: 'official_exam',
          authorityName: 'Exam authority',
          documentTitle: 'Examination paper',
          sourceReference: 'Paper 1',
          sourceUrl: 'https://example.test/paper',
          permissionStatus: 'restricted',
          verificationStatus: 'verified',
          publicationDate: '2026-02-31',
          publicReleaseVerified: false,
        }],
      },
    })
    const result = validatePracticalCatalogueBundle(bundle, database)
    assert.ok(result.errors.some(({ path }) => path.endsWith('.permissionStatus')))
    assert.ok(result.errors.some(({ path }) => path.endsWith('.verificationStatus')))
    assert.ok(result.errors.some(({ path }) => path.endsWith('.publicationDate')))
    assert.ok(result.errors.some(({ path }) => path.endsWith('.publicReleaseVerified')))
  } finally {
    database.close()
  }
})

test('detects duplicates in an existing catalogue and prevents pre-published imports', () => {
  const database = createDatabase()
  try {
    database.exec(`
      INSERT INTO practical_activities VALUES ('existing-activity', 'catalogue-1', 'CHEM-001');
      INSERT INTO practical_revisions VALUES
        ('existing-revision', 'existing-activity', 1, 'Model acid-base titration', 'CHEM', 'Grade 10', 'Acids and bases', 'published');
    `)
    const bundle = validBundle({ practical: { activityCode: 'CHEM-002', status: 'published' } })
    const result = validatePracticalCatalogueBundle(bundle, database)
    assert.ok(result.errors.some(({ path }) => path === 'practicals[0]'))
    assert.ok(result.errors.some(({ path }) => path.endsWith('.status')))
  } finally {
    database.close()
  }
})

test('rejects curriculum versions that are not linked to the catalogue curriculum', () => {
  const database = createDatabase()
  try {
    database.prepare("UPDATE practical_catalogues SET curriculum_version_id = 'version-other' WHERE id = 'catalogue-1'").run()
    const result = validatePracticalCatalogueBundle(validBundle(), database)
    assert.ok(result.errors.some(({ path, message }) => path === 'catalogueId' && /not explicitly linked/i.test(message)))
  } finally {
    database.close()
  }
})
