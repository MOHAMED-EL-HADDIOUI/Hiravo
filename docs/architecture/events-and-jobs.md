# Hiravo — Events, Queues & Background Processing

> Phase 0 Architectural Contract: Queue topology, BullMQ worker configuration, event schemas, and retry/DLQ policies.

---

## 1. Queue Architecture & Topology

Hiravo uses **BullMQ** on Redis 7 for asynchronous execution. Work is segregated into specialized queues to prevent long-running tasks from starving interactive jobs:

| Queue Name | Concurrency | Priority | Retry Policy | Dead Letter Queue | Workload |
|---|---|---|---|---|---|
| `critical` | 10 | High | 3 retries (exp backoff: 1s, 5s, 15s) | `critical-dlq` | Stage automations, user invite emails, offer notification |
| `resumes` | 5 | Normal | 3 retries (exp backoff: 5s, 30s, 2m) | `resumes-dlq` | Resume text parsing, OCR, vector embedding generation |
| `emails` | 10 | Normal | 5 retries (exp backoff: 10s, 1m, 5m) | `emails-dlq` | Outbound template rendering and delivery via provider port |
| `reports` | 2 | Low | 2 retries (exp backoff: 30s, 2m) | `reports-dlq` | Large CSV exports, PDF offer contract generation |
| `webhooks` | 10 | Normal | 5 retries (exp backoff: 10s, 1m, 10m)| `webhooks-dlq` | Outbound customer webhook deliveries with HMAC signature |

---

## 2. Event Catalogue & Outbox Payloads

All domain events emitted through the transactional outbox conform to the cloud-events-inspired structure:

```typescript
export interface DomainEvent<T = unknown> {
  id: string; // UUID v4 (unique event ID)
  tenantId: string; // Tenant context
  eventName: string; // e.g. 'hiravo.application.stage_moved'
  aggregateType: string; // e.g. 'application'
  aggregateId: string; // Target entity UUID
  actorId?: string; // User ID who performed the action
  timestamp: string; // ISO 8601 UTC
  payload: T;
}
```

### Key Event Definitions

#### `hiravo.application.stage_moved`
- **Trigger**: Application moved from Stage A to Stage B in pipeline.
- **Payload**:
  ```json
  {
    "applicationId": "c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31",
    "jobId": "f781a942-1204-4861-9c17-91a13bc49cf2",
    "candidateId": "481a57e3-059e-4361-9c3f-4e08f5d02341",
    "fromStageId": "0b15bcae-8df8-4d5f-9aa1-b76f2df83021",
    "toStageId": "5c9b4e12-70b1-4bb6-bc17-f584e90c29a8",
    "stageType": "interview"
  }
  ```
- **Downstream Consumers**:
  - `AutomationWorker`: Checks if an active rule matches `stage_entered`.
  - `CommunicationsWorker`: Sends automated candidate update email if configured.
  - `AuditWorker`: Writes immutable audit entry.

#### `hiravo.candidate.resume_uploaded`
- **Trigger**: New resume PDF uploaded to S3.
- **Payload**:
  ```json
  {
    "candidateId": "481a57e3-059e-4361-9c3f-4e08f5d02341",
    "fileId": "19b0572e-3652-47e1-884c-f1f3e7804471",
    "s3Key": "tenants/acme/resumes/19b0572e.pdf"
  }
  ```
- **Downstream Consumers**:
  - `ResumeWorker`: Scans for viruses (ClamAV), extracts text, runs AI parsing, generates vector embedding.

#### `hiravo.offer.status_changed`
- **Trigger**: Offer moved to `approved`, `sent`, or `signed`.
- **Payload**:
  ```json
  {
    "offerId": "81f082c1-304a-46be-9e1f-7b89e3a6c201",
    "applicationId": "c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31",
    "newStatus": "signed"
  }
  ```
- **Downstream Consumers**:
  - `PipelineWorker`: Automatically marks application as `hired`.
  - `AnalyticsWorker`: Records time-to-hire metric.
