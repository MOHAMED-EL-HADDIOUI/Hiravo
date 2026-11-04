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

      -- Phase 4 DDL: Interview Management, Rounds, Kits, Scorecards & Decisions
      CREATE TABLE IF NOT EXISTS interview_rounds (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        job_id UUID REFERENCES jobs(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        round_order INTEGER NOT NULL DEFAULT 1,
        interview_type VARCHAR(32) NOT NULL DEFAULT 'remote',
        default_duration_minutes INTEGER NOT NULL DEFAULT 45,
        is_feedback_mandatory BOOLEAN NOT NULL DEFAULT true,
        evaluation_criteria JSONB NOT NULL DEFAULT '[]'::jsonb,
        passing_requirements TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS interview_rounds_tenant_job_idx ON interview_rounds(tenant_id, job_id);
      CREATE INDEX IF NOT EXISTS interview_rounds_tenant_order_idx ON interview_rounds(tenant_id, round_order);

      CREATE TABLE IF NOT EXISTS interview_kits (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(150) NOT NULL,
        description TEXT,
        objectives TEXT,
        instructions TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS interview_kits_tenant_name_idx ON interview_kits(tenant_id, name);

      CREATE TABLE IF NOT EXISTS interview_kit_versions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        kit_id UUID NOT NULL REFERENCES interview_kits(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_kit_version_tenant_kit_ver UNIQUE(tenant_id, kit_id, version)
      );
      CREATE INDEX IF NOT EXISTS interview_kit_versions_tenant_kit_idx ON interview_kit_versions(tenant_id, kit_id);

      CREATE TABLE IF NOT EXISTS interview_questions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        kit_id UUID NOT NULL REFERENCES interview_kits(id) ON DELETE CASCADE,
        question_text TEXT NOT NULL,
        question_type VARCHAR(32) NOT NULL DEFAULT 'free_text',
        competency_category VARCHAR(100) NOT NULL DEFAULT 'technical',
        expected_evidence TEXT,
        options JSONB NOT NULL DEFAULT '[]'::jsonb,
        display_order INTEGER NOT NULL DEFAULT 0,
        is_required BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS interview_questions_tenant_kit_idx ON interview_questions(tenant_id, kit_id);

      CREATE TABLE IF NOT EXISTS interviews (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        round_id UUID REFERENCES interview_rounds(id) ON DELETE SET NULL,
        kit_id UUID REFERENCES interview_kits(id) ON DELETE SET NULL,
        kit_version_id UUID REFERENCES interview_kit_versions(id) ON DELETE SET NULL,
        title VARCHAR(200) NOT NULL,
        interview_type VARCHAR(32) NOT NULL DEFAULT 'remote',
        status VARCHAR(32) NOT NULL DEFAULT 'scheduled',
        start_time TIMESTAMPTZ NOT NULL,
        end_time TIMESTAMPTZ NOT NULL,
        timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
        location TEXT,
        meeting_details JSONB NOT NULL DEFAULT '{}'::jsonb,
        cancellation_reason TEXT,
        invitation_token VARCHAR(128) UNIQUE,
        token_expires_at TIMESTAMPTZ,
        candidate_confirmed_at TIMESTAMPTZ,
        candidate_reschedule_requested_at TIMESTAMPTZ,
        candidate_reschedule_reason TEXT,
        version INTEGER NOT NULL DEFAULT 1,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS interviews_tenant_app_idx ON interviews(tenant_id, application_id);
      CREATE INDEX IF NOT EXISTS interviews_tenant_cand_idx ON interviews(tenant_id, candidate_id);
      CREATE INDEX IF NOT EXISTS interviews_tenant_job_idx ON interviews(tenant_id, job_id);
      CREATE INDEX IF NOT EXISTS interviews_tenant_time_idx ON interviews(tenant_id, start_time, end_time);
      CREATE INDEX IF NOT EXISTS interviews_tenant_status_idx ON interviews(tenant_id, status);

      CREATE TABLE IF NOT EXISTS interview_participants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        interview_id UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(32) NOT NULL DEFAULT 'interviewer',
        is_required BOOLEAN NOT NULL DEFAULT true,
        accepted_status VARCHAR(32) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_interview_participant UNIQUE(tenant_id, interview_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS interview_participants_tenant_user_idx ON interview_participants(tenant_id, user_id);

      CREATE TABLE IF NOT EXISTS interviewer_availability (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day_of_week INTEGER NOT NULL,
        start_time_minutes INTEGER NOT NULL,
        end_time_minutes INTEGER NOT NULL,
        timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS interviewer_avail_tenant_user_idx ON interviewer_availability(tenant_id, user_id);

      CREATE TABLE IF NOT EXISTS interview_evaluations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        interview_id UUID NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
        interviewer_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status VARCHAR(32) NOT NULL DEFAULT 'draft',
        overall_recommendation VARCHAR(32),
        general_notes TEXT,
        private_notes TEXT,
        strengths TEXT,
        areas_for_improvement TEXT,
        submitted_at TIMESTAMPTZ,
        version INTEGER NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_interview_evaluation_interviewer UNIQUE(tenant_id, interview_id, interviewer_user_id)
      );
      CREATE INDEX IF NOT EXISTS interview_eval_tenant_app_idx ON interview_evaluations(tenant_id, application_id);
      CREATE INDEX IF NOT EXISTS interview_eval_tenant_user_idx ON interview_evaluations(tenant_id, interviewer_user_id);

      CREATE TABLE IF NOT EXISTS interview_evaluation_scores (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        evaluation_id UUID NOT NULL REFERENCES interview_evaluations(id) ON DELETE CASCADE,
        question_id UUID REFERENCES interview_questions(id) ON DELETE SET NULL,
        competency_category VARCHAR(100) NOT NULL,
        rating_numeric INTEGER,
        rating_text VARCHAR(32),
        observations TEXT,
        evidence TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS interview_eval_scores_tenant_eval_idx ON interview_evaluation_scores(tenant_id, evaluation_id);

      CREATE TABLE IF NOT EXISTS interview_decisions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
        decided_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        decision VARCHAR(32) NOT NULL,
        decision_notes TEXT,
        next_stage_id UUID REFERENCES job_stages(id) ON DELETE SET NULL,
        rejection_reason TEXT,
        decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS interview_decisions_tenant_app_idx ON interview_decisions(tenant_id, application_id);

      -- Phase 5 DDL: Offers, Approvals, Documents, Signatures, Onboarding & Integrations
      CREATE TABLE IF NOT EXISTS offer_templates (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(150) NOT NULL,
        description TEXT,
        body_html TEXT NOT NULL,
        placeholders JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_default BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS offer_templates_tenant_idx ON offer_templates(tenant_id);

      CREATE TABLE IF NOT EXISTS offers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
        location_id UUID REFERENCES locations(id) ON DELETE SET NULL,
        reporting_manager_id UUID REFERENCES users(id) ON DELETE SET NULL,
        template_id UUID REFERENCES offer_templates(id) ON DELETE SET NULL,
        position_title VARCHAR(200) NOT NULL,
        employment_type VARCHAR(32) NOT NULL DEFAULT 'full_time',
        start_date TIMESTAMPTZ NOT NULL,
        contract_end_date TIMESTAMPTZ,
        base_salary NUMERIC(12, 2) NOT NULL,
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        pay_frequency VARCHAR(32) NOT NULL DEFAULT 'annual',
        bonus_target NUMERIC(12, 2),
        bonus_description TEXT,
        benefits_summary TEXT,
        probation_period_months INTEGER,
        working_hours_per_week NUMERIC(5, 2),
        vacation_days_per_year INTEGER,
        special_conditions TEXT,
        status VARCHAR(32) NOT NULL DEFAULT 'draft',
        version INTEGER NOT NULL DEFAULT 1,
        invitation_token_hash VARCHAR(128) UNIQUE,
        token_expires_at TIMESTAMPTZ,
        expires_at TIMESTAMPTZ NOT NULL,
        sent_at TIMESTAMPTZ,
        viewed_at TIMESTAMPTZ,
        accepted_at TIMESTAMPTZ,
        declined_at TIMESTAMPTZ,
        decline_reason TEXT,
        signed_document_attachment_id UUID REFERENCES attachments(id) ON DELETE SET NULL,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS offers_tenant_idx ON offers(tenant_id);
      CREATE INDEX IF NOT EXISTS offers_application_idx ON offers(tenant_id, application_id);
      CREATE INDEX IF NOT EXISTS offers_candidate_idx ON offers(tenant_id, candidate_id);
      CREATE INDEX IF NOT EXISTS offers_status_idx ON offers(tenant_id, status);

      CREATE TABLE IF NOT EXISTS offer_versions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        snapshot JSONB NOT NULL,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_offer_versions_tenant_offer_ver UNIQUE(tenant_id, offer_id, version_number)
      );
      CREATE INDEX IF NOT EXISTS offer_versions_tenant_offer_idx ON offer_versions(tenant_id, offer_id);

      CREATE TABLE IF NOT EXISTS offer_approvals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS offer_approvals_tenant_offer_idx ON offer_approvals(tenant_id, offer_id);

      CREATE TABLE IF NOT EXISTS offer_approval_steps (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        approval_id UUID NOT NULL REFERENCES offer_approvals(id) ON DELETE CASCADE,
        offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
        approver_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        step_order INTEGER NOT NULL DEFAULT 1,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        decision_reason TEXT,
        decided_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS offer_approval_steps_tenant_approval_idx ON offer_approval_steps(tenant_id, approval_id);
      CREATE INDEX IF NOT EXISTS offer_approval_steps_approver_idx ON offer_approval_steps(tenant_id, approver_user_id, status);

      CREATE TABLE IF NOT EXISTS offer_negotiations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        notes TEXT NOT NULL,
        counter_salary NUMERIC(12, 2),
        counter_start_date TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS offer_negotiations_tenant_offer_idx ON offer_negotiations(tenant_id, offer_id);

      CREATE TABLE IF NOT EXISTS offer_documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        attachment_id UUID NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
        document_type VARCHAR(32) NOT NULL DEFAULT 'sent',
        document_hash VARCHAR(64),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS offer_documents_tenant_offer_idx ON offer_documents(tenant_id, offer_id);

      CREATE TABLE IF NOT EXISTS offer_signatures (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
        signatory_name VARCHAR(200) NOT NULL,
        signatory_email VARCHAR(255) NOT NULL,
        signatory_role VARCHAR(32) NOT NULL DEFAULT 'candidate',
        signature_type VARCHAR(32) NOT NULL DEFAULT 'electronic',
        status VARCHAR(32) NOT NULL DEFAULT 'completed',
        signed_document_attachment_id UUID REFERENCES attachments(id) ON DELETE SET NULL,
        ip_address VARCHAR(45),
        user_agent TEXT,
        signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS offer_signatures_tenant_offer_idx ON offer_signatures(tenant_id, offer_id);

      CREATE TABLE IF NOT EXISTS onboarding_templates (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(150) NOT NULL,
        department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
        employment_type VARCHAR(32),
        description TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS onboarding_templates_tenant_idx ON onboarding_templates(tenant_id);

      CREATE TABLE IF NOT EXISTS onboarding_processes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        coordinator_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'in_progress',
        start_date TIMESTAMPTZ NOT NULL,
        completed_at TIMESTAMPTZ,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_onboarding_processes_offer UNIQUE(tenant_id, offer_id)
      );
      CREATE INDEX IF NOT EXISTS onboarding_processes_tenant_idx ON onboarding_processes(tenant_id);
      CREATE INDEX IF NOT EXISTS onboarding_processes_candidate_idx ON onboarding_processes(tenant_id, candidate_id);

      CREATE TABLE IF NOT EXISTS onboarding_tasks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        process_id UUID NOT NULL REFERENCES onboarding_processes(id) ON DELETE CASCADE,
        title VARCHAR(200) NOT NULL,
        description TEXT,
        category VARCHAR(50) NOT NULL DEFAULT 'other',
        assigned_role VARCHAR(32) NOT NULL DEFAULT 'candidate',
        assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        is_required BOOLEAN NOT NULL DEFAULT true,
        due_date TIMESTAMPTZ NOT NULL,
        attachment_id UUID REFERENCES attachments(id) ON DELETE SET NULL,
        verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
        verified_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS onboarding_tasks_tenant_process_idx ON onboarding_tasks(tenant_id, process_id);
      CREATE INDEX IF NOT EXISTS onboarding_tasks_status_idx ON onboarding_tasks(tenant_id, status);

      CREATE TABLE IF NOT EXISTS external_integrations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        provider VARCHAR(64) NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT false,
        config JSONB NOT NULL DEFAULT '{}'::jsonb,
        last_sync_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_ext_integrations_tenant_provider UNIQUE(tenant_id, provider)
      );

      CREATE TABLE IF NOT EXISTS integration_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        integration_id UUID NOT NULL REFERENCES external_integrations(id) ON DELETE CASCADE,
        event_type VARCHAR(100) NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        response JSONB,
        error_message TEXT,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        processed_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS integration_events_tenant_idx ON integration_events(tenant_id);
      CREATE INDEX IF NOT EXISTS integration_events_status_idx ON integration_events(tenant_id, status);

      -- Phase 6: AI Recruitment Intelligence & Recruiter Copilot
      CREATE TABLE IF NOT EXISTS ai_model_configs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        provider VARCHAR(32) NOT NULL DEFAULT 'mock',
        model_name VARCHAR(64) NOT NULL DEFAULT 'mock-gpt-4',
        api_key_encrypted TEXT,
        endpoint_url VARCHAR(255),
        embedding_model_name VARCHAR(64) NOT NULL DEFAULT 'text-embedding-3-small',
        embedding_dimensions INTEGER NOT NULL DEFAULT 1536,
        max_monthly_budget_usd NUMERIC(10, 2) NOT NULL DEFAULT 100.00,
        rate_limit_per_minute INTEGER NOT NULL DEFAULT 60,
        is_enabled BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_ai_model_configs_tenant UNIQUE(tenant_id)
      );
      CREATE INDEX IF NOT EXISTS ai_model_configs_tenant_idx ON ai_model_configs(tenant_id);

      CREATE TABLE IF NOT EXISTS document_chunks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        source_id UUID NOT NULL,
        document_type VARCHAR(32) NOT NULL,
        source_version VARCHAR(32) NOT NULL DEFAULT 'v1',
        candidate_id UUID REFERENCES candidates(id) ON DELETE CASCADE,
        job_id UUID REFERENCES jobs(id) ON DELETE CASCADE,
        language VARCHAR(16) NOT NULL DEFAULT 'en',
        chunk_index INTEGER NOT NULL DEFAULT 0,
        chunk_text TEXT NOT NULL,
        section_header VARCHAR(128),
        access_classification VARCHAR(32) NOT NULL DEFAULT 'internal',
        embedding_model VARCHAR(64) NOT NULL DEFAULT 'text-embedding-3-small',
        vector_dimensions INTEGER NOT NULL DEFAULT 1536,
        embedding vector(1536),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS document_chunks_tenant_idx ON document_chunks(tenant_id);
      CREATE INDEX IF NOT EXISTS document_chunks_tenant_source_idx ON document_chunks(tenant_id, source_id);
      CREATE INDEX IF NOT EXISTS document_chunks_tenant_candidate_idx ON document_chunks(tenant_id, candidate_id);
      CREATE INDEX IF NOT EXISTS document_chunks_tenant_job_idx ON document_chunks(tenant_id, job_id);

      CREATE TABLE IF NOT EXISTS candidate_match_results (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
        job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        overall_score INTEGER NOT NULL,
        skill_match_score INTEGER NOT NULL,
        experience_match_score INTEGER NOT NULL,
        education_match_score INTEGER NOT NULL,
        matched_requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
        missing_requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
        uncertain_requirements JSONB NOT NULL DEFAULT '[]'::jsonb,
        explanation TEXT NOT NULL,
        calibrated_confidence NUMERIC(4, 3) NOT NULL DEFAULT 0.850,
        is_abstained BOOLEAN NOT NULL DEFAULT false,
        abstention_reason TEXT,
        evaluation_version VARCHAR(32) NOT NULL DEFAULT 'v1.0',
        model_used VARCHAR(64) NOT NULL,
        reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS candidate_match_tenant_candidate_job_idx ON candidate_match_results(tenant_id, candidate_id, job_id);

      CREATE TABLE IF NOT EXISTS ai_conversations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL DEFAULT 'New Recruitment Copilot Chat',
        candidate_id UUID REFERENCES candidates(id) ON DELETE SET NULL,
        job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
        application_id UUID REFERENCES applications(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS ai_conversations_tenant_user_idx ON ai_conversations(tenant_id, user_id);

      CREATE TABLE IF NOT EXISTS ai_messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        conversation_id UUID NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
        role VARCHAR(16) NOT NULL,
        content TEXT NOT NULL,
        citations JSONB NOT NULL DEFAULT '[]'::jsonb,
        tool_calls_executed JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_abstained BOOLEAN NOT NULL DEFAULT false,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd NUMERIC(8, 6) NOT NULL DEFAULT 0.000000,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS ai_messages_tenant_conversation_idx ON ai_messages(tenant_id, conversation_id);

      CREATE TABLE IF NOT EXISTS ai_usage_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        operation_type VARCHAR(64) NOT NULL,
        provider VARCHAR(32) NOT NULL,
        model_name VARCHAR(64) NOT NULL,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd NUMERIC(8, 6) NOT NULL DEFAULT 0.000000,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        status VARCHAR(32) NOT NULL DEFAULT 'success',
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS ai_usage_logs_tenant_created_idx ON ai_usage_logs(tenant_id, created_at);
      CREATE INDEX IF NOT EXISTS ai_usage_logs_tenant_op_idx ON ai_usage_logs(tenant_id, operation_type);

      CREATE TABLE IF NOT EXISTS recruiter_saved_searches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(128) NOT NULL,
        search_query TEXT NOT NULL,
        filters JSONB NOT NULL DEFAULT '{}'::jsonb,
        alerts_enabled BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS recruiter_saved_searches_tenant_user_idx ON recruiter_saved_searches(tenant_id, user_id);

      -- Phase 7: Enterprise Integrations Tables
      CREATE TABLE IF NOT EXISTS sso_providers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        provider_type VARCHAR(16) NOT NULL,
        issuer TEXT,
        client_id VARCHAR(255),
        client_secret_encrypted TEXT,
        authorization_endpoint TEXT,
        token_endpoint TEXT,
        jwks_uri TEXT,
        saml_entity_id VARCHAR(255),
        saml_sso_url TEXT,
        saml_certificate TEXT,
        enforce_mfa BOOLEAN NOT NULL DEFAULT false,
        allowed_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS sso_providers_tenant_idx ON sso_providers(tenant_id);

      CREATE TABLE IF NOT EXISTS scim_tokens (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        token_hash VARCHAR(128) NOT NULL UNIQUE,
        expires_at TIMESTAMPTZ,
        last_used_at TIMESTAMPTZ,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS scim_tokens_tenant_idx ON scim_tokens(tenant_id);

      CREATE TABLE IF NOT EXISTS api_clients (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        client_id VARCHAR(64) NOT NULL UNIQUE,
        client_secret_hash VARCHAR(128) NOT NULL,
        redirect_uris JSONB NOT NULL DEFAULT '[]'::jsonb,
        scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_confidential BOOLEAN NOT NULL DEFAULT true,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS api_clients_tenant_idx ON api_clients(tenant_id);

      CREATE TABLE IF NOT EXISTS api_keys (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        client_id UUID REFERENCES api_clients(id) ON DELETE CASCADE,
        name VARCHAR(100) NOT NULL,
        key_prefix VARCHAR(16) NOT NULL,
        key_hash VARCHAR(128) NOT NULL UNIQUE,
        scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
        expires_at TIMESTAMPTZ,
        last_used_at TIMESTAMPTZ,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS api_keys_tenant_idx ON api_keys(tenant_id);

      CREATE TABLE IF NOT EXISTS webhook_endpoints (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        url TEXT NOT NULL,
        description TEXT,
        secret VARCHAR(128) NOT NULL,
        subscribed_events JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_active BOOLEAN NOT NULL DEFAULT true,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS webhook_endpoints_tenant_idx ON webhook_endpoints(tenant_id);

      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        endpoint_id UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
        event_id UUID NOT NULL,
        event_type VARCHAR(64) NOT NULL,
        payload JSONB NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'success',
        http_status_code INTEGER,
        response_body TEXT,
        attempt_number INTEGER NOT NULL DEFAULT 1,
        next_retry_at TIMESTAMPTZ,
        delivered_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS webhook_deliveries_tenant_idx ON webhook_deliveries(tenant_id);
      CREATE INDEX IF NOT EXISTS webhook_deliveries_endpoint_idx ON webhook_deliveries(endpoint_id);
      CREATE INDEX IF NOT EXISTS webhook_deliveries_event_idx ON webhook_deliveries(event_id);

      CREATE TABLE IF NOT EXISTS integration_connections (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        provider VARCHAR(64) NOT NULL,
        category VARCHAR(32) NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'connected',
        credentials_encrypted TEXT NOT NULL,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        last_sync_at TIMESTAMPTZ,
        last_error TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_integration_conn_tenant_provider UNIQUE(tenant_id, provider)
      );
      CREATE INDEX IF NOT EXISTS integration_conn_tenant_idx ON integration_connections(tenant_id);

      CREATE TABLE IF NOT EXISTS integration_sync_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        connection_id UUID NOT NULL REFERENCES integration_connections(id) ON DELETE CASCADE,
        sync_type VARCHAR(64) NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'success',
        records_processed INTEGER NOT NULL DEFAULT 0,
        error_details TEXT,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS integration_sync_tenant_idx ON integration_sync_logs(tenant_id);
      CREATE INDEX IF NOT EXISTS integration_sync_conn_idx ON integration_sync_logs(connection_id);

      -- Phase 8: SaaS Commercialization & Subscription Billing Tables
      CREATE TABLE IF NOT EXISTS subscription_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(100) NOT NULL,
        tier VARCHAR(32) NOT NULL UNIQUE,
        description TEXT,
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        monthly_price_cents INTEGER NOT NULL DEFAULT 0,
        annual_price_cents INTEGER NOT NULL DEFAULT 0,
        trial_period_days INTEGER NOT NULL DEFAULT 14,
        quotas JSONB NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        plan_id UUID NOT NULL REFERENCES subscription_plans(id),
        status VARCHAR(32) NOT NULL DEFAULT 'trialing',
        billing_interval VARCHAR(16) NOT NULL DEFAULT 'month',
        current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        current_period_end TIMESTAMPTZ NOT NULL,
        cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
        trial_end TIMESTAMPTZ,
        stripe_customer_id VARCHAR(128),
        stripe_subscription_id VARCHAR(128),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS subscriptions_tenant_idx ON subscriptions(tenant_id);
      CREATE INDEX IF NOT EXISTS subscriptions_status_idx ON subscriptions(status);

      CREATE TABLE IF NOT EXISTS usage_records (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        meter_key VARCHAR(64) NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        billing_period VARCHAR(16) NOT NULL,
        source VARCHAR(64) NOT NULL DEFAULT 'api',
        idempotency_key VARCHAR(128),
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_usage_records_tenant_idempotency UNIQUE(tenant_id, idempotency_key)
      );
      CREATE INDEX IF NOT EXISTS usage_records_tenant_period_idx ON usage_records(tenant_id, billing_period);
      CREATE INDEX IF NOT EXISTS usage_records_meter_idx ON usage_records(tenant_id, meter_key);

      CREATE TABLE IF NOT EXISTS invoices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
        invoice_number VARCHAR(64) NOT NULL UNIQUE,
        amount_due_cents INTEGER NOT NULL,
        amount_paid_cents INTEGER NOT NULL DEFAULT 0,
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        status VARCHAR(32) NOT NULL DEFAULT 'draft',
        billing_period_start TIMESTAMPTZ NOT NULL,
        billing_period_end TIMESTAMPTZ NOT NULL,
        pdf_url TEXT,
        paid_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS invoices_tenant_idx ON invoices(tenant_id);

      CREATE TABLE IF NOT EXISTS tenant_provisioning_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
        status VARCHAR(32) NOT NULL,
        step VARCHAR(64) NOT NULL,
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS provisioning_logs_tenant_idx ON tenant_provisioning_logs(tenant_id);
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
      // Phase 4 tables
      'interview_rounds',
      'interview_kits',
      'interview_kit_versions',
      'interview_questions',
      'interviews',
      'interview_participants',
      'interviewer_availability',
      'interview_evaluations',
      'interview_evaluation_scores',
      'interview_decisions',
      // Phase 5 tables
      'offer_templates',
      'offers',
      'offer_versions',
      'offer_approvals',
      'offer_approval_steps',
      'offer_negotiations',
      'offer_documents',
      'offer_signatures',
      'onboarding_templates',
      'onboarding_processes',
      'onboarding_tasks',
      'external_integrations',
      'integration_events',
      // Phase 6 tables
      'ai_model_configs',
      'document_chunks',
      'candidate_match_results',
      'ai_conversations',
      'ai_messages',
      'ai_usage_logs',
      'recruiter_saved_searches',
      // Phase 7 tables
      'sso_providers',
      'scim_tokens',
      'api_clients',
      'api_keys',
      'webhook_endpoints',
      'webhook_deliveries',
      'integration_connections',
      'integration_sync_logs',
      // Phase 8 tables
      'subscriptions',
      'usage_records',
      'invoices',
      'tenant_provisioning_logs',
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
      // Phase 4 tables
      'interview_rounds',
      'interview_kits',
      'interview_kit_versions',
      'interview_questions',
      'interviews',
      'interview_participants',
      'interviewer_availability',
      'interview_evaluations',
      'interview_evaluation_scores',
      'interview_decisions',
      // Phase 5 tables
      'offer_templates',
      'offers',
      'offer_versions',
      'offer_approvals',
      'offer_approval_steps',
      'offer_negotiations',
      'offer_documents',
      'offer_signatures',
      'onboarding_templates',
      'onboarding_processes',
      'onboarding_tasks',
      'external_integrations',
      'integration_events',
      // Phase 6 tables
      'ai_model_configs',
      'document_chunks',
      'candidate_match_results',
      'ai_conversations',
      'ai_messages',
      'ai_usage_logs',
      'recruiter_saved_searches',
      // Phase 7 tables
      'sso_providers',
      'scim_tokens',
      'api_clients',
      'api_keys',
      'webhook_endpoints',
      'webhook_deliveries',
      'integration_connections',
      'integration_sync_logs',
      // Phase 8 tables
      'subscriptions',
      'usage_records',
      'invoices',
      'tenant_provisioning_logs',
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
