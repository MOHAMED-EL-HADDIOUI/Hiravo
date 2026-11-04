# ADR-0006: Asynchronous Jobs and Transactional Outbox

## Status
Accepted

## Context
ATS operations include heavy tasks: parsing multi-page resumes, generating vector embeddings, sending emails, generating signed offer PDFs, triggering third-party webhooks, and compiling analytics reports.
Executing these synchronously in HTTP request cycles causes timeouts, degrades p95 latency, and risks dual-write inconsistencies (e.g. database commits, but email fails or queue push crashes).

## Decision
We adopt **BullMQ (Redis 7) with the Transactional Outbox Pattern**:
1. When a state change occurs, the domain entity and an event record are committed in the same PostgreSQL transaction (`outbox_events`).
2. An Outbox Relay polls or receives notification of pending events and pushes them to Redis BullMQ queues.
3. Dedicated background workers (`apps/worker`) consume jobs with exponential backoff retries and Dead-Letter Queues (DLQ).
4. Every worker processor validates the `tenantId` payload and initializes transaction-scoped RLS context before processing.

## Consequences
- **Positive**: Guaranteed message persistence; zero dual-write inconsistency; HTTP responses remain under 300 ms; worker failures do not abort user transactions.
- **Negative**: Events are eventually consistent; outbox polling or CDC overhead.
