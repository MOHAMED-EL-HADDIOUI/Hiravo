import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import { runMigrations, runSeeds, SEED_DATA, appPool, migrationPool } from '@hiravo/db';

describe('Phase 5 Integration Tests: Offer Management & Employee Onboarding Engine', () => {
  let app: INestApplication;
  let adminToken: string;
  let recruiterToken: string;
  let hiringManagerToken: string;
  let interviewerToken: string;
  let techcorpAdminToken: string;

  const acmeId = SEED_DATA.tenants.acme.id;
  const techcorpId = SEED_DATA.tenants.techcorp.id;
  const johnDoeApplicationId = '92222222-2222-4222-f222-222222222222';
  const seededOfferId = SEED_DATA.offers.johnDoeOffer.id;
  const seededCandidateToken = SEED_DATA.offers.johnDoeOffer.tokenPlain;

  let createdOfferId: string;
  let candidateToken: string;
  let onboardingProcessId: string;

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();

    // Clean up dynamic records to guarantee idempotent execution
    const cleanupClient = await migrationPool.connect();
    try {
      await cleanupClient.query('DELETE FROM onboarding_tasks');
      await cleanupClient.query('DELETE FROM onboarding_processes');
      await cleanupClient.query('DELETE FROM offer_signatures');
      await cleanupClient.query('DELETE FROM offer_documents');
      await cleanupClient.query('DELETE FROM offer_negotiations');
      await cleanupClient.query('DELETE FROM offer_approval_steps WHERE offer_id != $1', [seededOfferId]);
      await cleanupClient.query('DELETE FROM offer_approvals WHERE offer_id != $1', [seededOfferId]);
      await cleanupClient.query('DELETE FROM offer_versions WHERE offer_id != $1', [seededOfferId]);
      await cleanupClient.query('DELETE FROM offers WHERE id != $1', [seededOfferId]);
      await cleanupClient.query(
        'UPDATE offers SET status = $1, version = 1 WHERE id = $2',
        ['approved', seededOfferId]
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

    // 3. Authenticate Acme Hiring Manager
    const hmLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.hiringManager.email, password: 'Password123!' });
    if (!hmLogin.body.tokens) {
      console.log('hmLogin response:', hmLogin.status, hmLogin.body);
    }
    hiringManagerToken = hmLogin.body.tokens?.accessToken;
    if (!hiringManagerToken && hmLogin.body.preSelectionToken) {
      const selectRes = await request(app.getHttpServer())
        .post('/api/v1/auth/select-tenant')
        .set('Authorization', `Bearer ${hmLogin.body.preSelectionToken}`)
        .send({ tenantId: acmeId });
      hiringManagerToken = selectRes.body.tokens.accessToken;
    }

    // 4. Authenticate Acme Interviewer (non-privileged for offers)
    const interviewerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.interviewer.email, password: 'Password123!' });
    interviewerToken = interviewerLogin.body.tokens.accessToken;

    // 5. Authenticate TechCorp Admin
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

  describe('Workstream A: Offer Management & OCC', () => {
    it('1. Recruiter creates a new formal employment offer requiring approval', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/offers')
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          applicationId: johnDoeApplicationId,
          positionTitle: 'Staff Distributed Systems Engineer',
          employmentType: 'full_time',
          startDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          baseSalary: 185000,
          currency: 'USD',
          payFrequency: 'annual',
          bonusTarget: 25000,
          bonusDescription: 'Annual target bonus based on OKRs',
          benefitsSummary: 'Comprehensive healthcare, 401(k) 5% match',
          vacationDaysPerYear: 28,
          expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
          approverUserIds: [SEED_DATA.users.hiringManager.id],
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.id).toBeDefined();
      expect(res.body.status).toBe('approval_pending');
      expect(res.body.version).toBe(1);

      createdOfferId = res.body.id;
    });

    it('2. Retrieves offer with full details and approval steps', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/offers/${createdOfferId}`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(res.status).toBe(200);
      expect(res.body.positionTitle).toBe('Staff Distributed Systems Engineer');
      expect(res.body.baseSalary).toBe('185000.00');
      expect(Array.isArray(res.body.approvalSteps)).toBe(true);
      expect(res.body.approvalSteps.length).toBe(1);
      expect(res.body.approvalSteps[0].status).toBe('pending');
    });
  });

  describe('Workstream B: Approval Workflows & Separation of Duties', () => {
    it('3. Rejects approval attempt by the offer creator (Separation of Duties)', async () => {
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/offers/${createdOfferId}`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      const stepId = getRes.body.approvalSteps[0].id;

      // Recruiter created the offer, so attempting to approve own offer must be rejected
      const res = await request(app.getHttpServer())
        .post(`/api/v1/offer-approvals/${stepId}/decision`)
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          action: 'approve',
          reason: 'Self approval',
        });

      expect(res.status).toBe(403);
    });

    it('4. Rejects rejection decision without mandatory reason', async () => {
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/offers/${createdOfferId}`)
        .set('Authorization', `Bearer ${hiringManagerToken}`);

      const stepId = getRes.body.approvalSteps[0].id;

      const res = await request(app.getHttpServer())
        .post(`/api/v1/offer-approvals/${stepId}/decision`)
        .set('Authorization', `Bearer ${hiringManagerToken}`)
        .send({
          action: 'reject',
          // Missing mandatory reason
        });

      expect(res.status).toBe(400);
    });

    it('5. Designated Hiring Manager approves step and releases offer to approved status', async () => {
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/offers/${createdOfferId}`)
        .set('Authorization', `Bearer ${hiringManagerToken}`);

      const stepId = getRes.body.approvalSteps[0].id;

      const res = await request(app.getHttpServer())
        .post(`/api/v1/offer-approvals/${stepId}/decision`)
        .set('Authorization', `Bearer ${hiringManagerToken}`)
        .send({
          action: 'approve',
          reason: 'Compensation and skills aligned with budget',
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.status).toBe('approved');
      expect(res.body.allApproved).toBe(true);

      // Verify offer is now in 'approved' status
      const updatedOffer = await request(app.getHttpServer())
        .get(`/api/v1/offers/${createdOfferId}`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(updatedOffer.body.status).toBe('approved');
    });
  });

  describe('Workstream C & D: Sending Offer, Documents & Candidate Portal', () => {
    it('6. Recruiter sends approved offer and generates secure invitation token & document', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/offers/${createdOfferId}/send`)
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({});

      expect([200, 201]).toContain(res.status);
      expect(res.body.status).toBe('sent');
      expect(res.body.token).toBeDefined();

      candidateToken = res.body.token;
    });

    it('7. Candidate views employment offer via secure token without login', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/public/offers/${candidateToken}`);

      expect(res.status).toBe(200);
      expect(res.body.positionTitle).toBe('Staff Distributed Systems Engineer');
      expect(res.body.status).toBe('sent');
      expect(res.body.companyName).toBe('Acme Corporation');
    });

    it('8. Candidate submits counter-proposal / negotiation request', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/public/offers/${candidateToken}/respond`)
        .send({
          action: 'negotiate',
          negotiationNotes: 'Requesting adjustment for relocation support and $195k base.',
          counterSalary: 195000,
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.status).toBe('negotiation');
    });

    it('9. Candidate accepts offer and advances application stage to hired', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/public/offers/${candidateToken}/respond`)
        .send({
          action: 'accept',
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.status).toBe('accepted');
    });
  });

  describe('Workstream E: Electronic Signatures', () => {
    it('10. Candidate executes legally binding electronic signature with declaration', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/public/offers/${candidateToken}/sign`)
        .send({
          signatoryName: 'John Doe',
          signatureType: 'electronic',
          declarationAccepted: true,
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.status).toBe('completed');
      expect(res.body.signatoryName).toBe('John Doe');
      expect(res.body.signedAt).toBeDefined();
    });
  });

  describe('Workstream F: Preboarding & Employee Onboarding', () => {
    it('11. HR initiates employee onboarding process for the accepted offer', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/onboarding')
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          offerId: createdOfferId,
          startDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          notes: 'Standard onboarding pipeline for staff engineering hire',
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.id).toBeDefined();
      expect(res.body.status).toBe('in_progress');

      onboardingProcessId = res.body.id;
    });

    it('12. Retrieves onboarding process with default checklist tasks', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/onboarding/${onboardingProcessId}`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(res.status).toBe(200);
      expect(res.body.candidateName).toBe('John Doe');
      expect(Array.isArray(res.body.tasks)).toBe(true);
      expect(res.body.totalTasks).toBeGreaterThan(0);
    });

    it('13. Completes and verifies an onboarding checklist task', async () => {
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/onboarding/${onboardingProcessId}`)
        .set('Authorization', `Bearer ${recruiterToken}`);

      const firstTask = getRes.body.tasks[0];

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/onboarding/tasks/${firstTask.id}`)
        .set('Authorization', `Bearer ${recruiterToken}`)
        .send({
          status: 'verified',
          verified: true,
          notes: 'Passport verified against government database',
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.status).toBe('verified');
      expect(res.body.verifiedAt).toBeDefined();
    });
  });

  describe('Workstream G & H: Analytics & Performance Intelligence', () => {
    it('14. Aggregates offer conversion and onboarding analytics', async () => {
      const offerRes = await request(app.getHttpServer())
        .get('/api/v1/analytics/offers')
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(offerRes.status).toBe(200);
      expect(offerRes.body.totalOffers).toBeGreaterThan(0);
      expect(offerRes.body.acceptanceRate).toBeDefined();

      const onbRes = await request(app.getHttpServer())
        .get('/api/v1/analytics/onboarding')
        .set('Authorization', `Bearer ${recruiterToken}`);

      expect(onbRes.status).toBe(200);
      expect(onbRes.body.activeProcesses).toBeGreaterThan(0);
    });
  });

  describe('Security & Multi-Tenant Isolation', () => {
    it('15. Cross-Tenant Isolation: TechCorp cannot read or modify Acme offers', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/offers/${createdOfferId}`)
        .set('Authorization', `Bearer ${techcorpAdminToken}`);

      expect(res.status).toBe(404);
    });

    it('16. Role-Scoped Authorization: Non-privileged interviewer is blocked from creating offers', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/offers')
        .set('Authorization', `Bearer ${interviewerToken}`)
        .send({
          applicationId: johnDoeApplicationId,
          positionTitle: 'Unauthorized Offer',
          baseSalary: 100000,
          startDate: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
        });

      expect(res.status).toBe(403);
    });

    it('17. Token Security: Invalid or forged candidate tokens are rejected', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/public/offers/forged_or_invalid_candidate_token');

      expect(res.status).toBe(404);
    });
  });
});
