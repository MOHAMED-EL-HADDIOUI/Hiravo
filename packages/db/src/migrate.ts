import { migrationPool } from './client.js';

export async function runMigrations() {
  const client = await migrationPool.connect();
  console.log('Starting Hiravo database schema & RLS migration as hiravo_owner...');

  try {
    await client.query('BEGIN');

    // 1. Core tables DDL (Phase 1)
    await client.query(`
      CREATE TABLE IF NOT EXISTS tenants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        slug VARCHAR(63) NOT NULL UNIQUE,
        name VARCHAR(255) NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'active',
        logo_url TEXT,
        settings JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS tenant_domains (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        domain VARCHAR(255) NOT NULL UNIQUE,
        verified_at TIMESTAMPTZ,
        ssl_status VARCHAR(32) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255),
        full_name VARCHAR(255) NOT NULL,
        avatar_url TEXT,
        is_active BOOLEAN NOT NULL DEFAULT true,
        is_platform_super_admin BOOLEAN NOT NULL DEFAULT false,
        mfa_secret VARCHAR(255),
        mfa_enabled BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS memberships (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(32) NOT NULL,
        department_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_memberships_tenant_user UNIQUE(tenant_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        refresh_token_hash VARCHAR(255) NOT NULL,
        ip_address VARCHAR(45) NOT NULL,
        user_agent TEXT,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        actor_id UUID,
        actor_type VARCHAR(32) NOT NULL DEFAULT 'user',
        action VARCHAR(64) NOT NULL,
        entity_type VARCHAR(64) NOT NULL,
        entity_id UUID NOT NULL,
        ip_address VARCHAR(45),
        user_agent TEXT,
        diff JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS outbox_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        event_name VARCHAR(128) NOT NULL,
        aggregate_type VARCHAR(64) NOT NULL,
        aggregate_id UUID NOT NULL,
        payload JSONB NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        next_retry_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        published_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS processed_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        event_id UUID NOT NULL,
        handler_name VARCHAR(128) NOT NULL,
        processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_processed_events_dedup UNIQUE(tenant_id, event_id, handler_name)
      );

      CREATE TABLE IF NOT EXISTS idempotency_keys (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        key VARCHAR(255) NOT NULL,
        handler VARCHAR(128) NOT NULL,
        response_status INTEGER NOT NULL,
        response_headers JSONB NOT NULL DEFAULT '{}'::jsonb,
        response_body JSONB NOT NULL DEFAULT '{}'::jsonb,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_idempotency_tenant_key UNIQUE(tenant_id, key)
      );
    `);

    // Phase 2 DDL: Jobs, Careers, Applications, Candidates, Attachments, GDPR
    await client.query(`
      CREATE TABLE IF NOT EXISTS departments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        code VARCHAR(20),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS departments_tenant_id_idx ON departments(tenant_id);

      CREATE TABLE IF NOT EXISTS locations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        city VARCHAR(100),
        state_province VARCHAR(100),
        country VARCHAR(2) NOT NULL,
        is_remote BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS locations_tenant_id_idx ON locations(tenant_id);

      CREATE TABLE IF NOT EXISTS custom_field_definitions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        entity_type VARCHAR(50) NOT NULL,
        name VARCHAR(100) NOT NULL,
        key VARCHAR(50) NOT NULL,
        field_type VARCHAR(30) NOT NULL,
        options JSONB,
        is_required BOOLEAN NOT NULL DEFAULT false,
        display_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_custom_fields_tenant_entity_key UNIQUE(tenant_id, entity_type, key)
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        title VARCHAR(200) NOT NULL,
        slug VARCHAR(220) NOT NULL,
        department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
        location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
        employment_type VARCHAR(30) NOT NULL DEFAULT 'full_time',
        remote_policy VARCHAR(30) NOT NULL DEFAULT 'remote',
        experience_level VARCHAR(30) NOT NULL DEFAULT 'mid',
        salary_currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        salary_min NUMERIC(12, 2),
        salary_max NUMERIC(12, 2),
        salary_is_public BOOLEAN NOT NULL DEFAULT false,
        description_html TEXT NOT NULL,
        requirements_html TEXT,
        status VARCHAR(30) NOT NULL DEFAULT 'draft',
        published_at TIMESTAMPTZ,
        closed_at TIMESTAMPTZ,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_jobs_tenant_slug UNIQUE(tenant_id, slug)
      );
      CREATE INDEX IF NOT EXISTS jobs_tenant_status_idx ON jobs(tenant_id, status);
      CREATE INDEX IF NOT EXISTS jobs_tenant_dept_idx ON jobs(tenant_id, department_id);
      CREATE INDEX IF NOT EXISTS jobs_tenant_loc_idx ON jobs(tenant_id, location_id);

      CREATE TABLE IF NOT EXISTS job_approvals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        approver_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status VARCHAR(30) NOT NULL DEFAULT 'pending',
        comments TEXT,
        decided_at TIMESTAMPTZ,
        step_order INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS job_approvals_tenant_job_idx ON job_approvals(tenant_id, job_id);

      CREATE TABLE IF NOT EXISTS job_stages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        stage_order INTEGER NOT NULL,
        stage_type VARCHAR(30) NOT NULL,
        is_default BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS job_stages_tenant_job_order_idx ON job_stages(tenant_id, job_id, stage_order);

      CREATE TABLE IF NOT EXISTS job_screening_questions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        question_text TEXT NOT NULL,
        question_type VARCHAR(30) NOT NULL,
        options JSONB,
        is_required BOOLEAN NOT NULL DEFAULT false,
        display_order INTEGER NOT NULL DEFAULT 0,
        ideal_answer JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS job_screening_questions_tenant_job_idx ON job_screening_questions(tenant_id, job_id);

      CREATE TABLE IF NOT EXISTS candidates (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        first_name VARCHAR(100) NOT NULL,
        last_name VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL,
        phone VARCHAR(50),
        location VARCHAR(150),
        linkedin_url TEXT,
        github_url TEXT,
        portfolio_url TEXT,
        tags JSONB NOT NULL DEFAULT '[]'::jsonb,
        source VARCHAR(50) NOT NULL DEFAULT 'careers_portal',
        referrer_name VARCHAR(100),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_candidates_tenant_email UNIQUE(tenant_id, email)
      );
      CREATE INDEX IF NOT EXISTS candidates_tenant_source_idx ON candidates(tenant_id, source);

      CREATE TABLE IF NOT EXISTS applications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        current_stage_id UUID NOT NULL REFERENCES job_stages(id) ON DELETE RESTRICT,
        status VARCHAR(30) NOT NULL DEFAULT 'active',
        rejection_reason TEXT,
        rejection_note TEXT,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        rating INTEGER,
        custom_field_values JSONB NOT NULL DEFAULT '{}'::jsonb,
        screening_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
        source_details JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS applications_tenant_job_idx ON applications(tenant_id, job_id);
      CREATE INDEX IF NOT EXISTS applications_tenant_candidate_idx ON applications(tenant_id, candidate_id);
      CREATE INDEX IF NOT EXISTS applications_tenant_stage_idx ON applications(tenant_id, current_stage_id);
      CREATE INDEX IF NOT EXISTS applications_tenant_status_idx ON applications(tenant_id, status);

      CREATE TABLE IF NOT EXISTS attachments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        entity_type VARCHAR(50) NOT NULL,
        entity_id UUID NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        mime_type VARCHAR(150) NOT NULL,
        storage_key TEXT NOT NULL,
        file_hash_sha256 VARCHAR(64) NOT NULL,
        virus_scan_status VARCHAR(30) NOT NULL DEFAULT 'clean',
        uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS attachments_tenant_entity_idx ON attachments(tenant_id, entity_type, entity_id);

      CREATE TABLE IF NOT EXISTS gdpr_consents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        consent_type VARCHAR(50) NOT NULL,
        is_granted BOOLEAN NOT NULL DEFAULT true,
        consent_version VARCHAR(20) NOT NULL,
        ip_address VARCHAR(64),
        user_agent TEXT,
        retention_expires_at TIMESTAMPTZ,
        consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        revoked_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS gdpr_consents_tenant_candidate_idx ON gdpr_consents(tenant_id, candidate_id);
    `);

    // Phase 3 DDL: Candidate Management, Notes, Activity, Bulk Operations, Duplicate Detection, Resume Parsing, Search
    await client.query(`
      -- Alter existing candidates table
      ALTER TABLE candidates ADD COLUMN IF NOT EXISTS employment_history JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE candidates ADD COLUMN IF NOT EXISTS education JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE candidates ADD COLUMN IF NOT EXISTS skills JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE candidates ADD COLUMN IF NOT EXISTS search_document tsvector;
      ALTER TABLE candidates ADD COLUMN IF NOT EXISTS is_merged BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE candidates ADD COLUMN IF NOT EXISTS merged_into_candidate_id UUID REFERENCES candidates(id) ON DELETE SET NULL;

      CREATE INDEX IF NOT EXISTS candidates_tenant_is_merged_idx ON candidates(tenant_id, is_merged);
      CREATE INDEX IF NOT EXISTS candidates_search_document_idx ON candidates USING gin(search_document);
      CREATE INDEX IF NOT EXISTS candidates_trgm_name_idx ON candidates USING gin((first_name || ' ' || last_name) gin_trgm_ops);

      -- Alter existing applications table
      ALTER TABLE applications ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE applications ADD COLUMN IF NOT EXISTS assigned_recruiter_id UUID REFERENCES users(id) ON DELETE SET NULL;
      ALTER TABLE applications ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

      CREATE INDEX IF NOT EXISTS applications_tenant_recruiter_idx ON applications(tenant_id, assigned_recruiter_id);
      CREATE INDEX IF NOT EXISTS applications_tenant_is_archived_idx ON applications(tenant_id, is_archived);

      -- Candidate Notes
      CREATE TABLE IF NOT EXISTS candidate_notes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        is_private BOOLEAN NOT NULL DEFAULT false,
        mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS candidate_notes_tenant_candidate_idx ON candidate_notes(tenant_id, candidate_id);
      CREATE INDEX IF NOT EXISTS candidate_notes_tenant_author_idx ON candidate_notes(tenant_id, author_user_id);

      -- Candidate Activity Timeline
      CREATE TABLE IF NOT EXISTS candidate_activity (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        application_id UUID REFERENCES applications(id) ON DELETE SET NULL,
        actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
        actor_type VARCHAR(32) NOT NULL DEFAULT 'user',
        action VARCHAR(64) NOT NULL,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS candidate_activity_tenant_candidate_idx ON candidate_activity(tenant_id, candidate_id, created_at);
      CREATE INDEX IF NOT EXISTS candidate_activity_tenant_app_idx ON candidate_activity(tenant_id, application_id);

      -- Bulk Operations Tracking
      CREATE TABLE IF NOT EXISTS bulk_operations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        action_type VARCHAR(64) NOT NULL,
        actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        total_count INTEGER NOT NULL DEFAULT 0,
        processed_count INTEGER NOT NULL DEFAULT 0,
        failure_count INTEGER NOT NULL DEFAULT 0,
        parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
        errors JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS bulk_operations_tenant_status_idx ON bulk_operations(tenant_id, status, created_at);

      -- Candidate Duplicate Matches
      CREATE TABLE IF NOT EXISTS candidate_duplicate_matches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        primary_candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        duplicate_candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        match_type VARCHAR(32) NOT NULL,
        confidence_score NUMERIC(5, 2) NOT NULL,
        match_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_candidate_duplicate_pair UNIQUE(tenant_id, primary_candidate_id, duplicate_candidate_id)
      );
      CREATE INDEX IF NOT EXISTS candidate_duplicate_tenant_status_idx ON candidate_duplicate_matches(tenant_id, status);
      CREATE INDEX IF NOT EXISTS candidate_duplicate_primary_idx ON candidate_duplicate_matches(tenant_id, primary_candidate_id);

      -- Candidate Merge History (Immutable audit snapshot of merged records)
      CREATE TABLE IF NOT EXISTS candidate_merge_history (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        surviving_candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        merged_candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        merged_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
        merged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS candidate_merge_surviving_idx ON candidate_merge_history(tenant_id, surviving_candidate_id);
      CREATE INDEX IF NOT EXISTS candidate_merge_merged_idx ON candidate_merge_history(tenant_id, merged_candidate_id);

      -- Resume Extractions
      CREATE TABLE IF NOT EXISTS resume_extractions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        attachment_id UUID NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        parser_version VARCHAR(32) NOT NULL DEFAULT 'v1.0',
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        raw_text TEXT,
        parsed_data JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_verified BOOLEAN NOT NULL DEFAULT false,
        failure_reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS resume_extractions_tenant_candidate_idx ON resume_extractions(tenant_id, candidate_id);
      CREATE INDEX IF NOT EXISTS resume_extractions_tenant_attachment_idx ON resume_extractions(tenant_id, attachment_id);

      -- Candidate Embeddings (Vector Search)
      CREATE TABLE IF NOT EXISTS candidate_embeddings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        embedding_model VARCHAR(64) NOT NULL DEFAULT 'text-embedding-3-small',
        vector_dimensions INTEGER NOT NULL DEFAULT 1536,
        embedding vector(1536),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS candidate_embeddings_tenant_candidate_idx ON candidate_embeddings(tenant_id, candidate_id);

      -- Candidate search document trigger
      CREATE OR REPLACE FUNCTION update_candidate_search_document()
      RETURNS trigger AS $$
      BEGIN
        NEW.search_document :=
          setweight(to_tsvector('english', coalesce(NEW.first_name, '') || ' ' || coalesce(NEW.last_name, '')), 'A') ||
          setweight(to_tsvector('english', coalesce(NEW.email, '') || ' ' || coalesce(NEW.location, '')), 'B') ||
          setweight(to_tsvector('english', coalesce(NEW.skills::text, '')), 'C');
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_candidate_search_document ON candidates;
      CREATE TRIGGER trg_candidate_search_document
      BEFORE INSERT OR UPDATE OF first_name, last_name, email, location, skills ON candidates
      FOR EACH ROW EXECUTE FUNCTION update_candidate_search_document();
    `);

    // 2. Row-Level Security Enable & Force on all tenant-owned tables
    const rlsTables = [
      'tenant_domains',
      'memberships',
      'sessions',
      'audit_logs',
      'outbox_events',
      'processed_events',
      'idempotency_keys',
      // Phase 2 tables
      'departments',
      'locations',
      'custom_field_definitions',
      'jobs',
      'job_approvals',
      'job_stages',
      'job_screening_questions',
      'candidates',
      'applications',
      'attachments',
      'gdpr_consents',
      // Phase 3 tables
      'candidate_notes',
      'candidate_activity',
      'bulk_operations',
      'candidate_duplicate_matches',
      'candidate_merge_history',
      'resume_extractions',
      'candidate_embeddings',
    ];

    for (const table of rlsTables) {
      await client.query(`
        ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE ${table} FORCE ROW LEVEL SECURITY;
      `);
    }

    // 3. Drop existing policies to ensure idempotency
    for (const table of rlsTables) {
      await client.query(`
        DROP POLICY IF EXISTS ${table}_isolation_policy ON ${table};
        DROP POLICY IF EXISTS ${table}_insert_policy ON ${table};
        DROP POLICY IF EXISTS ${table}_select_policy ON ${table};
      `);
    }

    // 4. Standard Tenant Isolation Policies for runtime role 'hiravo'
    const standardTables = [
      'tenant_domains',
      'memberships',
      'sessions',
      'outbox_events',
      'processed_events',
      'idempotency_keys',
      // Phase 2 tables
      'departments',
      'locations',
      'custom_field_definitions',
      'jobs',
      'job_approvals',
      'job_stages',
      'job_screening_questions',
      'candidates',
      'applications',
      'attachments',
      'gdpr_consents',
      // Phase 3 tables
      'candidate_notes',
      'candidate_activity',
      'bulk_operations',
      'candidate_duplicate_matches',
      'candidate_merge_history',
      'resume_extractions',
      'candidate_embeddings',
    ];

    for (const table of standardTables) {
      await client.query(`
        CREATE POLICY ${table}_isolation_policy ON ${table}
        FOR ALL TO hiravo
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
      `);
    }

    // 5. Immutable Audit Logs Policy: INSERT & SELECT only, UPDATE/DELETE strictly prohibited
    await client.query(`
      CREATE POLICY audit_logs_insert_policy ON audit_logs
      FOR INSERT TO hiravo
      WITH CHECK (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
      );

      CREATE POLICY audit_logs_select_policy ON audit_logs
      FOR SELECT TO hiravo
      USING (
        current_setting('app.is_super_admin', true) = 'true'
        OR
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
      );
    `);

    // 6. Grant runtime privileges to role 'hiravo'
    await client.query(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hiravo;
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hiravo;
    `);

    await client.query('COMMIT');
    console.log('✅ Hiravo database migrations completed successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.includes('migrate')) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
