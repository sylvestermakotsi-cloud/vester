# VESTER Architecture Audit and Migration Proposal

**Audit date:** 2026-11-20  
**Scope:** Repository and configured local SQLite database. This is a static/runtime-baseline audit, not a penetration test, production review, or certification of payment-provider configuration.

## Executive Summary

VESTER is a working React/TypeScript learning application delivered by a Node.js modular monolith. It has meaningful existing features: student and staff roles, institution memberships and rosters, document upload/extraction/search, a separate grounded document Q&A route, adaptive quiz mastery records, timed class CATs, subscription lifecycle, M-Pesa initiation/callback handling, audit events, and automated tests.

It is not yet the AI-first, course-aware institutional platform in the brief. The runtime database is synchronous SQLite; there is no PostgreSQL/MySQL adapter, connection pool, Redis, vector index, object-storage adapter, or browser offline-sync system. Most API routes and SQL remain concentrated in `server/index.js`. The tutor chat is profile/subject-aware but does not retrieve the learner's uploaded notes. Institution and individual learning data models coexist but are not joined into a consistent course/unit context.

**Recommendation:** preserve the current app and data. MySQL 8 is the selected central database target. First establish reliable tests and explicit domain/data-access boundaries, then migrate through a rehearsed, one-way production cutover with a verified rollback point. Do not set `MYSQL_URL` and assume the app will use it: the runtime does not currently read it. MySQL 8 has no pgvector equivalent; begin with MySQL FULLTEXT retrieval and evaluate a separate vector index only after retrieval quality justifies its consistency and operational costs.

## Verified Baseline

### Application and API

- Frontend: React 18, TypeScript, Vite. Main UI/state is concentrated in `src/App.tsx`; chat is separately implemented in `src/ChatPage.tsx`.
- Backend: a hand-routed Node HTTP API in `server/index.js` (about 3,200 lines), with helpers for extraction, OCR, indexing/retrieval, email, payments, video/library search, and worker polling.
- Runtime: Node 22 built-in `node:sqlite` `DatabaseSync`; SQLite WAL and foreign keys are enabled. Database calls are synchronous and direct SQL is pervasive, so this is not a driver-toggle migration.
- Desktop: Electron shell and preload bridges exist. The web frontend has mobile responsive styling, but there is no Android APK or general offline web application/service worker.
- Authorization: authenticated routes use user-scoped queries in many individual endpoints; staff access often checks institution membership, class assignment, or roster membership. This is useful groundwork, but tenancy is enforced route by route rather than through a single mandatory tenant context.

### Database and migrations

- The live local database `data/tutor.sqlite` is approximately 954 KB and passed `PRAGMA integrity_check` (`ok`) during this audit.
- The database has 65 SQLite tables including FTS5 shadow tables; it contains 14 users, 3 institutions, 17 institution memberships, 8 subjects, 28 conversations, 63 conversation messages, 3 notes, 1 task, 1 class, 2 class-roster entries, 1 timed CAT, 2 CAT attempts, 9 subscription entitlements, 21 subscription/payment rows in the legacy subscription model, and 4 institutional fee-payment rows. There are 19 rows in `payments` and 4 in `billing_payments`. No document rows or document chunks are present in this database snapshot.
- Schema changes are versioned through 19 numbered SQL migrations and recorded in `schema_migrations`. Initial/core table creation is still inline in `server/index.js`, while later schema is in `server/migrations/`; there is not yet one canonical schema/migration source.
- Migrations are forward-only; there are no paired down migrations or cross-engine migration tests. `tests/migrations.test.js` checks SQLite migration idempotency, selected tables/columns, and seeded plan amounts.
- Existing records include payment and subscription history; the migration must preserve those alongside users, sessions, memberships, course/subject records, assessments, attempts, conversations/messages, notes, documents, audit events, and payment callbacks.

### AI, learning, and documents

- AI calls use an OpenAI-compatible `/chat/completions` endpoint, with environment-configurable base URL/model, request timeout, token usage logging, and per-user request limiting.
- Student profile, education level, teaching mode, and the current conversation subject are included in the tutor system context. Conversation history is bounded to the latest 16 messages. The regular tutor response is **not** grounded in uploaded documents or an institutional course corpus.
- Document Q&A is a separate endpoint. It retrieves passages with SQLite FTS5 lexical matching, scopes them by `documents.user_id`, and asks the model to cite `[Source N]`. Citation text/page references are prompt instructions, not post-validated against generated output. There is no embedding model, vector retrieval, reranker, answer-quality evaluator, or automatic RAG in normal tutoring.
- Upload accepts PDF, DOCX, PPTX, TXT, and Markdown; originals are written to local filesystem storage. File type is selected by extension plus declared MIME type; content signatures, malware scanning, image uploads, and table/math-structure extraction are not present. Per-file size is bounded by configuration.
- PDF text extraction retains page numbers; DOCX extraction is raw text without page structure; PPTX extraction walks slide XML. Chunking uses a fixed character window/overlap. Scanned-PDF OCR is an optional remote `OCR_API_URL` contract; OCR is not automatically deployed. Images are not a supported academic-document input.
- Documents have SHA-256 deduplication and a `user_id`; `institution_id` exists but is optional and is not used by retrieval authorization. There is no document version/history model, course/unit/topic organization, S3 adapter, embeddings table, or deletion/retention workflow for object storage.
- Learning tables include `learning_topics`, `learning_events`, and `learner_mastery`. Quiz submissions update topic mastery using a weighted score. Lesson/review event types exist in schema, but viewed/practised/assessed/mastered evidence is not yet a unified, audited profile; misconception and repeated-error models are absent.

### Assessment, institutional workflows, and dashboards

- Personal practice generation produces four-option MCQs. Answers are stored in JSON on an attempt; the server validates indices and checks elapsed time on save/submit. Timed class CATs have server timestamps, autosaved answer maps, roster checks, automatic marking, and an expiration worker.
- There is no normalized question bank, randomized assessment form, multiple question types for standard assessments, essay/partial marking, lecturer moderation workflow, change history for marks, or comprehensive examination analytics.
- Institutions, academic levels/programmes/courses/units, memberships, classes, rosters, guardians, online classes, fee categories, and role-aware staff pages exist. Campuses, faculties, departments, semester/course offerings, student course enrolment, and a consistent lecturer-owned course material model do not.
- Student-owned subjects are distinct from `academic_courses` and `academic_units`; the latter are not yet the organizing context for the student tutor, documents, assessments, or mastery.
- Student, teacher/lecturer/tutor, parent, institution-admin, finance, safeguarding, and super-admin surfaces are present to varying depths. UI availability does not itself constitute complete tenant isolation; each new endpoint still needs explicit scope/role tests.

### Billing, authentication, and security

- Plans are seeded as VESTER FREE, BASIC KSh 100, PREMIUM KSh 150, and ULTIMATE KSh 200 monthly (stored as minor currency units). Entitlements currently include selected AI/document counts; enforcement is primarily a premium-access state gate and does not consistently meter each plan quota.
- Two distinct payment paths exist: individual subscriptions (`payments`/`subscriptions`/`subscription_entitlements`) and institutional student fees (`billing_payments`/`student_fee_accounts`). Daraja STK initiation and callbacks are implemented in code. The institutional path records callback events idempotently; successful callbacks should still be hardened to compare provider amount/receipt/phone/merchant data with the initiated payment before crediting balances. The legacy callback also lacks the same event-ledger treatment. Callback authentication is a shared query-string secret, not a signed provider payload.
- Passwords use salted scrypt; sessions use HMAC-signed tokens backed by revocable session rows and `HttpOnly`, `SameSite=Strict`, `Secure`-in-production cookies. Email verification/password-reset flows are implemented behind optional email configuration. Auth/rate limits use SQLite and therefore become a write/coordination dependency at scale.
- Security headers include CSP, `X-Frame-Options`, `nosniff`, and referrer policy. The CSP currently permits neither PhET in `frame-src` nor Wandbox in `connect-src`, although the chemistry/programming UI uses those origins. Fixing external integrations requires a narrowly scoped CSP update and a provider-origin/privacy review.
- Role/roster checks and many user-scoped SQL predicates are present. Multi-institution endpoints that choose the first matching membership instead of requiring a selected institution are ambiguous for users with multiple memberships. `requireRole` supports an institution ID, but callers must supply and consistently enforce it.
- Consent, audit, privacy export, and account deletion tables/routes exist; retention schedules, auditable administrative marking changes, encryption-at-rest deployment policy, managed-secret procedures, and a tested restore process are not established by this repository.

### Deployment and operations

- Docker uses one app container with a persistent local volume for SQLite/documents. `MYSQL_URL`, `S3_*`, and storage-driver variables are passed by `docker-compose.yml`, but there is no MySQL client/pool or S3 implementation consuming them. `mysql-schema.sql` is a reference stub that creates a database and explicitly says tables must come from a future migration job.
- No MySQL driver/pool, Redis, queue library, metrics/exporter, CI workflow, or deployment/migration job is present. The document worker polls in the API process; it is not an independently deployable worker and is not coordinated across replicas.
- Health check reports app/provider availability but not database dependency latency, pool saturation, queue depth, OCR status, payment reconciliation backlog, or readiness for schema migrations.

## Confirmed Gaps Against the Brief

1. **AI intelligence:** no orchestration boundary, automatic RAG in tutor chat, institutional/course context, evidence-ranked citations, adaptive pedagogical planner, misconception tracking, quality evaluation, or provider-independent model adapter contract.
2. **Document intelligence:** no image ingestion, deployed OCR, semantic/math/table extraction, document versions, embeddings, course organization, object storage, or tenant-aware shared course documents.
3. **Learning intelligence:** no canonical course enrolment/profile, attempted-question history model, misconception/repeated-error records, mastery evidence provenance, or reviewed corrections to AI-derived learning records.
4. **Assessment:** mostly MCQ. No bank, exam/assignment model breadth, partial/essay marking, moderation, immutable marking changes, randomization, or robust analytics.
5. **Institutional platform:** existing memberships/classes are not a full campus/faculty/department/semester/course tenancy hierarchy. User-owned personal learning objects are not consistently linkable to institutional courses.
6. **Scale/offline:** a single-process synchronous SQLite API, local document storage, and no browser durable offline queue. Direct client-to-database connections would be unsafe and are not proposed.
7. **Reliability/testing:** current `npm run build` passes and `npm test` passes 24/24 after replacing the fixed CAT worker sleep with bounded state polling. The suite has an isolated lab-guide integration test, document extraction/retrieval/worker tests, SQLite migration tests, and roster/role tests, but no successful Daraja reconciliation tests, MySQL 8 migration tests, tenant matrix tests for all resource types, AI citation evaluations, load/soak tests, or restore drills.

## Recommended Target Shape

Keep a **modular monolith** with explicit modules and a separate worker process initially, backed by managed MySQL 8 for shared online data:

- Identity/session and authorization.
- Institutions/academic structure/enrolment.
- Learning records and mastery evidence.
- Document intake/extraction/OCR/indexing/retrieval.
- AI orchestration (provider adapters, context assembly, pedagogy policy, retrieval evidence, response validation, telemetry).
- Assessment/question bank/exams/marking.
- Subscription, institutional billing, Daraja reconciliation.
- Notifications, reporting, audit, and operations.

All browser, Android-web, and desktop clients talk to the authenticated API; none receives a database credential. Use a bounded server-side MySQL 8 connection pool with TLS and explicit transaction boundaries. Keep lexical retrieval as the initial baseline; MySQL 8 has no pgvector, so any semantic/vector retrieval should use a deliberately selected compatible service rather than introducing an unreviewed second database. Do not build multiple transactional database adapters without a demonstrated requirement.

Run document/OCR/embedding and other long tasks through a durable MySQL-backed job queue with leases, retries, dead-letter visibility, and idempotent handlers; add Redis only if measured throughput/latency or queue semantics justify another stateful service. Store original files in S3-compatible private buckets with per-object authorization, checksums, lifecycle/retention rules, and malware/content validation. Offline mode uses an IndexedDB per-device cache and an authenticated sync API/outbox; it never exposes direct database access or queues payments/exams for unsafe offline execution.

## Proposed Implementation Order

### Phase 0 — Baseline and safety gates

- Keep this audit as the baseline; update the older phased plan to distinguish implemented from incomplete items.
- Add the timed-CAT background test synchronization/condition so it waits on observable state rather than a fixed 100 ms delay; establish a reliable green test baseline.
- Record production environment/provider choices, migration window, data owner, retention policy, and tenant authorization matrix.
- Take a consistent, encrypted SQLite backup using SQLite's online backup mechanism while writes are quiesced. Preserve the source DB and WAL/SHM state; record checksums and row counts. Rehearse restore before migration.

### Phase 1 — Modular seams and migration foundation

- Extract domain services from `server/index.js` without changing route contracts or business behavior.
- Introduce a database interface/repository boundary and a canonical schema/migration source. Keep SQLite as the compatibility/test adapter during this step.
- Define immutable IDs, timestamps, currency minor units, tenant ownership, composite foreign-key/unique constraints, and explicit migration versioning. Add up/down or forward-fix policy per migration and document irreversibility.
- Add auth/role/tenant isolation integration tests for every resource family and concurrent assessment/payment idempotency tests.

### Phase 2 — Central database and data cutover (separate approval gate)

- Provision a non-production managed MySQL 8 instance and run migrations from empty state. Add a bounded pool, TLS verification, health/readiness checks, retry/backoff for transient connection faults, and pool/slow-query telemetry.
- Build an export-transform-import tool for **all** current SQLite tables, including FTS content, trial claims, sessions, payment rows/events, receipts, chat/roster data, and audit records. Map SQLite-specific SQL/functions and JSON/date values explicitly; preserve IDs and provider references.
- Rehearse on a copy; compare per-table counts, primary/foreign-key orphans, balances, plan entitlements, timestamps, representative user journeys, and document file hashes. Verify fees and subscriptions independently.
- Cut over under maintenance mode only after rehearsal sign-off. Keep the original SQLite file untouched and read-only. Initially route reads/writes to one engine; avoid uncoordinated dual-write.

### Phase 3 — AI and document intelligence

- Add a provider-independent orchestration interface and independently testable context assembly: pedagogical policy, verified profile/course context, retrieved passages, and task instructions remain separate inputs.
- Integrate course-aware retrieval into normal tutor responses with page/section citations; validate every emitted citation against retrieved chunk IDs and abstain on unsupported claims.
- Add document versioning, structured heading/page/slide metadata, OCR for images/scans, table/math extraction, chunk provenance, embeddings/vector search, lexical+vector fusion, and course/unit resource access controls.
- Add prompt-injection evaluations, grounded-answer benchmark cases, provider/model regression evaluations, latency/cost budgets, and durable AI request status.

### Phase 4 — Learning and assessment intelligence

- Establish course/unit enrolment and a learning-event ledger distinguishing viewed, practised, assessed, and mastered evidence.
- Record question-level attempts and skill tags; model misconceptions with provenance/confidence and a human/student correction path. Never mark mastery from a view event.
- Add question banks, randomization, assignments/exams, secure server-authoritative attempts, answer recovery, partial/essay rubric marking, lecturer moderation, and auditable marking revisions.

### Phase 5 — Institutional scale, billing, and offline experience

- Add campuses/faculties/departments/semesters/course offerings; require an explicit institution context for all institutional resource queries and mutation authorization.
- Unify/configure student and institutional entitlements without conflating the two payment ledgers. Validate Daraja callback authenticity, amount, currency, phone, shortcode, provider reference, and idempotency before activation/credit; add reconciliation jobs and callbacks tests.
- Add IndexedDB cache/outbox with versioned sync operations, conflict policy, per-user encryption considerations, logout/account-switch clearing, and visible sync state. Keep exam submission, payment, AI generation, and other integrity-sensitive actions online-only unless a separately reviewed protocol is implemented.
- Add centralized logs/metrics, backups/PITR, restore drills, rate-limit coordination, alerting, deployment automation, and operational runbooks.

## Dependencies and Decisions

- **Database:** MySQL 8 is selected; confirm the managed provider, TLS requirements, and region/data-residency needs. Existing `MYSQL_URL` is unused and no MySQL driver is installed.
- **Runtime libraries:** MySQL 8 driver/pool and a maintained migration/query layer; OCR provider/service; S3 SDK/adapter; durable job queue; optional Redis only after an operational need is established.
- **Secrets/infrastructure:** database TLS URL in a secret manager, private S3 bucket policy, OCR credentials, OpenAI-compatible provider credentials, Daraja production credentials and callback verification, email sender, backups and monitoring.
- **Product decisions:** institution licensing and per-seat model; course sharing permissions; offline conflict semantics; retention/deletion; AI-data processing/consent; Kenyan data protection obligations and institution-specific policy.

## Migration Risks and Rollback

- **Data loss/duplication:** payment ledgers and subscription entitlements are separate; verify each independently and preserve provider/idempotency references. Never infer payment success from STK initiation.
- **Semantic drift:** SQLite FTS5, `INSERT OR IGNORE`, `strftime`/`datetime`, `json_set`, `rowid`, boolean/integer conventions, and transaction behavior need explicit MySQL 8 equivalents.
- **Tenant leakage:** adding `institution_id` is insufficient; enforce it in foreign keys, query scopes, service APIs, and cross-tenant negative tests. Existing personal records need an explicit personal-workspace ownership rule before backfill.
- **Cutover rollback:** before opening writes on MySQL 8, rollback can point the app to the untouched SQLite snapshot. After MySQL accepts writes, a config-only rollback would lose those writes. Keep maintenance/read-only controls and define a tested reverse-export or forward-fix decision before the point of no return.
- **Operational load:** a pool prevents connection storms but does not replace query/index/worker capacity planning. Establish concurrent-user and document-ingestion load tests before increasing replicas.
- **Change boundary:** no application code, schema, live DB, credentials, or deployment settings were modified during this audit. Database migration and feature work remain unstarted pending architecture/provider approval.

## Audit Evidence and Limitations

Inspected the frontend/API source, all 19 migrations, document/OCR/worker/retrieval modules, payment helper, Docker and Compose configuration, MySQL reference schema, tests, and the local database metadata. Local database checks were read-only and did not reveal account names, emails, message content, or secrets. Build passed; the test suite had the single timing-sensitive CAT assertion failure described above. Production credentials, live Daraja behavior, hosting topology, load, backups, restore, and real-device interoperability were not available for verification.
