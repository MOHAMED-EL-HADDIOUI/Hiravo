# Hiravo — Enterprise Multi-Tenant ATS & AI Recruitment Intelligence Platform

[![CI/CD Pipeline](https://github.com/MOHAMED-EL-HADDIOUI/Hiravo/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/MOHAMED-EL-HADDIOUI/Hiravo/actions/workflows/ci-cd.yml)
[![Node Version](https://img.shields.io/badge/node-22.x-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)
[![Database](https://img.shields.io/badge/PostgreSQL-17%20%2B%20pgvector-blue.svg)](https://www.postgresql.org/)
[![License](https://img.shields.io/badge/License-Proprietary%20%2F%20Enterprise-black.svg)](#license)

**Hiravo** is a modern, enterprise-grade, multi-tenant Applicant Tracking System (ATS) and AI-powered Recruitment Intelligence Platform. Engineered for high security, data isolation, and operational resilience, Hiravo enables organizations to manage the complete talent acquisition lifecycle—from job requisition, candidate sourcing, and structured interview loops, to automated offer negotiation, electronic signatures, and employee onboarding.

---

## 🏛️ System Architecture

Hiravo is structured as an enterprise-grade modular monorepo powered by **Turborepo** and **npm workspaces**. The system strictly decouples the administrative surface, candidate-facing public portals, core business APIs, and background processing workers:

```mermaid
flowchart TB
    subgraph Clients["Access Surfaces"]
        AdminUser["HR Admin / Recruiter<br/>(Staff Portal)"]
        CandidateUser["Candidate<br/>(Public Portal)"]
        EnterpriseApp["Third-Party Integrations<br/>(HRIS / SCIM / Webhooks)"]
    end

    subgraph Frontends["Frontend Tier (Next.js 15)"]
        AdminUI["Admin Dashboard (apps/web)<br/>Private / OIDC Authenticated / SSR"]
        CareersUI["Careers Portal (apps/careers)<br/>Public / Edge-Cached / ISR"]
    end

    subgraph Backend["Core Services"]
        API["Core API (apps/api)<br/>NestJS Modular Monolith<br/>REST, OAuth2, SCIM 2.0, Webhooks"]
        Worker["Background Worker (apps/worker)<br/>BullMQ Queue Processors<br/>Resume Extraction, Embeddings, Notifications"]
    end

    subgraph DataTier["Data & Security Isolation"]
        DB[("PostgreSQL 17 + pgvector<br/>PostgreSQL Kernel FORCE RLS (43 Tables)")]
        Redis[("Redis 7<br/>BullMQ Queues & Caching")]
        S3[("S3 / MinIO<br/>Encrypted Document Storage")]
    end

    AdminUser -->|HTTPS / Session| AdminUI
    CandidateUser -->|HTTPS| CareersUI
    EnterpriseApp -->|mTLS / OAuth2 / API Key| API

    AdminUI -->|REST API| API
    CareersUI -->|Public REST API| API
    API -->|Write + Outbox Events| DB
    API -->|Enqueue Jobs| Redis
    Worker -->|Poll Queues| Redis
    Worker -->|Process & Sync| DB
    Worker -->|Read / Store Files| S3
```

---

## 🌟 Key Platform Capabilities

### 1. Enterprise Multi-Tenancy & Kernel-Enforced RLS
- **Zero Data Leakage**: Every query is isolated via PostgreSQL Row-Level Security (`ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`) on all 43 tenant-owned tables.
- **Dedicated Security Context**: Queries run under an unprivileged database role (`hiravo` with `NOBYPASSRLS`). The schema owner (`hiravo_owner`) is reserved strictly for database migrations.
- **Transaction-Scoped Tenancy**: Every operation sets `SET LOCAL app.tenant_id = '<uuid>'` and `SET LOCAL app.is_super_admin = '<bool>'` with automatic cleanup upon transaction commit or rollback.

### 2. Job Architecture & Careers Experience
- **Requisition Workflow**: Hierarchical department mapping, location multi-tenancy, multi-currency salary bands, and configurable multi-step approval chains.
- **Dynamic Careers Portal**: Fully isolated, SEO-optimized, ISR-cached candidate portal supporting custom application questions, resume uploads, and real-time status tracking.
- **GDPR & Privacy Compliance**: Immutable consent auditing, automatic retention expiry schedules, and GDPR data export/erasure hooks.

### 3. Candidate Intelligence & Pipeline Automation
- **Interactive Kanban**: Stage progression with optimistic updates, SLA tracking, and bulk candidate actions (rejection, stage advancement, tag application).
- **Intelligent Deduplication**: Multi-field fuzzy matching (Trigram similarity, email normalization, phone matching) with audited merge history.
- **Multilingual Resume Parsing**: Asynchronous background parser for PDF, DOCX, and plain text with skill extraction and structured candidate profile generation.

### 4. Structured Interview Management & Scheduling
- **Interview Rounds & Kits**: Standardized question sets, competency rubrics, expected evidence guides, and versioned kit snapshots.
- **Calendar & Video Integrations**: Dual-direction synchronization with Google Calendar, Microsoft 365 Outlook, and video conferencing integrations (Zoom, Google Meet, Teams, Jitsi).
- **Structured Scorecards & Feedback**: Blind evaluation submissions, mandatory feedback criteria, score aggregations, and collaborative hiring decisions.

### 5. Offer Management & Employee Onboarding
- **Versioned Offer Generation**: Configurable legal templates with automated placeholder substitution, salary compensation packaging, and equity/bonus options.
- **Multi-Level Approval Matrix**: Hierarchical approvals with strict role checking prior to candidate delivery.
- **E-Signature & Digital Acceptance**: Built-in cryptographic e-signature capture (DocuSign, Dropbox Sign, and native cryptographic digital signature).
- **Automated Onboarding**: Provisioning checklists, role-assigned tasks, onboarding coordinator assignment, and pre-hire document verification.

### 6. AI Recruitment Intelligence & Semantic Search
- **Recruiter AI Copilot**: LLM-assisted candidate summarization, boolean search query generation, structured feedback synthesis, and candidate rejection drafting.
- **Vector Embeddings (`pgvector`)**: 1536-dimensional candidate embeddings enabling semantic search across resumes, skills, and job requisitions.
- **Decision Safeguards**: AI operates purely as assistive decision support; automated rejection and final hiring decisions strictly require human sign-off.

### 7. Enterprise IAM, SSO & Developer Platform
- **Identity & SSO**: Enterprise SAML 2.0 and OIDC single sign-on with automatic JIT (Just-In-Time) provisioning and domain routing.
- **Automated SCIM 2.0**: RFC 7644 compliant user lifecycle management (Okta, Azure AD / Entra ID, PingFederate).
- **Developer API & Webhooks**: Scoped OAuth2 and API key authentication with rate limiting and HMAC-SHA256 signed event delivery.

### 8. SaaS Commercialization & Administration
- **Subscription Lifecycle**: Self-serve and sales-assisted plan tiers (Standard, Pro, Enterprise) with Stripe billing integration.
- **Usage Metering & Entitlements**: Programmatic enforcement of active job limits, user seat counts, and monthly AI tokens.
- **Super-Admin Control Panel**: Cross-tenant operational management, subscription upgrades, audit log exploration, and system metrics.

---

## 📦 Monorepo Structure

```text
hiravo/
├── apps/
│   ├── api/             # NestJS Enterprise Modular Monolith API
│   ├── web/             # Next.js 15 Administrative & Recruiter Dashboard
│   ├── careers/         # Next.js 15 Public-facing Careers Portal
│   └── worker/          # BullMQ Background Job & Queue Worker
├── packages/
│   ├── config/          # Shared TypeScript, ESLint, and environment configurations
│   ├── contracts/       # Zod schemas, API contracts, and DTO definitions
│   ├── db/              # Drizzle ORM schema, migrations, seeds, and RLS policies
│   ├── logger/          # Structured Pino JSON logger with OpenTelemetry integration
│   └── permissions/     # Enterprise RBAC role matrix and permission checking engine
├── infra/
│   └── postgres/init/   # PostgreSQL role creation, extensions, and RLS definitions
├── docker/              # Production Dockerfiles (API and Worker)
└── tests/               # End-to-end integration, disaster recovery, and load tests
```

---

## 🚀 Quick Start & Local Development

### Prerequisites
- **Node.js**: `v22.x` or higher
- **npm**: `v10.x` or higher
- **Docker & Docker Compose**: For PostgreSQL (with pgvector), Redis, and MinIO

### 1. Clone & Install
```bash
git clone https://github.com/MOHAMED-EL-HADDIOUI/Hiravo.git
cd Hiravo

# Install monorepo dependencies
npm ci
```

### 2. Environment Configuration
Copy `.env.example` to `.env` and adjust credentials if required:
```bash
cp .env.example .env
```

### 3. Start Infrastructure Services
Launch PostgreSQL 17 (with pgvector), Redis 7, and MinIO:
```bash
docker compose up -d postgres redis minio
```

### 4. Database Initialization & Migrations
Initialize database roles, enable vector extensions, run schema migrations, and apply seed data:
```bash
# Execute schema migration as hiravo_owner
npm run db:migrate

# Seed demo tenants (Acme Corp, TechCorp), jobs, and users
npm run db:seed
```

### 5. Build & Run in Development Mode
```bash
# Start all monorepo applications in parallel (API, Web, Careers, Worker)
npm run dev
```

The services will be accessible at:
- **Admin Dashboard**: [http://localhost:3000](http://localhost:3000)
- **Careers Portal**: [http://localhost:3001](http://localhost:3001)
- **Core API & Swagger Docs**: [http://localhost:4000/api/docs](http://localhost:4000/api/docs)
- **API Health Check**: [http://localhost:4000/healthz](http://localhost:4000/healthz)

---

## 🧪 Testing & Verification

Hiravo includes a comprehensive automated test suite covering unit, integration, RLS isolation, and disaster recovery scenarios:

```bash
# Typecheck all monorepo workspaces
npm run typecheck

# Build all packages and applications
npm run build

# Execute full regression test suite (116+ integration & security tests)
npx vitest run
```

### Key Verification Scripts
- **RLS Catalog Validation**: Validates `ENABLE` and `FORCE ROW LEVEL SECURITY` across all catalog tables:
  ```bash
  npx tsx scripts/validate-rls-catalog.ts
  ```
- **Disaster Recovery & Backup Restoration**: Validates snapshot creation, SHA-256 checksum verification, and atomic restoration:
  ```bash
  npx tsx scripts/disaster-recovery-e2e.ts
  ```
- **Load & Concurrency Benchmark**:
  ```bash
  npx tsx scripts/run-load-test.ts
  ```

---

## 🔒 Security Architecture

| Security Domain | Implementation |
|---|---|
| **Multi-Tenancy** | PostgreSQL Kernel `FORCE ROW LEVEL SECURITY` with `SET LOCAL` tenant binding |
| **Authentication** | Enterprise SAML 2.0, OIDC, Argon2id passwords, TOTP MFA (RFC 6238) |
| **Authorization** | Granular RBAC (`@hiravo/permissions`) enforcing least privilege across 30+ capabilities |
| **Data Protection** | AES-256 at rest, TLS 1.3 in transit, presigned short-lived S3 upload/download URLs |
| **Audit Trails** | Append-only immutable `audit_logs` table protected against UPDATE and DELETE |
| **Integrations** | HMAC-SHA256 signature verification, API Key SHA-256 hashing, SSRF prevention |

---

## 📄 License

This repository is proprietary software. All rights reserved. Unauthorized copying, modification, or distribution is strictly prohibited.
