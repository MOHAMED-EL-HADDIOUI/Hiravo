# Hiravo — API Conventions & Standards

> Phase 0 Architectural Contract: RESTful protocol, RFC 7807 Problem Details, cursor pagination, idempotency semantics, and typed contracts.

---

## 1. REST Resource Design & URL Patterns

All Hiravo HTTP APIs follow consistent, predictable REST patterns versioned under `/api/v1/`:

| Operation | HTTP Method | Route Pattern | Response Code | Description |
|---|---|---|---|---|
| **List** | `GET` | `/api/v1/jobs` | `200 OK` | Paginated collection retrieval. |
| **Get** | `GET` | `/api/v1/jobs/:id` | `200 OK` | Single aggregate retrieval. |
| **Create** | `POST` | `/api/v1/jobs` | `201 Created` | Creates a new entity. Location header returned. |
| **Full Update** | `PUT` | `/api/v1/jobs/:id` | `200 OK` | Idempotent replacement of resource. |
| **Partial Update** | `PATCH` | `/api/v1/jobs/:id` | `200 OK` | Partial modification of fields. |
| **Delete** | `DELETE` | `/api/v1/jobs/:id` | `204 No Content` | Soft-delete or archive. |
| **Domain Action** | `POST` | `/api/v1/applications/:id/move-stage` | `200 OK` | State machine transition or RPC-style command. |
| **Bulk Action** | `POST` | `/api/v1/applications/bulk-move` | `200 OK` | Batched operations (max 200 items per request). |

---

## 2. Standardized Error Handling: RFC 7807 Problem Details

All error responses return `application/problem+json` matching RFC 7807:

```json
{
  "type": "https://api.hiravo.com/v1/errors/APPLICATION_STAGE_INVALID",
  "title": "Invalid State Transition",
  "status": 422,
  "detail": "Application cannot transition from 'Offer' to 'Screening'.",
  "instance": "/api/v1/applications/c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31/move-stage",
  "code": "APPLICATION_STAGE_INVALID",
  "timestamp": "2026-11-04T01:50:00Z",
  "correlation_id": "req_84f93a10-449e-4a6c-9407-7bb2a4a75549",
  "invalid_params": [
    {
      "name": "targetStageId",
      "reason": "Stage transition is not permitted by job pipeline rules."
    }
  ]
}
```

### Standard Error Codes
- `UNAUTHENTICATED` (401): Missing or expired bearer token.
- `PERMISSION_DENIED` (403): User role lacks required permission.
- `RESOURCE_NOT_FOUND` (404): Entity does not exist or belongs to another tenant.
- `CONFLICT` (409): Unique constraint violation (e.g. duplicate email in job).
- `PRECONDITION_FAILED` (412): Optimistic concurrency lock failure (ETag mismatch).
- `UNPROCESSABLE_ENTITY` (422): Business logic / validation constraint failure.
- `RATE_LIMIT_EXCEEDED` (429): Quota or rate limit exceeded.
- `INTERNAL_SERVER_ERROR` (500): Unexpected failure; correlation ID provided for tracing.

---

## 3. Cursor-Based Pagination Standard

All collection endpoints use cursor pagination. Offset pagination (`OFFSET ... LIMIT ...`) is forbidden for candidates and audit logs due to $O(N)$ database degradation.

### Request Query Parameters
- `limit` (optional integer, default `25`, maximum `200`).
- `cursor` (optional base64url encoded opaque token).
- `direction` (optional enum: `forward` | `backward`, default `forward`).
- `sort_by` (optional field, e.g. `created_at`, default `created_at`).
- `order` (optional enum: `asc` | `desc`, default `desc`).

### Response Structure
```json
{
  "data": [
    {
      "id": "c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31",
      "first_name": "Marie",
      "last_name": "Curie",
      "email": "marie.curie@example.com",
      "created_at": "2026-11-04T01:45:00Z"
    }
  ],
  "page_info": {
    "has_next_page": true,
    "has_previous_page": false,
    "start_cursor": "ZXlKaFpHTWlPaUpqTXpZell...",
    "end_cursor": "ZXlKaFpHTWlPaUowWVcxZm...",
    "total_count": 1420
  }
}
```

The cursor encodes `(sort_value, id)` to guarantee deterministic ordering across rows with identical timestamps.

---

## 4. Idempotency Key Specification

Any mutating operation (`POST`, `PATCH`) that creates financial, communication, or critical entity records supports the `Idempotency-Key` header:

```http
POST /api/v1/offers/generate HTTP/1.1
Host: api.hiravo.com
Authorization: Bearer <token>
Idempotency-Key: 7c57b85e-5bfa-4c47-8a6e-3467c6eb2d89
Content-Type: application/json
```

### Idempotency Behavior
1. Check `idempotency_keys` table for `(tenant_id, key)`:
   - **Found & in-flight**: Return HTTP `409 Conflict` with `Idempotent request in progress`.
   - **Found & completed**: Return the cached HTTP response (`status`, `headers`, `body`) immediately.
   - **Not found**: Store pending state, execute the request in transaction, store response, return to client.
2. TTL: Keys are retained for 24 hours.

---

## 5. Optimistic Concurrency Control (ETag & If-Match)

To prevent the "lost update" problem when multiple recruiters edit the same candidate, job, or scorecard simultaneously:

1. On `GET /api/v1/jobs/:id`, the API returns:
   ```http
   HTTP/1.1 200 OK
   ETag: W/"v-4"
   ```
2. When mutating via `PUT` or `PATCH`, the client must send:
   ```http
   PATCH /api/v1/jobs/:id HTTP/1.1
   If-Match: W/"v-4"
   ```
3. If the record's version in the database is currently `5`:
   - Returns HTTP `412 Precondition Failed` with error code `CONCURRENCY_CONFLICT`.

---

## 6. Shared Contracts via Zod (`packages/contracts`)

Contracts are defined once in TypeScript using Zod and shared between `apps/api`, `apps/web`, and `apps/careers`:

```typescript
// packages/contracts/src/jobs/job.dto.ts
import { z } from 'zod';

export const CreateJobSchema = z.object({
  title: z.string().min(3).max(255),
  departmentId: z.string().uuid(),
  locationId: z.string().uuid(),
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'internship']),
  descriptionHtml: z.string().min(20),
  requirementsHtml: z.string().optional(),
  salaryMin: z.number().positive().optional(),
  salaryMax: z.number().positive().optional(),
  salaryCurrency: z.string().length(3).default('USD'),
  salaryVisible: z.boolean().default(true),
  screeningQuestions: z.array(z.object({
    id: z.string(),
    question: z.string(),
    type: z.enum(['text', 'number', 'boolean', 'file', 'multiple_choice']),
    required: z.boolean(),
    options: z.array(z.string()).optional()
  })).default([])
});

export type CreateJobDto = z.infer<typeof CreateJobSchema>;
```

NestJS validates incoming request bodies with a global `ZodValidationPipe` that maps parse errors into RFC 7807 responses. OpenAPI documentation is generated directly from these schemas via `@asteasolutions/zod-to-openapi`.
