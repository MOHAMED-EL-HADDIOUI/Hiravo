import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { db, withTenantContext, appPool, migrationPool } from '../src/client.js';
import { runMigrations } from '../src/migrate.js';
import { runSeeds, SEED_DATA } from '../src/seed.js';
import {
  memberships,
  auditLogs,
  outboxEvents,
  processedEvents,
  jobs,
  candidates,
  applications,
  candidateNotes,
  candidateActivity,
  bulkOperations,
  candidateDuplicateMatches,
  resumeExtractions,
  candidateEmbeddings,
  interviews,
  interviewRounds,
  interviewKits,
  interviewEvaluations,
  interviewDecisions,
  offers,
  offerTemplates,
  offerApprovals,
  onboardingProcesses,
  onboardingTasks,
  aiModelConfigs,
  documentChunks,
  candidateMatchResults,
  aiConversations,
  ssoProviders,
  apiClients,
  webhookEndpoints,
  integrationConnections,
  subscriptions,
  usageRecords,
  invoices,
} from '../src/schema/index.js';
import { eq, sql } from 'drizzle-orm';
import { ROLES, hasPermission, PERMISSIONS } from '@hiravo/permissions';

describe('Mandatory Security & Isolation Integration Tests (PostgreSQL RLS)', () => {
  const acmeId = SEED_DATA.tenants.acme.id;
  const techcorpId = SEED_DATA.tenants.techcorp.id;

  beforeAll(async () => {
    // Ensure migrations and seeds run before tests
    await runMigrations();
    await runSeeds();
  });

  afterAll(async () => {
    await appPool.end();
    await migrationPool.end();
  });

  it('1. Tenant A cannot SELECT Tenant B data (Kernel RLS Enforcement)', async () => {
    // When executing under Acme tenant context:
    const acmeMembers = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(memberships);
    });

    // Every returned record MUST belong strictly to Acme
    expect(acmeMembers.length).toBeGreaterThan(0);
    expect(acmeMembers.every((m) => m.tenantId === acmeId)).toBe(true);
    expect(acmeMembers.some((m) => m.tenantId === techcorpId)).toBe(false);

    // When executing under TechCorp context:
    const techcorpMembers = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(memberships);
    });

    expect(techcorpMembers.length).toBeGreaterThan(0);
    expect(techcorpMembers.every((m) => m.tenantId === techcorpId)).toBe(true);
    expect(techcorpMembers.some((m) => m.tenantId === acmeId)).toBe(false);
  });

  it('2. Tenant A cannot INSERT records using Tenant B tenant_id (WITH CHECK Policy)', async () => {
    // Under Acme context, attempting to insert a record tagged with TechCorp tenant_id
    // must fail at the PostgreSQL kernel RLS level via WITH CHECK violation
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(auditLogs).values({
          tenantId: techcorpId, // Spoofed tenant ID
          actorId: SEED_DATA.users.recruiter.id,
          actorType: 'user',
          action: 'malicious.insert',
          entityType: 'tenant',
          entityId: techcorpId,
        });
      })
    ).rejects.toThrow();
  });

  it('3. Tenant A cannot UPDATE or DELETE Tenant B records', async () => {
    // Create an audit entry for TechCorp first (under TechCorp context)
    const testLogId = crypto.randomUUID();
    await withTenantContext(techcorpId, async (tx) => {
      await tx.insert(auditLogs).values({
        id: testLogId,
        tenantId: techcorpId,
        actorType: 'system',
        action: 'techcorp.test_event',
        entityType: 'test',
        entityId: techcorpId,
      });
    });

    // Under Acme context, attempt to update or delete TechCorp's record
    // RLS makes TechCorp records invisible to Acme, affecting 0 rows
    const updateResult = await withTenantContext(acmeId, async (tx) => {
      return await tx
        .update(auditLogs)
        .set({ action: 'tampered.action' })
        .where(eq(auditLogs.id, testLogId));
    });
    expect(updateResult.rowCount).toBe(0);

    const deleteResult = await withTenantContext(acmeId, async (tx) => {
      return await tx.delete(auditLogs).where(eq(auditLogs.id, testLogId));
    });
    expect(deleteResult.rowCount).toBe(0);

    // Verify record still exists under TechCorp
    const verifyExists = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(auditLogs).where(eq(auditLogs.id, testLogId));
    });
    expect(verifyExists.length).toBe(1);
    expect(verifyExists[0].action).toBe('techcorp.test_event');
  });

  it('4. Tenant context cannot leak between pooled connections (SET LOCAL Isolation)', async () => {
    // Acquire a single client from the pool to simulate connection reuse
    const client = await appPool.connect();

    try {
      // Transaction 1: Run for Acme
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('app.tenant_id', $1, true), set_config('app.is_super_admin', 'false', true)`,
        [acmeId]
      );
      const res1 = await client.query('SELECT tenant_id FROM memberships');
      await client.query('COMMIT');

      expect(res1.rows.every((r) => r.tenant_id === acmeId)).toBe(true);

      // Transaction 2: Run on the SAME socket without setting app.tenant_id
      // Because SET LOCAL was used, COMMIT cleared the setting.
      // Therefore, query MUST return 0 rows (fail-closed, no leak from Tx 1!)
      await client.query('BEGIN');
      const res2 = await client.query('SELECT tenant_id FROM memberships');
      await client.query('COMMIT');

      expect(res2.rows.length).toBe(0);
    } finally {
      client.release();
    }
  });

  it('5. Missing tenant context fails closed (0 rows returned by default)', async () => {
    // Querying directly without setting app.tenant_id
    const client = await appPool.connect();
    try {
      const res = await client.query('SELECT * FROM memberships');
      expect(res.rows.length).toBe(0);
    } finally {
      client.release();
    }
  });

  it('6. Invalid tenant context is rejected', async () => {
    // Passing null or empty tenantId without super admin flag throws error before DB query
    await expect(
      withTenantContext('', async (tx) => {
        return await tx.select().from(memberships);
      })
    ).rejects.toThrow(/tenantId is required/);

    await expect(
      withTenantContext(null as any, async (tx) => {
        return await tx.select().from(memberships);
      })
    ).rejects.toThrow(/tenantId is required/);
  });

  it('7. Background worker enforces tenant context requirement', async () => {
    // Simulated worker wrapper
    const processJob = async (jobPayload: { tenantId?: string; data: unknown }) => {
      if (!jobPayload.tenantId) {
        throw new Error('Dead-Letter Queue: Missing mandatory tenantId in job envelope');
      }
      return await withTenantContext(jobPayload.tenantId, async (tx) => {
        return await tx.select().from(memberships);
      });
    };

    // Fails closed if missing tenantId
    await expect(processJob({ data: { test: true } })).rejects.toThrow(/Missing mandatory tenantId/);

    // Executes successfully when valid tenantId provided
    const result = await processJob({ tenantId: acmeId, data: { test: true } });
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((r) => r.tenantId === acmeId)).toBe(true);
  });

  it('8. Duplicate outbox messages cannot produce duplicate business effects (Idempotent Consumers)', async () => {
    const eventId = crypto.randomUUID();
    const handler = 'EmailDeliveryHandler';

    // Simulated consumer handler with database deduplication
    const handleEvent = async (tenantId: string, evId: string) => {
      return await withTenantContext(tenantId, async (tx) => {
        // Attempt deduplication insert
        const dedup = await tx
          .insert(processedEvents)
          .values({
            tenantId,
            eventId: evId,
            handlerName: handler,
          })
          .onConflictDoNothing();

        if (dedup.rowCount === 0) {
          // Already processed; duplicate detected, skip side-effect
          return { processed: false, reason: 'duplicate' };
        }

        // Execute side-effect
        return { processed: true, reason: 'executed' };
      });
    };

    // First delivery: executed
    const firstDelivery = await handleEvent(acmeId, eventId);
    expect(firstDelivery.processed).toBe(true);

    // Second delivery (redelivery of identical eventId): skipped, zero duplicate side-effect!
    const secondDelivery = await handleEvent(acmeId, eventId);
    expect(secondDelivery.processed).toBe(false);
    expect(secondDelivery.reason).toBe('duplicate');
  });

  it('9. Unauthorized roles cannot access privileged operations', () => {
    // Interviewer cannot view candidate salary or manage billing
    expect(hasPermission(ROLES.INTERVIEWER, PERMISSIONS.CANDIDATES_VIEW_SALARY)).toBe(false);
    expect(hasPermission(ROLES.INTERVIEWER, PERMISSIONS.BILLING_MANAGE)).toBe(false);
    expect(hasPermission(ROLES.INTERVIEWER, PERMISSIONS.OFFERS_CREATE)).toBe(false);

    // Recruiter can view salary and create offers, but cannot manage billing or tenant settings
    expect(hasPermission(ROLES.RECRUITER, PERMISSIONS.CANDIDATES_VIEW_SALARY)).toBe(true);
    expect(hasPermission(ROLES.RECRUITER, PERMISSIONS.OFFERS_CREATE)).toBe(true);
    expect(hasPermission(ROLES.RECRUITER, PERMISSIONS.BILLING_MANAGE)).toBe(false);
    expect(hasPermission(ROLES.RECRUITER, PERMISSIONS.SETTINGS_MANAGE)).toBe(false);

    // Company Admin has full company-level permissions
    expect(hasPermission(ROLES.COMPANY_ADMIN, PERMISSIONS.BILLING_MANAGE)).toBe(true);
    expect(hasPermission(ROLES.COMPANY_ADMIN, PERMISSIONS.SETTINGS_MANAGE)).toBe(true);

    // Super Admin has all permissions
    expect(hasPermission(ROLES.SUPER_ADMIN, PERMISSIONS.BILLING_MANAGE)).toBe(true);
  });

  it('10. Tenant A cannot SELECT Tenant B jobs, candidates, or applications', async () => {
    // Under Acme context, select jobs and candidates
    const acmeJobs = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(jobs);
    });
    expect(acmeJobs.length).toBeGreaterThan(0);
    expect(acmeJobs.every((j) => j.tenantId === acmeId)).toBe(true);
    expect(acmeJobs.some((j) => j.tenantId === techcorpId)).toBe(false);

    const acmeCandidates = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(candidates);
    });
    expect(acmeCandidates.length).toBeGreaterThan(0);
    expect(acmeCandidates.every((c) => c.tenantId === acmeId)).toBe(true);
    expect(acmeCandidates.some((c) => c.tenantId === techcorpId)).toBe(false);

    // Under TechCorp context, Acme jobs & candidates are completely invisible
    const techcorpJobs = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(jobs);
    });
    expect(techcorpJobs.every((j) => j.tenantId === techcorpId)).toBe(true);
    expect(techcorpJobs.some((j) => j.tenantId === acmeId)).toBe(false);

    const techcorpCandidates = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(candidates);
    });
    expect(techcorpCandidates.every((c) => c.tenantId === techcorpId)).toBe(true);
    expect(techcorpCandidates.some((c) => c.tenantId === acmeId)).toBe(false);
  });

  it('11. Tenant A cannot INSERT jobs or candidates using Tenant B tenant_id (WITH CHECK)', async () => {
    // Under Acme context, attempt to insert job with TechCorp's tenantId
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(jobs).values({
          tenantId: techcorpId, // Spoofed tenant ID
          title: 'Illicit Engineer',
          slug: 'illicit-engineer',
          descriptionHtml: '<p>Spoofed job</p>',
        });
      })
    ).rejects.toThrow();

    // Under Acme context, attempt to insert candidate with TechCorp's tenantId
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(candidates).values({
          tenantId: techcorpId, // Spoofed tenant ID
          firstName: 'Evil',
          lastName: 'Hacker',
          email: 'evil.hacker@attacker.com',
        });
      })
    ).rejects.toThrow();
  });

  it('12. Tenant A cannot UPDATE or DELETE Tenant B jobs or candidates', async () => {
    // Create a job for TechCorp first
    const techJobId = crypto.randomUUID();
    const uniqueSlug = `techcorp-lead-architect-${crypto.randomBytes(4).toString('hex')}`;
    await withTenantContext(techcorpId, async (tx) => {
      await tx.insert(jobs).values({
        id: techJobId,
        tenantId: techcorpId,
        title: 'TechCorp Lead Architect',
        slug: uniqueSlug,
        descriptionHtml: '<p>TechCorp job</p>',
      });
    });

    // Under Acme context, attempt to update or delete TechCorp's job
    const updateRes = await withTenantContext(acmeId, async (tx) => {
      return await tx
        .update(jobs)
        .set({ title: 'Hacked Title' })
        .where(eq(jobs.id, techJobId));
    });
    expect(updateRes.rowCount).toBe(0);

    const deleteRes = await withTenantContext(acmeId, async (tx) => {
      return await tx
        .delete(jobs)
        .where(eq(jobs.id, techJobId));
    });
    expect(deleteRes.rowCount).toBe(0);

    // Verify under TechCorp context that job remains unaltered
    const techJobs = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(jobs).where(eq(jobs.id, techJobId));
    });
    expect(techJobs.length).toBe(1);
    expect(techJobs[0].title).toBe('TechCorp Lead Architect');
  });

  it('13. Phase 3 RLS: Notes, activity, bulk ops, duplicate matches, and embeddings are strictly tenant-isolated', async () => {
    // Acme can read Acme's notes and activity seeded in Phase 3
    const acmeNotes = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(candidateNotes);
    });
    expect(acmeNotes.length).toBeGreaterThan(0);
    expect(acmeNotes.every((n) => n.tenantId === acmeId)).toBe(true);

    // TechCorp context cannot see Acme's candidate notes or activity
    const techcorpNotes = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(candidateNotes);
    });
    expect(techcorpNotes.length).toBe(0);

    const techcorpActivity = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(candidateActivity);
    });
    expect(techcorpActivity.length).toBe(0);

    // Attempting to spoof insert candidateNotes under Acme for TechCorp must fail WITH CHECK policy
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(candidateNotes).values({
          tenantId: techcorpId, // Spoofed
          candidateId: crypto.randomUUID(),
          authorUserId: SEED_DATA.users.recruiter.id,
          content: 'Spoofed note',
        });
      })
    ).rejects.toThrow();

    // Attempting to spoof insert bulkOperations under Acme for TechCorp must fail WITH CHECK policy
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(bulkOperations).values({
          tenantId: techcorpId, // Spoofed
          actionType: 'reject',
          actorId: SEED_DATA.users.recruiter.id,
          status: 'pending',
        });
      })
    ).rejects.toThrow();
  });

  it('14. Phase 4 RLS: Interviews, rounds, kits, evaluations, and decisions are strictly tenant-isolated', async () => {
    // Acme can read Acme's seeded interviews, rounds, and kits
    const acmeInterviews = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(interviews);
    });
    expect(acmeInterviews.length).toBeGreaterThan(0);
    expect(acmeInterviews.every((i) => i.tenantId === acmeId)).toBe(true);

    const acmeRounds = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(interviewRounds);
    });
    expect(acmeRounds.length).toBeGreaterThan(0);
    expect(acmeRounds.every((r) => r.tenantId === acmeId)).toBe(true);

    const acmeKits = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(interviewKits);
    });
    expect(acmeKits.length).toBeGreaterThan(0);
    expect(acmeKits.every((k) => k.tenantId === acmeId)).toBe(true);

    // TechCorp context CANNOT see Acme's interviews, rounds, or kits
    const techInterviews = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(interviews);
    });
    expect(techInterviews.length).toBe(0);

    const techRounds = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(interviewRounds);
    });
    expect(techRounds.length).toBe(0);

    const techKits = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(interviewKits);
    });
    expect(techKits.length).toBe(0);

    // Attempting to spoof insert interview under Acme for TechCorp must fail RLS WITH CHECK policy
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(interviews).values({
          tenantId: techcorpId, // Spoofed
          applicationId: crypto.randomUUID(),
          title: 'Spoofed Interview',
          interviewType: 'remote',
          scheduledStartTime: new Date(),
          scheduledEndTime: new Date(Date.now() + 3600000),
          timezone: 'UTC',
        });
      })
    ).rejects.toThrow();

    // Attempting to spoof insert evaluation under Acme for TechCorp must fail RLS WITH CHECK policy
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(interviewEvaluations).values({
          tenantId: techcorpId, // Spoofed
          interviewId: acmeInterviews[0].id,
          interviewerUserId: SEED_DATA.users.recruiter.id,
          recommendation: 'hire',
          isDraft: false,
        });
      })
    ).rejects.toThrow();
  });

  it('15. Phase 5 RLS: Offers, templates, approvals, and onboarding are strictly tenant-isolated', async () => {
    // Acme can read Acme's seeded offer and template
    const acmeOffers = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(offers);
    });
    expect(acmeOffers.length).toBeGreaterThan(0);
    expect(acmeOffers.every((o) => o.tenantId === acmeId)).toBe(true);

    const acmeTemplates = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(offerTemplates);
    });
    expect(acmeTemplates.length).toBeGreaterThan(0);
    expect(acmeTemplates.every((t) => t.tenantId === acmeId)).toBe(true);

    // TechCorp CANNOT read Acme's offers or templates
    const techOffers = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(offers);
    });
    expect(techOffers.length).toBe(0);

    const techTemplates = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(offerTemplates);
    });
    expect(techTemplates.length).toBe(0);

    // Attempting to spoof insert an offer under Acme with TechCorp tenantId must fail WITH CHECK policy
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(offers).values({
          tenantId: techcorpId, // Spoofed
          applicationId: crypto.randomUUID(),
          candidateId: crypto.randomUUID(),
          jobId: crypto.randomUUID(),
          positionTitle: 'Spoofed VP Offer',
          startDate: new Date(),
          baseSalary: '200000',
          expiresAt: new Date(Date.now() + 86400000),
        });
      })
    ).rejects.toThrow();

    // Attempting to spoof insert onboarding task under Acme for TechCorp must fail WITH CHECK policy
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(onboardingTasks).values({
          tenantId: techcorpId, // Spoofed
          processId: crypto.randomUUID(),
          title: 'Spoofed Background Check',
          dueDate: new Date(),
        });
      })
    ).rejects.toThrow();
  });

  it('16. Phase 6 RLS: AI model configs, document chunks, match results, and copilot conversations are strictly tenant-isolated', async () => {
    // Acme inserts an AI model config and document chunk
    await withTenantContext(acmeId, async (tx) => {
      await tx.insert(aiModelConfigs).values({
        tenantId: acmeId,
        provider: 'mock',
        modelName: 'gpt-4o',
      }).onConflictDoNothing();
      await tx.insert(documentChunks).values({
        tenantId: acmeId,
        sourceId: crypto.randomUUID(),
        documentType: 'resume',
        chunkText: 'Senior engineer specializing in distributed systems and high-throughput pipelines',
        language: 'en',
      });
    });

    // Acme can read its own chunks and configs
    const acmeChunks = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(documentChunks);
    });
    expect(acmeChunks.length).toBeGreaterThan(0);
    expect(acmeChunks.every((c) => c.tenantId === acmeId)).toBe(true);

    // TechCorp CANNOT read Acme's chunks
    const techChunks = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(documentChunks);
    });
    expect(techChunks.length).toBe(0);

    // Cross-tenant spoof insert into ai_conversations fails with check violation
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(aiConversations).values({
          tenantId: techcorpId, // Spoofed
          userId: SEED_DATA.users.companyAdmin.id,
          title: 'Spoofed Cross-Tenant AI Chat',
        });
      })
    ).rejects.toThrow();
  });

  it('17. Phase 7 RLS: SSO providers, API clients, Webhooks, and Integration connections are strictly tenant-isolated', async () => {
    // Acme inserts an SSO provider, an API client, a Webhook endpoint, and an integration connection
    await withTenantContext(acmeId, async (tx) => {
      await tx.insert(ssoProviders).values({
        tenantId: acmeId,
        name: 'Acme Okta Workforce',
        providerType: 'oidc',
        issuer: 'https://acme.okta.com',
      }).onConflictDoNothing();
      await tx.insert(apiClients).values({
        tenantId: acmeId,
        name: 'Acme Internal HR App',
        clientId: 'client_acme_123',
        clientSecretHash: 'hash_secret_123',
        scopes: ['jobs:read', 'candidates:read'],
      }).onConflictDoNothing();
      await tx.insert(webhookEndpoints).values({
        tenantId: acmeId,
        url: 'https://webhook.site/acme-events',
        secret: 'whsec_acme_test_secret_1234567890',
        subscribedEvents: ['candidate.created', 'job.created'],
      }).onConflictDoNothing();
      await tx.insert(integrationConnections).values({
        tenantId: acmeId,
        provider: 'google_calendar',
        category: 'calendar',
        credentialsEncrypted: 'enc_token_123',
      }).onConflictDoNothing();
    });

    // Acme can read its own integrations & webhooks
    const acmeWebhooks = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(webhookEndpoints);
    });
    expect(acmeWebhooks.length).toBeGreaterThan(0);
    expect(acmeWebhooks.every((w) => w.tenantId === acmeId)).toBe(true);

    // TechCorp CANNOT read Acme's webhooks or SSO configurations
    const techWebhooks = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(webhookEndpoints);
    });
    expect(techWebhooks.length).toBe(0);

    const techSSO = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(ssoProviders);
    });
    expect(techSSO.length).toBe(0);

    // Cross-tenant spoof insert fails with RLS check violation
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(apiClients).values({
          tenantId: techcorpId, // Spoofed
          name: 'Spoofed TechCorp Client',
          clientId: 'client_spoof_456',
          clientSecretHash: 'hash_spoof',
          scopes: ['jobs:read'],
        });
      })
    ).rejects.toThrow();
  });

  it('18. Phase 8 RLS: Subscriptions, usage records, and invoices are strictly tenant-isolated', async () => {
    // Acme inserts a usage record and an invoice
    await withTenantContext(acmeId, async (tx) => {
      await tx.insert(usageRecords).values({
        tenantId: acmeId,
        meterKey: 'ai_operations',
        quantity: 42,
        billingPeriod: '2026-11',
        source: 'copilot',
        idempotencyKey: 'rls-test-usage-1',
      }).onConflictDoNothing();
      await tx.insert(invoices).values({
        tenantId: acmeId,
        invoiceNumber: 'INV-ACME-RLS-001',
        amountDueCents: 24900,
        amountPaidCents: 24900,
        status: 'paid',
        billingPeriodStart: new Date(),
        billingPeriodEnd: new Date(Date.now() + 30 * 86400000),
      }).onConflictDoNothing();
    });

    // Acme can read its own invoices
    const acmeInvoices = await withTenantContext(acmeId, async (tx) => {
      return await tx.select().from(invoices);
    });
    expect(acmeInvoices.length).toBeGreaterThan(0);
    expect(acmeInvoices.every((i) => i.tenantId === acmeId)).toBe(true);

    // TechCorp CANNOT read Acme's invoices or usage records
    const techInvoices = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(invoices);
    });
    expect(techInvoices.length).toBe(0);

    const techUsage = await withTenantContext(techcorpId, async (tx) => {
      return await tx.select().from(usageRecords);
    });
    expect(techUsage.length).toBe(0);

    // Cross-tenant spoof insert fails with RLS check violation
    await expect(
      withTenantContext(acmeId, async (tx) => {
        await tx.insert(invoices).values({
          tenantId: techcorpId, // Spoofed
          invoiceNumber: 'INV-SPOOF-001',
          amountDueCents: 1000,
          status: 'paid',
          billingPeriodStart: new Date(),
          billingPeriodEnd: new Date(),
        });
      })
    ).rejects.toThrow();
  });
});
