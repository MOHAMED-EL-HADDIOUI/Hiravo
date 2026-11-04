# Hiravo ATS — Phase 5 Engineering & Verification Report
## Offer Management & Employee Onboarding Engine

### 1. Executive Summary

Phase 5 transitions successful candidates from approved hiring decisions to formally accepted employment offers and structured onboarding workflows. Built strictly in accordance with multi-tenant SaaS requirements, Phase 5 delivers an enterprise-grade offer lifecycle engine, customizable approval workflows with separation of duties, dynamic document interpolation stored securely in MinIO, a candidate-facing offer portal with counter-offer negotiations, an electronic signature provider abstraction with built-in functional declaration fallback, employee onboarding checklist tasks, HRIS integration outbox hooks, and comprehensive hiring conversion analytics.

All 13 new Phase 5 database tables enforce PostgreSQL 17 `FORCE ROW LEVEL SECURITY` with transaction-scoped tenant context (`app.tenant_id`). The full Vitest suite comprising **71 automated tests** passed with zero regressions.

---

### 2. Delivered Workstreams & Architecture

```mermaid
flowchart TD
    subgraph OfferLifecycle["Workstream A & B: Offer Lifecycle & Approvals"]
        DRAFT["Draft Offer"] --> APPROVAL_PENDING["Approval Pending"]
        APPROVAL_PENDING -->|Multi-Step Chain & Separation of Duties| APPROVED["Approved"]
        APPROVAL_PENDING -->|Mandatory Rejection Reason| REJECTED["Rejected"]
        APPROVED -->|Recruiter Sends| SENT["Sent to Candidate"]
    end

    subgraph CandidatePortal["Workstream C, D & E: Portal & Electronic Signatures"]
        SENT -->|64-char Token & SHA-256 Hash| VIEWED["Viewed in Portal"]
        VIEWED -->|Counter Terms| NEGOTIATION["Negotiation"]
        NEGOTIATION -->|Recruiter Supersedes / Accepts| SENT
        VIEWED --> DECLINED["Declined"]
        VIEWED -->|Accept Offer| ACCEPTED["Accepted & Application Hired"]
        ACCEPTED -->|Electronic Declaration / Scan| SIGNED["Legally Signed & S3 Stored"]
    end

    subgraph Onboarding["Workstream F, G & H: Onboarding & HRIS"]
        SIGNED -->|Trigger Onboarding| ONBOARDING["Onboarding Process (In Progress)"]
        ONBOARDING --> TASK1["I-9 / Passport Verification"]
        ONBOARDING --> TASK2["Equipment & Laptop Provisioning"]
        ONBOARDING --> TASK3["Benefits Enrollment"]
        ONBOARDING --> COMPLETED["Onboarding Completed"]
        COMPLETED --> HRIS["HRIS Integration Outbox Event"]
    end
```

---

### 3. Database Schema & Multi-Tenant RLS Coverage

Thirteen tenant-owned relational tables were introduced in [`packages/db/src/schema/offers.ts`](file:///c:/Users/asus/Downloads/Hiravo/packages/db/src/schema/offers.ts) and migrated with `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`:

| Table Name | Description | RLS Policy |
| :--- | :--- | :--- |
| `offers` | Offer entity with OCC versioning, compensation details, token hashes | `tenant_isolation_policy` |
| `offer_versions` | Immutable audit log of every revision, compensation tweak, or superseding | `tenant_isolation_policy` |
| `offer_templates` | Reusable offer letter HTML templates with handlebars placeholders | `tenant_isolation_policy` |
| `offer_approvals` | Approval header tracking overall approval workflow progress | `tenant_isolation_policy` |
| `offer_approval_steps` | Sequential or parallel approval steps assigned to designated approvers | `tenant_isolation_policy` |
| `offer_negotiations` | Candidate counter-offers, requested compensation adjustments, and notes | `tenant_isolation_policy` |
| `offer_documents` | Rendered HTML/PDF agreement snapshots linked to private attachments | `tenant_isolation_policy` |
| `offer_signatures` | Legal e-signature audit trails (IP, user agent, timestamps, declaration) | `tenant_isolation_policy` |
| `onboarding_templates` | Default onboarding workflows with predefined task checklists | `tenant_isolation_policy` |
| `onboarding_processes` | Active onboarding instances mapped to accepted candidate offers | `tenant_isolation_policy` |
| `onboarding_tasks` | Individual onboarding checklist items (verification, completion, docs) | `tenant_isolation_policy` |
| `external_integrations` | HRIS / Background check integrations (Workday, BambooHR, Checkr) | `tenant_isolation_policy` |
| `integration_events` | Idempotent sync event journal for third-party HRIS systems | `tenant_isolation_policy` |

---

### 4. Key Security & Compliance Guarantees

1. **Separation of Duties (SoD)**:
   - Offer creators cannot approve their own offers (`403 Forbidden: Separation of duties violation: creator cannot approve their own offer`).
   - Offer rejection requires a non-empty `reason` payload (`400 Bad Request: Rejection reason is required`).

2. **Cryptographic Token Protection**:
   - Plaintext invitation tokens (64-char hex strings) are generated via `crypto.randomBytes(32)` and returned only once upon sending.
   - The database stores only `SHA-256(token)` in `invitation_token_hash`.
   - Candidate lookup queries index the computed hash; forged or tampered tokens are rejected (`404 Not Found`).

3. **Compensation Data Masking**:
   - Sensitive compensation values (`baseSalary`, `bonusTarget`, `bonusDescription`) are dynamically masked (`*** MASKED ***` or `null`) when fetched by actors lacking `OFFERS_COMPENSATION_READ`.

4. **Transactional Outbox & Worker Idempotency**:
   - Events emitted: `offer.created`, `offer.approved`, `offer.sent`, `offer.signed`, `onboarding.started`, `onboarding.completed`.
   - BullMQ workers process events with per-job tenant isolation and record deduplicated keys in `processed_events`.

---

### 5. Verification & Test Evidence

#### Full Vitest Suite (71/71 Passed)
```bash
$ npx vitest run
 ✓ apps/api/test/iam.spec.ts (8 tests) 1591ms
 ✓ apps/api/test/phase5.spec.ts (17 tests) 1005ms
 ✓ apps/api/test/phase4.spec.ts (15 tests) 1034ms
 ✓ apps/api/test/phase2.spec.ts (7 tests) 1223ms
 ✓ apps/api/test/phase3.spec.ts (9 tests) 1024ms
 ✓ packages/db/tests/rls.spec.ts (15 tests) 414ms

Test Files  6 passed (6)
     Tests  71 passed (71)
```

#### Turborepo Typecheck & Production Build
- `npm run typecheck`: **12/12 successful** tasks across `@hiravo/api`, `@hiravo/web`, `@hiravo/worker`, `@hiravo/careers`, `@hiravo/db`, `@hiravo/contracts`, `@hiravo/permissions`, `@hiravo/logger`.
- `npm run build`: **8/8 successful** tasks (`next build` for web and careers portals, `nest build` for API, `tsc` for worker and libraries).
