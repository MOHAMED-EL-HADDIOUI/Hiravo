import { Injectable } from '@nestjs/common';
import { withTenantContext, usageRecords, subscriptions, subscriptionPlans } from '@hiravo/db';
import { eq, and, sql } from 'drizzle-orm';
import { MeterKey, UsageEvent } from '@hiravo/contracts';

@Injectable()
export class UsageMeteringService {
  /**
   * Log an authoritative usage event
   */
  async recordUsage(tenantId: string, event: UsageEvent) {
    const period = new Date().toISOString().slice(0, 7); // e.g. "2026-11"

    return await withTenantContext(tenantId, async (tx) => {
      // Check idempotency key if provided
      if (event.idempotencyKey) {
        const existing = await tx
          .select()
          .from(usageRecords)
          .where(
            and(
              eq(usageRecords.tenantId, tenantId),
              eq(usageRecords.idempotencyKey, event.idempotencyKey)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          return { recorded: false, duplicate: true, record: existing[0] };
        }
      }

      const [record] = await tx
        .insert(usageRecords)
        .values({
          tenantId,
          meterKey: event.meterKey,
          quantity: event.quantity,
          billingPeriod: period,
          source: event.source,
          idempotencyKey: event.idempotencyKey || null,
          metadata: event.metadata,
        })
        .returning();

      return { recorded: true, duplicate: false, record };
    });
  }

  /**
   * Get current billing period usage summary vs plan quotas
   */
  async getUsageSummary(tenantId: string) {
    const period = new Date().toISOString().slice(0, 7);

    return await withTenantContext(tenantId, async (tx) => {
      // 1. Get plan quotas
      const [sub] = await tx
        .select({
          plan: subscriptionPlans,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
        .where(eq(subscriptions.tenantId, tenantId))
        .limit(1);

      const quotas = (sub?.plan?.quotas || {}) as Record<string, number>;

      // 2. Aggregate usage records for period
      const agg = await tx
        .select({
          meterKey: usageRecords.meterKey,
          total: sql<number>`SUM(${usageRecords.quantity})::integer`,
        })
        .from(usageRecords)
        .where(
          and(
            eq(usageRecords.tenantId, tenantId),
            eq(usageRecords.billingPeriod, period)
          )
        )
        .groupBy(usageRecords.meterKey);

      const usageMap = new Map<string, number>();
      for (const row of agg) {
        usageMap.set(row.meterKey, row.total);
      }

      const meters: MeterKey[] = [
        'active_jobs',
        'tenant_users',
        'candidate_applications',
        'resume_parses',
        'ai_operations',
        'ai_tokens',
        'storage_bytes',
        'api_requests',
        'webhook_deliveries',
      ];

      return {
        billingPeriod: period,
        planTier: sub?.plan?.tier || 'none',
        metrics: meters.map((key) => {
          const used = usageMap.get(key) || 0;
          let limit = 0;
          if (key === 'active_jobs') limit = quotas.maxActiveJobs || 0;
          else if (key === 'tenant_users') limit = quotas.maxUsers || 0;
          else if (key === 'candidate_applications') limit = quotas.maxMonthlyApplications || 0;
          else if (key === 'resume_parses') limit = quotas.maxMonthlyResumeParses || 0;
          else if (key === 'ai_operations') limit = quotas.maxMonthlyAIOperations || 0;
          else limit = 10000; // soft default for metered

          return {
            meterKey: key,
            used,
            limit,
            percentUsed: limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0,
            isExceeded: limit > 0 ? used >= limit : false,
          };
        }),
      };
    });
  }
}
