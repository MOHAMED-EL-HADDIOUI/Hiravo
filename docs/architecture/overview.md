# Hiravo — System Architecture Overview

> Status: **Phase 0 — approved shape, not yet implemented.** This document is the
> contract that later phases must satisfy. Where it conflicts with code, the code is wrong.

## 1. What Hiravo is

Hiravo is a multi-tenant Applicant Tracking System for mid-size and enterprise
companies. A tenant (company) posts jobs, receives applications through a branded
public careers page, moves candidates through a per-job pipeline, runs structured
interviews, issues offers, and measures hiring throughput.

The product is sold as one thing but is three different experiences with three
different security postures:

| Surface | Audience | Auth | Caching | SLA target |
|---|---|---|---|---|
| **Admin app** (`apps/web`) | Company staff | OIDC session, MFA | Private, no-store | p95 < 300 ms |
| **Careers page** (`apps/careers`) | Public / candidates | Anonymous + optional account | CDN-cached, ISR | TTFB < 200 ms |
| **Public API & webhooks** (`apps/api`) | Integrations | API key / OAuth | Private, no-store | p95 < 300 ms |

Keeping the public surface in a separate deployable is a deliberate security and
caching decision — see [ADR-0005](adr/0005-split-public-careers-surface.md).

## 2. System context

```mermaid
CFlowchart TB
    subgraph Actors
        CAND["Candidate<br/>(public portal)"]
        STAFF["Company Staff<br/>Admin / Recruiter / HM / Interviewer"]
        SUPER["Super Admin<br/>(platform operator)"]
        INTEG["Integrations<br/>Job boards / HRIS / BI"]
    end

    subgraph Hiravo
        WEB["Admin App<br/>(Next.js)"]
        CAREERS["Careers Site<br/>(Next.js)"]
        API["API<br/>(NestJS modular monolith)"]
        WORKER["Worker<br/>(BullMQ processors)"]
    end

    subgraph Data
        PG[("PostgreSQL<br/>+ pgvector + RLS")]
        REDIS[("Redis<br/>cache + queues")]
        S3[("Object Storage<br/>S3 / MinIO")]
    end

    subgraph External
        IDP["OIDC IdP<br/>(Keycloak / WorkOS / Auth0)"]
        MAIL["Email Provider<br/>(SES / SendGrid / Postmark)"]
        AI["AI Providers<br/>(Anthropic / OpenAI / Azure)"]
        CAL["Calendar APIs<br/>(Google / Microsoft)"]
        VIDEO["Video Provider<br/>(Jitsi / Zoom)"]
        STRIPE["Stripe"]
        SCAN["ClamAV"]
        BOT["Job Boards<br/>/ HRIS / Slack / Teams"]
    end

    CAND -->|apply, no login| CAREERS
    CAND -->|self-schedule| API
    STAFF --> WEB
    WEB -->|REST + cookies / bearer| API
    SUPER --> WEB
    INTEG -->|REST + webhooks| API

    API --> PG
    API --> REDIS
    API --> S3
    WORKER --> PG
    WORKER --> REDIS
    WORKER --> S3

    API <--> IDP
    API <--> MAIL
    API <--> AI
    API <--> CAL
    API <--> VIDEO
    API <--> STRIPE
    WORKER --> MAIL
    WORKER --> SCAN
    WORKER <--> BOT
    API -->|outbound| BOT
```

**Trust boundaries.** Everything left of the `Hiravo` box is untrusted input.
Every boundary crossing is a validation point: Zod DTOs at the HTTP edge, provider
webhook signature verification, MIME/size/signature validation on uploads, and
RLS as the last line of defence for tenant data.

## 3. Runtime topology

Hiravo is a **modular monolith** deployed as three processes plus one worker
process, all stateless:

```mermaid
flowchart TB
    subgraph Edge
        CDN["CDN / WAF<br/>(CloudFront + Shield)"]
        LB["Load Balancer<br/>(ALB)"]
    end

    subgraph Cluster["ECS Fargate (or any container platform)"]
        WEBP["web ×N<br/>Next.js admin"]
        CARP["careers ×N<br/>Next.js public"]
        APIP["api ×N<br/>NestJS HTTP"]
        WKP["worker ×N<br/>BullMQ processors"]
        TGTS["scheduler ×1<br/>cron triggers"]
    end

    subgraph Stateful
        RDS[("RDS Postgres<br/>Multi-AZ + pgvector")]
        ELS[("ElastiCache Redis<br/>cluster mode)"]
        S3B[("S3 buckets<br/>versioned + KMS")]
        EFS[("EFS / ClamAV definitions")]
    end

    subgraph Async
        SQS["SQS → SNS fan-in<br/>(optional, see ADR-0006)"]
    end

    CDN --> WEBP
    CDN --> CARP
    CDN --> LB
    LB --> APIP
    APIP --> RDS
    APIP --> ELS
    APIP --> S3B
    APIP --> SQS
    WKP --> RDS
    WKP --> ELS
    WKP --> S3B
    TGTS --> ELS
    WKP <--> SQS
```

**Stateless by construction.** No session state lives in a process. Sessions are
rows (`sessions`) + a short-lived JWT; queue state lives in Redis; uploads live in
S3. Any process can be replaced at any time.

**The API and worker are the same codebase.** `apps/api` and `apps/worker` share
every domain module; they differ only in the bootstrap (`main.ts` vs `worker.ts`).
This avoids the classic "logic lives in the wrong service" drift while keeping
long-running work off the request path.

## 4. Repository shape

```
Hiravo/
├── apps/
│   ├── api/            NestJS HTTP API (public + internal surface)
│   ├── worker/         BullMQ worker entrypoint (shares apps/api modules)
│   ├── web/            Next.js admin application
│   └── careers/        Next.js public careers site
├── packages/
│   ├── db/             Drizzle schema, migrations, seeds, tenant context
│   ├── contracts/      Zod DTOs + shared types (API <-> web <-> careers)
│   ├── permissions/    RBAC permission matrix, shared by API guards & UI
│   ├── ui/             shadcn/ui-based design system
│   ├── ai/             Provider-agnostic AI client + prompt registry
│   ├── email/          Email provider abstraction + template rendering
│   ├── storage/        S3 client, presigning, upload state machine
│   ├── calendar/       Google/Microsoft calendar adapters
│   ├── logger/         Pino logger with redaction
│   ├── telemetry/      OpenTelemetry setup + Prometheus metrics
│   ├── config/         Shared ESLint / tsconfig / Vitest configs
│   └── testing/        Testcontainers harness, factories, e2e helpers
└── docs/
    ├── architecture/   This document set
    └── adr/            Architecture decision records
```

Full breakdown: [folder-structure.md](folder-structure.md).

## 5. Technology stack and rationale

The suggested stack is broadly right. Four changes and six refinements are made
here; each is captured as an ADR so the reasoning survives.

| Layer | Choice | Verdict | Rationale |
|---|---|---|---|
| Monorepo | **npm workspaces + Turborepo** | *Changed from pnpm* | This environment has Node 26 + npm 12 but **no corepack and no pnpm**. npm workspaces are built in, need zero install, and Turborepo is package-manager agnostic. If the team later standardises on pnpm, only the `packageManager` field and lockfile change. See [ADR-0004](adr/0004-monorepo-tooling.md). |
| Frontend | **Next.js 15 App Router + React 19 + TypeScript + Tailwind + shadcn/ui** | *As suggested* | Two apps, not one — see [ADR-0005](adr/0005-split-public-careers-surface.md). |
| Frontend data | **TanStack Query** | *As suggested* | Server state only; URL holds search/filter/sort state so pipelines are shareable and back-button-safe. |
| Kanban DnD | **dnd-kit** | *As suggested* | Accessible keyboard DnD, unlike most alternatives; WCAG 2.1 AA is a hard requirement. |
| Backend | **NestJS 11 modular monolith** | *As suggested* | DI + module boundaries give us the seams to extract services later without a rewrite. See [ADR-0001](adr/0001-modular-monolith.md). |
| ORM | **Drizzle ORM** | *Changed from Prisma* | Row-Level Security is a hard requirement, and Prisma's query engine makes `SET LOCAL app.tenant_id` per transaction awkward and slow. Drizzle lets us compose RLS setup, `RETURNING`, CTE-heavy search queries, and `tsvector` writes in raw SQL without escaping the ORM. See [ADR-0002](adr/0002-drizzle-over-prisma.md). |
| Database | **PostgreSQL 17 + pgvector** | *As suggested* | `tsvector` for search, pgvector for semantic match, RLS for isolation, JSONB for provider-specific payloads — one database instead of four systems. See [ADR-0007](adr/0007-postgres-first-search.md). |
| Cache / queue | **Redis 7 + BullMQ** | *As suggested* | BullMQ gives retries, concurrency control, rate limiting, and per-job idempotency keys — all required by the NFRs. See [ADR-0006](adr/0006-async-jobs-and-outbox.md). |
| Object storage | **S3-compatible (MinIO locally)** | *As suggested* | Presigned multipart upload keeps large resumes off the API. |
| Auth (staff) | **OIDC authorisation-code + PKCE, provider-agnostic** | *Refined* | Auth.js is designed for single-tenant consumer apps and does not do enterprise SAML/SCIM; Keycloak is a fine *implementation* of the OIDC/SAML surface we expose but not a hard dependency. We own sessions, MFA and RBAC; the IdP only authenticates. See [ADR-0008](adr/0008-oidc-first-authentication.md). |
| Auth (candidate) | **Passwordless magic link + optional password** | *New* | Candidates should never be forced into SSO. Separate credential store from staff identities. |
| Search | **Postgres FTS + trigram + pgvector**, OpenSearch deferred | *Refined* | Postgres-first satisfies the stated filters at mid-scale; OpenSearch is an ADR-trigger when candidate volume per tenant exceeds ~250 k rows. |
| Validation | **Zod in `packages/contracts`** | *New* | One schema produces the OpenAPI spec, the NestJS DTO validation, and the client-side types. Single source of truth across three apps. |
| Testing | **Vitest (unit/integration) + Playwright (e2e) + Testcontainers** | *As suggested* | Vitest over Jest: native ESM/TS, faster, and compatible with the npm-workspace/Turbo setup. |
| Infra | **Docker + GitHub Actions + Terraform** | *As suggested* | Terraform is cloud-agnostic with an AWS reference implementation. |

### Deliberately deferred

- **Kubernetes** — Fargate/Cloud Run is sufficient for this scale and a k8s control
  plane is a large operational cost for a small team.
- **OpenSearch** — see above.
- **Kafka** — BullMQ plus the transactional outbox covers the required reliability
  guarantees; Kafka earns its place only at multi-team scale.
- **A dedicated vector DB** — pgvector is adequate and keeps the transaction boundary.

## 6. Architectural principles

1. **Tenant scope is a property of the data, not of the query.** Every tenant-scoped
   table carries `tenant_id`, and Postgres RLS enforces isolation even if
   application code is wrong. See [multi-tenancy.md](multi-tenancy.md).
2. **Modules own their tables and expose a facade.** Cross-module reads go through
   the owning module's public API; cross-module *writes* go through domain events.
   No module imports another module's internals — enforced by ESLint.
3. **Heavy work is asynchronous by default.** Resume parsing, email sending, PDF
   generation, report building, and webhooks run in BullMQ workers with idempotent
   job keys, not in the request path. See [events-and-jobs.md](events-and-jobs.md).
4. **The outbox pattern is the only cross-service write path.** A domain change and
   its event are committed in one transaction; a relay publishes to the queue. No
   dual-write, no lost events.
5. **Provider-agnostic seams.** Email, SMS, AI, calendar, video, e-signature, and
   storage are all defined by interfaces in `packages/*` with swappable adapters and
   a `none`/`console` implementation for local development.
6. **Human-in-the-loop for AI.** The AI layer produces *suggestions*; a human
   accepts, edits, or rejects. Every AI call is logged with its prompt version,
   model, cost, and human disposition. See [ai.md](ai.md).
7. **Audit everything that matters.** Immutable audit log for state changes,
   separate AI audit log for model outputs, `idempotency_keys` for retried writes.
8. **Fail closed on tenant context.** If a request cannot resolve exactly one
   tenant, it is rejected — never defaulted.

## 7. Cross-cutting concerns at a glance

| Concern | Mechanism | Where defined |
|---|---|---|
| AuthN | OIDC + magic link, MFA (TOTP/WebAuthn), rotating refresh tokens, session table | [security.md](security.md) |
| AuthZ | Role → permission matrix, `@RequirePermissions()` guard, UI gating from the same matrix | [modules.md](modules.md) |
| Multi-tenancy | `tenant_id` + Postgres RLS + per-transaction `SET LOCAL` | [multi-tenancy.md](multi-tenancy.md) |
| Validation | Zod schemas in `packages/contracts`, OpenAPI generated from them | [api-conventions.md](api-conventions.md) |
| Errors | RFC 9457 `application/problem+json` with stable machine-readable `code` | [api-conventions.md](api-conventions.md) |
| Pagination | Cursor-based everywhere, `limit` ≤ 200 | [api-conventions.md](api-conventions.md) |
| Idempotency | `Idempotency-Key` header → `idempotency_keys` table, 24 h window | [api-conventions.md](api-conventions.md) |
| Concurrency | `ETag` + `If-Match` on mutable aggregates | [api-conventions.md](api-conventions.md) |
| Observability | Pino JSON logs, OpenTelemetry traces, Prometheus metrics, SLO alerts | [observability.md](observability.md) |
| Background work | BullMQ, per-queue retry/DLQ policy, idempotent job keys | [events-and-jobs.md](events-and-jobs.md) |
| i18n | `next-intl`, locale in URL, en/fr shipped, ICU messages, RTL-ready layout primitives | [i18n-a11y.md](i18n-a11y.md) |
| Accessibility | WCAG 2.1 AA: focus management, ARIA on dnd-kit, colour contrast ≥ 4.5:1 | [i18n-a11y.md](i18n-a11y.md) |

## 8. Performance budgets

| Operation | p95 | p99 | Notes |
|---|---|---|---|
| Read API (list/detail) | < 300 ms | < 800 ms | Measured at the API edge, server-side timing only |
| Write API (single aggregate) | < 300 ms | < 800 ms | Excludes async side effects |
| Bulk action (≤ 200 records) | < 1 s | < 3 s | Larger batches become an async job |
| Careers page (cached hit) | < 100 ms | < 200 ms | CDN/ISR |
| Careers page (uncached) | < 500 ms | < 1.5 s | |
| Resume parse (async) | < 30 s | < 120 s | Worker-side, from job pickup |
| Email delivery (queued) | < 60 s | < 5 min | Worker-side, from job pickup |
| Report generation (async) | < 2 min | < 10 min | Worker-side |

Enforcement: k6 load tests in CI against the seeded dataset (Phase 8), plus a
`pg_stat_statements` slow-query report in the weekly ops review.

## 9. Where to read next

| Document | Covers |
|---|---|
| [erd.md](erd.md) | Full data model across seven domains |
| [multi-tenancy.md](multi-tenancy.md) | Tenant resolution, RLS, connections, background jobs, isolation tests |
| [modules.md](modules.md) | NestJS module boundaries, dependency rules, where each product module lives |
| [api-conventions.md](api-conventions.md) | REST conventions, errors, pagination, idempotency, webhooks |
| [folder-structure.md](folder-structure.md) | Monorepo tree and per-directory conventions |
| [events-and-jobs.md](events-and-jobs.md) | Queue topology, outbox, retry/DLQ policy, event catalogue |
| [security.md](security.md) | Threat model, OWASP mapping, encryption, uploads, GDPR, SOC 2 |
| [ai.md](ai.md) | Provider-agnostic AI interface, human-in-the-loop, AI audit log |
| [observability.md](observability.md) | Logging, tracing, metrics, SLOs, health checks |
| [i18n-a11y.md](i18n-a11y.md) | Localisation and accessibility conventions |
| [roadmap.md](roadmap.md) | Phase-by-phase plan and exit criteria |
| [../adr/](adr/) | Decision records |
