# HIRAVO ATS — PHASE 8 ENGINEERING REPORT
## SaaS Commercialization, Subscription Billing & Platform Administration

**Release Date:** November 4, 2026  
**Status:** Complete & Fully Verified  
**Milestone:** Phase 8 Implementation  

---

### 1. Executive Summary
Phase 8 transforms Hiravo into a commercial multi-tenant SaaS platform. It introduces a configurable catalog of subscription plans, server-side entitlement enforcement, an authoritative usage-metering ledger, automated tenant onboarding, billing provider webhook handling, tenant self-service billing, and a centralized Super-Admin SaaS console.

All financial and subscription entities maintain immutable audit histories and enforce PostgreSQL 17 `FORCE ROW LEVEL SECURITY`.

---

### 2. Delivered Capabilities & Workstreams

#### A. Subscription Catalog & Pricing Architecture
- Global tier catalog in `subscription_plans`: Starter ($99/mo), Professional ($249/mo), Enterprise ($799/mo).
- Configurable quotas per plan for active jobs, user seats, storage, candidate applications, resume parsings, and AI operations.

#### B. Server-Side Entitlement & Quotas Engine
- Centralized `EntitlementsService` validating feature flags (`hasSSO`, `hasSCIM`, `hasWebhooks`, `hasDeveloperApi`) and numerical limits.
- Fails closed with RFC 9457 exceptions when limits are reached or when a subscription is delinquent.

#### C. Automated Tenant Provisioning Pipeline
- Self-service onboarding via `POST /api/v1/auth/register-company`.
- Atomically creates tenant, hashes admin password with Argon2, assigns membership, activates 14-day free trial, and logs state transitions in `tenant_provisioning_logs`.

#### D. Usage Metering Ledger
- Authoritative event-driven recording into `usage_records`.
- Enforces exactly-once recording via `(tenant_id, idempotency_key)` unique constraints.
- Aggregates monthly consumption for active jobs, candidate applications, and AI operations.

#### E. Subscriptions & Billing Engine
- Plan upgrades and downgrades generating paid invoice records.
- Delinquent payment webhook processing (`invoice.payment_failed` -> `past_due`, `invoice.paid` -> `active`).
- Zero data destruction: customer data is permanently preserved during delinquency.

#### F. Super-Admin SaaS Console
- Real-time calculations of Monthly Recurring Revenue (MRR), Annual Recurring Revenue (ARR), and subscriber retention.
- Administrative controls to suspend and reactivate tenant accounts with immediate authorization enforcement.

---

### 3. Database Schema & RLS Policies
- `subscription_plans`: Global public catalog.
- `subscriptions`: FORCE RLS enabled.
- `usage_records`: FORCE RLS enabled.
- `invoices`: FORCE RLS enabled.
- `tenant_provisioning_logs`: FORCE RLS enabled.
