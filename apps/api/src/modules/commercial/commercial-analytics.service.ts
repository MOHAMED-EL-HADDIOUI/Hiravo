import { Injectable, NotFoundException } from '@nestjs/common';
import { db, withTenantContext, tenants, subscriptions, subscriptionPlans } from '@hiravo/db';
import { eq } from 'drizzle-orm';

@Injectable()
export class CommercialAnalyticsService {
  /**
   * Super-Admin Platform Health & SaaS Commercial Metrics
   */
  async getPlatformOverview() {
    return await withTenantContext(null, async (tx) => {
      // 1. Total Tenants & Status breakdown
      const allTenants = await tx.select().from(tenants);
      const totalTenants = allTenants.length;
      const activeTenants = allTenants.filter((t) => t.status === 'active').length;
      const suspendedTenants = allTenants.filter((t) => t.status === 'suspended').length;

      // 2. Active Subscriptions & MRR
      const allSubs = await tx
        .select({
          sub: subscriptions,
          plan: subscriptionPlans,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id));

      let mrrCents = 0;
      let activeSubscriptions = 0;
      let trialSubscriptions = 0;
      const planCounts: Record<string, number> = {};

      for (const { sub, plan } of allSubs) {
        planCounts[plan.tier] = (planCounts[plan.tier] || 0) + 1;

        if (sub.status === 'active') {
          activeSubscriptions++;
          if (sub.billingInterval === 'year') {
            mrrCents += Math.round(plan.annualPriceCents / 12);
          } else {
            mrrCents += plan.monthlyPriceCents;
          }
        } else if (sub.status === 'trialing') {
          trialSubscriptions++;
        }
      }

      const arrCents = mrrCents * 12;

      return {
        tenants: {
          total: totalTenants,
          active: activeTenants,
          suspended: suspendedTenants,
        },
        subscriptions: {
          total: allSubs.length,
          active: activeSubscriptions,
          trialing: trialSubscriptions,
          byPlan: planCounts,
        },
        revenue: {
          currency: 'USD',
          mrrCents,
          arrCents,
          mrrFormatted: `$${(mrrCents / 100).toFixed(2)}`,
          arrFormatted: `$${(arrCents / 100).toFixed(2)}`,
        },
      };
    }, { isSuperAdmin: true });
  }

  /**
   * Super-Admin: Suspend or Reactivate a Tenant
   */
  async updateTenantStatus(tenantId: string, status: 'active' | 'suspended') {
    const [updated] = await db
      .update(tenants)
      .set({ status, updatedAt: new Date() })
      .where(eq(tenants.id, tenantId))
      .returning();

    if (!updated) throw new NotFoundException('Tenant not found');
    return { id: updated.id, status: updated.status };
  }
}
