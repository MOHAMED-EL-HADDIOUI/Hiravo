# Hiravo — Events, Queues & Background Processing

> Phase 0/1 Architectural Contract: Queue topology, BullMQ worker configuration, outbox pattern, and idempotent delivery guarantees.

---

## 1. Asynchronous Architecture & Transactional Outbox

Hiravo uses the **Transactional Outbox Pattern** to decouple database state transitions from asynchronous background processing. This guarantees zero dual-write inconsistencies.

```mermaid
sequenceDiagram
    autonumber
    actor Staff as Recruiter / System
    participant API as NestJS Service
    participant DB as PostgreSQL (Tx)
    participant Relay as Outbox Relay Process
    participant Redis as Redis 7 (BullMQ)
    participant Worker as BullMQ Worker
    participant Consumer as Domain Event Consumer

    Staff->>API: Mutating Command (e.g. Move Stage)
    API->>DB: BEGIN TRANSACTION
    API->>DB: UPDATE application SET current_stage_id = ...
    API->>DB: INSERT INTO outbox_events (id, tenant_id, event_name, payload, status='pending')
    DB-->>API: COMMIT
    API-->>Staff: 200 OK

    Note over Relay,Redis: Outbox Polling & Relay Loop
    Relay->>DB: SELECT * FROM outbox_events WHERE status='pending' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 100
    Relay->>Redis: Enqueue BullMQ Job (JobId = event.id, data = { tenantId, eventId, payload })
    Relay->>DB: UPDATE outbox_events SET status='published', published_at=NOW()

    Note over Worker,Consumer: Asynchronous Worker Consumption
    Redis->>Worker: Dispatch Job
    Worker->>Worker: Validate tenantId envelope (Fail-closed)
    Worker->>Consumer: Consume with Idempotency Guard
    Consumer->>DB: BEGIN TX withTenantContext(tenantId)
    Consumer->>DB: Check if processed_events contains event.id
    Consumer->>DB: Execute Side-effects (e.g. Send Email, Audit Log)
    Consumer->>DB: Record event.id as processed
    Consumer->>DB: COMMIT TX
```

---

## 2. Reliability & Delivery Guarantees

### 1. At-Least-Once Delivery
The Transactional Outbox guarantees that every emitted event will be delivered to the queue at least once. Even in cases of network partitions or process crashes during the relay, un-acked events remain in `status='pending'` and are picked up on subsequent polling cycles.

### 2. Idempotent Event Consumers
Because delivery is at-least-once, consumers must be idempotent:
- Every outbox event has an immutable, globally unique `id` (UUID v4).
- The worker supplies `jobId: event.id` to BullMQ, utilizing Redis' native deduplication to prevent duplicate concurrent jobs.
- Handlers store processed event IDs inside their transactional domain operations:
  ```sql
  INSERT INTO processed_events (tenant_id, event_id, handler_name, processed_at)
  VALUES ($1, $2, $3, NOW())
  ON CONFLICT (tenant_id, event_id, handler_name) DO NOTHING;
  ```
  If zero rows are inserted, the consumer safely skips processing without re-executing side-effects.

### 3. Retry, Exponential Backoff & Circuit Breaking
Jobs that fail due to transient downstream errors (e.g. email provider rate limits) are automatically retried with exponential backoff:
- **Critical Queue**: 3 retries (1s, 5s, 15s).
- **Email Queue**: 5 retries (10s, 1m, 5m, 15m, 1h).
- **Resume Processing Queue**: 3 retries (5s, 30s, 2m).
- **Outbox Relay**: Retries updating outbox table with exponential backoff up to 5 times.

### 4. Failed Event Recovery & Dead-Letter Queues (DLQ)
When a job exhausts all configured retries:
1. BullMQ automatically moves the job into the corresponding Dead-Letter Queue (e.g., `emails-dlq`, `resumes-dlq`).
2. The `outbox_events` row is updated with `status = 'failed'` and the error stack trace is recorded in `last_error`.
3. An administrative re-drive API (`POST /api/v1/admin/outbox/:id/retry`) and automated retry job allow operators to re-enqueue failed events once downstream dependencies recover.

### 5. Strict Tenant-Scoped Processing
- Every event emitted into `outbox_events` and enqueued into BullMQ carries `tenant_id`.
- The worker process enforces tenant isolation by extracting `job.data.tenantId` and wrapping the entire execution inside `withTenantContext(job.data.tenantId, ...)`.
- If a job payload lacks `tenantId`, it is immediately rejected without database access.
