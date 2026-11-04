# Hiravo — Entity-Relationship Specification (ERD)

> Phase 0 Architectural Contract: Complete relational model, data types, indexes, and Row-Level Security (RLS) enforcement rules.

---

## 1. Domain ERD Diagram

```mermaid
erDiagram
    TENANTS ||--o{ TENANT_DOMAINS : owns
    TENANTS ||--o{ USERS_MEMBERSHIPS : employs
    TENANTS ||--o{ SUBSCRIPTIONS : billed_under
    TENANTS ||--o{ AUDIT_LOGS : records
    TENANTS ||--o{ DEPARTMENTS : organizes
    TENANTS ||--o{ LOCATIONS : operates_at
    TENANTS ||--o{ JOBS : posts
    TENANTS ||--o{ CANDIDATES : acquires
    TENANTS ||--o{ AUTOMATION_RULES : automates
    TENANTS ||--o{ OFFER_TEMPLATES : defines
    TENANTS ||--o{ EMAIL_TEMPLATES : customizes

    USERS ||--o{ USERS_MEMBERSHIPS : joins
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
    CANDIDATES ||--o{ CANDIDATE_TAG_ASSIGNMENTS : categorized_by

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
- `logo_url` (TEXT): Public CDN URL for tenant branding.
- `settings` (JSONB, NOT NULL, default `{}`): Locale, default timezone, brand colors, GDPR retention period.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE UNIQUE INDEX idx_tenants_slug ON tenants(slug);`
- **RLS**: Not tenant-scoped; access restricted to super-admins and tenant resolution middleware.

#### `tenant_domains`
Custom domain routing (e.g. `careers.acme.com`).
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `domain` (VARCHAR(255), UNIQUE, NOT NULL): Fully qualified domain name.
- `verified_at` (TIMESTAMPTZ): When DNS CNAME validation completed.
- `ssl_status` (VARCHAR(32), NOT NULL, default `'pending'`): `['pending', 'active', 'failed']`.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE UNIQUE INDEX idx_tenant_domains_domain ON tenant_domains(domain);`
- **RLS**: `tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid`

#### `users`
Global identities. A single user can belong to multiple tenants via memberships.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `email` (VARCHAR(255), UNIQUE, NOT NULL): Canonical lowercase email address.
- `password_hash` (VARCHAR(255)): Argon2id hash (null for SSO/passwordless users).
- `full_name` (VARCHAR(255), NOT NULL).
- `avatar_url` (TEXT).
- `is_active` (BOOLEAN, NOT NULL, default `true`).
- `mfa_secret` (VARCHAR(255)): Encrypted TOTP secret.
- `mfa_enabled` (BOOLEAN, NOT NULL, default `false`).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE UNIQUE INDEX idx_users_email ON users(email);`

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
Active login sessions with refresh tokens.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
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
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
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
- **RLS**: Enforced via `tenant_id`. No `UPDATE` or `DELETE` allowed via RLS rule (append-only).

---

### 2.2 Jobs & Organization

#### `departments`
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `name` (VARCHAR(128), NOT NULL).
- `parent_id` (UUID, FK `departments.id` ON DELETE SET NULL).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE INDEX idx_dept_tenant ON departments(tenant_id);`
- **RLS**: Enforced via `tenant_id`.

#### `locations`
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `name` (VARCHAR(128), NOT NULL): e.g. `'New York HQ'`.
- `city` (VARCHAR(100)).
- `state_province` (VARCHAR(100)).
- `country_code` (VARCHAR(2), NOT NULL): ISO-3166-1 alpha-2.
- `workplace_type` (VARCHAR(32), NOT NULL): `['remote', 'hybrid', 'on_site']`.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE INDEX idx_loc_tenant ON locations(tenant_id);`
- **RLS**: Enforced via `tenant_id`.

#### `jobs`
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `slug` (VARCHAR(255), NOT NULL): URL slug for careers portal.
- `title` (VARCHAR(255), NOT NULL).
- `department_id` (UUID, FK `departments.id` ON DELETE RESTRICT).
- `location_id` (UUID, FK `locations.id` ON DELETE RESTRICT).
- `employment_type` (VARCHAR(32), NOT NULL): `['full_time', 'part_time', 'contract', 'internship']`.
- `status` (VARCHAR(32), NOT NULL, default `'draft'`): `['draft', 'pending_approval', 'published', 'closed', 'archived']`.
- `description_html` (TEXT, NOT NULL).
- `requirements_html` (TEXT).
- `salary_min` (NUMERIC(12, 2)).
- `salary_max` (NUMERIC(12, 2)).
- `salary_currency` (VARCHAR(3), default `'USD'`).
- `salary_visible` (BOOLEAN, NOT NULL, default `true`).
- `custom_fields` (JSONB, NOT NULL, default `{}`).
- `screening_questions` (JSONB, NOT NULL, default `'[]'`): Custom application questions & required validators.
- `published_at` (TIMESTAMPTZ).
- `closed_at` (TIMESTAMPTZ).
- `version` (INT, NOT NULL, default `1`): Optimistic concurrency control counter.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**:
  - `CREATE UNIQUE INDEX idx_jobs_tenant_slug ON jobs(tenant_id, slug);`
  - `CREATE INDEX idx_jobs_tenant_status ON jobs(tenant_id, status);`
- **RLS**: Enforced via `tenant_id`. Public careers site uses tenant_id derived from host domain/slug.

#### `job_stages`
Custom hiring pipeline stages configured per job.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `job_id` (UUID, FK `jobs.id` ON DELETE CASCADE, NOT NULL).
- `name` (VARCHAR(128), NOT NULL): e.g. `'Applied'`, `'Tech Screen'`, `'Offer'`.
- `stage_type` (VARCHAR(32), NOT NULL): `['sourced', 'applied', 'screen', 'interview', 'offer', 'hired', 'rejected']`.
- `position` (INT, NOT NULL): 0-indexed column order in Kanban.
- `is_system` (BOOLEAN, NOT NULL, default `false`): System stages (Applied, Hired, Rejected) cannot be deleted.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Constraints**: `UNIQUE(job_id, position)`.
- **Indexes**: `CREATE INDEX idx_stages_job_pos ON job_stages(job_id, position);`
- **RLS**: Enforced via `tenant_id`.

---

### 2.3 Candidates & Pipeline

#### `candidates`
Global candidate profiles within a tenant (one candidate record per email, linked across multiple applications).
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `email` (VARCHAR(255), NOT NULL).
- `first_name` (VARCHAR(128), NOT NULL).
- `last_name` (VARCHAR(128), NOT NULL).
- `phone` (VARCHAR(32)).
- `location` (VARCHAR(255)).
- `linkedin_url` (TEXT).
- `portfolio_url` (TEXT).
- `parsed_resume` (JSONB): Extracted education, work experience, certifications, and skills.
- `resume_embedding` (vector(1536)): OpenAI / Gemini text embedding vector for semantic matching.
- `search_vector` (tsvector): Full-text search vector generated from resume text, name, and notes.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Constraints**: `UNIQUE(tenant_id, email)`.
- **Indexes**:
  - `CREATE INDEX idx_candidates_search ON candidates USING GIN(search_vector);`
  - `CREATE INDEX idx_candidates_embedding ON candidates USING ivfflat (resume_embedding vector_cosine_ops) WITH (lists = 100);`
- **RLS**: Enforced via `tenant_id`.

#### `candidate_files`
Uploaded documents (resumes, cover letters, portfolios, signed contracts).
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `candidate_id` (UUID, FK `candidates.id` ON DELETE CASCADE, NOT NULL).
- `file_key` (TEXT, NOT NULL): S3 object path e.g. `tenants/{tenant_id}/resumes/{uuid}.pdf`.
- `file_name` (VARCHAR(255), NOT NULL).
- `file_size` (BIGINT, NOT NULL).
- `mime_type` (VARCHAR(128), NOT NULL).
- `category` (VARCHAR(32), NOT NULL): `['resume', 'cover_letter', 'offer_doc', 'portfolio']`.
- `scan_status` (VARCHAR(32), NOT NULL, default `'pending'`): `['pending', 'clean', 'infected', 'error']`.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

#### `applications`
A candidate's active application for a specific job.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `job_id` (UUID, FK `jobs.id` ON DELETE CASCADE, NOT NULL).
- `candidate_id` (UUID, FK `candidates.id` ON DELETE CASCADE, NOT NULL).
- `current_stage_id` (UUID, FK `job_stages.id` ON DELETE RESTRICT, NOT NULL).
- `status` (VARCHAR(32), NOT NULL, default `'active'`): `['active', 'rejected', 'withdrawn', 'hired']`.
- `rejection_reason` (VARCHAR(128)): Standardized reason code.
- `rejection_notes` (TEXT).
- `source` (VARCHAR(128), NOT NULL, default `'careers_page'`): e.g. `'linkedin'`, `'referral'`, `'indeed'`.
- `referrer_user_id` (UUID, FK `users.id` ON DELETE SET NULL).
- `screening_answers` (JSONB, NOT NULL, default `'[]'`).
- `match_score` (NUMERIC(5, 2)): AI calculated match score (0.00 to 100.00).
- `match_details` (JSONB): Strengths, gaps, and criteria justification.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Constraints**: `UNIQUE(job_id, candidate_id)`.
- **Indexes**:
  - `CREATE INDEX idx_apps_job_stage ON applications(tenant_id, job_id, current_stage_id);`
  - `CREATE INDEX idx_apps_candidate ON applications(tenant_id, candidate_id);`
- **RLS**: Enforced via `tenant_id`.

#### `application_stage_history`
Audit and analytics trail of every stage movement.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `application_id` (UUID, FK `applications.id` ON DELETE CASCADE, NOT NULL).
- `from_stage_id` (UUID, FK `job_stages.id` ON DELETE SET NULL).
- `to_stage_id` (UUID, FK `job_stages.id` ON DELETE RESTRICT, NOT NULL).
- `moved_by_user_id` (UUID, FK `users.id` ON DELETE SET NULL).
- `duration_seconds` (BIGINT): Time spent in `from_stage_id`.
- `notes` (TEXT).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Indexes**: `CREATE INDEX idx_stage_hist_app ON application_stage_history(tenant_id, application_id);`
- **RLS**: Enforced via `tenant_id`.

#### `candidate_notes`
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `candidate_id` (UUID, FK `candidates.id` ON DELETE CASCADE, NOT NULL).
- `application_id` (UUID, FK `applications.id` ON DELETE SET NULL).
- `author_id` (UUID, FK `users.id` ON DELETE CASCADE, NOT NULL).
- `content` (TEXT, NOT NULL).
- `visibility` (VARCHAR(32), NOT NULL, default `'public_team'`): `['public_team', 'hiring_team_only', 'private']`.
- `mentions` (JSONB, NOT NULL, default `'[]'`): User UUIDs mentioned via `@`.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

---

### 2.4 Interviews & Evaluations

#### `interviews`
Scheduled interview sessions.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `application_id` (UUID, FK `applications.id` ON DELETE CASCADE, NOT NULL).
- `job_stage_id` (UUID, FK `job_stages.id` ON DELETE RESTRICT, NOT NULL).
- `title` (VARCHAR(255), NOT NULL): e.g. `'System Design Interview'`.
- `scheduled_start` (TIMESTAMPTZ, NOT NULL).
- `scheduled_end` (TIMESTAMPTZ, NOT NULL).
- `timezone` (VARCHAR(64), NOT NULL, default `'UTC'`).
- `meeting_link` (TEXT): Auto-generated Google Meet / MS Teams / Zoom link.
- `location` (VARCHAR(255)): Room name or virtual link.
- `status` (VARCHAR(32), NOT NULL, default `'scheduled'`): `['scheduled', 'completed', 'cancelled', 'rescheduled']`.
- `external_calendar_event_id` (VARCHAR(255)).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

#### `interview_participants`
Interviewers assigned to an interview.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `interview_id` (UUID, FK `interviews.id` ON DELETE CASCADE, NOT NULL).
- `user_id` (UUID, FK `users.id` ON DELETE CASCADE, NOT NULL).
- `rsvp_status` (VARCHAR(32), NOT NULL, default `'needs_action'`): `['accepted', 'declined', 'tentative', 'needs_action']`.
- **Constraints**: `UNIQUE(interview_id, user_id)`.
- **RLS**: Enforced via `tenant_id`.

#### `scorecard_templates`
Structured rubrics attached to jobs or stages.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `job_id` (UUID, FK `jobs.id` ON DELETE CASCADE).
- `name` (VARCHAR(128), NOT NULL).
- `sections` (JSONB, NOT NULL): Array of evaluation criteria with grading scales (1-5, boolean, qualitative).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

#### `scorecards`
Submitted interview assessments.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `interview_id` (UUID, FK `interviews.id` ON DELETE CASCADE, NOT NULL).
- `application_id` (UUID, FK `applications.id` ON DELETE CASCADE, NOT NULL).
- `interviewer_id` (UUID, FK `users.id` ON DELETE CASCADE, NOT NULL).
- `recommendation` (VARCHAR(32), NOT NULL): `['strong_yes', 'yes', 'neutral', 'no', 'strong_no']`.
- `ratings` (JSONB, NOT NULL): Per-criterion scores and justification notes.
- `summary_notes` (TEXT).
- `is_blind` (BOOLEAN, NOT NULL, default `true`): Hidden from other interviewers until all scorecards submitted.
- `submitted_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Constraints**: `UNIQUE(interview_id, interviewer_id)`.
- **RLS**: Enforced via `tenant_id`.

---

### 2.5 Offers & Contracts

#### `offer_templates`
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `name` (VARCHAR(128), NOT NULL).
- `body_html` (TEXT, NOT NULL): Mustache/Handlebars template with placeholders (e.g. `{{salary}}`, `{{start_date}}`).
- `required_fields` (JSONB, NOT NULL, default `'[]'`).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

#### `offers`
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `application_id` (UUID, FK `applications.id` ON DELETE CASCADE, NOT NULL).
- `template_id` (UUID, FK `offer_templates.id` ON DELETE RESTRICT).
- `salary` (NUMERIC(12, 2), NOT NULL).
- `currency` (VARCHAR(3), NOT NULL, default `'USD'`).
- `bonus_details` (TEXT).
- `equity_details` (TEXT).
- `start_date` (DATE, NOT NULL).
- `expiration_date` (TIMESTAMPTZ, NOT NULL).
- `status` (VARCHAR(32), NOT NULL, default `'draft'`): `['draft', 'approval_pending', 'approved', 'sent', 'signed', 'rejected', 'withdrawn']`.
- `approval_chain` (JSONB, NOT NULL, default `'[]'`): Approver user IDs, steps, timestamps, and signature records.
- `document_file_id` (UUID, FK `candidate_files.id` ON DELETE SET NULL).
- `signature_envelope_id` (VARCHAR(255)): Provider e-signature reference.
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- `updated_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

---

### 2.6 Communications, Automations & Analytics

#### `email_templates`
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `slug` (VARCHAR(64), NOT NULL): e.g. `'candidate-rejection'`, `'interview-invite'`.
- `name` (VARCHAR(128), NOT NULL).
- `subject` (VARCHAR(255), NOT NULL).
- `body_html` (TEXT, NOT NULL).
- `variables` (JSONB, NOT NULL, default `'[]'`).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **Constraints**: `UNIQUE(tenant_id, slug)`.
- **RLS**: Enforced via `tenant_id`.

#### `email_messages`
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `application_id` (UUID, FK `applications.id` ON DELETE CASCADE, NOT NULL).
- `direction` (VARCHAR(16), NOT NULL): `['inbound', 'outbound']`.
- `from_address` (VARCHAR(255), NOT NULL).
- `to_address` (VARCHAR(255), NOT NULL).
- `subject` (VARCHAR(255), NOT NULL).
- `body_html` (TEXT, NOT NULL).
- `provider_message_id` (VARCHAR(255)).
- `sent_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

#### `automation_rules`
Trigger-action workflow automation.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `name` (VARCHAR(128), NOT NULL).
- `trigger_event` (VARCHAR(64), NOT NULL): e.g. `'application.stage_entered'`, `'application.created'`.
- `conditions` (JSONB, NOT NULL, default `'[]'`): e.g. `[{"field": "job_id", "op": "eq", "val": "..."}]`.
- `actions` (JSONB, NOT NULL): e.g. `[{"type": "send_email", "template_id": "..."}, {"type": "add_tag", "tag": "..."}]`.
- `is_active` (BOOLEAN, NOT NULL, default `true`).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

---

### 2.7 Cross-Cutting & Technical Infrastructure Tables

#### `ai_audit_logs`
Detailed logging of all AI queries and completions.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, FK `tenants.id` ON DELETE CASCADE, NOT NULL).
- `user_id` (UUID, FK `users.id` ON DELETE SET NULL).
- `provider` (VARCHAR(32), NOT NULL): `'openai' | 'anthropic' | 'gemini' | 'mock'`.
- `model` (VARCHAR(64), NOT NULL).
- `feature` (VARCHAR(64), NOT NULL): `'match_score' | 'resume_summary' | 'jd_generator' | 'interview_questions'`.
- `prompt_tokens` (INT).
- `completion_tokens` (INT).
- `input_preview` (TEXT): Masked prompt.
- `output_text` (TEXT).
- `human_action` (VARCHAR(32), NOT NULL, default `'pending'`): `['pending', 'accepted', 'rejected', 'edited']`.
- `latency_ms` (INT, NOT NULL).
- `created_at` (TIMESTAMPTZ, NOT NULL, default `NOW()`).
- **RLS**: Enforced via `tenant_id`.

#### `idempotency_keys`
Prevents duplicate operations on retried network requests.
- `key` (VARCHAR(255), PK).
- `tenant_id` (UUID, NOT NULL).
- `handler` (VARCHAR(128), NOT NULL).
- `response_status` (INT, NOT NULL).
- `response_headers` (JSONB, NOT NULL).
- `response_body` (JSONB, NOT NULL).
- `expires_at` (TIMESTAMPTZ, NOT NULL).
- **Indexes**: `CREATE INDEX idx_idempotency_expires ON idempotency_keys(expires_at);`

#### `outbox_events`
Transactional outbox ensuring zero message loss between PostgreSQL writes and Redis/BullMQ worker queues.
- `id` (UUID, PK, default `gen_random_uuid()`).
- `tenant_id` (UUID, NOT NULL).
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
- **Indexes**: `CREATE INDEX idx_outbox_pending ON outbox_events(status, created_at) WHERE status = 'pending';`

---

## 3. Row-Level Security (RLS) Blueprint

### 3.1 Base RLS Policy Template
Every tenant-scoped table applies the following standard:

```sql
-- 1. Enable RLS
ALTER TABLE {{table_name}} ENABLE ROW LEVEL SECURITY;
ALTER TABLE {{table_name}} FORCE ROW LEVEL SECURITY;

-- 2. Tenant isolation policy
CREATE POLICY {{table_name}}_tenant_isolation_policy ON {{table_name}}
    FOR ALL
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

### 3.2 Audit Log Immutability
`audit_logs` has a restricted write policy that forbids `UPDATE` and `DELETE`:

```sql
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

CREATE POLICY audit_logs_insert_policy ON audit_logs
    FOR INSERT
    WITH CHECK (
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    );

CREATE POLICY audit_logs_select_policy ON audit_logs
    FOR SELECT
    USING (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    );

-- Notice: No UPDATE or DELETE policy exists. Modifying or deleting rows is unconditionally denied.
```
