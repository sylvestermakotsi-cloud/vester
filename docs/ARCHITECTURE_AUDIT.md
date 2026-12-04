# VESTER Architecture Audit and Migration Proposal

## 2026-12-04 Expansion Implementation Update

The repository now contains migration 056 for AI evaluation and fallback telemetry, curriculum coverage, teacher workload snapshots, career profiles and opportunities, accessibility preferences, external-integration configuration, and offline content bundles. Implemented runtime slices include:

- repeated-error detection derived from submitted practice answers, with learner dispute/resolution controls;
- primary/fallback OpenAI-compatible provider selection, latency/failure telemetry, and operator-configured cost estimates;
- student career profiles and institution/global published opportunity listings;
- teacher workload summaries from assigned classes, learners, unmarked submissions and upcoming sessions;
- institution curriculum coverage records and assigned-teacher update controls;
- accessibility preferences in account settings;
- account privacy export fields for gap patterns/reviews, career, accessibility and offline bundle metadata;
- external-integration records as a tenant-scoped configuration foundation, not as a verified live LMS/SIS/SCORM connector.

Career, integration, research and quality features remain bounded by source verification and human review. No career opening, academic quality score or external institution result is treated as automatically verified without a source or authorized reviewer.

**Audit date:** 2026-12-03
**Scope:** Repository and configured local SQLite database, including Phases 2–5 implementation. This is not a penetration test, production review, or certification of payment-provider configuration.

## Executive Summary

VESTER is a working React/TypeScript learning application delivered by a Node.js modular monolith. Existing workflows include student and staff roles, institution memberships and rosters, document processing, AI-assisted tutoring, timed class CATs, assignments and teacher-reviewed marking, guardian links, online classes, billing, chat, labs, and learner activity.

The active API runtime uses synchronous SQLite through `node:sqlite` `DatabaseSync`. The documented Railway deployment uses a persistent SQLite volume; Vercel serves the frontend and proxies API requests. A PostgreSQL adapter and SQLite-to-PostgreSQL copy script exist, but neither is wired into the runtime. The MySQL schema file is a stub. No production database engine or cutover has been verified, so no alternative database is selected by this audit.

**Operational safety:** preserve the current application and data. Do not run `db:postgres:migrate`, point it at a live database, change `DATABASE_PATH`, or perform a database cutover as part of this plan. Confirm the production owner, hosting settings, backups, and provider directly before any live data operation.

## Verified Baseline

### Application and API

- Frontend: React 18, TypeScript, Vite. Main UI/state is concentrated in `src/App.tsx`; chat is separately implemented in `src/ChatPage.tsx`.
- Backend: a hand-routed Node HTTP API in `server/index.js` (about 8,000 lines), with separate helpers for extraction, OCR, indexing/retrieval, email, payments, video/library search, and worker polling.
- Runtime: Node 22 built-in `node:sqlite` `DatabaseSync`; SQLite WAL and foreign keys are enabled. Database calls are synchronous and direct SQL is pervasive, so this is not a driver-toggle migration.
- Desktop: Electron shell and preload bridges exist. The web frontend has mobile responsive styling, but there is no Android APK or general offline web application/service worker.
- Authorization: authenticated routes use user-scoped queries in many individual endpoints; staff access often checks institution membership, class assignment, or roster membership. This is useful groundwork, but tenancy is enforced route by route rather than through a single mandatory tenant context.

### Database and migrations

- The configured local database passed `PRAGMA integrity_check` (`ok`) in this audit. Its migration table is at `040`, with 147 application tables; no rows or account details were inspected for this check.
- Source migrations run through `049`. Core tables are still initialized inline in `server/index.js`; later schema changes are applied from `server/migrations/` by `server/migrations.js` during startup. The configured local database remains at migration `040`; it was not migrated.
- `tests/migrations.test.js` exercises applying all source migrations to a fresh SQLite test database and checks selected schema, constraints, and seeded data. The local database was not migrated during this audit.
- Migrations are forward-only. There is no cross-engine migration suite or demonstrated production cutover process.

### AI, learning, and documents

- AI calls use an OpenAI-compatible `/chat/completions` endpoint, with environment-configurable base URL/model, request timeout, token usage logging, and per-user request limiting.
- Student profile, education level, teaching mode, and the current conversation subject are included in the tutor system context. Conversation history is bounded to the latest 16 messages. Learners can explicitly enable a personal-tutor research mode that retrieves their own processed notes using SQLite FTS5 and requires source citations. Citation labels are checked against the retrieved passage list, invalid labels are removed, and valid source references are persisted with the assistant message; this verifies source identity, not whether a cited passage entails every claim. If no notes match or the model returns no valid citation, the tutor explains that limitation. There is no embedding model, vector retrieval, reranker, or answer-quality evaluator.
- Separate document Q&A retrieves passages scoped by `documents.user_id` and asks the model to cite `[Source N]`. Generated citations are post-validated against retrieved passages; unsupported labels are removed, only cited passages are returned as sources, and answers without a valid citation are marked ungrounded with a clear fallback.
- Upload accepts PDF, DOCX, PPTX, TXT, and Markdown; originals are written to local filesystem storage. File type is selected by extension plus declared MIME type; content signatures, malware scanning, image uploads, and table/math-structure extraction are not present. Per-file size is bounded by configuration.
- PDF text extraction retains page numbers; DOCX extraction is raw text without page structure; PPTX extraction walks slide XML. Chunking uses a fixed character window/overlap. Scanned-PDF OCR is an optional remote `OCR_API_URL` contract; OCR is not automatically deployed. Images are not a supported academic-document input.
- Documents have SHA-256 deduplication and a `user_id`; `institution_id` exists but is optional and is not used by retrieval authorization. There is no document version/history model, course/unit/topic organization, S3 adapter, embeddings table, or deletion/retention workflow for object storage.
- Learning tables include `learning_topics`, `learning_events`, and `learner_mastery`. Completed personal practice now also records per-question responses and source-linked mastery evidence. Broader class/assignment question history, a unified audited profile, structured misconception/repeated-error records, and reviewed corrections to AI-derived learning records remain incomplete.

### Assessment, institutional workflows, and dashboards

- Personal practice attempts now resume from saved answers with sanitized questions, stable server-side randomized forms, authoritative expiry, and idempotent automatic scoring. Timed class CATs persist randomized question/option forms and retain the same form through recovery.
- A teacher-owned reusable question bank and immutable assessment-version snapshots support personal practice and class CAT content. Teachers can inspect submitted individual CAT attempts within their assigned classes; students can appeal, and teacher decisions preserve the original mark alongside any revision.
- CAT event histories capture server-observed start, coalesced answer checkpoints, submission/timeout, teacher review, and appeal actions. Hash-linked rows are append-only while the attempt exists and cascade with attempt deletion; current teachers and the affected student can inspect the same history and its limitations.
- Assigned teachers can review submitted practical evidence and institution-linked project portfolios. Review decisions/feedback are append-only; verified work is recorded as verified learner evidence, and portfolio work returned for revision can be resubmitted. These records do not automatically change assessment marks.
- The event trail does not record answer content or device activity and does not infer misconduct. Older attempts may lack complete history; the hash chain detects changes to retained entries but is not resistant to a database administrator rewriting the full chain.
- Institutions, academic levels/programmes/courses/units, memberships, classes, rosters, guardians, online classes, fee categories, and role-aware staff pages exist. The additive academic-structure implementation now adds campuses, faculties, departments, course-to-department links, institution-scoped course offering management, and admin-managed student course enrolment with tenant and student-role checks. A consistent lecturer-owned course material model remains incomplete.
- Student-owned subjects are distinct from `academic_courses` and `academic_units`; the latter are not yet the organizing context for the student tutor, documents, assessments, or mastery.
- Student, teacher/lecturer/tutor, parent, institution-admin, finance, safeguarding, and super-admin surfaces are present to varying depths. UI availability does not itself constitute complete tenant isolation; each new endpoint still needs explicit scope/role tests.
- The teacher command centre now shows class-scoped support prompts from recorded learner mastery below 50% after at least two attempts, with the evidence source and a teacher follow-up suggestion. It does not create risk scores or act on a learner automatically.
- Institution administrators, registrars, and safeguarding officers can submit a constrained study-task request for an enrolled learner. The institution-scoped action queue requires a different authorized reviewer; task creation and the executed status commit together, and request/review/execution are audited.

### Billing, authentication, and security

- Plans are seeded as VESTER FREE, BASIC KSh 100, PREMIUM KSh 150, and ULTIMATE KSh 200 monthly (stored as minor currency units). Entitlements currently include selected AI/document counts; enforcement is primarily a premium-access state gate and does not consistently meter each plan quota.
- Two distinct payment paths exist: individual subscriptions (`payments`/`subscriptions`/`subscription_entitlements`) and institutional student fees (`billing_payments`/`student_fee_accounts`). STK callbacks verify the expected amount, phone number, and receipt before crediting balances. Both paths now persist idempotent callback events; subscription payment state, entitlement, invoice, and notification updates commit together. Callback authentication remains a shared query-string secret, not a signed provider payload, and live provider reconciliation has not been verified.
- Passwords use salted scrypt; sessions use HMAC-signed tokens backed by revocable session rows and `HttpOnly`, `SameSite=Strict`, `Secure`-in-production cookies. Email verification/password-reset flows are implemented behind optional email configuration. Auth/rate limits use SQLite and therefore become a write/coordination dependency at scale.
- Security headers include CSP, `X-Frame-Options`, `nosniff`, and referrer policy. The CSP permits the PhET origin used by chemistry simulations and now permits the exact Wandbox origin used by the programming lab in `connect-src`. The UI discloses that submitted code is sent to Wandbox and warns against submitting secrets or private code.
- Role/roster checks and many user-scoped SQL predicates are present. Multi-institution endpoints that choose the first matching membership instead of requiring a selected institution are ambiguous for users with multiple memberships. `requireRole` supports an institution ID, but callers must supply and consistently enforce it.
- Consent, audit, privacy export, and account deletion tables/routes exist; retention schedules, auditable administrative marking changes, encryption-at-rest deployment policy, managed-secret procedures, and a tested restore process are not established by this repository.

### Deployment and operations

- The documented Vercel/Railway deployment uses a persistent Railway volume for SQLite; Docker Compose also mounts a persistent SQLite volume. Keep one API replica while SQLite is the runtime database.
- `pg` is a package dependency and `server/postgres-adapter.js` provides a helper, but `server/index.js` does not use it. `server/postgres-migrate.js` infers basic PostgreSQL column types and copies rows; it does not reproduce the SQLite schema's full constraints, indexes, or triggers and is not a production migration path. `MYSQL_URL` and `DATABASE_DRIVER` in Compose do not switch the runtime, and `server/mysql-schema.sql` is only a reference stub.
- Document and activity workers and timed maintenance run in-process. They are not independent durable workers coordinated across replicas.
- Health check reports app/provider availability but not database dependency latency, pool saturation, queue depth, OCR status, payment reconciliation backlog, or readiness for schema migrations.

## Confirmed Gaps Against the Brief

1. **AI intelligence:** personal-tutor retrieval is opt-in and limited to the learner's own uploaded notes. There is no institution/course corpus, semantic retrieval, entailment or answer-quality evaluation, adaptive pedagogical planner, misconception tracking, or provider-independent model adapter contract.
2. **Document intelligence:** no image ingestion, deployed OCR, semantic/math/table extraction, document versions, embeddings, course organization, object storage, or tenant-aware shared course documents.
3. **Learning intelligence:** institution course enrolments and personal-practice question history/mastery provenance now have foundations. Class/assignment assessment history, a fully canonical learner profile, structured misconception/repeated-error records, and reviewed corrections to AI-derived learning records remain.
4. **Assessment:** expanded question-bank and timed CAT workflows are present, but exam/assignment model breadth, partial/essay marking, moderation, detailed audit events, and robust analytics remain incomplete.
5. **Institutional platform:** campus/faculty/department hierarchy, course offerings, and explicit student course enrolment now have schema and scoped API foundations. User-owned personal learning objects and shared course materials are not yet consistently linkable to institutional courses.
6. **Scale/offline:** a single-process synchronous SQLite API and local document storage remain. Study-task completion now has a durable, account-scoped browser queue and revision-aware API sync; there is still no general offline application shell/service worker. Direct client-to-database connections would be unsafe and are not proposed.
7. **Reliability/testing:** focused integration coverage exercises personal-attempt recovery/expiry, timed-assignment expiry, stable CAT forms, answer-key protection, individual teacher review, appeal revisions, private tutor retrieval/citations, practical and portfolio review, and approval-gated task creation. No production migration rehearsal, load/soak test, restore drill, or cross-device verification was performed.

## Recommended Target Shape

Keep a **modular monolith** and extend the current SQLite runtime safely while its deployment and operational constraints are confirmed:

- Identity/session and authorization.
- Institutions/academic structure/enrolment.
- Learning records and mastery evidence.
- Document intake/extraction/OCR/indexing/retrieval.
- AI orchestration (provider adapters, context assembly, pedagogy policy, retrieval evidence, response validation, telemetry).
- Assessment/question bank/exams/marking.
- Subscription, institutional billing, Daraja reconciliation.
- Notifications, reporting, audit, and operations.

All browser, web, and desktop clients should continue to use the authenticated API; none receives a database credential. Do not add a second transactional database adapter or select PostgreSQL/MySQL until the production owner confirms the need and a tested migration/rollback plan is approved.

Keep existing in-process workers until a durable worker design is justified by deployment needs. The current offline outbox is limited to authenticated, revisioned study-task completion with explicit conflict handling; integrity-sensitive exams and payments remain online-only unless separately reviewed.

## Proposed Implementation Order

The ordered implementation sequence is in [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md). It begins with operational facts, then exam reliability, connected exam workflows, transparent integrity review, and adjacent platform workflows. No database cutover is approved.

## Dependencies and Decisions

- **Database:** SQLite is the implemented runtime and the documented Railway deployment choice. The actual production configuration is not available for verification. A future database provider, region, and migration remain undecided.
- **Runtime libraries:** Do not add a database driver, queue, or storage adapter until a corresponding architecture decision and migration plan are approved.
- **Secrets/infrastructure:** database TLS URL in a secret manager, private S3 bucket policy, OCR credentials, OpenAI-compatible provider credentials, Daraja production credentials and callback verification, email sender, backups and monitoring.
- **Product decisions:** institution licensing and per-seat model; course sharing permissions; offline conflict semantics; retention/deletion; AI-data processing/consent; Kenyan data protection obligations and institution-specific policy.

## Migration Risks and Rollback

- **Data loss/duplication:** payment ledgers and subscription entitlements are separate; verify each independently and preserve provider/idempotency references. Never infer payment success from STK initiation.
- **Semantic drift:** any future cross-engine move must map SQLite FTS5, `INSERT OR IGNORE`, date functions, JSON, boolean/integer conventions, constraints, and transaction behavior explicitly.
- **Tenant leakage:** adding `institution_id` is insufficient; enforce it in foreign keys, query scopes, service APIs, and cross-tenant negative tests. Existing personal records need an explicit personal-workspace ownership rule before backfill.
- **Cutover rollback:** a config-only rollback after a new database accepts writes can lose those writes. Keep the current database untouched until a tested restore and an explicitly approved cutover/rollback plan exist.
- **Operational load:** a pool prevents connection storms but does not replace query/index/worker capacity planning. Establish concurrent-user and document-ingestion load tests before increasing replicas.
- **Change boundary:** application code, tests, documentation, and additive source migrations 044–049 were updated. No local/live database, credentials, or deployment settings were changed.

## Audit Evidence and Limitations

Inspected the frontend/API source, all 49 source migrations, database helper scripts, deployment configuration, tests, and local database metadata. Local database checks were read-only; the configured developer database remains at migration 040 and was not migrated. Production credentials, live provider behavior, hosting settings, load, backup/restore, and real-device interoperability were not available for verification.
