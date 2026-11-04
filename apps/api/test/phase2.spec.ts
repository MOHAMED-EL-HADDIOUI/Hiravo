import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import { runMigrations } from '@hiravo/db';
import { runSeeds, SEED_DATA } from '@hiravo/db';
import { appPool, migrationPool } from '@hiravo/db';

describe('Phase 2 Integration Tests: Jobs, Careers, Applications & Compliance', () => {
  let app: INestApplication;
  let adminToken: string;
  let recruiterToken: string;
  let interviewerToken: string;
  let techcorpAdminToken: string;

  const acmeId = SEED_DATA.tenants.acme.id;
  const techcorpId = SEED_DATA.tenants.techcorp.id;

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    // Authenticate Acme Admin
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.companyAdmin.email, password: 'Password123!' });
    adminToken = adminLogin.body.tokens.accessToken;

    // Authenticate Acme Recruiter
    const recruiterLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.recruiter.email, password: 'Password123!' });
    recruiterToken = recruiterLogin.body.tokens.accessToken;

    // Authenticate Acme Interviewer
    const interviewerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.interviewer.email, password: 'Password123!' });
    interviewerToken = interviewerLogin.body.tokens.accessToken;

    // Authenticate Consultant and select TechCorp tenant
    const consultantLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.consultant.email, password: 'Password123!' });
    const token = consultantLogin.body.tokens?.accessToken;
    const techcorpSelect = await request(app.getHttpServer())
      .post('/api/v1/auth/select-tenant')
      .set('Authorization', `Bearer ${token}`)
      .send({ tenantId: techcorpId });
    techcorpAdminToken = techcorpSelect.body.tokens.accessToken;
  });

  afterAll(async () => {
    if (app) await app.close();
    await appPool.end();
    await migrationPool.end();
  });

  // 1. Department & Location Management
  it('1. Company Admin can manage departments and locations; Interviewer is forbidden', async () => {
    // Admin creates department
    const deptRes = await request(app.getHttpServer())
      .post('/api/v1/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Data & Analytics', code: 'DATA' });
    expect(deptRes.status).toBe(201);
    expect(deptRes.body.name).toBe('Data & Analytics');

    // Admin creates location
    const locRes = await request(app.getHttpServer())
      .post('/api/v1/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'London Office', city: 'London', country: 'GB', isRemote: false });
    expect(locRes.status).toBe(201);
    expect(locRes.body.name).toBe('London Office');

    // Interviewer attempting to create department is rejected with 403 Forbidden
    const forbiddenRes = await request(app.getHttpServer())
      .post('/api/v1/departments')
      .set('Authorization', `Bearer ${interviewerToken}`)
      .send({ name: 'Unauthorized Dept' });
    expect(forbiddenRes.status).toBe(403);
  });

  // 2. Job Lifecycle: Creation, Custom Fields, Approvals & Cloning
  let createdJobId: string;
  it('2. Recruiter creates job, submits for approval, Company Admin approves to published', async () => {
    // Create Job in draft
    const jobRes = await request(app.getHttpServer())
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Backend Platform Architect',
        employmentType: 'full_time',
        remotePolicy: 'remote',
        experienceLevel: 'lead',
        salaryCurrency: 'USD',
        salaryMin: 180000,
        salaryMax: 220000,
        salaryIsPublic: true,
        descriptionHtml: '<p>Lead our high-throughput distributed ATS backend systems.</p>',
        requirementsHtml: '<p>Deep expertise in PostgreSQL, TypeScript, and distributed systems.</p>',
        customFields: { security_clearance_required: false },
        screeningQuestions: [
          {
            questionText: 'Have you built multi-tenant systems using PostgreSQL RLS?',
            questionType: 'yes_no',
            isRequired: true,
            displayOrder: 1,
          },
        ],
      });

    expect(jobRes.status).toBe(201);
    expect(jobRes.body.title).toBe('Backend Platform Architect');
    expect(jobRes.body.status).toBe('draft');
    expect(jobRes.body.slug).toBeDefined();
    createdJobId = jobRes.body.id;

    // Recruiter submits job for approval
    const submitRes = await request(app.getHttpServer())
      .post(`/api/v1/jobs/${createdJobId}/submit-approval`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ approverUserIds: [SEED_DATA.users.companyAdmin.id] });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.status).toBe('pending_approval');

    // Company Admin approves the job -> automatically transitions to published
    const approveRes = await request(app.getHttpServer())
      .post(`/api/v1/jobs/${createdJobId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'approved', comments: 'Approved. Looks great!' });
    expect(approveRes.status).toBe(201);
    expect(approveRes.body.job.status).toBe('published');
    expect(approveRes.body.job.publishedAt).toBeDefined();

    // Recruiter clones the job -> creates new draft copy
    const cloneRes = await request(app.getHttpServer())
      .post(`/api/v1/jobs/${createdJobId}/clone`)
      .set('Authorization', `Bearer ${recruiterToken}`);
    expect(cloneRes.status).toBe(201);
    expect(cloneRes.body.title).toContain('(Copy)');
    expect(cloneRes.body.status).toBe('draft');
  });

  // 3. Branded Careers Portal & Tenant Resolution
  it('3. Anonymous candidate resolves tenant by slug and domain, and searches published jobs', async () => {
    // 1. Resolve by slug 'acme'
    const slugRes = await request(app.getHttpServer())
      .get('/api/v1/public/acme');
    expect(slugRes.status).toBe(200);
    expect(slugRes.body.name).toBe('Acme Corporation');
    expect(slugRes.body.slug).toBe('acme');

    // 2. Resolve by verified custom domain 'careers.acme.com'
    const domainRes = await request(app.getHttpServer())
      .get('/api/v1/public/careers.acme.com');
    expect(domainRes.status).toBe(200);
    expect(domainRes.body.name).toBe('Acme Corporation');

    // 3. Unknown slug returns 404
    const notFoundRes = await request(app.getHttpServer())
      .get('/api/v1/public/nonexistent-company');
    expect(notFoundRes.status).toBe(404);

    // 4. List published jobs (Draft copies must NOT appear)
    const jobsRes = await request(app.getHttpServer())
      .get('/api/v1/public/acme/jobs')
      .query({ remotePolicy: 'remote' });
    expect(jobsRes.status).toBe(200);
    expect(jobsRes.body.items.length).toBeGreaterThanOrEqual(1);
    expect(jobsRes.body.items.some((j: any) => j.title === 'Backend Platform Architect')).toBe(true);

    // 5. Query published job detail
    const detailRes = await request(app.getHttpServer())
      .get('/api/v1/public/acme/jobs/senior-full-stack-engineer');
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.title).toBe('Senior Full Stack Engineer');
    expect(detailRes.body.screeningQuestions.length).toBeGreaterThan(0);
  });

  // 4. Resume Upload, Magic Bytes Validation & Virus Scanning
  let uploadedResumeId: string;
  it('4. Resume upload validates MIME, sniffs magic bytes, and scans for malware', async () => {
    // Valid PDF file buffer (%PDF-1.4 ...)
    const validPdfBuffer = Buffer.from('%PDF-1.4 sample pdf content for resume parsing verification');
    const validUpload = await request(app.getHttpServer())
      .post('/api/v1/attachments/upload-resume')
      .send({
        tenantId: acmeId,
        fileName: 'jane_candidate_resume.pdf',
        mimeType: 'application/pdf',
        contentBase64: validPdfBuffer.toString('base64'),
      });

    expect(validUpload.status).toBe(201);
    expect(validUpload.body.id).toBeDefined();
    expect(validUpload.body.virusScanStatus).toBe('clean');
    uploadedResumeId = validUpload.body.id;

    // Fake PDF: declared as application/pdf but bytes are plain text -> magic byte check fails
    const fakePdfBuffer = Buffer.from('Hello world this is not a pdf file at all');
    const fakeUpload = await request(app.getHttpServer())
      .post('/api/v1/attachments/upload-resume')
      .send({
        tenantId: acmeId,
        fileName: 'fake.pdf',
        mimeType: 'application/pdf',
        contentBase64: fakePdfBuffer.toString('base64'),
      });
    expect(fakeUpload.status).toBe(400);

    // Malware file: EICAR test signature -> rejected by antivirus
    const eicarSignature = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
    const infectedBuffer = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from(eicarSignature)]);
    const malwareUpload = await request(app.getHttpServer())
      .post('/api/v1/attachments/upload-resume')
      .send({
        tenantId: acmeId,
        fileName: 'malicious.pdf',
        mimeType: 'application/pdf',
        contentBase64: infectedBuffer.toString('base64'),
      });
    expect(malwareUpload.status).toBe(422);
  });

  // 5. Public Application Intake & GDPR Consent Recording
  let submittedApplicationId: string;
  let candidateEmail: string;
  it('5. Candidate applies to job, validates screening questions & GDPR consent', async () => {
    candidateEmail = `jane.doe.${Date.now()}@example.org`;

    // Missing mandatory GDPR consent fails
    const missingConsent = await request(app.getHttpServer())
      .post('/api/v1/public/acme/jobs/senior-full-stack-engineer/apply')
      .send({
        firstName: 'Jane',
        lastName: 'Doe',
        email: candidateEmail,
        resumeAttachmentId: uploadedResumeId,
        consent: {
          consentType: 'data_processing',
          isGranted: false, // Refused consent
          consentVersion: 'v1.0',
        },
      });
    expect(missingConsent.status).toBe(400);

    // Fetch required screening questions dynamically
    const jobDetail = await request(app.getHttpServer())
      .get('/api/v1/public/acme/jobs/senior-full-stack-engineer');
    const screeningAnswers: Record<string, any> = {};
    for (const q of jobDetail.body.screeningQuestions) {
      screeningAnswers[q.id] = q.questionType === 'numeric' ? 7 : 'yes';
    }

    // Valid application submission
    const applyRes = await request(app.getHttpServer())
      .post('/api/v1/public/acme/jobs/senior-full-stack-engineer/apply')
      .send({
        firstName: 'Jane',
        lastName: 'Doe',
        email: candidateEmail,
        phone: '+1-555-8822',
        linkedinUrl: 'https://linkedin.com/in/janedoe',
        resumeAttachmentId: uploadedResumeId,
        screeningAnswers,
        consent: {
          consentType: 'data_processing',
          isGranted: true,
          consentVersion: 'v1.0',
        },
      });

    expect(applyRes.status).toBe(201);
    expect(applyRes.body.applicationId).toBeDefined();
    expect(applyRes.body.candidateId).toBeDefined();
    submittedApplicationId = applyRes.body.applicationId;
  });

  // 6. Recruiter Pipeline Management, Stage Transitions & Private Resume Download
  it('6. Recruiter views application details, transitions stage, and gets secure presigned resume URL', async () => {
    // 1. Recruiter views application details
    const appDetailRes = await request(app.getHttpServer())
      .get(`/api/v1/applications/${submittedApplicationId}`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(appDetailRes.status).toBe(200);
    expect(appDetailRes.body.candidate.email).toBe(candidateEmail);
    expect(appDetailRes.body.currentStage.name).toBe('Applied');

    // 2. Recruiter transitions stage to Screening
    const stages = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${SEED_DATA.jobs.seniorEng.id}`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    const screeningStage = stages.body.stages.find((s: any) => s.stageType === 'screening');
    expect(screeningStage).toBeDefined();

    const transitionRes = await request(app.getHttpServer())
      .post(`/api/v1/applications/${submittedApplicationId}/transition-stage`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ stageId: screeningStage.id });

    expect(transitionRes.status).toBe(201);
    expect(transitionRes.body.currentStageId).toBe(screeningStage.id);

    // 3. Authorized user generates short-lived presigned download URL for private resume
    const downloadRes = await request(app.getHttpServer())
      .get(`/api/v1/attachments/${uploadedResumeId}/download-url`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(downloadRes.status).toBe(200);
    expect(downloadRes.body.downloadUrl).toContain('http');
    expect(downloadRes.body.expiresInSeconds).toBe(900);
  });

  // 7. Strict Cross-Tenant Isolation Enforcement
  it('7. Cross-tenant isolation: TechCorp cannot read or modify Acme jobs, applications, or attachments', async () => {
    // TechCorp recruiter attempts to read Acme's newly created job
    const techcorpJobRead = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${createdJobId}`)
      .set('Authorization', `Bearer ${techcorpAdminToken}`);
    expect(techcorpJobRead.status).toBe(404);

    // TechCorp recruiter attempts to read Acme's application
    const techcorpAppRead = await request(app.getHttpServer())
      .get(`/api/v1/applications/${submittedApplicationId}`)
      .set('Authorization', `Bearer ${techcorpAdminToken}`);
    expect(techcorpAppRead.status).toBe(404);

    // TechCorp recruiter attempts to generate download URL for Acme's resume attachment
    const techcorpAttachment = await request(app.getHttpServer())
      .get(`/api/v1/attachments/${uploadedResumeId}/download-url`)
      .set('Authorization', `Bearer ${techcorpAdminToken}`);
    expect(techcorpAttachment.status).toBe(404);
  });
});
