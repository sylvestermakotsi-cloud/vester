# Practical catalogue intake

The intake validator checks a draft JSON bundle against an existing catalogue and a copied SQLite database. It is read-only: it does not create records, verify sources, or publish practicals.

```powershell
node scripts/validate-practical-catalogue.js --bundle .\practicals-draft.json --database .\data\tutor-copy.sqlite
```

Use a local copy or backup with migration version `062` or later. Do not point the command at Railway's database path. Resolve every `ERROR`, then have an authorized reviewer verify all `REVIEW` notes in the original documents before using the existing authoring and publishing workflow.

## Bundle structure

The bundle identifies an existing catalogue. A practical includes the versioned content, provenance, supported modes, safety details, and optional curriculum mappings:

```json
{
  "catalogueId": "existing-catalogue-id",
  "practicals": [
    {
      "activityCode": "CHEM-PRACTICAL-001",
      "revision": 1,
      "status": "draft",
      "classification": "teacher_created",
      "title": "Example titration investigation",
      "subjectCode": "CHEM",
      "subjectName": "Chemistry",
      "gradeOrProgramme": "Programme or grade",
      "topic": "Acids and bases",
      "supportedModes": ["simulation", "physical_practical"],
      "laboratoryDefinitionId": "active-laboratory-definition-id",
      "objectives": ["State a measurable learning objective."],
      "apparatus": ["List the required apparatus."],
      "hazards": ["Describe relevant hazards."],
      "safetyPrecautions": ["Describe controls and safe procedure."],
      "ppe": ["List required personal protective equipment."],
      "procedure": ["Provide an ordered procedure step."],
      "expectedObservations": ["Describe what learners should record, not a fabricated result."],
      "analysisQuestions": ["Ask a question based on learner-recorded data."],
      "assessmentRubric": ["Describe an assessable criterion."],
      "sources": [
        {
          "sourceKind": "teacher_upload",
          "authorityName": "Author or issuing organization",
          "documentTitle": "Source document title",
          "documentRevision": "Document revision, if stated",
          "publicationDate": "2026-01-31",
          "sourceUrl": "https://example.invalid/source",
          "sourceReference": "Bibliographic or document reference",
          "pageReference": "Page, if applicable",
          "sectionReference": "Section, if applicable",
          "permissionStatus": "reference_only",
          "verificationStatus": "unreviewed"
        }
      ],
      "curriculumLinks": [
        {
          "outcomeId": "existing-curriculum-outcome-id",
          "mappingStatus": "unverified"
        }
      ]
    }
  ]
}
```

The values above are placeholders, not curriculum material or verified sources. Start each activity at revision `1`; later revisions must be the next revision number. Use exactly one of `outcomeId` or `academicUnitId` for a curriculum link. A simulation mode requires an active `laboratoryDefinitionId`; physical or data-investigation activities can omit it.

Source permission must be explicit. `reference_only` permits attribution, not copying source text or media. `open_license` requires `licenseName`. Official examination sources must be confirmed as publicly released; confidential material must never be included. An import cannot mark its sources or curriculum mappings verified, and its status must remain `draft`. The existing human review workflow is still required before publication.
