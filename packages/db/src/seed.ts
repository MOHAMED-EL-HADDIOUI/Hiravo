import argon2 from 'argon2';
import crypto from 'node:crypto';
import { migrationPool } from './client.js';

export const SEED_DATA = {
  tenants: {
    acme: {
      id: 'c3f3e18a-9a99-4785-8e7c-b6a95f9c6d31',
      slug: 'acme',
      name: 'Acme Corporation',
    },
    techcorp: {
      id: '84f93a10-449e-4a6c-9407-7bb2a4a75549',
      slug: 'techcorp',
      name: 'TechCorp Global',
    },
  },
  users: {
    superAdmin: {
      id: '11111111-1111-4111-a111-111111111111',
      email: 'superadmin@hiravo.com',
      fullName: 'Platform Super Admin',
      isPlatformSuperAdmin: true,
    },
    companyAdmin: {
      id: '22222222-2222-4222-a222-222222222222',
      email: 'admin@acme.com',
      fullName: 'Alice Admin',
      isPlatformSuperAdmin: false,
    },
    recruiter: {
      id: '33333333-3333-4333-a333-333333333333',
      email: 'recruiter@acme.com',
      fullName: 'Bob Recruiter',
      isPlatformSuperAdmin: false,
    },
    hiringManager: {
      id: '44444444-4444-4444-a444-444444444444',
      email: 'hm@acme.com',
      fullName: 'Helen HiringManager',
      isPlatformSuperAdmin: false,
    },
    interviewer: {
      id: '55555555-5555-4555-a555-555555555555',
      email: 'interviewer@acme.com',
      fullName: 'Ian Interviewer',
      isPlatformSuperAdmin: false,
    },
    consultant: {
      id: '66666666-6666-4666-a666-666666666666',
      email: 'consultant@external.com',
      fullName: 'Chris Consultant',
      isPlatformSuperAdmin: false,
    },
  },
  departments: {
    engineering: {
      id: 'd1111111-1111-4111-b111-111111111111',
      name: 'Engineering',
      code: 'ENG',
    },
    product: {
      id: 'd2222222-2222-4222-b222-222222222222',
      name: 'Product & Design',
      code: 'PROD',
    },
    sales: {
      id: 'd3333333-3333-4333-b333-333333333333',
      name: 'Sales & Marketing',
      code: 'SALES',
    },
  },
  locations: {
    sanFrancisco: {
      id: 'c1111111-1111-4111-c111-111111111111',
      name: 'San Francisco HQ',
      city: 'San Francisco',
      stateProvince: 'CA',
      country: 'US',
      isRemote: false,
    },
    remoteUS: {
      id: 'c2222222-2222-4222-c222-222222222222',
      name: 'United States (Remote)',
      city: 'Remote',
      stateProvince: 'Remote',
      country: 'US',
      isRemote: true,
    },
  },
  jobs: {
    seniorEng: {
      id: '71111111-1111-4111-d111-111111111111',
      title: 'Senior Full Stack Engineer',
      slug: 'senior-full-stack-engineer',
      status: 'published',
      employmentType: 'full_time',
      remotePolicy: 'remote',
      experienceLevel: 'senior',
      salaryCurrency: 'USD',
      salaryMin: '140000',
      salaryMax: '185000',
      salaryIsPublic: true,
      descriptionHtml: '<p>Join Acme as a Senior Full Stack Engineer building our core platform.</p>',
      requirementsHtml: '<p>5+ years experience with TypeScript, Node.js, and PostgreSQL.</p>',
    },
  },
  interviews: {
    roundTechnical: {
      id: 'e1111111-1111-4111-a111-111111111111',
      name: 'Technical Deep Dive',
    },
    kitEngineering: {
      id: 'e2222222-2222-4222-a222-222222222222',
      name: 'Full Stack Engineering Assessment Kit',
    },
    johnDoeInterview: {
      id: 'e3333333-3333-4333-a333-333333333333',
      title: 'Technical Interview: John Doe',
    },
    johnDoeEvaluation: {
      id: 'e4444444-4444-4444-a444-444444444444',
    },
  },
  offers: {
    templateStandard: {
      id: 'd1111111-1111-4111-8111-111111111111',
      name: 'Standard Full-Time Offer Letter',
    },
    johnDoeOffer: {
      id: 'd2222222-2222-4222-8222-222222222222',
      positionTitle: 'Senior Full Stack Engineer',
      baseSalary: 165000,
      tokenPlain: 'seed-john-doe-offer-token',
    },
  },
  onboarding: {
    templateStandard: {
      id: 'd3333333-3333-4333-8333-333333333333',
      name: 'Engineering Onboarding Workflow',
    },
  },
};

export async function runSeeds() {
  const client = await migrationPool.connect();
  console.log('Seeding Hiravo database with tenants, roles, and test users...');

  try {
    await client.query('BEGIN');

    // Default password hash for seed users
    const defaultPasswordHash = await argon2.hash('Password123!', {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    // 1. Tenants
    for (const t of Object.values(SEED_DATA.tenants)) {
      await client.query(
        `INSERT INTO tenants (id, slug, name, status, settings)
         VALUES ($1, $2, $3, 'active', '{"timezone": "UTC", "currency": "USD"}'::jsonb)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name`,
        [t.id, t.slug, t.name]
      );
    }

    // 2. Custom Domain
    await client.query(
      `INSERT INTO tenant_domains (tenant_id, domain, verified_at, ssl_status)
       VALUES ($1, 'careers.acme.com', NOW(), 'active')
       ON CONFLICT (domain) DO NOTHING`,
      [SEED_DATA.tenants.acme.id]
    );

    // 3. Users
    for (const u of Object.values(SEED_DATA.users)) {
      await client.query(
        `INSERT INTO users (id, email, password_hash, full_name, is_platform_super_admin, is_active, mfa_enabled, mfa_secret)
         VALUES ($1, $2, $3, $4, $5, true, false, null)
         ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, mfa_enabled = false, mfa_secret = null`,
        [u.id, u.email, defaultPasswordHash, u.fullName, u.isPlatformSuperAdmin]
      );
    }

    // 4. Memberships for Acme Corp
    const acmeId = SEED_DATA.tenants.acme.id;
    const techcorpId = SEED_DATA.tenants.techcorp.id;

    const memberships = [
      { tenantId: acmeId, userId: SEED_DATA.users.superAdmin.id, role: 'super_admin' },
      { tenantId: acmeId, userId: SEED_DATA.users.companyAdmin.id, role: 'company_admin' },
      { tenantId: acmeId, userId: SEED_DATA.users.recruiter.id, role: 'recruiter' },
      { tenantId: acmeId, userId: SEED_DATA.users.hiringManager.id, role: 'hiring_manager' },
      { tenantId: acmeId, userId: SEED_DATA.users.interviewer.id, role: 'interviewer' },
      { tenantId: acmeId, userId: SEED_DATA.users.consultant.id, role: 'recruiter' },
      { tenantId: techcorpId, userId: SEED_DATA.users.consultant.id, role: 'recruiter' },
    ];

    for (const m of memberships) {
      await client.query(
        `INSERT INTO memberships (tenant_id, user_id, role, is_active)
         VALUES ($1, $2, $3, true)
         ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
        [m.tenantId, m.userId, m.role]
      );
    }

    // 5. Seed Audit Log for Acme
    await client.query(
      `INSERT INTO audit_logs (tenant_id, actor_id, actor_type, action, entity_type, entity_id, diff)
       VALUES ($1, $2, 'user', 'tenant.initialized', 'tenant', $1, '{"seed": true}'::jsonb)
       ON CONFLICT DO NOTHING`,
      [acmeId, SEED_DATA.users.companyAdmin.id]
    );

    // 6. Departments
    for (const d of Object.values(SEED_DATA.departments)) {
      await client.query(
        `INSERT INTO departments (id, tenant_id, name, code)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
        [d.id, acmeId, d.name, d.code]
      );
    }

    // 7. Locations
    for (const loc of Object.values(SEED_DATA.locations)) {
      await client.query(
        `INSERT INTO locations (id, tenant_id, name, city, state_province, country, is_remote)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
        [loc.id, acmeId, loc.name, loc.city, loc.stateProvince, loc.country, loc.isRemote]
      );
    }

    // 8. Custom Field Definitions
    await client.query(
      `INSERT INTO custom_field_definitions (tenant_id, entity_type, name, key, field_type, is_required)
       VALUES ($1, 'candidate', 'Expected Salary', 'expected_salary', 'number', false),
              ($1, 'application', 'Notice Period (Weeks)', 'notice_period_weeks', 'number', false)
       ON CONFLICT (tenant_id, entity_type, key) DO NOTHING`,
      [acmeId]
    );

    // 9. Job: Senior Full Stack Engineer
    const job = SEED_DATA.jobs.seniorEng;
    await client.query(
      `INSERT INTO jobs (
         id, tenant_id, title, slug, department_id, location_id,
         employment_type, remote_policy, experience_level,
         salary_currency, salary_min, salary_max, salary_is_public,
         description_html, requirements_html, status, published_at, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, NOW(), $17)
       ON CONFLICT (tenant_id, slug) DO UPDATE SET title = EXCLUDED.title`,
      [
        job.id,
        acmeId,
        job.title,
        job.slug,
        SEED_DATA.departments.engineering.id,
        SEED_DATA.locations.remoteUS.id,
        job.employmentType,
        job.remotePolicy,
        job.experienceLevel,
        job.salaryCurrency,
        job.salaryMin,
        job.salaryMax,
        job.salaryIsPublic,
        job.descriptionHtml,
        job.requirementsHtml,
        job.status,
        SEED_DATA.users.recruiter.id,
      ]
    );

    // 10. Default Pipeline Stages for the Job
    const stages = [
      { id: '81111111-1111-4111-e111-111111111111', name: 'Sourced', order: 0, type: 'sourced', isDefault: false },
      { id: '82222222-2222-4222-e222-222222222222', name: 'Applied', order: 1, type: 'applied', isDefault: true },
      { id: '83333333-3333-4333-e333-333333333333', name: 'Screening', order: 2, type: 'screening', isDefault: false },
      { id: '84444444-4444-4444-e444-444444444444', name: 'Technical Interview', order: 3, type: 'interview', isDefault: false },
      { id: '85555555-5555-4555-e555-555555555555', name: 'Offer', order: 4, type: 'offer', isDefault: false },
      { id: '86666666-6666-4666-e666-666666666666', name: 'Hired', order: 5, type: 'hired', isDefault: false },
      { id: '87777777-7777-4777-e777-777777777777', name: 'Rejected', order: 6, type: 'rejected', isDefault: false },
    ];

    for (const s of stages) {
      await client.query(
        `INSERT INTO job_stages (id, tenant_id, job_id, name, stage_order, stage_type, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
        [s.id, acmeId, job.id, s.name, s.order, s.type, s.isDefault]
      );
    }

    // 11. Screening Questions for the Job
    await client.query(
      `INSERT INTO job_screening_questions (tenant_id, job_id, question_text, question_type, is_required, display_order)
       VALUES 
        ($1, $2, 'How many years of experience do you have with TypeScript & React?', 'numeric', true, 1),
        ($1, $2, 'Are you legally authorized to work in the United States?', 'yes_no', true, 2)
       ON CONFLICT DO NOTHING`,
      [acmeId, job.id]
    );

    // 12. Seed Candidate & Application for John Doe
    const candidateId = '91111111-1111-4111-f111-111111111111';
    await client.query(
      `INSERT INTO candidates (
        id, tenant_id, first_name, last_name, email, phone, location, tags, source, skills, employment_history, education
       )
       VALUES ($1, $2, 'John', 'Doe', 'john.doe@example.com', '+1-555-0199', 'San Francisco, CA', '["typescript", "react", "senior"]'::jsonb, 'careers_portal',
        '["TypeScript", "React", "Node.js", "PostgreSQL", "GraphQL"]'::jsonb,
        '[{"title": "Staff Engineer", "company": "Tech Leaders Inc", "startDate": "2021-01", "isCurrent": true, "description": "Led core platform engineering."}]'::jsonb,
        '[{"institution": "UC Berkeley", "degree": "B.S. Computer Science", "graduationYear": 2018}]'::jsonb
       )
       ON CONFLICT (tenant_id, email) DO UPDATE SET 
         first_name = EXCLUDED.first_name,
         skills = EXCLUDED.skills,
         employment_history = EXCLUDED.employment_history,
         education = EXCLUDED.education,
         is_merged = false,
         merged_into_candidate_id = NULL`,
      [candidateId, acmeId]
    );

    const applicationId = '92222222-2222-4222-f222-222222222222';
    await client.query(
      `INSERT INTO applications (id, tenant_id, candidate_id, job_id, current_stage_id, status, assigned_recruiter_id, version)
       VALUES ($1, $2, $3, $4, $5, 'active', $6, 1)
       ON CONFLICT (id) DO UPDATE SET 
         current_stage_id = EXCLUDED.current_stage_id,
         status = 'active',
         assigned_recruiter_id = EXCLUDED.assigned_recruiter_id,
         version = 1`,
      [applicationId, acmeId, candidateId, job.id, stages[1].id, SEED_DATA.users.recruiter.id]
    );

    // 13. Seed Resume Attachment
    const attachmentId = '93333333-3333-4333-f333-333333333333';
    await client.query(
      `INSERT INTO attachments (id, tenant_id, entity_type, entity_id, file_name, file_size_bytes, mime_type, storage_key, file_hash_sha256, virus_scan_status)
       VALUES ($1, $2, 'application', $3, 'john-doe-resume.pdf', 128450, 'application/pdf', 'resumes/c3f3e18a/john-doe-resume.pdf', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'clean')
       ON CONFLICT (id) DO NOTHING`,
      [attachmentId, acmeId, applicationId]
    );

    // 14. Seed GDPR Consent
    await client.query(
      `INSERT INTO gdpr_consents (tenant_id, candidate_id, consent_type, is_granted, consent_version, ip_address)
       VALUES ($1, $2, 'data_processing', true, 'v1.0', '127.0.0.1')
       ON CONFLICT DO NOTHING`,
      [acmeId, candidateId]
    );

    // 15. Seed Candidate Notes
    await client.query(
      `INSERT INTO candidate_notes (tenant_id, candidate_id, author_user_id, content, is_private, mentions)
       VALUES ($1, $2, $3, 'Spoke with John briefly during recruiter screen. Excellent React and TypeScript experience. Tagging @admin@acme.com for review.', false, $4::jsonb)
       ON CONFLICT DO NOTHING`,
      [acmeId, candidateId, SEED_DATA.users.recruiter.id, JSON.stringify([SEED_DATA.users.companyAdmin.id])]
    );

    // 16. Seed Candidate Activity
    await client.query(
      `INSERT INTO candidate_activity (tenant_id, candidate_id, application_id, actor_id, actor_type, action, metadata)
       VALUES 
        ($1, $2, $3, $4, 'candidate', 'application_submitted', '{"source": "careers_portal"}'::jsonb),
        ($1, $2, $3, $5, 'user', 'stage_changed', '{"fromStage": "Sourced", "toStage": "Applied"}'::jsonb)
       ON CONFLICT DO NOTHING`,
      [acmeId, candidateId, applicationId, null, SEED_DATA.users.recruiter.id]
    );

    // 17. Seed Duplicate Candidate Pair for Duplicate Detection
    const duplicateCandidateId = '94444444-4444-4444-f444-444444444444';
    await client.query(
      `INSERT INTO candidates (
        id, tenant_id, first_name, last_name, email, phone, location, tags, source, skills
       )
       VALUES ($1, $2, 'Jon', 'Doe', 'jon.doe.alt@example.com', '+1-555-0199', 'San Francisco, CA', '["react"]'::jsonb, 'referral', '["React", "JavaScript"]'::jsonb)
       ON CONFLICT (tenant_id, email) DO UPDATE SET
         is_merged = false,
         merged_into_candidate_id = NULL`,
      [duplicateCandidateId, acmeId]
    );

    await client.query(
      `INSERT INTO candidate_duplicate_matches (
        tenant_id, primary_candidate_id, duplicate_candidate_id, match_type, confidence_score, match_reasons, status
       )
       VALUES ($1, $2, $3, 'exact_phone', 95.00, '["Exact phone match (+1-555-0199)", "High fuzzy name similarity (Jon Doe vs John Doe)"]'::jsonb, 'pending')
       ON CONFLICT (tenant_id, primary_candidate_id, duplicate_candidate_id) DO UPDATE SET
         status = 'pending',
         reviewed_by = NULL,
         reviewed_at = NULL`,
      [acmeId, candidateId, duplicateCandidateId]
    );

    // 18. Seed Phase 4: Interview Rounds
    const roundId = SEED_DATA.interviews.roundTechnical.id;
    await client.query(
      `INSERT INTO interview_rounds (id, tenant_id, job_id, name, description, round_order, interview_type, default_duration_minutes, is_feedback_mandatory, evaluation_criteria)
       VALUES ($1, $2, $3, $4, 'In-depth coding, architecture and problem solving round.', 2, 'remote', 60, true, '["Technical Accuracy", "System Design", "Problem Solving", "Communication"]'::jsonb)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
      [roundId, acmeId, job.id, SEED_DATA.interviews.roundTechnical.name]
    );

    // 19. Seed Interview Kit with Questions and Version Snapshot
    const kitId = SEED_DATA.interviews.kitEngineering.id;
    await client.query(
      `INSERT INTO interview_kits (id, tenant_id, name, description, objectives, instructions, version)
       VALUES ($1, $2, $3, 'Standard evaluation kit for Full Stack Engineers', 'Evaluate technical depth in TypeScript, backend scalable systems, and architecture design.', 'Ask structured questions, evaluate against competency rubrics, and record written observations.', 1)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
      [kitId, acmeId, SEED_DATA.interviews.kitEngineering.name]
    );

    const question1Id = 'f1111111-1111-4111-b111-111111111111';
    const question2Id = 'f2222222-2222-4222-b222-222222222222';
    await client.query(
      `INSERT INTO interview_questions (id, tenant_id, kit_id, question_text, question_type, competency_category, expected_evidence, display_order, is_required)
       VALUES 
        ($1, $2, $3, 'Design an event-driven notification service handling 10k events/sec. How do you handle idempotency?', 'competency', 'technical', 'Mentions outbox pattern, unique deduplication keys, and distributed locks.', 1, true),
        ($4, $2, $3, 'Rate candidate depth in TypeScript generics and strict type-safety.', 'rating', 'technical', 'Demonstrates advanced type narrowing and utility types.', 2, true)
       ON CONFLICT (id) DO NOTHING`,
      [question1Id, acmeId, kitId, question2Id]
    );

    const kitVersionId = 'f3333333-3333-4333-b333-333333333333';
    await client.query(
      `INSERT INTO interview_kit_versions (id, tenant_id, kit_id, version, snapshot)
       VALUES ($1, $2, $3, 1, '{"name": "Full Stack Engineering Assessment Kit", "questions": [{"text": "Design an event-driven notification service", "category": "technical"}]}'::jsonb)
       ON CONFLICT (tenant_id, kit_id, version) DO NOTHING`,
      [kitVersionId, acmeId, kitId]
    );

    // 20. Seed Interview Appointment for John Doe
    const interviewId = SEED_DATA.interviews.johnDoeInterview.id;
    const now = new Date();
    const startTime = new Date(now.getTime() + 24 * 60 * 60 * 1000); // Tomorrow
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);
    const invitationToken = 'seed-john-doe-invite-token';

    await client.query(
      `INSERT INTO interviews (
        id, tenant_id, application_id, candidate_id, job_id, round_id, kit_id, kit_version_id,
        title, interview_type, status, start_time, end_time, timezone, location, invitation_token, version, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'remote', 'scheduled', $10, $11, 'UTC', 'https://meet.hiravo.com/acme-interview-123', $12, 1, $13)
       ON CONFLICT (id) DO UPDATE SET 
         status = 'scheduled',
         version = 1,
         start_time = EXCLUDED.start_time,
         end_time = EXCLUDED.end_time`,
      [
        interviewId,
        acmeId,
        applicationId,
        candidateId,
        job.id,
        roundId,
        kitId,
        kitVersionId,
        SEED_DATA.interviews.johnDoeInterview.title,
        startTime.toISOString(),
        endTime.toISOString(),
        invitationToken,
        SEED_DATA.users.recruiter.id,
      ]
    );

    // 21. Seed Interview Participants (Bob Recruiter as lead, Ian Interviewer as interviewer)
    await client.query(
      `INSERT INTO interview_participants (id, tenant_id, interview_id, user_id, role, is_required, accepted_status)
       VALUES 
        ('f4444444-4444-4444-b444-444444444444', $1, $2, $3, 'lead', true, 'accepted'),
        ('f5555555-5555-4555-b555-555555555555', $1, $2, $4, 'interviewer', true, 'pending')
       ON CONFLICT (tenant_id, interview_id, user_id) DO NOTHING`,
      [acmeId, interviewId, SEED_DATA.users.recruiter.id, SEED_DATA.users.interviewer.id]
    );

    // 22. Seed Interviewer Availability for Ian Interviewer (Mon-Fri 09:00-17:00)
    for (let day = 1; day <= 5; day++) {
      await client.query(
        `INSERT INTO interviewer_availability (tenant_id, user_id, day_of_week, start_time_minutes, end_time_minutes, timezone, is_active)
         VALUES ($1, $2, $3, 540, 1020, 'UTC', true)
         ON CONFLICT DO NOTHING`,
        [acmeId, SEED_DATA.users.interviewer.id, day]
      );
    }

    // 23. Seed Offer Template
    const offerTemplateId = SEED_DATA.offers.templateStandard.id;
    await client.query(
      `INSERT INTO offer_templates (id, tenant_id, name, description, body_html, placeholders, is_default)
       VALUES ($1, $2, $3, 'Standard executive and engineering contract template', 
               '<p>Dear {{candidate_name}},</p><p>We are pleased to offer you the position of <strong>{{position_title}}</strong> at {{company_name}} with an annual base compensation of {{salary}} {{currency}}.</p><p>Your anticipated start date is {{start_date}}.</p>', 
               '["candidate_name", "position_title", "company_name", "salary", "currency", "start_date"]'::jsonb, true)
       ON CONFLICT (id) DO NOTHING`,
      [offerTemplateId, acmeId, SEED_DATA.offers.templateStandard.name]
    );

    // 24. Seed Offer for John Doe (status: 'approved', token hash of seed token)
    const offerId = SEED_DATA.offers.johnDoeOffer.id;
    const tokenHash = crypto.createHash('sha256').update(SEED_DATA.offers.johnDoeOffer.tokenPlain).digest('hex');
    const offerStartDate = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const offerExpiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    await client.query(
      `INSERT INTO offers (
        id, tenant_id, application_id, candidate_id, job_id, department_id, location_id, reporting_manager_id,
        template_id, position_title, employment_type, start_date, base_salary, currency, pay_frequency,
        bonus_target, bonus_description, benefits_summary, probation_period_months, working_hours_per_week,
        vacation_days_per_year, status, version, invitation_token_hash, token_expires_at, expires_at, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'full_time', $11, 165000, 'USD', 'annual',
               20000, '15% performance bonus paid semi-annually', 'Comprehensive health, dental, 401(k) 4% match',
               3, 40, 25, 'approved', 1, $12, $13, $13, $14)
       ON CONFLICT (id) DO UPDATE SET
         status = 'approved',
         invitation_token_hash = EXCLUDED.invitation_token_hash,
         base_salary = EXCLUDED.base_salary,
         version = 1`,
      [
        offerId,
        acmeId,
        applicationId,
        candidateId,
        job.id,
        SEED_DATA.departments.engineering.id,
        SEED_DATA.locations.remoteUS.id,
        SEED_DATA.users.hiringManager.id,
        offerTemplateId,
        SEED_DATA.offers.johnDoeOffer.positionTitle,
        offerStartDate.toISOString(),
        tokenHash,
        offerExpiresAt.toISOString(),
        SEED_DATA.users.recruiter.id,
      ]
    );

    // 25. Seed Offer Version Snapshot & Approvals
    await client.query(
      `INSERT INTO offer_versions (id, tenant_id, offer_id, version_number, snapshot, created_by)
       VALUES ('d4444444-4444-4444-8444-444444444444', $1, $2, 1, 
               '{"positionTitle": "Senior Full Stack Engineer", "baseSalary": 165000, "currency": "USD"}'::jsonb, $3)
       ON CONFLICT (tenant_id, offer_id, version_number) DO NOTHING`,
      [acmeId, offerId, SEED_DATA.users.recruiter.id]
    );

    const approvalId = 'd5555555-5555-4555-8555-555555555555';
    await client.query(
      `INSERT INTO offer_approvals (id, tenant_id, offer_id, version_number, status)
       VALUES ($1, $2, $3, 1, 'approved')
       ON CONFLICT (id) DO NOTHING`,
      [approvalId, acmeId, offerId]
    );

    await client.query(
      `INSERT INTO offer_approval_steps (id, tenant_id, approval_id, offer_id, approver_user_id, step_order, status, decision_reason, decided_at)
       VALUES ('d6666666-6666-4666-8666-666666666666', $1, $2, $3, $4, 1, 'approved', 'Approved by hiring manager within budget', NOW())
       ON CONFLICT (id) DO NOTHING`,
      [acmeId, approvalId, offerId, SEED_DATA.users.hiringManager.id]
    );

    // 26. Seed Onboarding Template
    const onboardingTemplateId = SEED_DATA.onboarding.templateStandard.id;
    await client.query(
      `INSERT INTO onboarding_templates (id, tenant_id, name, department_id, employment_type, description)
       VALUES ($1, $2, $3, $4, 'full_time', 'Standard 14-day preboarding & onboarding checklist')
       ON CONFLICT (id) DO NOTHING`,
      [onboardingTemplateId, acmeId, SEED_DATA.onboarding.templateStandard.name, SEED_DATA.departments.engineering.id]
    );

    // 27. Seed Subscription Plans Catalog (Global)
    const starterPlanId = 'b1111111-1111-4111-8111-111111111111';
    const proPlanId = 'b2222222-2222-4222-8222-222222222222';
    const enterprisePlanId = 'b3333333-3333-4333-8333-333333333333';

    await client.query(
      `INSERT INTO subscription_plans (id, name, tier, description, currency, monthly_price_cents, annual_price_cents, trial_period_days, quotas)
       VALUES 
        ($1, 'Starter Plan', 'starter', 'Small recruiting teams launching recruitment operations', 'USD', 9900, 99000, 14, 
         '{"maxActiveJobs": 5, "maxUsers": 5, "maxStorageBytes": 10737418240, "maxMonthlyAIOperations": 200, "maxMonthlyApplications": 500, "maxMonthlyResumeParses": 200, "hasCustomDomain": false, "hasSSO": false, "hasSCIM": false, "hasWebhooks": false, "hasDeveloperApi": false}'::jsonb),
        ($2, 'Professional Plan', 'professional', 'Growing teams requiring candidate intelligence and AI workflows', 'USD', 24900, 249000, 14, 
         '{"maxActiveJobs": 20, "maxUsers": 15, "maxStorageBytes": 53687091200, "maxMonthlyAIOperations": 1000, "maxMonthlyApplications": 2500, "maxMonthlyResumeParses": 1000, "hasCustomDomain": true, "hasSSO": false, "hasSCIM": false, "hasWebhooks": true, "hasDeveloperApi": true}'::jsonb),
        ($3, 'Enterprise Plan', 'enterprise', 'Enterprise scale with custom identity, SSO, SCIM, and dedicated limits', 'USD', 79900, 799000, 30, 
         '{"maxActiveJobs": 999, "maxUsers": 999, "maxStorageBytes": 536870912000, "maxMonthlyAIOperations": 10000, "maxMonthlyApplications": 50000, "maxMonthlyResumeParses": 10000, "hasCustomDomain": true, "hasSSO": true, "hasSCIM": true, "hasWebhooks": true, "hasDeveloperApi": true}'::jsonb)
       ON CONFLICT (tier) DO UPDATE SET 
         name = EXCLUDED.name,
         monthly_price_cents = EXCLUDED.monthly_price_cents,
         quotas = EXCLUDED.quotas`,
      [starterPlanId, proPlanId, enterprisePlanId]
    );

    // 28. Seed Acme Subscription (Professional Plan Active)
    const acmeSubscriptionId = 'b4444444-4444-4444-8444-444444444444';
    await client.query(
      `INSERT INTO subscriptions (id, tenant_id, plan_id, status, billing_interval, current_period_start, current_period_end)
       VALUES ($1, $2, $3, 'active', 'month', NOW() - interval '5 days', NOW() + interval '25 days')
       ON CONFLICT (id) DO NOTHING`,
      [acmeSubscriptionId, acmeId, proPlanId]
    );

    await client.query('COMMIT');
    console.log('✅ Hiravo seed data loaded successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Seeding failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.includes('seed')) {
  runSeeds()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
