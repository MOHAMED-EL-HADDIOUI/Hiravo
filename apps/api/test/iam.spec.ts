import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import { runMigrations } from '@hiravo/db';
import { runSeeds, SEED_DATA } from '@hiravo/db';
import { appPool, migrationPool } from '@hiravo/db';
import { authenticator } from 'otplib';

describe('IAM & Authentication Integration Tests', () => {
  let app: INestApplication;

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    await appPool.end();
    await migrationPool.end();
  });

  it('1. Register new company & admin -> returns user profile and active tenant', async () => {
    const timestamp = Date.now();
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `founder_${timestamp}@startup.io`,
        password: 'ValidPassword123!',
        fullName: 'Jane Founder',
        tenantName: 'Startup Innovators',
        tenantSlug: `startup-${timestamp}`,
      });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(`founder_${timestamp}@startup.io`);
    expect(res.body.activeTenant.tenantName).toBe('Startup Innovators');
    expect(res.body.activeTenant.role).toBe('company_admin');
    expect(res.body.tokens.accessToken).toBeDefined();
    expect(res.body.tokens.refreshToken).toBeDefined();
  });

  it('2. Prevent duplicate email registration -> returns 409 Conflict', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: SEED_DATA.users.companyAdmin.email,
        password: 'Password123!',
        fullName: 'Alice Duplicate',
      });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
  });

  it('3. Login with valid credentials -> returns active tenant and tokens', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: SEED_DATA.users.companyAdmin.email,
        password: 'Password123!',
      });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(SEED_DATA.users.companyAdmin.email);
    expect(res.body.activeTenant.tenantId).toBe(SEED_DATA.tenants.acme.id);
    expect(res.body.tokens.accessToken).toBeDefined();
  });

  it('4. Login with invalid password -> returns 401 Unauthorized', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: SEED_DATA.users.companyAdmin.email,
        password: 'WrongPassword!',
      });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('5. Multi-tenant user login & tenant selection flow', async () => {
    // Consultant belongs to both Acme and TechCorp
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: SEED_DATA.users.consultant.email,
        password: 'Password123!',
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.availableTenants.length).toBe(2);

    // Select TechCorp tenant
    const token = loginRes.body.tokens?.accessToken;
    // Or login with single membership selection
    const selectRes = await request(app.getHttpServer())
      .post('/api/v1/auth/select-tenant')
      .set('Authorization', `Bearer ${token || ''}`)
      .send({
        tenantId: SEED_DATA.tenants.techcorp.id,
      });

    expect(selectRes.status).toBe(200);
    expect(selectRes.body.activeTenant.tenantId).toBe(SEED_DATA.tenants.techcorp.id);
    expect(selectRes.body.tokens.accessToken).toBeDefined();
  });

  it('6. Rotating refresh tokens -> old refresh token cannot be reused', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: SEED_DATA.users.recruiter.email,
        password: 'Password123!',
      });

    const oldRefreshToken = loginRes.body.tokens.refreshToken;

    // Use refresh token once
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefreshToken });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeDefined();
    expect(refreshRes.body.refreshToken).toBeDefined();
    expect(refreshRes.body.refreshToken).not.toBe(oldRefreshToken);

    // Replay old refresh token -> must fail
    const replayRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefreshToken });

    expect(replayRes.status).toBe(401);
  });

  it('7. TOTP MFA flow: setup, verify, and enforce MFA challenge on login', async () => {
    const timestamp = Date.now();
    // Register a dedicated user for MFA testing to guarantee clean state
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: `mfa_user_${timestamp}@example.com`,
        password: 'Password123!',
        fullName: 'MFA Tester',
        tenantName: `MFA Tenant ${timestamp}`,
        tenantSlug: `mfa-tenant-${timestamp}`,
      });

    const token = regRes.body.tokens.accessToken;
    const email = `mfa_user_${timestamp}@example.com`;

    // 1. Setup MFA
    const setupRes = await request(app.getHttpServer())
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${token}`)
      .send();

    expect(setupRes.status).toBe(201);
    expect(setupRes.body.secret).toBeDefined();
    expect(setupRes.body.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

    const secret = setupRes.body.secret;
    const currentCode = authenticator.generate(secret);

    // 2. Verify MFA
    const verifyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/mfa/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ totpCode: currentCode });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.success).toBe(true);

    // 3. Login without TOTP code -> returns mfaRequired
    const promptRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email,
        password: 'Password123!',
      });

    expect(promptRes.status).toBe(200);
    expect(promptRes.body.mfaRequired).toBe(true);

    // 4. Login with valid TOTP code -> succeeds with full session
    const validMfaCode = authenticator.generate(secret);
    const mfaLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email,
        password: 'Password123!',
        totpCode: validMfaCode,
      });

    expect(mfaLoginRes.status).toBe(200);
    expect(mfaLoginRes.body.tokens.accessToken).toBeDefined();
  });

  it('8. Audit Log queries: Company Admin can read, Interviewer is forbidden', async () => {
    // 1. Login as Company Admin (has audit:read)
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: SEED_DATA.users.companyAdmin.email,
        password: 'Password123!',
      });
    const adminToken = adminLogin.body.tokens.accessToken;

    const adminAuditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(adminAuditRes.status).toBe(200);
    expect(Array.isArray(adminAuditRes.body.data)).toBe(true);
    expect(adminAuditRes.body.data.length).toBeGreaterThan(0);

    // 2. Login as Interviewer (lacks audit:read)
    const interviewerLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: SEED_DATA.users.interviewer.email,
        password: 'Password123!',
      });
    const interviewerToken = interviewerLogin.body.tokens.accessToken;

    const interviewerAuditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${interviewerToken}`);

    expect(interviewerAuditRes.status).toBe(403);
    expect(interviewerAuditRes.body.code).toBe('FORBIDDEN');
  });
});
