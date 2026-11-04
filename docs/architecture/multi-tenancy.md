# Hiravo — Multi-Tenancy Architecture & Isolation Strategy

> Phase 0 Architectural Contract: Guaranteed tenant isolation through defense-in-depth, PostgreSQL Row-Level Security (RLS), and transaction-scoped execution context.

---

## 1. Tenancy Model: Pooled Database with Row-Level Security

Hiravo uses **Shared Database, Shared Schema with Row-Level Security (RLS)**.

| Isolation Strategy | Cost / Scalability | Operational Complexity | Isolation Guarantee | Selected? | Rationale |
|---|---|---|---|---|---|
| Database-per-tenant | High cost, low density | High (1,000 DB migrations) | Complete DB boundary | ❌ No | Overkill for mid-size/enterprise SaaS at this phase; migration overhead is unsustainable. |
| Schema-per-tenant | Medium cost | High (Prisma/Drizzle schema sprawl) | Schema boundary | ❌ No | PostgreSQL limits (~10,000 schemas before system catalog degrades); cross-tenant reporting is complex. |
| **Row-Level Security (RLS)** | **Lowest cost, high density** | **Low (single unified migration)** | **Kernel-enforced row isolation** | ✅ **YES** | Postgres-native enforcement prevents leaks even if application code omits `WHERE tenant_id = ?`. pgvector and cross-tenant analytics are seamless. |

---

## 2. Multi-Layer Defense-in-Depth

Tenant isolation is never trusted to a single check. Hiravo enforces isolation across three distinct layers:

```mermaid
flowchart TD
    REQ["HTTP Request / Worker Job"] --> L1["Layer 1: Context Resolution Guard<br/>(Subdomain / JWT / Header)"]
    L1 -->|Tenant UUID Verified| L2["Layer 2: Application Orm Scoping<br/>(Drizzle Query Scoping via AsyncLocalStorage)"]
    L2 -->|SQL Query Composed| L3["Layer 3: PostgreSQL Row-Level Security<br/>(SET LOCAL app.tenant_id = ...)"]
    L3 -->|Row Isolation Guaranteed| DB[("PostgreSQL 17 Database Engine")]

    L1 -.->|Unresolved Tenant| REJ1["Reject: 400 Bad Request / 401 Unauthorized"]
    L3 -.->|Missing Context| REJ2["Reject: 0 Rows Returned / RLS Violation"]
```

### Layer 1: Context Resolution (HTTP Edge & Auth)
Every incoming request is parsed by NestJS `TenantContextInterceptor`:
1. **Admin Web App (`apps/web`)**: Resolves tenant from the authenticated user's JWT claim (`tenant_id`). Cross-tenant membership switches require exchanging a tenant token.
2. **Public Careers Page (`apps/careers`)**:
   - Resolves tenant via the host header subdomain: `acme.hiravo.com` → extracts `acme` → resolves `tenant_id`.
   - Custom domains: `careers.acme.com` → queries verified `tenant_domains` cache in Redis.
3. **Public API & Webhooks (`apps/api`)**:
   - `X-Hiravo-Key`: Extracted and mapped to the owning `tenant_id`.
4. **Fail-Closed Rule**: If tenant resolution fails to identify an active tenant UUID, the request is immediately rejected with HTTP `400 Bad Request` or `401 Unauthorized`. **No request is ever defaulted.**

### Layer 2: Node.js `AsyncLocalStorage` Context Propagation
Once identified, the tenant context is placed into an `AsyncLocalStorage` store:

```typescript
export interface TenantContext {
  tenantId: string;
  userId?: string;
  role?: string;
  isSuperAdmin: boolean;
}

export const tenantContextStorage = new AsyncLocalStorage<TenantContext>();
```

Every service and repository accesses `tenantContextStorage.getStore()`. Drizzle queries automatically include `tenantId` in where clauses and inserts.

### Layer 3: PostgreSQL Row-Level Security (RLS)
Even if developer error accidentally omits `where(eq(jobs.tenantId, tenantId))`, PostgreSQL RLS rejects unauthorized rows.

All tenant-scoped tables run with:
```sql
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs FORCE ROW LEVEL SECURITY;
```

> **Why `FORCE ROW LEVEL SECURITY`?**
> By default, PostgreSQL does NOT apply RLS to table owners. `FORCE ROW LEVEL SECURITY` ensures policies apply even if a superuser/owner connection mistakenly executes the query.

---

## 3. Transaction-Scoped RLS & PgBouncer / Connection Poolers

### The Transaction Pooling Problem
In cloud architectures using connection poolers (PgBouncer, Supavisor, RDS Proxy) in **Transaction Pooling** mode, connections are shared across different requests after each transaction finishes.
Running `SET app.tenant_id = '...'` at the session level causes catastrophic tenant leakage to subsequent requests using the same connection!

### The Solution: Strict `SET LOCAL` Inside Transactions
Hiravo enforces that every database interaction that relies on tenant context executes within a transaction where the setting is applied via `SET LOCAL`:

```sql
BEGIN;
-- SET LOCAL is strictly scoped to this specific transaction block.
-- When the transaction ends (COMMIT/ROLLBACK), the variable is automatically wiped.
SELECT set_config('app.tenant_id', 'c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31', true);
SELECT set_config('app.is_super_admin', 'false', true);

SELECT * FROM candidates; -- Only returns rows where tenant_id matches c3f3e18a-...
COMMIT;
```

### Drizzle ORM Database Client Integration
In Hiravo's `packages/db`, the database executor wraps every scoped query or transaction:

```typescript
export async function withTenantContext<T>(
  tenantId: string,
  work: (tx: DrizzleTransaction) => Promise<T>,
  options: { isSuperAdmin?: boolean } = {}
): Promise<T> {
  return await db.transaction(async (tx) => {
    // Parameter 3 ('true') marks the setting as local to the current transaction block
    await tx.execute(
      sql`SELECT set_config('app.tenant_id', ${tenantId}, true),
                 set_config('app.is_super_admin', ${options.isSuperAdmin ? 'true' : 'false'}, true)`
    );
    return await work(tx);
  });
}
```

---

## 4. Background Jobs & Asynchronous Workers (BullMQ)

Background workers (`apps/worker`) do not have HTTP request headers. Isolation must be preserved when processing asynchronous tasks:

1. **Job Envelope Requirement**:
   Every BullMQ job payload must conform to `TenantJobPayload`:
   ```typescript
   export interface TenantJobPayload<T = unknown> {
     tenantId: string;
     actorId?: string;
     correlationId: string;
     data: T;
   }
   ```
2. **Worker Interceptor**:
   BullMQ worker processors run inside `withTenantContext(job.data.tenantId, ...)`:
   ```typescript
   @Processor('resumes')
   export class ResumeProcessor extends WorkerHost {
     async process(job: Job<TenantJobPayload<{ fileId: string }>>) {
       return await withTenantContext(job.data.tenantId, async (tx) => {
         return await this.resumeService.parseResume(job.data.data.fileId, tx);
       });
     }
   }
   ```
3. **Cross-Tenant Leakage Prevention**: If `tenantId` is missing from the job payload, BullMQ immediately rejects the job to the Dead Letter Queue (DLQ) without touching PostgreSQL.

---

## 5. Security & Isolation Testing (Automated CI Verification)

Tenant isolation is verified continuously in CI using `@hiravo/testing` with real PostgreSQL Testcontainers:

1. **Cross-Tenant Read Leak Test**:
   - Seed Tenant A with Candidate A.
   - Seed Tenant B with Candidate B.
   - Query `candidates` table under Tenant A context.
   - **Assertion**: Candidate B is never returned; query count equals 1.
2. **Cross-Tenant Write Tamper Test**:
   - Attempt an `UPDATE candidates SET first_name = 'Hacked' WHERE id = Candidate B` while running under Tenant A context.
   - **Assertion**: 0 rows updated (RLS treats Candidate B as non-existent).
3. **Missing Context Fallback Test**:
   - Attempt a query without running `SET LOCAL app.tenant_id`.
   - **Assertion**: `NULLIF` evaluates to NULL, RLS matches zero rows, 0 rows returned.
4. **Connection Pool Contamination Test**:
   - Execute query for Tenant A on Pooled Connection #1.
   - Execute query for Tenant B on Pooled Connection #1 without explicit `RESET`.
   - **Assertion**: Transaction-scoped `SET LOCAL` ensures Tenant A state is absent; only Tenant B data is accessible.
