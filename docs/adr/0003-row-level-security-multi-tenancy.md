# ADR-0003: Row-Level Security (RLS) for Multi-Tenancy

## Status
Accepted

## Context
Hiravo must guarantee tenant isolation across enterprise clients without data leaks. We evaluated three architectural patterns:
1. **Database-per-tenant**: High cloud infrastructure costs; running 500+ database instances and executing 500+ migrations is operationally prohibitive.
2. **Schema-per-tenant**: Complex migration scripting; Postgres system catalogs degrade beyond several thousand schemas; cross-tenant operational reporting is cumbersome.
3. **Shared Database & Shared Schema with Row-Level Security (RLS)**: Low resource footprint; tenant density is maximized; kernel-level Postgres security policies enforce isolation.

## Decision
We enforce multi-tenancy using **PostgreSQL Row-Level Security (RLS)**:
1. Every tenant-scoped table has a `tenant_id UUID NOT NULL` column.
2. `ALTER TABLE <name> ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` are enabled on all tenant tables.
3. RLS policy checks `current_setting('app.tenant_id', true)::uuid`.
4. Tenant context is bound to database transactions using `set_config('app.tenant_id', ..., true)` (`SET LOCAL`) inside each connection lease.
5. In addition to RLS, application queries explicitly filter by `tenant_id` (defense-in-depth).

## Consequences
- **Positive**: Hard database-level guarantee against data leaks even if developer error omits `WHERE tenant_id = ?`; efficient hardware utilization; single migration pipeline.
- **Negative**: All database calls must be executed within transaction blocks that set the local tenant context; superuser accounts must be restricted in production.
