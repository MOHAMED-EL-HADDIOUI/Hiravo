import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import { runMigrations, runSeeds, SEED_DATA, appPool, migrationPool } from '@hiravo/db';

describe('Phase 4 Integration Tests: Interview Management & Evaluation Engine', () => {
  let app: INestApplication;
  let adminToken: string;
  let recruiterToken: string;
  let interviewerToken: string;
  let techcorpAdminToken: string;

  const acmeId = SEED_DATA.tenants.acme.id;
  const techcorpId = SEED_DATA.tenants.techcorp.id;
  const johnDoeApplicationId = '92222222-2222-4222-f222-222222222222';
  const seededInterviewId = SEED_DATA.interviews.johnDoeInterview.id;
  const interviewerUserId = SEED_DATA.users.interviewer.id;
  const hiringManagerUserId = SEED_DATA.users.hiringManager.id;

  let createdInterviewId: string;
  let candidateToken: string;

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();

    // Clean up dynamic interview records from previous runs to ensure idempotent execution
    const cleanupClient = await migrationPool.connect();
    try {
      await cleanupClient.query('DELETE FROM interview_decisions');
      await cleanupClient.query('DELETE FROM interview_evaluation_scores');
      await cleanupClient.query('DELETE FROM interview_evaluations');
      await cleanupClient.query(
        'DELETE FROM interview_participants WHERE interview_id != $1',
        [SEED_DATA.interviews.johnDoeInterview.id]
      );
      await cleanupClient.query(
        'DELETE FROM interviews WHERE id != $1',
        [SEED_DATA.interviews.johnDoeInterview.id]
      );
      await cleanupClient.query(
        'UPDATE interviews SET status = $1, version = 1 WHERE id = $2',
        ['scheduled', SEED_DATA.interviews.johnDoeInterview.id]
      );
    } finally {
      cleanupClient.release();
    }

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    // 1. Authenticate Acme Admin
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.companyAdmin.email, password: 'Password123!' });
    adminToken = adminLogin.body.tokens.accessToken;

    // 2. Authenticate Acme Recruiter
    const recruiterLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.recruiter.email, password: 'Password123!' });
    recruiterToken = recruiterLogin.body.tokens.accessToken;

    // 3. Authenticate Acme Interviewer
    const interviewerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.interviewer.email, password: 'Password123!' });
    interviewerToken = interviewerLogin.body.tokens.accessToken;

    // 4. Authenticate TechCorp Admin
    const consultantLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.consultant.email, password: 'Password123!' });
    const cToken = consultantLogin.body.tokens?.accessToken;
    const techcorpSelect = await request(app.getHttpServer())
      .post('/api/v1/auth/select-tenant')
      .set('Authorization', `Bearer ${cToken}`)
      .send({ tenantId: techcorpId });
    techcorpAdminToken = techcorpSelect.body.tokens.accessToken;
  });

  afterAll(async () => {
    if (app) await app.close();
    await appPool.end();
    await migrationPool.end();
  });

  describe('Workstream A & B: Interview Scheduling, Rounds & Conflict Detection', () => {
    it('1. Fetches interview rounds, kits, and questions seeded for Acme', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/interview-rounds')
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].name).toBe('Technical Deep Dive');
    });

    it('2. Schedules a new panel interview for an application', async () => {
      // 2 days from now, 14:00 to 15:00 UTC
      const startTime = new Date(Date.now() + 172800000);
      startTime.setMinutes(0, 0, 0);
      const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);

      const res = await request(app.getHttpServer())
        .post('/api/v1/interviews')
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          applicationId: johnDoeApplicationId,
          title: 'System Architecture Panel',
          interviewType: 'remote',
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
          timezone: 'UTC',
          location: 'https://meet.google.com/hir-test-pan',
          meetingDetails: { url: 'https://meet.google.com/hir-test-pan' },
          participantUserIds: [interviewerUserId, hiringManagerUserId],
          leadUserId: hiringManagerUserId,
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.invitationToken).toBeDefined();
      expect(res.body.participants.length).toBe(2);

      createdInterviewId = res.body.id;
      candidateToken = res.body.invitationToken;
    });

    it('3. Rejects scheduling an overlapping interview for an already booked interviewer (Conflict Detection)', async () => {
      // Overlapping time window by 30 mins
      const startTime = new Date(Date.now() + 172800000);
      startTime.setMinutes(30, 0, 0);
      const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);

      const res = await request(app.getHttpServer())
        .post('/api/v1/interviews')
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          applicationId: johnDoeApplicationId,
          title: 'Clashing Interview Slot',
          interviewType: 'remote',
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
          timezone: 'UTC',
          participantUserIds: [interviewerUserId],
        });

      expect(res.status).toBe(409);
      expect(res.body.message || res.body.detail).toMatch(/conflict/i);
    });

    it('4. Reschedules interview with Optimistic Concurrency Control (OCC)', async () => {
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/interviews/${createdInterviewId}`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      const currentVersion = getRes.body.version;

      // First try with stale version (conflict)
      const staleRes = await request(app.getHttpServer())
        .post(`/api/v1/interviews/${createdInterviewId}/reschedule`)
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          startTime: new Date(Date.now() + 259200000).toISOString(),
          endTime: new Date(Date.now() + 259200000 + 3600000).toISOString(),
          reason: 'Interviewer requested move',
          expectedVersion: currentVersion + 999, // Stale
        });

      expect(staleRes.status).toBe(409);

      // Now with correct version
      const successRes = await request(app.getHttpServer())
        .post(`/api/v1/interviews/${createdInterviewId}/reschedule`)
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          startTime: new Date(Date.now() + 259200000).toISOString(),
          endTime: new Date(Date.now() + 259200000 + 3600000).toISOString(),
          reason: 'Interviewer requested move',
          expectedVersion: currentVersion,
        });

      if (successRes.status !== 200 && successRes.status !== 201) {
        console.error('Test 4 failure detail:', successRes.body);
      }

      expect([200, 201]).toContain(successRes.status);
      expect(successRes.body.version).toBe(currentVersion + 1);
      expect(successRes.body.status).toBe('rescheduled');
    });
  });

  describe('Workstream C & Public Candidate Interview Portal', () => {
    it('5. Allows candidate to view interview details via secure token without login', async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/public/interviews/${candidateToken}`);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(createdInterviewId);
      expect(res.body.candidateName).toBe('John Doe');
      expect(res.body.interviewType).toBe('remote');
    });

    it('6. Allows candidate to confirm attendance via secure token', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/public/interviews/${candidateToken}/confirm`)
        .send({ notes: 'Looking forward to meeting the team.' });

      expect([200, 201]).toContain(res.status);
      expect(res.body.status).toBe('confirmed');
    });

    it('7. Allows candidate to submit reschedule request via secure token', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/public/interviews/${candidateToken}/reschedule-request`)
        .send({
          reason: 'Flight delay on that day',
          preferredTimes: ['Next Tuesday at 10:00 UTC', 'Next Wednesday at 15:00 UTC'],
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.status).toBe('reschedule_requested');
    });
  });

  describe('Workstream D: Scorecards, Blind Reviews & Evaluations', () => {
    it('8. Interviewer saves draft evaluation', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/interviews/${seededInterviewId}/evaluations/draft`)
        .set('Authorization', `Bearer ${interviewerToken}`)
        .send({
          overallRecommendation: 'strong_hire',
          generalNotes: 'Draft evaluation: candidate showed exceptional clarity on system architecture.',
          strengths: 'Deep PostgreSQL knowledge, Clear communication',
          areasForImprovement: 'None observed so far',
          privateNotes: 'Interviewer private reminder: compare with candidate B',
          scores: [],
        });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe('draft');
      expect(res.body.overallRecommendation).toBe('strong_hire');
    });

    it('9. Interviewer submits final structured scorecard evaluation', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/interviews/${seededInterviewId}/evaluations`)
        .set('Authorization', `Bearer ${interviewerToken}`)
        .send({
          overallRecommendation: 'strong_hire',
          generalNotes: 'Final: Candidate excelled across system design, PostgreSQL RLS, and microservices.',
          strengths: 'Deep PostgreSQL knowledge, Clear communication, Production resilience',
          areasForImprovement: 'Higher salary requirement',
          privateNotes: 'Top 1% candidate for the lead role.',
          scores: [],
        });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe('submitted');
      expect(res.body.overallRecommendation).toBe('strong_hire');
    });

    it('10. Enforces Blind Review & Private Notes Protection', async () => {
      // Recruiter reads evaluations (recruiter has SCORECARDS_READ_ALL, so can see submitted evaluations)
      const res = await request(app.getHttpServer())
        .get(`/api/v1/interviews/${seededInterviewId}/evaluations`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      const evalItem = res.body[0];
      expect(evalItem.overallRecommendation).toBe('strong_hire');

      // Private notes must be redacted for recruiter (only author and super_admin see private notes)
      expect(evalItem.privateNotes).toBeUndefined();
    });
  });

  describe('Workstream E: Collaborative Decisions & Summary', () => {
    it('11. Aggregates interview summary and recommendation tally for the application', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/applications/${johnDoeApplicationId}/interview-summary`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(res.status).toBe(200);
      expect(res.body.candidateName).toBe('John Doe');
      expect(res.body.recommendations).toBeDefined();
      expect(res.body.recommendations.strong_hire).toBeGreaterThan(0);
    });

    it('12. Submits collaborative hiring decision (approved)', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/applications/${johnDoeApplicationId}/interview-decisions`)
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          decision: 'approved',
          decisionNotes: 'Panel unanimously agreed to offer position.',
        });

      expect(res.status).toBe(201);
      expect(res.body.decision).toBe('approved');
      expect(res.body.applicationId).toBe(johnDoeApplicationId);
    });
  });

  describe('Workstream F & Security Isolation: RFC 5545 ICS & Multi-Tenant RLS', () => {
    it('13. Generates valid RFC 5545 iCalendar (.ics) download', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/interviews/${seededInterviewId}/calendar.ics`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/calendar/);
      expect(res.text).toContain('BEGIN:VCALENDAR');
      expect(res.text).toContain('VERSION:2.0');
      expect(res.text).toContain('PRODID:-//Hiravo//ATS Interview Calendar//EN');
      expect(res.text).toContain('BEGIN:VEVENT');
      expect(res.text).toContain('SUMMARY:');
      expect(res.text).toContain('END:VEVENT');
      expect(res.text).toContain('END:VCALENDAR');
    });

    it('14. Cross-Tenant Isolation: TechCorp cannot read Acme interviews or kits', async () => {
      const getInterviewRes = await request(app.getHttpServer())
        .get(`/api/v1/interviews/${seededInterviewId}`)
        .set('Authorization', `Bearer ${techcorpAdminToken}`);

      expect(getInterviewRes.status).toBe(404);

      const getRoundsRes = await request(app.getHttpServer())
        .get('/api/v1/interview-rounds')
        .set('Authorization', `Bearer ${techcorpAdminToken}`);

      expect(getRoundsRes.status).toBe(200);
      // TechCorp should see zero rounds since none seeded for TechCorp
      expect(getRoundsRes.body.length).toBe(0);
    });

    it('15. Role-Scoped Authorization: Unassigned interviewer cannot schedule interviews or read unauthorized records', async () => {
      // Role interviewer does NOT have INTERVIEWS_SCHEDULE
      const createRes = await request(app.getHttpServer())
        .post('/api/v1/interviews')
        .set('Authorization', `Bearer ${interviewerToken}`)
        .send({
          applicationId: johnDoeApplicationId,
          title: 'Unauthorized Interview',
          interviewType: 'remote',
          startTime: new Date().toISOString(),
          endTime: new Date(Date.now() + 3600000).toISOString(),
          timezone: 'UTC',
          participantUserIds: [interviewerUserId],
        });

      expect(createRes.status).toBe(403);
    });
  });
});
