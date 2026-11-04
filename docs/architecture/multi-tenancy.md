# Hiravo — Multi-Tenancy Architecture & Isolation Strategy

> Phase 0/1 Architectural Contract: Guaranteed tenant isolation through defense-in-depth, PostgreSQL Row-Level Security (RLS), and transaction-scoped execution context.

---

## 1. Tenancy Model: Pooled Database with Row-Level Security

Hiravo uses **Shared Database, Shared Schema with Row-Level Security (RLS)**.

| Isolation Strategy | Cost / Scalability | Operational Complexity | Isolation Guarantee | Selected? | Rationale |
|---|---|---|---|---|---|
| Database-per-tenant | High cost, low density | High (1,000 DB migrations) | Complete DB boundary | ❌ No | Overkill for mid-size/enterprise SaaS at this phase; migration overhead is unsustainable. |
| Schema-per-tenant | Medium cost | High (schema sprawl) | Schema boundary | ❌ No | PostgreSQL limits (~10,000 schemas before system catalog degrades); cross-tenant reporting is complex. |
| **Row-Level Security (RLS)** | **Lowest cost, high density** | **Low (single unified migration)** | **Kernel-enforced row isolation** | ✅ **YES** | Postgres-native enforcement prevents leaks even if application code omits `WHERE tenant_id = ?`. pgvector and cross-tenant analytics are seamless. |

---

## 2. PostgreSQL Security Principals & Separation of Privileges

A common flaw in RLS architectures is connecting the application as the table owner or a superuser. In PostgreSQL:
- **SUPERUSER** accounts and roles with the **BYPASSRLS** attribute **ALWAYS bypass Row-Level Security**, regardless of `FORCE ROW LEVEL SECURITY`.
- `FORCE ROW LEVEL SECURITY` ensures that policies apply to the **table owner** (who would otherwise bypass policies on their own tables), but it **does not** prevent superusers or `BYPASSRLS` roles from bypassing RLS!

To guarantee true database-enforced isolation, Hiravo strictly separates database credentials into two distinct roles:

```mermaid
flowchart TD
    subgraph MigrationRole["Schema Owner (hiravo_owner)"]
        OWNER["Role: hiravo_owner<br/>Attributes: NOSUPERUSER, BYPASSRLS<br/>Owns all tables, schemas, migrations"]
    end

    subgraph RuntimeRole["Application Runtime (hiravo)"]
        APP["Role: hiravo<br/>Attributes: NOSUPERUSER, NOBYPASSRLS<br/>Used by apps/api and apps/worker"]
    end

    subgraph DB["PostgreSQL 17 Database"]
        TABLES["Tables (jobs, candidates, applications, etc.)<br/>RLS ENABLED & FORCED"]
    end

    OWNER -->|Runs DDL migrations only| TABLES
    APP -->|DML: SELECT, INSERT, UPDATE, DELETE| TABLES

    note1["hiravo role CANNOT bypass RLS under any circumstances.<br/>Every query without app.tenant_id evaluates to 0 rows."]
```

### 1. Migration Role (`hiravo_owner`)
- **Attributes**: `NOSUPERUSER`, `BYPASSRLS`.
- **Privileges**: Owns the database schema, sequences, and tables.
- **Usage**: Used **exclusively** during deployment and CI to execute DDL migrations (`drizzle-kit migrate`). Never used by runtime application services.

### 2. Application Runtime Role (`hiravo`)
- **Attributes**: `NOSUPERUSER`, `NOBYPASSRLS`.
- **Privileges**: Granted `CONNECT` on database and `SELECT, INSERT, UPDATE, DELETE` on existing tables and sequences.
- **Usage**: Used by `apps/api` and `apps/worker`. Because `NOBYPASSRLS` is set and the role does not own the tables, PostgreSQL kernel-enforces RLS on every single query without exception.

### 3. Privileged Platform Operations (Cross-Tenant Admin)
When a platform Super Admin performs legitimate cross-tenant actions (e.g. platform health metrics, tenant provisioning):
- The runtime role `hiravo` must explicitly execute `SELECT set_config('app.is_super_admin', 'true', true)` inside a dedicated transaction.
- The RLS policy evaluates:
  ```sql
  current_setting('app.is_super_admin', true) = 'true'
  OR
  tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  ```
- This capability is guarded by NestJS `@RequirePlatformSuperAdmin()` guard, which verifies that the authenticated user possesses the platform-level Super Admin identity claim before permitting the transaction.

---

## 3. Complete Tenant Resolution Architecture

Tenant resolution is the process of binding an incoming execution context to a verified `tenant_id`. Hiravo supports five resolution flows:

```mermaid
flowchart LR
    REQ["Incoming Trigger"] --> DECIDE{Resolution Flow}
    
    DECIDE -->|Careers Portal| HOST["Host / Custom Domain<br/>(Subdomain or CNAME)"]
    DECIDE -->|Staff Admin API| JWT["Bearer JWT Claims<br/>(tenant_id, sub, role)"]
    DECIDE -->|Public API| KEY["X-Hiravo-Key Header<br/>(Hashed API Key Lookup)"]
    DECIDE -->|Multi-Tenant Switch| SWITCH["POST /api/v1/auth/switch-tenant<br/>(Validates Membership)"]
    DECIDE -->|BullMQ Worker| ENVELOPE["Job Envelope Payload<br/>(job.data.tenantId)"]

    HOST --> VERIFY["Verify Tenant Status = 'active'"]
    JWT --> VERIFY
    KEY --> VERIFY
    SWITCH --> VERIFY
    ENVELOPE --> VERIFY

    VERIFY -->|Valid| ALS["Bind to AsyncLocalStorage<br/>Execute withTenantContext()"]
    VERIFY -->|Missing / Invalid / Suspended| FAIL["FAIL CLOSED<br/>HTTP 400 / 401 / 404 / Reject Job"]
```

### 1. Anonymous Public Careers Access
- **Subdomain Routing**: Requests to `acme.hiravo.com` match the `slug` column in `tenants`.
- **Custom Domain Routing**: Requests to `careers.acme.com` match verified domains in `tenant_domains`. Resolved tenant mappings are cached in Redis with a 15-minute TTL.
- Candidates browse jobs and apply anonymously; no user account or login is required. All public queries automatically inject `SET LOCAL app.tenant_id = resolved_tenant_id`.

### 2. Global Identity vs. Tenant Membership
Hiravo cleanly separates identity from authorization:
- `users`: Represents a unique human identity globally (canonical email, password hash, MFA secret). A user exists once across the platform.
- `memberships`: Associates a `user_id` with a specific `tenant_id` and grants a role (`company_admin`, `recruiter`, `hiring_manager`, `interviewer`).
- A single user (e.g., an external recruiting consultant or executive) can have memberships in multiple tenants.

### 3. Tenant Selection & Session Establishment
1. User logs in with global credentials (`email` + `password` + `TOTP`).
2. If the user belongs to exactly one active tenant, that tenant is selected automatically.
3. If the user belongs to multiple tenants, the API returns the list of authorized tenants (`GET /api/v1/auth/memberships`).
4. The client calls `POST /api/v1/auth/select-tenant` with `{ tenantId }`.
5. The API verifies the active membership, creates a row in `sessions` with `(user_id, tenant_id)`, and issues a short-lived access JWT containing:
   ```json
   {
     "sub": "user_uuid",
     "tenant_id": "tenant_uuid",
     "role": "recruiter",
     "permissions": ["candidates:read", "candidates:write", "jobs:read"]
   }
   ```
6. Subsequent API requests supply this JWT; `TenantContextInterceptor` binds `tenant_id` directly from the token.

### 4. Background Worker Tenant Context
BullMQ workers (`apps/worker`) do not run within an HTTP request lifecycle:
- Every job enqueued must carry a standard envelope: `{ tenantId: string, actorId?: string, correlationId: string, data: T }`.
- When the worker picks up the job, `TenantWorkerMiddleware` inspects `job.data.tenantId`.
- If `tenantId` is missing or invalid, the job is aborted immediately to the Dead-Letter Queue (DLQ) without executing business logic.
- Valid jobs execute inside `withTenantContext(job.data.tenantId, ...)`.

### 5. Fail-Closed Guarantee
If tenant resolution cannot affirmatively determine a valid, active tenant UUID:
- The request is **immediately rejected** (HTTP 400 Bad Request, 401 Unauthorized, or 404 Not Found).
- **No request is ever allowed to default to a fallback tenant.**
- Without `app.tenant_id` set in PostgreSQL, queries return 0 rows by default due to `NULLIF(current_setting('app.tenant_id', true), '')`.

---

## 4. Transaction-Scoped RLS & Connection Pool Safety

In pooled database environments (PgBouncer in transaction mode, Supavisor, RDS Proxy), connections are released back to the pool immediately upon transaction completion (`COMMIT` or `ROLLBACK`).

### The Contamination Risk
Executing session-level `SET app.tenant_id = '...'` sets the parameter on the underlying TCP socket. When that socket is reassigned to another HTTP request, the new request inherits the prior tenant's context, causing cross-tenant data leaks!

### The Solution: Transaction-Scoped `SET LOCAL`
Hiravo mandates that all tenant-scoped database interactions occur within an explicit transaction using `SET LOCAL`:

```sql
BEGIN;
-- Third argument 'true' ensures the parameter is LOCAL to this transaction only
SELECT set_config('app.tenant_id', 'c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31', true);
SELECT set_config('app.is_super_admin', 'false', true);

-- Execute application queries
SELECT * FROM candidates;

COMMIT;
-- Upon COMMIT/ROLLBACK, PostgreSQL automatically resets app.tenant_id to NULL.
```

### Drizzle Client Context Helper (`packages/db`)
All tenant operations in Hiravo execute through `withTenantContext`:

```typescript
export async function withTenantContext<T>(
  tenantId: string,
  work: (tx: DrizzleTransaction) => Promise<T>,
  options: { isSuperAdmin?: boolean } = {}
): Promise<T> {
  if (!tenantId && !options.isSuperAdmin) {
    throw new TenantContextMissingError('Tenant ID must be specified for tenant-scoped operations');
  }

  return await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.tenant_id', ${tenantId || ''}, true),
                 set_config('app.is_super_admin', ${options.isSuperAdmin ? 'true' : 'false'}, true)`
    );
    return await work(tx);
  });
}
```

---

## 5. Security & Isolation Testing (Automated CI Verification)

Tenant isolation is verified continuously in CI using real PostgreSQL 17 test containers:

1. **Cross-Tenant Read Leak Test**:
   - Seed Tenant A with Candidate A. Seed Tenant B with Candidate B.
   - Query `candidates` under Tenant A context.
   - **Assertion**: Candidate B is never returned; result set count is exactly 1.
2. **Cross-Tenant Insert Tamper Test**:
   - Running under Tenant A context, attempt to `INSERT INTO candidates (tenant_id, ...) VALUES (Tenant B ID, ...)`.
   - **Assertion**: RLS `WITH CHECK` policy raises an authorization exception; write is rejected.
3. **Cross-Tenant Update / Delete Test**:
   - Under Tenant A context, attempt `UPDATE candidates SET first_name = 'Hacked' WHERE id = Candidate B ID`.
   - Under Tenant A context, attempt `DELETE FROM candidates WHERE id = Candidate B ID`.
   - **Assertion**: 0 rows affected; Candidate B remains untouched.
4. **Missing Context Fallback Test**:
   - Execute query without calling `set_config('app.tenant_id', ...)`.
   - **Assertion**: 0 rows returned; query fails closed.
5. **Connection Pool Contamination Test**:
   - Execute query for Tenant A on Connection 1.
   - Execute query for Tenant B on Connection 1 without explicit connection reset.
   - **Assertion**: Transaction-scoped `SET LOCAL` guarantees zero context bleed between consecutive transactions on the same connection.
