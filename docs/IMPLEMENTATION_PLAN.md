# Implementation Plan

**Status:** Architecture audit complete; MySQL 8 selected; application/database migration work has not started.  
**Source of truth:** [ARCHITECTURE_AUDIT.md](ARCHITECTURE_AUDIT.md) records the current baseline, gaps, dependencies, risks, and detailed migration proposal.

## Phase 0 — Baseline and decisions

- Confirm database engine/provider, region/data residency, production topology, offline scope, retention policy, and operational owner.
- Stabilize the baseline tests; replace timing-based background-worker assertions with observable completion conditions.
- Define the institution/resource authorization matrix and the ownership rule for existing personal learning records.
- Take and restore-test an encrypted, consistent SQLite backup; record table counts, referential checks, balances, entitlements, and document hashes.

**Gate:** approved architecture and verified restore before runtime/schema changes.

## Phase 1 — Compatibility foundation

- Extract domain services from `server/index.js` while preserving current API contracts.
- Establish a canonical schema/migration source and database repository boundary; retain SQLite compatibility while testing.
- Add authentication, tenant-isolation, idempotency, and concurrent-write tests before introducing a second engine.
- Add external-service configuration checks and database/worker readiness telemetry.

**Gate:** existing workflows pass regression tests; migrations run from empty and populated fixtures.

## Phase 2 — AI and document intelligence

- Separate orchestration, context assembly, pedagogy policy, retrieval evidence, provider adapters, response validation, and usage/cost telemetry.
- Connect normal tutoring to authorized course/document retrieval with verified page-level citations and abstention behavior.
- Add document versions, OCR/image/table/math processing, course organization, semantic retrieval, and prompt-injection/quality evaluations.

**Gate:** grounding, citation validity, tenant authorization, privacy, document processing, and cost-budget evaluations pass.

## Phase 3 — Learning and assessment intelligence

- Add course enrolments, question-level evidence, misconception/repeated-error records, and reviewable mastery provenance.
- Expand the question bank, randomized exams, assignment types, partial/essay marking, lecturer moderation, and auditable marking history.

**Gate:** timing, recovery, marking, mastery evidence, role separation, and assessment-integrity tests pass.

## Phase 4 — Institutional scale, billing, and offline learning

- Add campus/faculty/department/semester/course-offering models and explicit tenant context across APIs and stored materials.
- Harden subscription and institutional payment flows; verify callback authenticity and reconcile amount/currency/receipt before credit or activation.
- Add IndexedDB cache/outbox with versioning, conflict handling, account isolation, and sync visibility. Keep exams, payments, and AI generation online-only unless separately reviewed.
- Add independent workers, durable queue operations, object storage, coordinated rate limits, monitoring, backups/PITR, and restore/deployment runbooks.

**Gate:** cross-tenant negatives, offline account-switch/conflict tests, payment reconciliation tests, load/soak tests, and restore drill pass.

## Database Cutover Gate

Provision managed MySQL 8 in non-production first. Rehearse export/import from a copy of the complete SQLite database; compare every table, preserve stable IDs/provider references, verify balances and entitlements, and run representative user flows. Cut over under maintenance mode with the source database retained read-only. Do not dual-write or point production at an empty database. After new writes begin, rollback requires a tested reverse migration or controlled forward-fix; changing the connection string alone is not safe.

## Acceptance for Every Phase

- Unit, migration, API/integration, authentication/authorization, and tenant-isolation tests.
- Relevant AI-grounding, document, payment, assessment, responsive UI, performance, and reliability checks.
- Updated deployment, data-handling, monitoring, recovery, and rollback documentation.
- A feature is not complete because its UI exists; end-to-end behavior and failure modes must be verified.
