import { Injectable, BadRequestException, ConflictException } from '@nestjs/common';
import { db, withTenantContext, tenants, users, memberships, subscriptions, subscriptionPlans, departments, tenantProvisioningLogs } from '@hiravo/db';
import { eq } from 'drizzle-orm';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { TenantProvisionRequest, TenantProvisionRequestSchema } from '@hiravo/contracts';

@Injectable()
export class TenantProvisioningService {
  private readonly jwtSecret = process.env.JWT_SECRET || 'hiravo-super-secret-jwt-key-for-dev-and-testing-only!';

  /**
   * Provision a complete new customer tenant and initial administrator
   */
  async provisionTenant(dto: TenantProvisionRequest) {
    const validated = TenantProvisionRequestSchema.parse(dto);

    // 1. Check if subdomain already taken
    const existing = await db
      .select()
      .from(tenants)
      .where(eq(tenants.slug, validated.subdomain.toLowerCase()))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException(`Subdomain '${validated.subdomain}' is already taken`);
    }

    // 2. Find selected plan
    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.tier, validated.planTier))
      .limit(1);

    if (!plan) throw new BadRequestException(`Plan tier '${validated.planTier}' is invalid`);

    const tenantId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const passwordHash = await argon2.hash(validated.adminPassword);

    // 3. Create Tenant & User
    const [tenant] = await db
      .insert(tenants)
      .values({
        id: tenantId,
        name: validated.companyName,
        slug: validated.subdomain.toLowerCase(),
        status: 'active',
      })
      .returning();

    // Check if user email already exists globally
    let [adminUser] = await db.select().from(users).where(eq(users.email, validated.adminEmail)).limit(1);
    if (!adminUser) {
      [adminUser] = await db
        .insert(users)
        .values({
          id: userId,
          email: validated.adminEmail,
          fullName: validated.adminFullName,
          passwordHash,
        })
        .returning();
    }

    // 4. In tenant context: setup membership, subscription, default department, and provisioning log
    await withTenantContext(tenantId, async (tx) => {
      // Membership as company_admin
      await tx.insert(memberships).values({
        tenantId,
        userId: adminUser.id,
        role: 'company_admin',
        isActive: true,
      });

      // Subscription (trialing for trial period days)
      const trialDays = plan.trialPeriodDays || 14;
      const periodEnd = new Date(Date.now() + trialDays * 86400000);

      await tx.insert(subscriptions).values({
        tenantId,
        planId: plan.id,
        status: 'trialing',
        billingInterval: validated.billingInterval,
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd,
        trialEnd: periodEnd,
      });

      // Default Engineering Department
      await tx.insert(departments).values({
        tenantId,
        name: 'General & Administrative',
      });

      // Provisioning Audit Log
      await tx.insert(tenantProvisioningLogs).values({
        tenantId,
        status: 'completed',
        step: 'tenant_onboarding_completed',
      });
    });

    // 5. Issue JWT Session Token for immediate login
    const accessToken = jwt.sign(
      {
        sub: adminUser.id,
        email: adminUser.email,
        tenantId,
        role: 'company_admin',
        isPlatformSuperAdmin: false,
      },
      this.jwtSecret,
      { expiresIn: '1h' }
    );

    return {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        subdomain: tenant.slug,
      },
      admin: {
        id: adminUser.id,
        email: adminUser.email,
        fullName: adminUser.fullName,
      },
      subscription: {
        planTier: plan.tier,
        status: 'trialing',
      },
      accessToken,
    };
  }
}
