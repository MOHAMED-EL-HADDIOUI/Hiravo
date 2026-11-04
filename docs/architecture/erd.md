# Hiravo — Entity-Relationship Specification (ERD)

> Phase 0/1 Architectural Contract: Complete relational model, data types, indexes, and Row-Level Security (RLS) enforcement rules.

---

## 1. Domain ERD Diagram

```mermaid
erDiagram
    TENANTS ||--o{ TENANT_DOMAINS : owns
    TENANTS ||--o{ MEMBERSHIPS : employs
    TENANTS ||--o{ SUBSCRIPTIONS : billed_under
    TENANTS ||--o{ AUDIT_LOGS : records
    TENANTS ||--o{ DEPARTMENTS : organizes
    TENANTS ||--o{ LOCATIONS : operates_at
    TENANTS ||--o{ JOBS : posts
    TENANTS ||--o{ CANDIDATES : acquires
    TENANTS ||--o{ AUTOMATION_RULES : automates
    TENANTS ||--o{ OFFER_TEMPLATES : defines
    TENANTS ||--o{ EMAIL_TEMPLATES : customizes
    TENANTS ||--o{ OUTBOX_EVENTS : emits
    TENANTS ||--o{ IDEMPOTENCY_KEYS : stores

    USERS ||--o{ MEMBERSHIPS : joins
    USERS ||--o{ SESSIONS : authenticates
    USERS ||--o{ AUDIT_LOGS : acts_in
    USERS ||--o{ CANDIDATE_NOTES : writes
    USERS ||--o{ INTERVIEW_PARTICIPANTS : attends
    USERS ||--o{ SCORECARDS : evaluates

    JOBS ||--o{ JOB_STAGES : sequences
    JOBS ||--o{ APPLICATIONS : receives
    JOBS ||--o{ SCORECARD_TEMPLATES : configures
    JOBS }o--|| DEPARTMENTS : belongs_to
    JOBS }o--|| LOCATIONS : based_at

    CANDIDATES ||--o{ APPLICATIONS : applies_through
    CANDIDATES ||--o{ CANDIDATE_FILES : uploads
    CANDIDATES ||--o{ CANDIDATE_NOTES : annotated_by

    APPLICATIONS ||--o{ APPLICATION_STAGE_HISTORY : tracks_moves
    APPLICATIONS ||--o{ INTERVIEWS : schedules
    APPLICATIONS ||--o{ OFFERS : offered
    APPLICATIONS ||--o{ EMAIL_MESSAGES : communicates_via
    APPLICATIONS }o--|| JOB_STAGES : current_stage

    INTERVIEWS ||--o{ INTERVIEW_PARTICIPANTS : assigned_to
    INTERVIEWS ||--o{ SCORECARDS : scored_by

    OFFER_TEMPLATES ||--o{ OFFERS : formats
```

---

## 2. Table Specifications by Subdomain

### 2.1 Tenancy & IAM

#### `tenants`
Stores customer organizations with isolation boundaries.
- `id` (UUID, PK, default `gen_random_uuid()`): Unique tenant identifier.
- `slug` (VARCHAR(63), UNIQUE, NOT NULL): Subdomain prefix (e.g., `acme`). Enforces `^[a-z0-9-]+$`.
- `name` (VARCHAR(255), NOT NULL): Legal organization name.
- `status` (VARCHAR(32), NOT NULL, default `'active'`): `['trial', 'active', 'suspended', 'deprovisioned']`.
- `logo_url` (TEXT).
- `settings` (JSONB, NOT NULL, default `{}`): Locale, default timezone, brand colors, GDPR retention period.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE UNIQUE INDEX idx_tenants_slug ON tenants(slug);`
- **RLS**: System-level catalog table; SELECT permitted for tenant resolution, INSERT/UPDATE restricted to platform super-admin or dedicated provisioning service.

#### `tenant_domains`
Custom domain routing (e.g. `careers.acme.com`).
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `domain` (VARCHAR(255), UNIQUE, NOT NULL): Fully qualified domain name.
- `verified_at` (TIMESTAMPTZ): When DNS CNAME validation completed.
- `ssl_status` (VARCHAR(32), NOT NULL, default `'pending'`): `['pending', 'active', 'failed']`.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE UNIQUE INDEX idx_tenant_domains_domain ON tenant_domains(domain);`
- **RLS**: Enforced via `tenant_id`.

#### `users`
Global identities. Represents unique persons. A single user can hold memberships in multiple tenants.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `email` (VARCHAR(255), UNIQUE, NOT NULL): Canonical lowercase email address.
- `password_hash` (VARCHAR(255)): Argon2id hash (null for SSO-only users).
- `full_name` (VARCHAR(255), NOT NULL).
- `avatar_url` (TEXT).
- `is_active` (BOOLEAN, NOT NULL, default `true`).
- `is_platform_super_admin` (BOOLEAN, NOT NULL, default `false`): Platform operator flag.
- `mfa_secret` (VARCHAR(255)): Encrypted TOTP secret.
- `mfa_enabled` (BOOLEAN, NOT NULL, default `false`).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE UNIQUE INDEX idx_users_email ON users(email);`
- **RLS**: Global IAM table. Users can read/update their own profile (`id = current_setting('app.user_id')`).

#### `memberships`
Tenant-scoped role assignment linking users to tenants.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `user_id` (UUID, FK `users.id` ON DELETE CASCADE, NOT NULL).
- `role` (VARCHAR(32), NOT NULL): `['super_admin', 'company_admin', 'recruiter', 'hiring_manager', 'interviewer']`.
- `department_ids` (JSONB, NOT NULL, default `'[]'`): Restricts Hiring Managers to specific departments.
- `is_active` (BOOLEAN, NOT NULL, default `true`).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Constraints**: `UNIQUE(tenant_id, user_id)`.
- **Indexes**: `CREATE INDEX idx_memberships_tenant_user ON memberships(tenant_id, user_id);`
- **RLS**: Enforced via `tenant_id`.

#### `sessions`
Active login sessions bound strictly to a tenant context.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL): Every session is explicitly tenant-scoped.
- `user_id` (UUID, FK `users.id` ON DELETE CASCADE, NOT NULL).
- `refresh_token_hash` (VARCHAR(255), NOT NULL).
- `ip_address` (INET, NOT NULL).
- `user_agent` (TEXT).
- `expires_at` (TIMESTAMPTZ, NOT NULL).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE INDEX idx_sessions_refresh_hash ON sessions(refresh_token_hash);`
- **RLS**: Enforced via `tenant_id`.

#### `audit_logs`
Append-only log of tenant and user actions for compliance and SOC 2.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL): Strict tenant isolation.
- `actor_id` (UUID, NULLABLE): NULL if system action.
- `actor_type` (VARCHAR(32), NOT NULL): `['user', 'api_key', 'system', 'candidate']`.
- `action` (VARCHAR(64), NOT NULL): e.g. `'job.published'`, `'candidate.stage_changed'`, `'offer.signed'`.
- `entity_type` (VARCHAR(64), NOT NULL): e.g. `'job'`, `'application'`, `'offer'`.
- `entity_id` (UUID, NOT NULL).
- `ip_address` (INET).
- `user_agent` (TEXT).
- `diff` (JSONB): `{ before: {...}, after: {...} }`.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**:
  - `CREATE INDEX idx_audit_tenant_created ON audit_logs(tenant_id, created_at DESC);`
  - `CREATE INDEX idx_audit_entity ON audit_logs(tenant_id, entity_type, entity_id);`
- **RLS**: Enforced via `tenant_id`. Strictly append-only: UPDATE and DELETE are prohibited at the database policy level.

---

### 2.2 Technical Infrastructure Tables

#### `idempotency_keys`
Prevents duplicate operations on retried network requests. Tenant-owned.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL): Ensures tenant isolation for idempotency keys.
- `key` (VARCHAR(255), NOT NULL): Client-supplied idempotency key.
- `handler` (VARCHAR(128), NOT NULL): Target route or action name.
- `response_status` (INT, NOT NULL).
- `response_headers` (JSONB, NOT NULL).
- `response_body` (JSONB, NOT NULL).
- `expires_at` (TIMESTAMPTZ, NOT NULL).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Constraints**: `UNIQUE(tenant_id, key)`.
- **Indexes**: `CREATE INDEX idx_idempotency_expires ON idempotency_keys(expires_at);`
- **RLS**: Enforced via `tenant_id`.

#### `outbox_events`
Transactional outbox ensuring zero message loss between PostgreSQL writes and Redis/BullMQ worker queues. Tenant-owned.
- `id` (UUID, PK, default `gen_random_uuid()`): Deterministic unique event ID for consumer deduplication.
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL): Preserves tenant context in asynchronous processing.
- `event_name` (VARCHAR(128), NOT NULL): e.g. `'hiravo.application.stage_moved'`.
- `aggregate_type` (VARCHAR(64), NOT NULL): e.g. `'application'`.
- `aggregate_id` (UUID, NOT NULL).
- `payload` (JSONB, NOT NULL).
- `status` (VARCHAR(32), NOT NULL, default `'pending'`): `['pending', 'processing', 'published', 'failed']`.
- `retry_count` (INT, NOT NULL, default `0`).
- `last_error` (TEXT).
- `next_retry_at` (TIMESTAMPTZ).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `published_at` (TIMESTAMPTZ).
- **Indexes**:
  - `CREATE INDEX idx_outbox_pending ON outbox_events(status, created_at) WHERE status = 'pending';`
  - `CREATE INDEX idx_outbox_tenant ON outbox_events(tenant_id);`
- **RLS**: Enforced via `tenant_id`.

---

## 3. Row-Level Security (RLS) Policy Blueprint

### Standard Isolation Policy
Applied to all tenant-scoped tables:

```sql
ALTER TABLE {{table_name}} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {{table_name}} FORCE ROW LEVEL SECURITY;

-- Select/Update/Delete Policy
CREATE POLICY {{table_name}}_isolation_policy ON {{table_name}}
    FOR ALL
    TO hiravo
    USING (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    )
    WITH CHECK (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    );
```

### Immutable Audit Logs Policy
`audit_logs` permits `INSERT` and `SELECT`, but provides no `UPDATE` or `DELETE` policy:

```sql
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

CREATE POLICY audit_logs_insert_policy ON audit_logs
    FOR INSERT
    TO hiravo
    WITH CHECK (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    );

CREATE POLICY audit_logs_select_policy ON audit_logs
    FOR SELECT
    TO hiravo
    USING (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    );

-- Modifying or deleting audit log records is unconditionally rejected.
```
