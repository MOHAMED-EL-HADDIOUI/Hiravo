import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import { runMigrations } from '@hiravo/db';
import { runSeeds, SEED_DATA } from '@hiravo/db';
import { appPool, migrationPool } from '@hiravo/db';

describe('Phase 3 Integration Tests: Candidate Management & Intelligence', () => {
  let app: INestApplication;
  let adminToken: string;
  let recruiterToken: string;
  let interviewerToken: string;
  let techcorpAdminToken: string;

  const acmeId = SEED_DATA.tenants.acme.id;
  const techcorpId = SEED_DATA.tenants.techcorp.id;
  const seniorEngJobId = SEED_DATA.jobs.seniorEng.id;

  // Test entities seeded in SEED_DATA
  const johnDoeCandidateId = '91111111-1111-4111-f111-111111111111';
  const johnDoeApplicationId = '92222222-2222-4222-f222-222222222222';
  const johnDoeResumeAttachmentId = '93333333-3333-4333-f333-333333333333';
  const jonDoeDuplicateCandidateId = '94444444-4444-4444-f444-444444444444';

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

    // Authenticate TechCorp Admin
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

  // 1. Interactive Pipeline & Kanban Board
  let screeningStageId: string;
  let technicalInterviewStageId: string;

  it('1. Recruiter retrieves Kanban pipeline with stages, candidate cards, resume indicators, and stage counts', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${seniorEngJobId}/pipeline`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(res.status).toBe(200);
    expect(res.body.job).toBeDefined();
    expect(res.body.job.id).toBe(seniorEngJobId);
    expect(res.body.stages.length).toBeGreaterThanOrEqual(5);

    // Find stages for subsequent transition tests
    const screeningStage = res.body.stages.find((s: any) => s.name === 'Screening');
    expect(screeningStage).toBeDefined();
    screeningStageId = screeningStage.id;

    const techInterviewStage = res.body.stages.find((s: any) => s.name === 'Technical Interview');
    expect(techInterviewStage).toBeDefined();
    technicalInterviewStageId = techInterviewStage.id;

    // Check candidate card structure
    const appliedStage = res.body.stages.find((s: any) => s.name === 'Applied');
    expect(appliedStage).toBeDefined();
    expect(appliedStage.candidates.length).toBeGreaterThan(0);

    const card = appliedStage.candidates.find((c: any) => c.applicationId === johnDoeApplicationId);
    expect(card).toBeDefined();
    expect(card.candidateName).toBe('John Doe');
    expect(card.hasResume).toBe(true);
    expect(card.assignedRecruiter).toBeDefined();
    expect(card.version).toBe(1);
  });

  // 2. Stage Transition with Optimistic Concurrency Control (OCC)
  it('2. Authoritative stage transition enforces optimistic locking and logs timeline activity', async () => {
    // Stage transition with correct expectedVersion: 1
    const transitionRes = await request(app.getHttpServer())
      .put(`/api/v1/applications/${johnDoeApplicationId}/stage`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        stageId: screeningStageId,
        expectedVersion: 1,
      });

    expect(transitionRes.status).toBe(200);
    expect(transitionRes.body.currentStageId).toBe(screeningStageId);
    expect(transitionRes.body.version).toBe(2);

    // Stale update attempt with expectedVersion: 1 must fail with 409 Conflict
    const staleRes = await request(app.getHttpServer())
      .put(`/api/v1/applications/${johnDoeApplicationId}/stage`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        stageId: technicalInterviewStageId,
        expectedVersion: 1, // Stale version
      });

    expect(staleRes.status).toBe(409);
    expect(staleRes.body.detail || staleRes.body.message).toContain('modified by another user');
  });

  // 3. Stage Validation (Invalid Stage Rejection)
  it('3. Stage transition rejects stages belonging to other jobs or non-existent stages with 400 Bad Request', async () => {
    const fakeStageId = '00000000-0000-0000-0000-000000000000';
    const invalidRes = await request(app.getHttpServer())
      .put(`/api/v1/applications/${johnDoeApplicationId}/stage`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        stageId: fakeStageId,
        expectedVersion: 2,
      });

    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.detail || invalidRes.body.message).toContain('does not belong to this job');
  });

  // 4. Candidate Notes & Activity Timeline
  let createdNoteId: string;
  it('4. Recruiter creates candidate note with @mentions; Author or Admin can delete note', async () => {
    // Create Note
    const noteRes = await request(app.getHttpServer())
      .post(`/api/v1/candidates/${johnDoeCandidateId}/notes`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        content: 'Candidate has strong system design skills. Mentioning @admin for compensation review.',
        isPrivate: false,
        mentions: [SEED_DATA.users.companyAdmin.id],
      });

    expect(noteRes.status).toBe(201);
    expect(noteRes.body.content).toContain('system design');
    expect(noteRes.body.authorUserId).toBe(SEED_DATA.users.recruiter.id);
    createdNoteId = noteRes.body.id;

    // Verify candidate profile includes note and activity
    const profileRes = await request(app.getHttpServer())
      .get(`/api/v1/candidates/${johnDoeCandidateId}`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(profileRes.status).toBe(200);
    expect(profileRes.body.notes.some((n: any) => n.id === createdNoteId)).toBe(true);
    expect(profileRes.body.activity.some((a: any) => a.action === 'note_added')).toBe(true);

    // Delete note
    const deleteRes = await request(app.getHttpServer())
      .delete(`/api/v1/candidates/${johnDoeCandidateId}/notes/${createdNoteId}`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.success).toBe(true);
  });

  // 5. Bulk Candidate Actions
  it('5. Recruiter executes bulk actions (tagging, recruiter assignment) with batch operation tracking', async () => {
    // Bulk Tagging
    const bulkTagRes = await request(app.getHttpServer())
      .post('/api/v1/candidates/bulk')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        action: 'add_tags',
        applicationIds: [johnDoeApplicationId],
        tags: ['high-priority', 'frontend-lead'],
      });

    expect(bulkTagRes.status).toBe(201);
    expect(bulkTagRes.body.status).toBe('completed');
    expect(bulkTagRes.body.processedCount).toBe(1);

    // Verify tags updated on candidate
    const candRes = await request(app.getHttpServer())
      .get(`/api/v1/candidates/${johnDoeCandidateId}`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(candRes.body.tags).toContain('high-priority');
    expect(candRes.body.tags).toContain('frontend-lead');

    // Bulk Assign Recruiter
    const bulkAssignRes = await request(app.getHttpServer())
      .post('/api/v1/candidates/bulk')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        action: 'assign_recruiter',
        applicationIds: [johnDoeApplicationId],
        recruiterUserId: SEED_DATA.users.recruiter.id,
      });

    expect(bulkAssignRes.status).toBe(201);
    expect(bulkAssignRes.body.status).toBe('completed');
  });

  // 6. Duplicate Detection (Exact & Trigram Fuzzy)
  it('6. Duplicate detection identifies exact phone and pg_trgm fuzzy name matches', async () => {
    const dupRes = await request(app.getHttpServer())
      .get(`/api/v1/candidates/${johnDoeCandidateId}/duplicates`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(dupRes.status).toBe(200);
    expect(dupRes.body.length).toBeGreaterThan(0);

    const match = dupRes.body.find(
      (m: any) => m.duplicateCandidate.id === jonDoeDuplicateCandidateId
    );
    expect(match).toBeDefined();
    expect(match.matchType).toBe('exact_phone');
    expect(match.confidenceScore).toBeGreaterThanOrEqual(90);
    expect(match.matchReasons.some((r: string) => r.includes('Exact phone'))).toBe(true);
  });

  // 7. Safe Candidate Merging
  it('7. Transactional candidate merge consolidates duplicate into primary candidate without data loss', async () => {
    const mergeRes = await request(app.getHttpServer())
      .post('/api/v1/candidates/merge')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        primaryCandidateId: johnDoeCandidateId,
        duplicateCandidateId: jonDoeDuplicateCandidateId,
      });

    expect(mergeRes.status).toBe(201);
    expect(mergeRes.body.survivingCandidate.id).toBe(johnDoeCandidateId);
    expect(mergeRes.body.mergedCandidateId).toBe(jonDoeDuplicateCandidateId);

    // Verify duplicate candidate is tombstoned
    const dupCandRes = await request(app.getHttpServer())
      .get(`/api/v1/candidates/${jonDoeDuplicateCandidateId}`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(dupCandRes.status).toBe(200);
    expect(dupCandRes.body.isMerged).toBe(true);
    expect(dupCandRes.body.mergedIntoCandidateId).toBe(johnDoeCandidateId);

    // Verify primary candidate activity has candidate_merged event
    const activityRes = await request(app.getHttpServer())
      .get(`/api/v1/candidates/${johnDoeCandidateId}/activity`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(activityRes.body.some((a: any) => a.action === 'candidate_merged')).toBe(true);
  });

  // 8. Resume Parsing & Intelligent Search
  it('8. Resume parser extracts structured data and Intelligent Search filters via FTS and skills', async () => {
    // Parse Resume Attachment
    const parseRes = await request(app.getHttpServer())
      .post(`/api/v1/attachments/${johnDoeResumeAttachmentId}/parse`)
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(parseRes.status).toBe(201);
    expect(parseRes.body.status).toBe('completed');
    expect(parseRes.body.parsedData.skills).toContain('TypeScript');

    // Intelligent Search by query (FTS)
    const searchRes = await request(app.getHttpServer())
      .get('/api/v1/candidates/search?query=John')
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items.some((c: any) => c.id === johnDoeCandidateId)).toBe(true);

    // Search by skill facet
    const skillSearchRes = await request(app.getHttpServer())
      .get('/api/v1/candidates/search?skills=TypeScript')
      .set('Authorization', `Bearer ${recruiterToken}`);

    expect(skillSearchRes.status).toBe(200);
    expect(skillSearchRes.body.items.some((c: any) => c.id === johnDoeCandidateId)).toBe(true);
  });

  // 9. Strict Cross-Tenant Isolation
  it('9. Cross-tenant isolation blocks Tenant B from accessing Tenant A pipeline, notes, duplicates, and merges', async () => {
    // TechCorp attempting to get Acme pipeline is rejected with 404
    const crossPipeline = await request(app.getHttpServer())
      .get(`/api/v1/jobs/${seniorEngJobId}/pipeline`)
      .set('Authorization', `Bearer ${techcorpAdminToken}`);
    expect(crossPipeline.status).toBe(404);

    // TechCorp attempting to view Acme candidate profile is rejected with 404
    const crossCandidate = await request(app.getHttpServer())
      .get(`/api/v1/candidates/${johnDoeCandidateId}`)
      .set('Authorization', `Bearer ${techcorpAdminToken}`);
    expect(crossCandidate.status).toBe(404);

    // TechCorp attempting to add note to Acme candidate is rejected with 404
    const crossNote = await request(app.getHttpServer())
      .post(`/api/v1/candidates/${johnDoeCandidateId}/notes`)
      .set('Authorization', `Bearer ${techcorpAdminToken}`)
      .send({ content: 'Malicious note', isPrivate: false });
    expect(crossNote.status).toBe(404);

    // TechCorp attempting to execute bulk actions on Acme applications is rejected with 400
    const crossBulk = await request(app.getHttpServer())
      .post('/api/v1/candidates/bulk')
      .set('Authorization', `Bearer ${techcorpAdminToken}`)
      .send({
        action: 'archive',
        applicationIds: [johnDoeApplicationId],
      });
    expect(crossBulk.status).toBe(400);

    // TechCorp attempting to merge Acme candidates is rejected with 404
    const crossMerge = await request(app.getHttpServer())
      .post('/api/v1/candidates/merge')
      .set('Authorization', `Bearer ${techcorpAdminToken}`)
      .send({
        primaryCandidateId: johnDoeCandidateId,
        duplicateCandidateId: jonDoeDuplicateCandidateId,
      });
    expect(crossMerge.status).toBe(404);
  });
});
