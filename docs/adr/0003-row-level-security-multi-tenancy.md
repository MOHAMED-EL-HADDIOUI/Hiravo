# ADR-0003: Row-Level Security (RLS) for Multi-Tenancy

## Status
Accepted

## Context
Hiravo must guarantee tenant isolation across enterprise clients without data leaks. We evaluated three architectural patterns:
1. **Database-per-tenant**: High cloud infrastructure costs; running 500+ database instances and executing 500+ migrations is operationally prohibitive.
2. **Schema-per-tenant**: Complex migration scripting; Postgres system catalogs degrade beyond several thousand schemas; cross-tenant operational reporting is cumbersome.
3. **Shared Database & Shared Schema with Row-Level Security (RLS)**: Low resource footprint; tenant density is maximized; kernel-level Postgres security policies enforce isolation.

### Critical RLS Mechanics & Privilege Distinction
In PostgreSQL:
- `SUPERUSER` accounts and roles with the `BYPASSRLS` attribute **always** bypass Row-Level Security, regardless of `FORCE ROW LEVEL SECURITY`.
- `FORCE ROW LEVEL SECURITY` prevents the **table owner** from bypassing RLS policies, but it does **not** restrict `SUPERUSER` or `BYPASSRLS` roles.
- Therefore, connecting the application using a superuser or the schema-owning migration user nullifies RLS guarantees!

## Decision
We enforce multi-tenancy using **PostgreSQL Row-Level Security (RLS)** with strict role separation:
1. **Role Separation**:
   - `hiravo_owner` (migration runner, schema owner, `BYPASSRLS`): used exclusively by migrations in CI/CD. Never used by application runtime.
   - `hiravo` (application runtime, `NOSUPERUSER`, `NOBYPASSRLS`): used by `apps/api` and `apps/worker`. Cannot bypass RLS under any circumstances.
2. **Table Design**:
   - Every tenant-scoped table has a `tenant_id UUID NOT NULL` column.
   - `ALTER TABLE <name> ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` are enabled on all tenant tables.
3. **RLS Policy**:
   - Policy evaluates `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid` OR `current_setting('app.is_super_admin', true) = 'true'`.
4. **Transaction-Scoped Binding**:
   - Tenant context is bound to transactions using `SELECT set_config('app.tenant_id', ..., true)` (`SET LOCAL`) inside each connection lease.
5. **Defense-in-Depth**:
   - In addition to RLS, application queries explicitly scope by `tenant_id`.

## Consequences
- **Positive**: Hard database-level guarantee against data leaks even if developer error omits `WHERE tenant_id = ?`; efficient hardware utilization; single migration pipeline.
- **Negative**: All database calls must be executed within transaction blocks that set the local tenant context; connection poolers must operate in transaction mode with `SET LOCAL`.
