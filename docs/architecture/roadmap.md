# Hiravo — Product & Technical Roadmap

> Phase 0 Architectural Contract: Phase breakdown, tasks, deliverables, and strict exit criteria.

---

## Phase Breakdown & Exit Criteria

```mermaid
flowchart LR
    P0["Phase 0<br/>Architecture Doc"] --> P1["Phase 1<br/>Scaffold, Auth & IAM"]
    P1 --> P2["Phase 2<br/>Jobs, Careers & Storage"]
    P2 --> P3["Phase 3<br/>Pipeline & Kanban"]
    P3 --> P4["Phase 4<br/>Interviews & Scorecards"]
    P4 --> P5["Phase 5<br/>Offers & Automation"]
    P5 --> P6["Phase 6<br/>Analytics & Reports"]
    P6 --> P7["Phase 7<br/>AI & Public API"]
    P7 --> P8["Phase 8<br/>Billing, SSO & Hardening"]
```

---

### Phase 0: Architecture Specification (Current)
- **Goal**: Complete architectural blueprint, ERD, multi-tenancy model, module boundaries, API standards, and ADRs.
- **Deliverables**: System diagram, ERD across 7 domains, multi-tenancy RLS specification, module interfaces, REST conventions, folder structure, 8 ADRs.
- **Exit Criteria**: User review and formal sign-off.

---

### Phase 1: Monorepo Scaffold, CI, Auth, Tenants, Users, RBAC & Audit Log
- **Goal**: Establish the running monorepo, database migrations, authentication, multi-tenant context, and security foundation.
- **Tasks**:
  1. Initialize Turborepo + npm workspaces with `apps/api`, `apps/worker`, `apps/web`, `packages/*`.
  2. Setup Docker Compose (PostgreSQL 17 + pgvector, Redis 7, MinIO).
  3. Drizzle ORM setup with RLS policies, migrations, and seed scripts.
  4. Authentication system: Argon2id, JWT access tokens, rotating refresh tokens in `sessions`, TOTP MFA.
  5. Multi-tenancy context interceptor (`withTenantContext` & `AsyncLocalStorage`).
  6. RBAC permission engine with 5 system roles (`Super Admin`, `Company Admin`, `Recruiter`, `Hiring Manager`, `Interviewer`).
  7. Immutable `audit_logs` service and query API.
  8. Automated unit tests & Testcontainers tenant leak integration tests.
- **Exit Criteria**: All tests pass, CI runs clean, seed script provisions working multi-tenant auth environment.

---

### Phase 2: Jobs + Careers Page + Application Form + Candidate Storage
- **Goal**: Enable companies to configure hiring requisitions and publish them to a branded careers site where candidates can apply.
- **Tasks**:
  1. `JobsModule`: CRUD, departments, locations, custom fields, approval workflow, cloning.
  2. S3/MinIO upload pipeline with presigned URLs, MIME checks, and ClamAV virus scanning job.
  3. Public Careers site (`apps/careers`): Subdomain/domain routing, SEO tags, job list, filters.
  4. Candidate application form: Resume upload, custom screening questions, validation.
  5. Candidate deduplication logic based on email and phone.
- **Exit Criteria**: Candidate can apply on the public careers portal; resume is safely stored; job and candidate exist in DB.

---

### Phase 3: Pipeline Kanban, Candidate Profile, Notes, Tags & Search
- **Goal**: Collaborative recruiting workspace for moving candidates through customizable stages.
- **Tasks**:
  1. Kanban board in `apps/web` with accessible `dnd-kit` drag-and-drop.
  2. Stage movement state machine with audit history recording time-in-stage.
  3. Unified candidate profile: timeline, notes with `@mentions`, tags, file attachments.
  4. PostgreSQL full-text search (`tsvector` + GIN) with skill/stage/location filters.
  5. Bulk actions (move stage, add tag, reject).
- **Exit Criteria**: Recruiters can drag candidates between stages; changes persist; candidate profile shows complete timeline; search returns relevant candidates in < 300 ms.

---

### Phase 4: Interview Scheduling, Scorecards, Email Templates & Sync
- **Goal**: Streamline interviewer collaboration and communication.
- **Tasks**:
  1. Self-scheduling links and availability slot calculation.
  2. Calendar sync adapter (Google Calendar / Microsoft Graph) with video link generation.
  3. Structured scorecard templates and rating submission.
  4. Blind scorecard review mechanism (scores hidden until all interviewers submit).
  5. Email template engine with variables, stage-triggered automated emails, and two-way sync.
- **Exit Criteria**: Interview scheduled with calendar invite; blind scorecard completed and revealed; email history logged.

---

### Phase 5: Offers, Automation Rules & Notifications
- **Goal**: Automate repetitive workflows and close candidates with formal offers.
- **Tasks**:
  1. Offer letter templates with dynamic variables and multi-step approval chain.
  2. E-signature PDF generation and status tracking.
  3. Workflow automation rule engine ("When candidate moves to Stage X, then action Y").
  4. In-app notifications & Slack/Teams webhooks.
- **Exit Criteria**: Offer generated, approved, and marked signed; automation rule executes as configured.

---

### Phase 6: Analytics Dashboards & Data Exports
- **Goal**: Give hiring leaders data-driven insights into recruitment efficiency.
- **Tasks**:
  1. Core metrics calculation: Time-to-hire, time-in-stage, funnel drop-off rates, source effectiveness.
  2. Recruiter workload and interviewer contribution metrics.
  3. Opt-in, anonymized EEO/diversity compliance reporting.
  4. Export engine: Streamed CSV and PDF generation via background worker.
- **Exit Criteria**: Dashboard displays real-time metrics for seeded test data; exports download cleanly.

---

### Phase 7: AI Assistance, Integrations & Public REST API
- **Goal**: Accelerate recruiter productivity with AI recommendations and extend platform via APIs.
- **Tasks**:
  1. AI provider-agnostic engine (OpenAI, Gemini, Claude, Mock).
  2. Structured resume parsing and summary generation.
  3. Candidate-to-job match scoring (0-100) with detailed reasoning.
  4. AI audit logging and human feedback tracking (`accepted`/`rejected`/`edited`).
  5. OpenAPI 3.1 documentation, scoped API keys (`hrv_live_...`), and outgoing webhooks with HMAC-SHA256 signatures.
- **Exit Criteria**: AI produces explainable match score; all prompts/decisions are logged; external webhook received and verified.

---

### Phase 8: Billing, Plans, SSO, Hardening & Production Verification
- **Goal**: Production readiness, enterprise SSO, and subscription metering.
- **Tasks**:
  1. Stripe Billing integration: Starter, Pro, and Enterprise subscription tiers.
  2. Seat and job quota enforcement middleware.
  3. Enterprise SSO: SAML 2.0 / OIDC with Keycloak/Okta integration.
  4. Security hardening: Rate limiting, CSP headers, OWASP audit checks.
  5. k6 load test scripts verifying p95 < 300 ms SLA under load.
- **Exit Criteria**: Complete test suite passes, load tests satisfy performance budget, enterprise SSO logs in successfully.
