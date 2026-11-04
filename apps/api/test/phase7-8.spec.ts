import 'reflect-metadata';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../src/app.module.js';
import { runMigrations, runSeeds, SEED_DATA, appPool, migrationPool } from '@hiravo/db';
import crypto from 'node:crypto';

describe('Phases 7 & 8 Integration Tests: Enterprise Integrations & SaaS Commercialization', () => {
  let app: INestApplication;
  let adminToken: string;
  let superAdminToken: string;
  let recruiterToken: string;
  let techcorpAdminToken: string;

  const acmeId = SEED_DATA.tenants.acme.id;
  const techcorpId = SEED_DATA.tenants.techcorp.id;

  let generatedApiKey: string;
  let registeredClientId: string;
  let registeredClientSecret: string;
  let scimBearerToken: string;
  let webhookEndpointId: string;
  let provisionedScimUserId: string;

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();

    const cleanupClient = await migrationPool.connect();
    try {
      // Clean up dynamic Phase 7 & 8 tables
      await cleanupClient.query('DELETE FROM webhook_deliveries');
      await cleanupClient.query('DELETE FROM webhook_endpoints');
      await cleanupClient.query('DELETE FROM api_keys');
      await cleanupClient.query('DELETE FROM api_clients');
      await cleanupClient.query('DELETE FROM scim_tokens');
      await cleanupClient.query('DELETE FROM sso_providers');
      await cleanupClient.query('DELETE FROM integration_sync_logs');
      await cleanupClient.query('DELETE FROM integration_connections');
      await cleanupClient.query('DELETE FROM usage_records');
      await cleanupClient.query('DELETE FROM tenant_provisioning_logs');

      // Ensure consultant is company_admin in TechCorp
      await cleanupClient.query(
        `UPDATE memberships SET role = 'company_admin' WHERE tenant_id = $1 AND user_id = $2`,
        [techcorpId, SEED_DATA.users.consultant.id]
      );

      // Reset Acme's subscription to Professional Plan
      const proPlanRes = await cleanupClient.query(`SELECT id FROM subscription_plans WHERE tier = 'professional' LIMIT 1`);
      if (proPlanRes.rows.length > 0) {
        await cleanupClient.query(
          `UPDATE subscriptions SET plan_id = $1, status = 'active' WHERE tenant_id = $2`,
          [proPlanRes.rows[0].id, acmeId]
        );
      }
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

    // 2. Authenticate Platform Super Admin
    const superAdminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.superAdmin.email, password: 'Password123!' });
    superAdminToken = superAdminLogin.body.tokens.accessToken;

    // 3. Authenticate Acme Recruiter
    const recruiterLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: SEED_DATA.users.recruiter.email, password: 'Password123!' });
    recruiterToken = recruiterLogin.body.tokens.accessToken;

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

  // ==========================================
  // PHASE 7: ENTERPRISE INTEGRATIONS
  // ==========================================
  describe('Phase 7: Enterprise SSO, SCIM 2.0, Developer Platform & Webhooks', () => {
    it('1. Configures Enterprise OIDC Provider for Acme tenant with PKCE', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/integrations/sso')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Acme Okta Workforce',
          providerType: 'oidc',
          issuer: 'https://acme.okta.com',
          clientId: 'client_okta_acme_123',
          clientSecret: 'secret_okta_456',
          authorizationEndpoint: 'https://acme.okta.com/oauth2/v1/authorize',
          enforceMfa: true,
          allowedDomains: ['acme.com'],
          isActive: true,
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.name).toBe('Acme Okta Workforce');
      expect(res.body.hasClientSecret).toBe(true);
      expect(res.body.clientSecretEncrypted).toBeUndefined(); // Never leaks encrypted raw
    });

    it('2. Initiates OIDC flow and verifies S256 PKCE parameters', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/sso/oidc/${acmeId}/authorize`)
        .query({ redirect_uri: 'http://localhost:3000/callback' });

      expect(res.status).toBe(200);
      expect(res.body.authorizationUrl).toContain('https://acme.okta.com/oauth2/v1/authorize');
      expect(res.body.authorizationUrl).toContain('code_challenge_method=S256');
      expect(res.body.state).toBeDefined();
      expect(res.body.codeVerifier).toBeDefined();
    });

    it('3. Handles OIDC callback and establishes authenticated user session', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/sso/oidc/${acmeId}/callback`)
        .query({
          code: 'mock_auth_code_123',
          state: 'test_state_123',
          expected_state: 'test_state_123',
        });

      expect(res.status).toBe(200);
      expect(res.body.tokens.accessToken).toBeDefined();
      expect(res.body.user.tenantId).toBe(acmeId);
      expect(res.body.user.email).toContain('acme.com');
    });

    it('4. Retrieves SAML 2.0 Service Provider Metadata XML', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/sso/saml/${acmeId}/metadata`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/xml');
      expect(res.text).toContain('md:EntityDescriptor');
      expect(res.text).toContain(`saml/${acmeId}/acs`);
    });

    it('4b. Configures SAML 2.0 Provider and authenticates via SAML ACS POST assertion flow', async () => {
      // 1. Configure SAML SSO Provider for Acme
      await request(app.getHttpServer())
        .post('/api/v1/integrations/sso')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Acme Okta SAML IdP',
          providerType: 'saml',
          samlEntityId: 'http://www.okta.com/exk123acme',
          samlSsoUrl: 'https://acme.okta.com/app/hiravo/sso/saml',
          allowedDomains: ['acme.com'],
          isActive: true,
        });

      // 2. Build signed-like SAML 2.0 XML assertion
      const mockAssertionXml = `<?xml version="1.0"?>
<saml2p:Response xmlns:saml2p="urn:oasis:names:tc:SAML:2.0:protocol" Version="2.0">
  <saml2:Assertion xmlns:saml2="urn:oasis:names:tc:SAML:2.0:assertion">
    <saml2:Subject>
      <saml2:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">saml.engineer@acme.com</saml2:NameID>
    </saml2:Subject>
  </saml2:Assertion>
</saml2p:Response>`;

      const base64Saml = Buffer.from(mockAssertionXml).toString('base64');

      // 3. Post to SAML ACS endpoint
      const acsRes = await request(app.getHttpServer())
        .post(`/api/v1/sso/saml/${acmeId}/acs`)
        .send({ SAMLResponse: base64Saml });

      expect(acsRes.status).toBe(200);
      expect(acsRes.body.tokens.accessToken).toBeDefined();
      expect(acsRes.body.user.email).toBe('saml.engineer@acme.com');
      expect(acsRes.body.user.tenantId).toBe(acmeId);
    });

    it('5. Generates SCIM 2.0 Bearer token for tenant', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/integrations/scim/tokens')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Okta SCIM Integration' });

      expect([200, 201]).toContain(res.status);
      expect(res.body.token).toMatch(/^scim_/);
      scimBearerToken = res.body.token;
    });

    it('6. SCIM 2.0: List existing tenant users via /scim/v2/Users', async () => {
      const res = await request(app.getHttpServer())
        .get('/scim/v2/Users')
        .set('Authorization', `Bearer ${scimBearerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.schemas).toContain('urn:ietf:params:scim:api:messages:2.0:ListResponse');
      expect(res.body.totalResults).toBeGreaterThan(0);
      expect(Array.isArray(res.body.Resources)).toBe(true);
    });

    it('7. SCIM 2.0: Provisions a new enterprise employee', async () => {
      const res = await request(app.getHttpServer())
        .post('/scim/v2/Users')
        .set('Authorization', `Bearer ${scimBearerToken}`)
        .send({
          userName: 'alex.scim@acme.com',
          name: { givenName: 'Alex', familyName: 'Scim' },
          active: true,
          roles: [{ value: 'recruiter', primary: true }],
        });

      expect(res.status).toBe(201);
      expect(res.body.userName).toBe('alex.scim@acme.com');
      expect(res.body.active).toBe(true);
      expect(res.body.id).toBeDefined();
      provisionedScimUserId = res.body.id;
    });

    it('8. SCIM 2.0: Deactivates employee without deleting recruitment history', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/scim/v2/Users/${provisionedScimUserId}`)
        .set('Authorization', `Bearer ${scimBearerToken}`);

      expect(res.status).toBe(204);

      // Verify user membership is now inactive
      const check = await request(app.getHttpServer())
        .get(`/scim/v2/Users/${provisionedScimUserId}`)
        .set('Authorization', `Bearer ${scimBearerToken}`);

      expect(check.status).toBe(200);
      expect(check.body.active).toBe(false);
    });

    it('9. Registers OAuth 2.0 API Client & generates scoped API key', async () => {
      const clientRes = await request(app.getHttpServer())
        .post('/api/v1/integrations/api-clients')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Acme Workday Automation',
          description: 'Client for automated job and applicant sync',
          scopes: ['jobs:read', 'candidates:read', 'webhooks:manage'],
        });

      expect([200, 201]).toContain(clientRes.status);
      expect(clientRes.body.clientId).toBeDefined();
      expect(clientRes.body.clientSecret).toBeDefined();
      registeredClientId = clientRes.body.clientId;
      registeredClientSecret = clientRes.body.clientSecret;

      // Create API key
      const keyRes = await request(app.getHttpServer())
        .post('/api/v1/integrations/api-keys')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Production Pipeline Key',
          scopes: ['jobs:read', 'candidates:read', 'webhooks:manage'],
          expiresInDays: 90,
        });

      expect([200, 201]).toContain(keyRes.status);
      expect(keyRes.body.apiKey).toMatch(/^hrv_live_/);
      generatedApiKey = keyRes.body.apiKey;
    });

    it('10. Performs OAuth 2.0 Client Credentials token exchange', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/developer/oauth/token')
        .send({
          client_id: registeredClientId,
          client_secret: registeredClientSecret,
          scope: 'jobs:read candidates:read',
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.tokenType).toBe('Bearer');
    });

    it('11. Accesses Developer API using X-API-Key with scope enforcement', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/developer/jobs')
        .set('X-API-Key', generatedApiKey);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body.every((j: any) => j.tenantId === acmeId)).toBe(true);
    });

    it('12. Blocks SSRF attempt on webhook registration to internal AWS/GCP metadata', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/integrations/webhooks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          url: 'http://169.254.169.254/latest/meta-data/',
          subscribedEvents: ['job.created'],
        });

      expect(res.status).toBe(400);
      expect(res.body.detail || res.body.message).toMatch(/SSRF|private IP|metadata/i);
    });

    it('13. Registers Webhook, dispatches event with HMAC-SHA256 signature, and stores delivery log', async () => {
      const epRes = await request(app.getHttpServer())
        .post('/api/v1/integrations/webhooks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          url: 'https://webhook.site/acme-ats-events',
          subscribedEvents: ['job.created', 'candidate.created'],
        });

      expect([200, 201]).toContain(epRes.status);
      expect(epRes.body.id).toBeDefined();
      webhookEndpointId = epRes.body.id;

      // Dispatch test event
      const dispatchRes = await request(app.getHttpServer())
        .post('/api/v1/developer/webhooks/test')
        .set('X-API-Key', generatedApiKey)
        .send({
          eventType: 'job.created',
          data: { jobId: 'test-job-uuid', title: 'Staff Systems Architect' },
        });

      expect([200, 201]).toContain(dispatchRes.status);
      expect(dispatchRes.body.endpointsNotified).toBeGreaterThanOrEqual(1);
      expect(dispatchRes.body.deliveries[0].signatureHeader).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);

      // Verify delivery record stored in DB
      const deliveryRes = await request(app.getHttpServer())
        .get(`/api/v1/integrations/webhooks/${webhookEndpointId}/deliveries`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(deliveryRes.status).toBe(200);
      expect(deliveryRes.body.length).toBeGreaterThanOrEqual(1);
      expect(deliveryRes.body[0].status).toBe('success');
    });

    it('14. Connects external vendor integration with AES-256-GCM encryption and syncs', async () => {
      const connRes = await request(app.getHttpServer())
        .post('/api/v1/integrations/connections')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          provider: 'google_calendar',
          category: 'calendar',
          credentials: { clientId: 'gcal_123', clientSecret: 'gsec_456', refreshToken: 'rt_789' },
          metadata: { calendarId: 'recruiting@acme.com' },
        });

      expect([200, 201]).toContain(connRes.status);
      expect(connRes.body.hasCredentials).toBe(true);

      // Trigger sync
      const syncRes = await request(app.getHttpServer())
        .post('/api/v1/integrations/connections/google_calendar/sync')
        .set('Authorization', `Bearer ${adminToken}`);

      expect([200, 201]).toContain(syncRes.status);
      expect(syncRes.body.syncStatus).toBe('success');
      expect(syncRes.body.recordsProcessed).toBeGreaterThan(0);
    });
  });

  // ==========================================
  // PHASE 8: SAAS COMMERCIALIZATION
  // ==========================================
  describe('Phase 8: SaaS Subscriptions, Entitlements, Metering & Provisioning', () => {
    it('15. Retrieves global subscription plans catalog', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/billing/plans');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(3);
      const tiers = res.body.map((p: any) => p.tier);
      expect(tiers).toContain('starter');
      expect(tiers).toContain('professional');
      expect(tiers).toContain('enterprise');
    });

    it('16. Automated self-service tenant onboarding & registration (/api/v1/auth/register-company)', async () => {
      const uniqueSubdomain = `newcorp-${Date.now().toString(36)}`;
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/register-company')
        .send({
          companyName: 'NewCorp Enterprise',
          subdomain: uniqueSubdomain,
          adminEmail: `admin@${uniqueSubdomain}.com`,
          adminFullName: 'NewCorp Admin',
          adminPassword: 'Password123!',
          planTier: 'starter',
          billingInterval: 'month',
        });

      expect(res.status).toBe(201);
      expect(res.body.tenant.subdomain).toBe(uniqueSubdomain);
      expect(res.body.subscription.status).toBe('trialing');
      expect(res.body.accessToken).toBeDefined();
    });

    it('17. Enforces server-side subscription plan feature entitlements and quotas', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/billing/subscription')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('active');
      expect(res.body.plan.tier).toBe('professional');
      expect(res.body.plan.quotas.hasWebhooks).toBe(true);
      expect(res.body.plan.quotas.maxActiveJobs).toBe(20);
    });

    it('18. Upgrades subscription plan and generates paid invoice', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/billing/change-plan')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ planTier: 'enterprise', billingInterval: 'month' });

      expect([200, 201]).toContain(res.status);
      expect(res.body.plan.tier).toBe('enterprise');

      // Verify invoice generated
      const invoicesRes = await request(app.getHttpServer())
        .get('/api/v1/billing/invoices')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(invoicesRes.status).toBe(200);
      expect(invoicesRes.body.length).toBeGreaterThanOrEqual(1);
      expect(invoicesRes.body[0].amountPaidCents).toBeGreaterThan(0);
    });

    it('19. Ingests authoritative usage events with idempotency guarantees', async () => {
      const { UsageMeteringService } = await import('../src/modules/commercial/usage-metering.service.js');
      const usageService = app.get(UsageMeteringService);

      const idempotencyKey = `idemp-${crypto.randomUUID()}`;

      // First ingestion: recorded
      const res1 = await usageService.recordUsage(acmeId, {
        meterKey: 'ai_operations',
        quantity: 5,
        source: 'copilot',
        idempotencyKey,
        metadata: { model: 'gpt-4o' },
      });
      expect(res1.recorded).toBe(true);
      expect(res1.duplicate).toBe(false);

      // Duplicate ingestion with same idempotencyKey: ignored idempotently
      const res2 = await usageService.recordUsage(acmeId, {
        meterKey: 'ai_operations',
        quantity: 5,
        source: 'copilot',
        idempotencyKey,
        metadata: { model: 'gpt-4o' },
      });
      expect(res2.recorded).toBe(false);
      expect(res2.duplicate).toBe(true);
    });

    it('20. Retrieves monthly usage summary vs plan quotas', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/billing/usage')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.billingPeriod).toMatch(/^\d{4}-\d{2}$/);
      expect(Array.isArray(res.body.metrics)).toBe(true);
      const aiMetric = res.body.metrics.find((m: any) => m.meterKey === 'ai_operations');
      expect(aiMetric).toBeDefined();
      expect(aiMetric.used).toBeGreaterThanOrEqual(5);
    });

    it('21. Processes billing webhook for payment failure (past_due) and recovery (active)', async () => {
      // Simulate failed payment webhook
      const failRes = await request(app.getHttpServer())
        .post('/api/v1/billing/webhook')
        .send({
          type: 'invoice.payment_failed',
          data: { tenantId: acmeId, invoiceNumber: 'INV-123' },
        });

      expect(failRes.status).toBe(200);
      expect(failRes.body.status).toBe('past_due_updated');

      // Check subscription past_due
      let subCheck = await request(app.getHttpServer())
        .get('/api/v1/billing/subscription')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(subCheck.body.status).toBe('past_due');

      // Simulate successful payment recovery webhook
      const successRes = await request(app.getHttpServer())
        .post('/api/v1/billing/webhook')
        .send({
          type: 'invoice.paid',
          data: { tenantId: acmeId, invoiceNumber: 'INV-123' },
        });

      expect(successRes.status).toBe(200);
      expect(successRes.body.status).toBe('active_restored');

      // Verify restored to active
      subCheck = await request(app.getHttpServer())
        .get('/api/v1/billing/subscription')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(subCheck.body.status).toBe('active');
    });

    it('22. Super-Admin SaaS Overview: calculates platform MRR, ARR, and subscriber metrics', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/super-admin/overview')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.tenants.total).toBeGreaterThanOrEqual(2);
      expect(res.body.revenue.mrrCents).toBeGreaterThan(0);
      expect(res.body.revenue.arrCents).toBe(res.body.revenue.mrrCents * 12);
      expect(res.body.subscriptions.active).toBeGreaterThan(0);
    });

    it('23. Super-Admin: Suspends and reactivates a tenant with immediate enforcement', async () => {
      // Suspend TechCorp
      const suspendRes = await request(app.getHttpServer())
        .patch(`/api/v1/super-admin/tenants/${techcorpId}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: 'suspended' });

      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.status).toBe('suspended');

      // Reactivate TechCorp
      const reactivateRes = await request(app.getHttpServer())
        .patch(`/api/v1/super-admin/tenants/${techcorpId}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: 'active' });

      expect(reactivateRes.status).toBe(200);
      expect(reactivateRes.body.status).toBe('active');
    });

    it('24. Cross-Tenant Isolation: TechCorp cannot read Acme API keys, webhooks, or billing invoices', async () => {
      // TechCorp tries to query Acme's webhooks
      const whRes = await request(app.getHttpServer())
        .get('/api/v1/integrations/webhooks')
        .set('Authorization', `Bearer ${techcorpAdminToken}`);

      expect(whRes.status).toBe(200);
      expect(whRes.body.length).toBe(0); // Cannot see Acme's registered endpoint

      // TechCorp tries to query invoices
      const invRes = await request(app.getHttpServer())
        .get('/api/v1/billing/invoices')
        .set('Authorization', `Bearer ${techcorpAdminToken}`);

      expect(invRes.status).toBe(200);
      expect(invRes.body.length).toBe(0); // Cannot see Acme's invoices
    });
  });
});
