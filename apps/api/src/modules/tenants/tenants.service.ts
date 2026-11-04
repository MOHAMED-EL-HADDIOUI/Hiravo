import { Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { db, withTenantContext } from '@hiravo/db';
import { tenants, tenantDomains, memberships, users } from '@hiravo/db';

@Injectable()
export class TenantsService {
  async getTenantById(tenantId: string) {
    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    return tenant;
  }

  async resolveTenantBySlugOrDomain(identifier: string) {
    // 1. Check slug
    const [bySlug] = await db
      .select({
        id: tenants.id,
        slug: tenants.slug,
        name: tenants.name,
        logoUrl: tenants.logoUrl,
        settings: tenants.settings,
      })
      .from(tenants)
      .where(eq(tenants.slug, identifier.toLowerCase()))
      .limit(1);

    if (bySlug) return bySlug;

    // 2. Check verified custom domain
    const [byDomain] = await db
      .select({
        id: tenants.id,
        slug: tenants.slug,
        name: tenants.name,
        logoUrl: tenants.logoUrl,
        settings: tenants.settings,
      })
      .from(tenantDomains)
      .innerJoin(tenants, eq(tenantDomains.tenantId, tenants.id))
      .where(eq(tenantDomains.domain, identifier.toLowerCase()))
      .limit(1);

    if (byDomain) return byDomain;

    throw new NotFoundException(`Tenant could not be resolved for '${identifier}'`);
  }

  async getMembers(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      return await tx
        .select({
          membershipId: memberships.id,
          userId: users.id,
          fullName: users.fullName,
          email: users.email,
          role: memberships.role,
          isActive: memberships.isActive,
          createdAt: memberships.createdAt,
        })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(eq(memberships.tenantId, tenantId));
    });
  }
}
