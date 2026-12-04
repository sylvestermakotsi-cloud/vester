# Vester Platform Improvement Plan

## Expansion implementation status — 2026-12-04

Repository migrations now extend through 056. The following domains are implemented as tested foundations:

- repeated-error gap detection and learner review;
- AI fallback configuration, latency/failure telemetry and operator-priced cost estimates;
- career profiles and institution-scoped published opportunities;
- curriculum coverage records and teacher workload summaries;
- accessibility account preferences and responsive display support;
- external integration configuration and offline bundle manifests.

Verified production fallback behavior, live career feeds, LMS/SIS connectors, external backup/restore, load testing and accessibility certification still require deployment credentials and real-device or institutional validation. These boundaries are intentionally explicit and are not represented as live integrations.

This plan follows the five ordered phases approved for implementation. It builds on the current SQLite runtime and existing workflows; it does not authorize a production database cutover.

## Status

**Phase 1 — Runtime and migration baseline: complete for repository evidence; production configuration remains unverified.**

- Confirmed the active API runtime uses SQLite `DatabaseSync`; source migrations now run through `049`.
- Read-only local database check: integrity `ok`, schema migration `040`, 147 application tables. No local or production data was changed.
- The documented deployment is Vercel frontend → Railway API with persistent SQLite storage. Actual production settings were not available.
- PostgreSQL helpers are not wired into the runtime and are not a production migration path. MySQL remains an unselected target.
- Updated [ARCHITECTURE_AUDIT.md](./ARCHITECTURE_AUDIT.md) to record these facts and retire the stale MySQL selection.

**Phase 2 — Assessment and timed-work reliability: complete.**

- Personal practice attempts resume with authenticated, sanitized questions and saved answers; server expiry auto-submits saved answers idempotently.
- Timed assignment drafts auto-submit at the time limit or assignment deadline, preserving the saved content and recording `time_expired`.
- Regression coverage includes resume, expiry, authorization, duplicate submission, last-answer durability, and assignment timeout behavior.

**Phase 3 — Connected examination workflows: complete.**

- Added a reusable teacher-owned question bank, immutable assessment-version snapshots, server-side question/option randomization, and persisted per-attempt forms for personal practice and class CATs.
- Added authorized individual CAT review and student appeals with append-only teacher decision history; original marks remain available when a revision is recorded.
- Verified legacy migration paths, stable form recovery, answer-key boundaries, cross-teacher access denial, appeal decisions, and revised-score reporting.
- Final validation: `npm test` passes (54/54); `npm run build` passes with the existing large-chunk advisory.

**Phase 4 — Transparent integrity review: complete.**

- Added a server-side, hash-linked event trail for CAT start, coalesced answer checkpoints, submission/timeout, teacher review, and appeal actions. Event rows cannot be updated or individually deleted; attempt deletion cascades them for retention/privacy.
- Exposed the verified sequence and event source/limitations only to the affected student and currently assigned teacher. Existing attempts may show partial or unavailable history.
- Events omit answer content and device monitoring. The chain is tamper-evident, not proof of misconduct; no event automatically changes a mark or penalizes a learner. Appeal outcomes still require an assigned teacher.
- Final validation: `npm test` passes (54/54); `npm run build` passes with the existing large-chunk advisory.

**Phase 5 — Complete adjacent workflows: complete for repository implementation and verification. Production rollout remains unverified.**

- Early-warning slice: the teacher command centre offers class-scoped support prompts only for recorded topic mastery below 50% after at least two attempts. Each prompt carries its mastery evidence, source, and a suggested teacher follow-up; it is not a learner risk score.
- Offline-sync slice: study-task completion is saved to a per-account browser queue and retried on reconnection. The authenticated outbox uses client-stable idempotency IDs, server-owned task revisions, user-scoped status history, and explicit conflict choices; exams, payments, task creation and deletion remain online-only.
- Research slice: learners can explicitly ground a personal tutor response in their own processed notes. Retrieval remains user-scoped; the tutor must cite retrieved source labels, unknown labels are removed, uncited responses are replaced with a clear fallback, and source references persist with the conversation. Document Q&A now applies the same citation validation and only reports grounding when a valid retrieved source is cited.
- Labs and careers slice: teachers assigned to a class can review submitted practical evidence and institution-linked project portfolios, record append-only review decisions and feedback, return work for revision, and verify completed evidence into the learner's progress record. Learners can resubmit revised portfolio work; no marketplace or automatic grade change is introduced.
- Administrative automation slice: institution staff can submit a constrained study-task request for an enrolled learner. The action queue scopes requests to one institution, enforces idempotency and requester/approver separation, and creates the learner task transactionally only after an authorized human approves; execution and decisions are audited.
- Focused API, migration, and citation tests cover the complete supported journeys, authorization boundaries, private retrieval, review history, resubmission, idempotent requests, approval gating, and task creation. `npm test` and `npm run build` pass; the build retains the existing large-chunk advisory.

**Post-audit gap closure — in progress.** Additive SQLite migrations `050`–`051` and institution-scoped APIs now provide campus/faculty/department hierarchy, course-to-department links, academic structure reads/creation, and administrative student course enrolment. Completed personal practice attempts now retain per-question history and source-linked mastery evidence, exposed only through the learner’s own progress and privacy export. Focused integration tests cover tenant access, enrolment rules, retry idempotency, question-level provenance, and data privacy. Remaining audit gaps are still pending and are not represented as complete by these foundations.

## Phase 1 — Runtime and migration strategy

Before any live data operation:

- Confirm the production owner, hosting settings, database location, backup/restore process, and data residency directly.
- Keep SQLite as the only supported runtime until a separate provider decision and rehearsed migration/rollback plan are approved.
- Never infer production state from this developer machine's local database.
- Do not run `db:postgres:migrate` against a live or shared database. The helper does not preserve the full SQLite schema.

**Gate:** no cross-engine migration, `DATABASE_PATH` change, or live database mutation without explicit owner approval, verified backup/restore, data reconciliation, and rollback plan.

## Phase 2 — Assessment and timed-work reliability

- Add a safe resume path for personal practice attempts. Return only the authenticated learner's active attempt and sanitized questions; never expose answer keys before submission.
- Make expiry authoritative and idempotent on the server. Preserve the last server-saved answers and auto-submit expired personal attempts even when the learner disconnects.
- Auto-submit saved timed-assignment drafts at expiry rather than stranding them in an unsubmitable state. Distinguish timeout submission from learner submission without changing existing result contracts.
- Preserve class CAT recovery and automatic marking; improve retry behavior only where tests demonstrate a gap.

**Gate:** regression tests cover interrupted sessions, expired sessions, late requests, last-answer durability, duplicate submission, role/roster boundaries, and migration from existing attempt rows.

## Phase 3 — Connected examination workflows

- Add reusable question content and immutable assessment versions through additive schema changes. Keep existing `questions_json` rows and API behavior compatible.
- Randomize question and option order server-side, persist each attempt's exact form, and make recovery return that same form.
- Add teacher-level individual CAT attempt review, with class/student authorization and existing answer-key protection.
- Add a student appeal journey and a teacher decision record; preserve original marks and record any authorized revision.

**Gate:** tests cover legacy assessments, version snapshots, stable randomization across reloads, marking history, appeals, and cross-class access denial.

## Phase 4 — Transparent integrity review

- Record CAT starts, coalesced answer checkpoints, submission/timeout, teacher review, and appeal actions in a minimal, append-only event trail.
- Expose the event sequence, source, and limitations to the assigned teacher and affected student only.
- Keep event signals informational; require an assigned teacher to review appeals, and do not automatically fail, suspend, or penalize a learner.
- Do not add continuous camera recording, face/emotion recognition, or keystroke surveillance in this phase. Any later monitoring proposal needs a separate privacy, consent, accessibility, retention, and institutional-policy review.

**Gate:** role-scoped visibility, retention behavior, append-only sequencing, tamper detection, appeal handling, and human-only adverse decisions are covered by tests.

## Phase 5 — Complete adjacent workflows

Deliver one tested vertical slice at a time, reusing current tables, APIs, and dashboards:

1. **Early warning:** derive explainable review prompts only from recorded learner activity/mastery; show evidence and recommended teacher follow-up, not fabricated risk scores.
2. **Offline sync — task completion slice complete:** connect the existing outbox to an authenticated, idempotent consumer with version/conflict handling and visible sync state. Keep exams, payments, and other integrity-sensitive actions online-only.
3. **Research — complete:** connect user-scoped document retrieval to personal tutoring with source-label validation; retain the existing document Q&A and library workflows.
4. **Labs and careers — complete:** use teacher-reviewed lab and portfolio submissions as verified learner evidence before considering a public marketplace.
5. **Administrative automation — complete:** connect task/action records to a permission-checked queue and require a different authorized human to approve task creation.

**Gate:** each slice has an end-to-end journey, authorization and privacy tests, explicit error states, and a production build. Production rollout, provider behavior, and live deployment remain outside this repository verification.

## Validation and release discipline

- Use safe additive SQLite migrations and test from both an empty schema and a populated fixture. Never migrate the local or production database as part of a test.
- Run the smallest relevant tests after each change, then `npm test` and `npm run build` at phase gates.
- Preserve payment, authentication, user, class, academic, and existing assessment contracts unless a separately reviewed migration is required.
- Do not claim completion based on a UI alone; verify persistence, authorization, error handling, recovery, and the complete learner/teacher journey.
- Production deployment, live provider behavior, load testing, restore drills, and cross-device testing require access and approval not available in this repository session.
