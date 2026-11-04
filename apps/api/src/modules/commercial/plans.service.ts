import { Injectable, NotFoundException } from '@nestjs/common';
import { db, subscriptionPlans } from '@hiravo/db';
import { eq } from 'drizzle-orm';
import { PlanTier } from '@hiravo/contracts';

@Injectable()
export class PlansService {
  /**
   * List all active subscription plans
   */
  async listPlans() {
    return await db.select().from(subscriptionPlans).where(eq(subscriptionPlans.isActive, true));
  }

  /**
   * Get plan by tier
   */
  async getPlanByTier(tier: PlanTier) {
    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.tier, tier))
      .limit(1);

    if (!plan) throw new NotFoundException(`Plan tier '${tier}' not found`);
    return plan;
  }

  /**
   * Get plan by ID
   */
  async getPlanById(planId: string) {
    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, planId))
      .limit(1);

    if (!plan) throw new NotFoundException('Subscription plan not found');
    return plan;
  }
}
