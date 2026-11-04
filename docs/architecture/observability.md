# Hiravo — Observability, Metrics & Health Architecture

> Phase 0 Architectural Contract: Structured logging, OpenTelemetry tracing, Prometheus metrics, and system health checks.

---

## 1. Structured Logging Standard (`packages/logger`)

Hiravo enforces **Pino JSON logging** across all services:
- Every log entry outputs a single-line JSON string to `stdout`.
- Every entry automatically includes:
  - `timestamp`: ISO 8601 UTC.
  - `level`: `trace | debug | info | warn | error | fatal`.
  - `service`: `api | worker | web | careers`.
  - `tenantId`: Present whenever in tenant execution context.
  - `correlationId`: HTTP `X-Correlation-Id` or BullMQ job correlation ID.
  - `userId`: Staff actor UUID if authenticated.
- **PII Redaction**: Password fields, credit card details, JWT tokens, and sensitive candidate attributes are masked via Pino redaction paths (`['req.headers.authorization', 'body.password', 'body.mfaSecret']`).

---

## 2. Health Checks & Readiness (`/healthz` & `/readyz`)

The API exposes standard Kubernetes/load-balancer probe endpoints:

1. **Liveness Probe** (`GET /healthz`):
   - Returns HTTP `200 {"status": "ok"}` if the Node.js process event loop is responsive.
2. **Readiness Probe** (`GET /readyz`):
   - Verifies active database connectivity (`SELECT 1`).
   - Verifies Redis ping (`PING -> PONG`).
   - Verifies S3 bucket reachability.
   - If any core dependency fails, returns HTTP `503 Service Unavailable`.

---

## 3. Key Prometheus Metrics

| Metric Name | Type | Labels | Description |
|---|---|---|---|
| `hiravo_http_requests_total` | Counter | `method, route, status_code, tenant_id` | Total HTTP requests handled. |
| `hiravo_http_request_duration_seconds` | Histogram | `method, route, status_code` | Latency distribution (tracks p95 < 300ms SLA). |
| `hiravo_bullmq_jobs_total` | Counter | `queue, status` | Total jobs processed/failed. |
| `hiravo_bullmq_job_duration_seconds` | Histogram | `queue` | Execution time of background tasks. |
| `hiravo_active_tenants_gauge` | Gauge | `plan` | Current number of active paying tenants. |
| `hiravo_ai_token_usage_total` | Counter | `provider, model, feature` | Cumulative token consumption. |
