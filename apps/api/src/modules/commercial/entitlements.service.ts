import { Injectable, ForbiddenException } from '@nestjs/common';
import { withTenantContext, subscriptions, subscriptionPlans } from '@hiravo/db';
import { eq } from 'drizzle-orm';
import { PlanQuotas } from '@hiravo/contracts';

@Injectable()
export class EntitlementsService {
  /**
   * Retrieve active subscription and quotas for a tenant
   */
  async getTenantQuotas(tenantId: string): Promise<{ quotas: PlanQuotas; status: string; tier: string }> {
    return await withTenantContext(tenantId, async (tx) => {
      const [sub] = await tx
        .select({
          sub: subscriptions,
          plan: subscriptionPlans,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
        .where(eq(subscriptions.tenantId, tenantId))
        .limit(1);

      if (!sub) {
        // Default free fallback or blocked
        throw new ForbiddenException('Tenant does not have an active subscription');
      }

      const isSubActive = sub.sub.status === 'active' || sub.sub.status === 'trialing';
      if (!isSubActive) {
        throw new ForbiddenException(`Subscription is in ${sub.sub.status} state. Please update payment method.`);
      }

      return {
        quotas: sub.plan.quotas as PlanQuotas,
        status: sub.sub.status,
        tier: sub.plan.tier,
      };
    });
  }

  /**
   * Verify boolean feature flag entitlement (SSO, SCIM, Webhooks, Developer API)
   */
  async assertFeatureEntitlement(
    tenantId: string,
    featureKey: 'hasCustomDomain' | 'hasSSO' | 'hasSCIM' | 'hasWebhooks' | 'hasDeveloperApi'
  ) {
    const { quotas, tier } = await this.getTenantQuotas(tenantId);
    if (!quotas[featureKey]) {
      throw new ForbiddenException(
        `Feature '${featureKey}' is not included in the current '${tier}' subscription plan. Upgrade to unlock.`
      );
    }
    return true;
  }

  /**
   * Verify numerical quota limit before creating resource
   */
  async assertQuotaLimit(
    tenantId: string,
    quotaKey: 'maxActiveJobs' | 'maxUsers' | 'maxMonthlyAIOperations' | 'maxMonthlyApplications' | 'maxMonthlyResumeParses',
    currentCount: number
  ) {
    const { quotas, tier } = await this.getTenantQuotas(tenantId);
    const limit = quotas[quotaKey];

    if (currentCount >= limit) {
      throw new ForbiddenException(
        `Quota exceeded: '${quotaKey}' reached limit of ${limit} on the '${tier}' plan. Please upgrade your subscription.`
      );
    }
    return true;
  }
}
