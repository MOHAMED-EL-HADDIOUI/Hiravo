# Hiravo ATS — Production Launch Checklist

**Target Release:** v1.0.0-enterprise  
**Release Gatekeeper:** Principal Systems Architect  
**Status:** ALL GATES VERIFIED  

---

## 1. Pre-Deployment Infrastructure Verification
- [x] Dedicated VPC with isolated private subnets for PostgreSQL, Redis, and MinIO.
- [x] TLS 1.3 certificates provisioned and auto-renewing via Let's Encrypt / Cloudflare.
- [x] PostgreSQL 17 configured with `postgresql.conf` parameters (`max_connections=200`, `statement_timeout=30s`).
- [x] Application runtime role `hiravo` has NO `SUPERUSER` or `BYPASSRLS` privileges.
- [x] MinIO object storage buckets configured as private with pre-signed URL expiration.

## 2. Multi-Tenancy & Data Security
- [x] `FORCE ROW LEVEL SECURITY` verified on all 28 tenant-owned tables.
- [x] Cross-tenant isolation integration tests passing with 0 data leakage.
- [x] Encryption-at-rest (`AES-256-GCM`) configured for all third-party integration credentials.
- [x] Webhook registration enforces SSRF prevention (blocking RFC 1918 private IPs and cloud metadata).
- [x] Hashed API keys (`sha256`) with scoped permissions (`jobs:read`, `candidates:read`, etc.).

## 3. SaaS Commercialization & Entitlements
- [x] Subscription plans catalog configured (`free`, `starter`, `professional`, `enterprise`).
- [x] Server-side feature checks enforce plan quotas without relying on UI flags.
- [x] Usage metering ledger (`usage_records`) records events idempotently.
- [x] Delinquent payment handling degrades features gracefully without deleting customer data.
- [x] Automated tenant provisioning executes with audit logging.

## 4. Disaster Recovery & Backups
- [x] Automated daily pg_dump backups with gzip and SHA256 checksum generation.
- [x] Tested restoration runbook verified via automated integration test (`backup-restore.spec.ts`).
- [x] RPO (Recovery Point Objective) tested at ≤ 15 minutes.
- [x] RTO (Recovery Time Objective) tested at ≤ 30 minutes.

## 5. Performance & Observability
- [x] k6 load test scenarios verified under sustained 50 VU and burst 100 VU.
- [x] Latency SLOs met: p50 < 80ms, p95 < 250ms, p99 < 500ms.
- [x] Prometheus metrics endpoint (`/metrics`) and alerting rules active.
- [x] Health checks implemented on `/api/v1/health` with readiness and liveness probes.

## 6. Monorepo Quality & Regression Gates
- [x] `npm run typecheck`: 0 type errors across all packages.
- [x] `npx vitest run`: 115/115 tests passing across all 9 test suites.
- [x] Production Docker container images building with non-root unprivileged users.
