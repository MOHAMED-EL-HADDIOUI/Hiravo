# Hiravo — Modular Monolith Boundaries & Architecture

> Phase 0 Architectural Contract: Domain boundaries, facade patterns, dependency inversion, and event-driven decoupling in the NestJS modular monolith.

---

## 1. Domain Module Boundaries

Hiravo is structured as a **modular monolith**. Each business capability lives in an isolated NestJS domain module inside `apps/api/src/modules/`.

```mermaid
graph TD
    subgraph Core
        IAM[IamModule<br/>AuthN, Users, RBAC, Sessions]
        TENANTS[TenantsModule<br/>Tenant Settings, Domains]
        BILLING[BillingModule<br/>Stripe, Plans, Quotas]
        AUDIT[AuditModule<br/>Append-only log]
    end

    subgraph ATS Core
        JOBS[JobsModule<br/>Jobs, Stages, Templates]
        CANDIDATES[CandidatesModule<br/>Candidates, Resumes, Files]
        PIPELINE[PipelineModule<br/>Applications, Kanban, Moves]
        INTERVIEWS[InterviewsModule<br/>Scheduling, Scorecards]
        OFFERS[OffersModule<br/>Templates, Approvals, PDF]
    end

    subgraph Automation & Platform
        COMM[CommunicationsModule<br/>Email Sync, Templates]
        AUTO[AutomationModule<br/>Rule Engine, Triggers]
        ANALYTICS[AnalyticsModule<br/>Funnel, Time-in-Stage, KPI]
        AI[AiModule<br/>Match Score, Summaries, Prompts]
        OUTBOX[OutboxModule<br/>Transactional Outbox Relay]
    end

    PIPELINE -->|Facade| CANDIDATES
    PIPELINE -->|Facade| JOBS
    INTERVIEWS -->|Facade| PIPELINE
    OFFERS -->|Facade| PIPELINE
    AUTO -->|Event Subscriptions| OUTBOX
    ANALYTICS -->|Read Projections| PIPELINE
    JOBS -->|Emits Events| OUTBOX
    PIPELINE -->|Emits Events| OUTBOX
    OFFERS -->|Emits Events| OUTBOX
```

---

## 2. Rules of Engagement Between Modules

To prevent the modular monolith from degenerating into a "big ball of mud", four architectural rules are strictly enforced:

### Rule 1: Schema Ownership
- Every database table has exactly **one** owning module.
- `jobs` and `job_stages` are owned by `JobsModule`.
- `applications` and `application_stage_history` are owned by `PipelineModule`.
- `candidates` and `candidate_files` are owned by `CandidatesModule`.
- **Direct table access across modules is strictly forbidden.** A module may not write to or join tables owned by another module.

### Rule 2: Synchronous Reads via Facade Services
- When Module A needs data from Module B, it must call Module B's exported `FacadeService` or `QueryService`.
- Example: When `PipelineModule` renders an application, it requests candidate details via `CandidatesFacadeService.getCandidateById(tenantId, candidateId)`.
- Facade services return clean, typed domain DTOs defined in `packages/contracts`, never raw database row entities.

### Rule 3: Asynchronous Writes via Domain Events & Outbox
- Modules never mutate data owned by other modules synchronously.
- When an application changes stage in `PipelineModule`, it **does not** call `CommunicationsModule` to send an email or `AuditModule` directly.
- Instead, `PipelineModule` emits `ApplicationStageMovedEvent` into the `outbox_events` table within its transaction.
- The `OutboxModule` relays the event to BullMQ, and subscriber modules (`CommunicationsModule`, `AutomationModule`, `AuditModule`) handle their respective side-effects independently.

### Rule 4: Dependency Inversion for External Providers
- External services (OpenAI, Sentry, Stripe, SES, Twilio, Google Calendar) are never called directly from domain services.
- Modules depend on provider-agnostic port interfaces (e.g., `EmailProviderPort`, `AiProviderPort`, `CalendarSyncPort`) implemented in `packages/*`.
- Unit tests swap ports with fast in-memory stubs without spinning up HTTP mocks.

---

## 3. Product Module Directory & Ownership Matrix

| Module | Owned Tables | Exported Facade | Key Domain Events Emitted |
|---|---|---|---|
| **`IamModule`** | `users`, `sessions`, `memberships` | `IamFacadeService` | `user.created`, `user.login_failed`, `membership.role_changed` |
| **`TenantsModule`** | `tenants`, `tenant_domains` | `TenantsFacadeService` | `tenant.created`, `tenant.domain_verified` |
| **`JobsModule`** | `jobs`, `job_stages`, `departments`, `locations` | `JobsFacadeService` | `job.created`, `job.published`, `job.closed` |
| **`CandidatesModule`** | `candidates`, `candidate_files`, `candidate_tags` | `CandidatesFacadeService` | `candidate.created`, `candidate.resume_parsed` |
| **`PipelineModule`** | `applications`, `application_stage_history`, `candidate_notes` | `PipelineFacadeService` | `application.created`, `application.stage_moved`, `application.rejected` |
| **`InterviewsModule`** | `interviews`, `interview_participants`, `scorecards`, `scorecard_templates` | `InterviewsFacadeService` | `interview.scheduled`, `scorecard.submitted` |
| **`OffersModule`** | `offers`, `offer_templates` | `OffersFacadeService` | `offer.created`, `offer.approved`, `offer.sent`, `offer.signed` |
| **`CommunicationsModule`** | `email_messages`, `email_templates` | `CommunicationsFacadeService` | `email.sent`, `email.received` |
| **`AutomationModule`** | `automation_rules` | `AutomationFacadeService` | `automation.executed` |
| **`AnalyticsModule`** | *(Read-only views & projections)* | `AnalyticsFacadeService` | - |
| **`AiModule`** | `ai_audit_logs` | `AiFacadeService` | `ai.suggestion_generated`, `ai.human_feedback_recorded` |
| **`BillingModule`** | `subscriptions` | `BillingFacadeService` | `subscription.upgraded`, `quota.exceeded` |
| **`AuditModule`** | `audit_logs` | `AuditFacadeService` | - |
| **`OutboxModule`** | `outbox_events` | `OutboxService` | *(Dispatches all events to BullMQ)* |

---

## 4. Transactional Outbox Pattern Architecture

To guarantee reliability without dual-write consistency issues:

```mermaid
sequenceDiagram
    autonumber
    actor Recruiter as Recruiter
    participant API as PipelineController
    participant Service as PipelineService
    participant DB as PostgreSQL (Tx)
    participant OutboxRelay as OutboxRelayService (Cron/Worker)
    participant Queue as Redis / BullMQ
    participant Comm as CommunicationsWorker

    Recruiter->>API: POST /api/v1/applications/:id/move-stage
    API->>Service: moveStage(tenantId, appId, targetStageId)
    Service->>DB: BEGIN TX
    Service->>DB: UPDATE applications SET current_stage_id = ...
    Service->>DB: INSERT INTO application_stage_history ...
    Service->>DB: INSERT INTO outbox_events (event_name, payload, status='pending')
    DB-->>Service: COMMIT TX
    Service-->>API: 200 OK (Updated Application DTO)
    API-->>Recruiter: 200 OK

    Note over OutboxRelay,Queue: Asynchronous Processing (Decoupled)
    OutboxRelay->>DB: SELECT * FROM outbox_events WHERE status='pending' FOR UPDATE SKIP LOCKED
    OutboxRelay->>Queue: Enqueue BullMQ Job 'hiravo.application.stage_moved'
    OutboxRelay->>DB: UPDATE outbox_events SET status='published'
    Queue->>Comm: Consume Job
    Comm->>Comm: Trigger stage transition automated emails
```

### Guarantees
1. **Atomicity**: The stage move and the event entry are written in the exact same database transaction. If the DB fails, no event is published. If the DB succeeds, the event is guaranteed to exist.
2. **At-Least-Once Delivery**: The outbox relay picks up unpublished rows and submits them to BullMQ.
3. **Idempotency**: Every BullMQ job contains an `idempotencyKey = event.id` to prevent duplicate processing if re-delivered.

---

## 5. Enforcement via ESLint Module Boundaries

Enforced via `eslint-plugin-import` and project boundary rules:
- Files inside `apps/api/src/modules/jobs/` can only import from their own module or `@hiravo/*` shared packages.
- Cross-module imports must only target `apps/api/src/modules/<other-module>/public-api.ts`.
- Direct imports of internal services, entities, or repositories across module boundaries fail the CI lint step.
