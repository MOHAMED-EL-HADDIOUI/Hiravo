# ADR-0002: Drizzle ORM over Prisma

## Status
Accepted

## Context
Multi-tenancy isolation using PostgreSQL Row-Level Security (RLS) is a hard non-negotiable requirement.
Prisma's binary query engine maintains its own internal connection pool abstraction. Setting session/transaction variables (`SET LOCAL app.tenant_id = '...'`) in Prisma requires complex interactive transaction hacks (`$transaction`) and raw SQL workarounds that introduce significant overhead (~2-3x latency compared to native clients) and easily leak state when using connection poolers like PgBouncer.
Additionally, Prisma has limited native support for advanced PostgreSQL features like `pgvector` operators, `tsvector` generated columns, and CTE-heavy analytics queries.

## Decision
We select **Drizzle ORM** with the standard PostgreSQL driver (`postgres-js` / `pg`):
1. Drizzle is a lightweight TypeScript SQL query builder that compiles directly to raw SQL with near-zero runtime overhead.
2. It allows first-class composition of transaction-scoped `SET LOCAL app.tenant_id = ...` alongside type-safe queries.
3. Native support for PostgreSQL extensions including `pgvector` cosine similarity (`<->`), `tsvector` full-text search, and SQL window functions.
4. Schema declarations in TypeScript serve as the source of truth for migrations and Zod validation generation.

## Consequences
- **Positive**: Native, seamless PostgreSQL RLS integration; zero hidden runtime engine; full power of raw SQL when needed; native pgvector and FTS support; superior p95 latency.
- **Negative**: Less automated relation graph querying out-of-the-box compared to Prisma's nested includes (mitigated by Drizzle's relational query API).
