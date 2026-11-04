# Hiravo ATS — Phase 4 Engineering Report: Interview Management & Evaluation Engine

**Milestone:** Phase 4: Interview Management & Evaluation Engine  
**Date:** 2026-11-04  
**Git Base Commit:** `f595e0e`  
**Test Coverage:** 53/53 passing tests across full monorepo suite  
**Build Status:** Clean (Turborepo 12/12 typecheck tasks, 8/8 build tasks)

---

## 1. Executive Summary

Phase 4 of Hiravo ATS delivers a production-grade, enterprise-scale interview management and evaluation engine. Building upon Phase 1 (IAM, multi-tenancy, PostgreSQL RLS, outbox), Phase 2 (jobs, public careers, applications, MinIO storage, GDPR compliance), and Phase 3 (interactive Kanban, duplicate candidate detection, and resume intelligence), Phase 4 enables talent teams and interview panels to coordinate, evaluate, and decide collaboratively with zero cross-tenant contamination or concurrency anomalies.

### Key Capabilities Delivered
1. **End-to-End Interview Scheduling Engine:** Multi-round panel & 1-on-1 interview scheduling supporting onsite, remote, and phone modes.
2. **Interval Conflict & Room Booking Detection:** Strict mathematical interval overlap checking (`A.start < B.end AND A.end > B.start`) preventing double-booking of interviewers and physical conference rooms.
3. **Optimistic Concurrency Control (OCC):** Versioned updates (`version` integer on `interviews`) preventing lost updates when multiple coordinators modify schedules simultaneously.
4. **Structured Interview Rounds & Kits:** Reusable interview kits with standardized competencies and rubrics, sealed into immutable version snapshots (`interview_kit_versions`) to guarantee historical evaluation integrity.
5. **Scorecards, 5-Point Recommendations & Blind Review:** Standardized evaluation rubrics (`strong_hire`, `hire`, `lean_hire`, `lean_no_hire`, `no_hire`) with blind review isolation (hiding peer evaluations until one's own scorecard is submitted) and private interviewer notes protected from panel visibility.
6. **Collaborative Hiring Decisions:** Centralized candidate evaluation dashboards with automated recommendation tallying, missing feedback alerts, and server-authoritative stage progression.
7. **RFC 5545 iCalendar (.ics) Feed:** Dynamic, standard-compliant calendar download and invitation attachments with proper UTC folding, attendees, and meeting metadata.
8. **Candidate-Facing Secure Portal:** Tokenized, authenticated candidate links allowing candidates to view scheduled interviews, confirm attendance, or request rescheduling without account login.
9. **Event-Driven Asynchronous Processing:** Transactional outbox events ingested by BullMQ worker (`interview-notifications`) with `processed_events` deduplication.
10. **PostgreSQL 17 Row-Level Security:** 10 new tenant-owned tables with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.

---

## 2. Architecture & Data Model

### Ten New Tenant-Owned Tables

All new tables are created with `FORCE ROW LEVEL SECURITY`, tenant foreign keys with cascade deletions, and index coverage for high-throughput queries.

```
+---------------------------------------------------------------------------------+
|                               Hiravo Phase 4 Schema                             |
+---------------------------------------------------------------------------------+
|                                                                                 |
|  +-------------------+       +--------------------+       +------------------+  |
|  |  interview_rounds |       |   interview_kits   |       |  interviewer_    |  |
|  +-------------------+       +--------------------+       |  availability    |  |
|  | id (PK)           |       | id (PK)            |       +------------------+  |
|  | tenant_id (FK)    |       | tenant_id (FK)     |       | tenant_id (FK)   |  |
|  | job_id (FK)       |       | name, description  |       | user_id (FK)     |  |
|  | round_order       |       | objectives         |       | day_of_week      |  |
|  | default_duration  |       +---------+----------+       | start/end_time   |  |
|  +---------+---------+                 |                  +------------------+  |
|            |                           |                                        |
|            |                 +---------v----------+                             |
|            |                 | interview_questions|                             |
|            |                 +--------------------+                             |
|            |                 | id (PK)            |                             |
|            |                 | kit_id (FK)        |                             |
|            |                 | competency_category|                             |
|            |                 | rubrics & criteria |                             |
|            |                 +---------+----------+                             |
|            |                           |                                        |
|            |                 +---------v----------+                             |
|            |                 |interview_kit_      |                             |
|            |                 |versions (Snapshot) |                             |
|            |                 +--------------------+                             |
|            |                           |                                        |
|            +-------------+             |                                        |
|                          |             |                                        |
|                          v             v                                        |
|                     +----+-------------+----+                                   |
|                     |      interviews       |                                   |
|                     +-----------------------+                                   |
|                     | id (PK)               |                                   |
|                     | tenant_id (FK)        |                                   |
|                     | application_id (FK)   |                                   |
|                     | candidate_id (FK)     |                                   |
|                     | start_time, end_time  |                                   |
|                     | status, version       |                                   |
|                     | invitation_token      |                                   |
|                     +-----------+-----------+                                   |
|                                 |                                               |
|          +----------------------+----------------------+                        |
|          |                      |                      |                        |
|          v                      v                      v                        |
|  +---------------+      +---------------+      +-----------------+              |
|  | interview_    |      | interview_    |      | interview_      |              |
|  | participants  |      | evaluations   |      | decisions       |              |
|  +---------------+      +---------------+      +-----------------+              |
|  | interview_id  |      | interview_id  |      | application_id  |              |
|  | user_id       |      | interviewer_id|      | decision        |              |
|  | role, status  |      | recommendation|      | next_stage_id   |              |
|  +---------------+      | blind/private |      | decided_by      |              |
|                         +-------+-------+      +-----------------+              |
|                                 |                                               |
|                         +-------v-------+                                       |
|                         | evaluation_   |                                       |
|                         | scores        |                                       |
|                         +---------------+                                       |
|                         | question_id   |                                       |
|                         | rating/notes  |                                       |
|                         +---------------+                                       |
+---------------------------------------------------------------------------------+
```

### PostgreSQL 17 Row-Level Security Policies
The database role `hiravo` is granted standard DML permissions, while DDL migrations are executed by `hiravo_owner`. Every Phase 4 table enforces:
```sql
ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <table> FORCE ROW LEVEL SECURITY;

CREATE POLICY <table>_tenant_isolation ON <table>
  AS RESTRICTIVE
  FOR ALL
  TO hiravo
  USING (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  )
  WITH CHECK (
    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    OR current_setting('app.is_super_admin', true) = 'true'
  );
```

---

## 3. Workstream Implementation Summary

### Workstream A: Interview Scheduling & Conflict Detection
- **Lifecycle States:** `draft`, `scheduled`, `confirmed`, `in_progress`, `completed`, `cancelled`, `rescheduled`, `no_show`.
- **Interval Overlap Query:**
  ```sql
  WHERE interviews.tenant_id = :tenantId
    AND interviews.status NOT IN ('cancelled', 'rescheduled')
    AND interview_participants.user_id IN (:participantUserIds)
    AND interviews.start_time < :requestedEndTime
    AND interviews.end_time > :requestedStartTime
  ```
- **OCC Rescheduling:** Checks incoming `expectedVersion` against database `version`. On match, increments `version + 1` and updates timestamps; on mismatch, throws RFC 9457 `ConflictException` (409).
- **Physical Room Conflict:** If `interviewType === 'onsite'` and a `location` is specified, ensures the room is not already occupied during the requested interval.

### Workstream B: Rounds & Kits Snapshot Versioning
- Standardized question categories: Technical, Architecture, Behavioral, System Design, Communication.
- When an interview kit is created or amended, an immutable snapshot is preserved in `interview_kit_versions`.
- Scheduled interviews bind to `kit_version_id`, guaranteeing that post-interview rubric alterations never distort candidate evaluation criteria retrospectively.

### Workstream C: Interviewer Management & Availability
- Role `interviewer` has granular RBAC:
  - Allowed: `INTERVIEWS_READ`, `SCORECARDS_READ_ASSIGNED`, `SCORECARDS_SUBMIT`.
  - Denied: `INTERVIEWS_SCHEDULE`, `INTERVIEWS_RESCHEDULE`, `SCORECARDS_READ_ALL`.
- Interviewers without `SCORECARDS_READ_ALL` are strictly restricted to interviews to which they are explicitly assigned in `interview_participants`.
- Weekly availability schedules (`interviewer_availability`) record active days of week, minute windows (e.g. 540 to 1020 for 09:00–17:00), and timezone offsets.

### Workstream D: Structured Scorecards & Blind Review
- **Recommendations:** Standard 5-point scale (`strong_hire`, `hire`, `lean_hire`, `lean_no_hire`, `no_hire`).
- **Blind Review Engine:**
  - Before an interviewer submits their own evaluation for an interview, peer evaluations are masked.
  - Once submitted, peer evaluations are visible to promote collaborative debriefing.
- **Private Notes Protection:**
  - Notes marked `privateNotes` are strictly restricted to the original author and platform super admins for auditing; peer panel members and recruiters cannot inspect confidential notes.
- **Auto-Completion:** When all required interviewers submit their evaluations, the interview status automatically advances to `completed`.

### Workstream E: Collaborative Hiring Decisions
- **Decision Engine:** Endpoint `POST /api/v1/applications/:id/interview-decisions` processes `approved`, `rejected`, `deferred`, and `under_review`.
- **Stage Progression:** Approved decisions atomically advance candidate applications to specified next stages (`nextStageId`), and rejected decisions update application status to `rejected` with audit reasons.
- **Feedback Summary Aggregation:** Computes recommendation tallies, interview completion rates, and flags pending/missing feedback before debrief sessions.

### Workstream F: Event-Driven Notifications & RFC 5545 Calendar
- **Transactional Outbox Events:**
  - `interview.created`
  - `interview.rescheduled`
  - `interview.cancelled`
  - `interview.feedback_submitted`
  - `interview.decision_made`
- **BullMQ Consumer:** `interview-notifications` worker operates with transaction-isolated tenant context and `processed_events` idempotency keys.
- **RFC 5545 Generation:** `IcsService` generates `.ics` calendar payloads featuring UTC normalized `DTSTART`/`DTEND`, `UID`, `ORGANIZER`, `ATTENDEE` parameters (`PARTSTAT=NEEDS-ACTION`, `ROLE=REQ-PARTICIPANT`), and meeting URLs.

### Candidate Experience Portal
- Candidates receive unique 64-character hex invitation tokens (`invitationToken`).
- Accessible anonymously without session authentication via `GET /api/v1/public/interviews/:token`.
- Candidates can acknowledge and confirm attendance (`POST /api/v1/public/interviews/:token/confirm`) or submit reschedule requests (`POST /api/v1/public/interviews/:token/reschedule-request`).
- Candidate portal payloads strip all internal notes, scorecards, and interviewer private data.

---

## 4. Verification & Test Results

### 1. Monorepo Vitest Suite (53 / 53 Passing)

```bash
$ npx vitest run

 ✓ apps/api/test/phase3.spec.ts (9 tests)
 ✓ apps/api/test/iam.spec.ts (8 tests)
 ✓ apps/api/test/phase2.spec.ts (7 tests)
 ✓ apps/api/test/phase4.spec.ts (15 tests)
 ✓ packages/db/tests/rls.spec.ts (14 tests)

 Test Files  5 passed (5)
      Tests  53 passed (53)
   Duration  15.57s
```

#### Detailed Breakdown of Phase 4 Test Suite (`phase4.spec.ts`):
1. **Rounds & Kits Retrieval:** Fetches seeded rounds, kits, and question rubrics under tenant context.
2. **Panel Interview Scheduling:** Successfully creates panel interview with multiple participants and candidate token.
3. **Conflict Detection:** Rejects scheduling overlapping interview for already booked interviewer with HTTP 409.
4. **Optimistic Concurrency Control:** Rejects stale reschedule request with HTTP 409; successfully reschedules with matching version.
5. **Candidate Public Portal:** Fetches interview details via secure invitation token without authentication.
6. **Candidate Attendance Confirmation:** Candidate confirms attendance via secure token; updates status to `confirmed`.
7. **Candidate Reschedule Request:** Candidate requests alternative slot via token; updates status to `reschedule_requested`.
8. **Draft Scorecard:** Interviewer saves partial evaluation in draft mode.
9. **Scorecard Submission:** Interviewer submits finalized evaluation with 5-point recommendation and question scores.
10. **Blind Review & Confidentiality:** Verifies blind review unmasking rules and verifies private notes are stripped for unauthorized users.
11. **Aggregated Decision Summary:** Retrieves candidate application interview summary with recommendation breakdown and completion metrics.
12. **Collaborative Hiring Decision:** Recruiter submits approved hiring decision advancing application stage.
13. **RFC 5545 iCalendar:** Generates standard-compliant `.ics` calendar download with VCALENDAR and VEVENT payloads.
14. **Cross-Tenant Isolation:** TechCorp credentials return HTTP 404 on Acme interviews and empty round collections.
15. **Role-Scoped Authorization:** Unassigned interviewer lacking scheduling permissions receives HTTP 403 Forbidden.

#### Detailed Breakdown of Database RLS Suite (`packages/db/tests/rls.spec.ts`):
- Test 14: Verifies PostgreSQL RLS isolation on `interviews`, `interview_rounds`, `interview_kits`, `interview_evaluations`, and `interview_decisions`.
- Confirms cross-tenant SELECT returns zero rows.
- Confirms cross-tenant spoofed INSERT fails with RLS `WITH CHECK` policy violation.

### 2. Turborepo Monorepo Typecheck
```bash
$ npm run typecheck
 Tasks:    12 successful, 12 total
Cached:    4 cached, 12 total
  Time:    14.296s
```

### 3. Turborepo Monorepo Production Build
```bash
$ npm run build
 Tasks:    8 successful, 8 total
Cached:    4 cached, 8 total
  Time:    31.396s
```
- `@hiravo/contracts`: Clean TypeScript compilation.
- `@hiravo/permissions`: Clean TypeScript compilation.
- `@hiravo/logger`: Clean TypeScript compilation.
- `@hiravo/db`: Clean TypeScript compilation.
- `@hiravo/api`: Clean NestJS production bundle.
- `@hiravo/worker`: Clean TypeScript worker compilation.
- `@hiravo/careers`: Clean Next.js 15 production build.
- `@hiravo/web`: Clean Next.js 15 production build (including new routes `/interviews`, `/interviews/[id]`, `/interviews/[id]/evaluation`, and `/applications/[id]/decision`).

---

## 5. Security & Governance Review

| Security Dimension | Implementation & Guarantees |
| :--- | :--- |
| **Multi-Tenancy** | PostgreSQL 17 `FORCE ROW LEVEL SECURITY` on all 10 interview tables. Tenant isolation enforced at the database kernel level. |
| **Authorization (RBAC)** | Role `interviewer` strictly limited to assigned interviews. Forbidden from broad scheduling or viewing unassigned scorecards. |
| **Blind Review Integrity** | Interviewers cannot read peer scorecards until their own scorecard is finalized and submitted. |
| **Private Notes Confidentiality** | `privateNotes` are stripped from API outputs for peer interviewers and panel members, strictly reserved for the author and super admin audit. |
| **Token Safety** | Candidate invitation tokens are high-entropy 64-character cryptographically random strings with explicit expiration timestamps. |
| **Concurrency Protection** | Optimistic concurrency control (`version` check) prevents overwritten interview times or conflicting updates. |
| **Audit Trails** | All scheduling, rescheduling, cancellation, evaluation submission, and hiring decisions emit synchronous audit logs and outbox events. |

---

## 6. Phase 4 Git Artifacts

The following files constitute the Phase 4 deliverable:
- `packages/contracts/src/interviews.ts` & `index.ts`
- `packages/db/src/schema/interviews.ts` & `index.ts`
- `packages/db/src/migrate.ts` & `seed.ts`
- `packages/db/tests/rls.spec.ts`
- `apps/api/src/modules/interviews/*` (controllers, services, ICS generator, module)
- `apps/api/src/app.module.ts`
- `apps/api/test/phase4.spec.ts`
- `apps/worker/src/worker.ts`
- `apps/web/src/app/interviews/page.tsx`
- `apps/web/src/app/interviews/[id]/page.tsx`
- `apps/web/src/app/interviews/[id]/evaluation/page.tsx`
- `apps/web/src/app/applications/[id]/decision/page.tsx`
- `docs/releases/phase-4-engineering-report.md`
