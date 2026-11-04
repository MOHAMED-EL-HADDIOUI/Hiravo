import { Injectable, NotFoundException } from '@nestjs/common';
import { withTenantContext, subscriptions, subscriptionPlans, invoices, auditLogs } from '@hiravo/db';
import { eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import { PlanTier, BillingInterval } from '@hiravo/contracts';

@Injectable()
export class SubscriptionsService {
  /**
   * Get current subscription details for tenant
   */
  async getCurrentSubscription(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [record] = await tx
        .select({
          sub: subscriptions,
          plan: subscriptionPlans,
        })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
        .where(eq(subscriptions.tenantId, tenantId))
        .limit(1);

      if (!record) return null;

      return {
        ...record.sub,
        plan: record.plan,
      };
    });
  }

  /**
   * Change / Upgrade subscription plan
   */
  async changePlan(tenantId: string, newPlanTier: PlanTier, interval: BillingInterval = 'month') {
    return await withTenantContext(tenantId, async (tx) => {
      const [newPlan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.tier, newPlanTier))
        .limit(1);

      if (!newPlan) throw new NotFoundException(`Plan '${newPlanTier}' does not exist`);

      const [currentSub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.tenantId, tenantId))
        .limit(1);

      if (!currentSub) throw new NotFoundException('Subscription not found');

      const days = interval === 'year' ? 365 : 30;
      const periodEnd = new Date(Date.now() + days * 86400000);

      const [updatedSub] = await tx
        .update(subscriptions)
        .set({
          planId: newPlan.id,
          status: 'active',
          billingInterval: interval,
          currentPeriodStart: new Date(),
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.id, currentSub.id))
        .returning();

      // Generate invoice for plan change
      const amountDueCents = interval === 'year' ? newPlan.annualPriceCents : newPlan.monthlyPriceCents;
      const invoiceNumber = `INV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      await tx.insert(invoices).values({
        tenantId,
        subscriptionId: updatedSub.id,
        invoiceNumber,
        amountDueCents,
        amountPaidCents: amountDueCents,
        currency: newPlan.currency,
        status: 'paid',
        billingPeriodStart: new Date(),
        billingPeriodEnd: periodEnd,
        paidAt: new Date(),
      });

      // Audit log subscription change
      await tx.insert(auditLogs).values({
        tenantId,
        actorType: 'user',
        action: 'subscription.plan_changed',
        entityType: 'subscription',
        entityId: updatedSub.id,
        diff: { after: { oldPlanId: currentSub.planId, newPlanId: newPlan.id, tier: newPlanTier } },
      });

      return {
        subscription: updatedSub,
        plan: newPlan,
      };
    });
  }

  /**
   * Cancel subscription at period end
   */
  async cancelSubscription(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [sub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.tenantId, tenantId))
        .limit(1);

      if (!sub) throw new NotFoundException('Subscription not found');

      const [updated] = await tx
        .update(subscriptions)
        .set({
          cancelAtPeriodEnd: true,
          status: 'cancel_at_period_end',
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.id, sub.id))
        .returning();

      return updated;
    });
  }

  /**
   * List invoices for tenant
   */
  async listInvoices(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      return await tx.select().from(invoices).where(eq(invoices.tenantId, tenantId));
    });
  }

  /**
   * Handle billing webhook from Stripe or sandbox provider
   */
  async handleBillingWebhook(event: { type: string; data: { tenantId: string; invoiceNumber?: string; status?: string } }) {
    const { type } = event;
    const tenantId = event.data?.tenantId;
    if (!tenantId) return { received: false, error: 'Missing tenantId' };

    if (type === 'invoice.payment_failed') {
      return await withTenantContext(tenantId, async (tx) => {
        await tx
          .update(subscriptions)
          .set({ status: 'past_due', updatedAt: new Date() })
          .where(eq(subscriptions.tenantId, tenantId));

        return { status: 'past_due_updated' };
      });
    }

    if (type === 'invoice.paid') {
      return await withTenantContext(tenantId, async (tx) => {
        await tx
          .update(subscriptions)
          .set({ status: 'active', updatedAt: new Date() })
          .where(eq(subscriptions.tenantId, tenantId));

        return { status: 'active_restored' };
      });
    }

    return { received: true };
  }
}
