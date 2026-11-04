import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { withTenantContext, scimTokens, users, memberships, auditLogs } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import { ScimUserSchema } from '@hiravo/contracts';
import { hashSecret } from './crypto.helper.js';

@Injectable()
export class ScimService {
  /**
   * Create or rotate SCIM Bearer Token for Tenant
   */
  async generateScimToken(tenantId: string, name: string) {
    const rawToken = `scim_${crypto.randomBytes(32).toString('hex')}`;
    const tokenHash = hashSecret(rawToken);

    await withTenantContext(tenantId, async (tx) => {
      await tx.insert(scimTokens).values({
        tenantId,
        name,
        tokenHash,
        isActive: true,
      });
    });

    return { token: rawToken, name };
  }

  /**
   * Validate SCIM Bearer token from incoming Authorization header
   */
  async validateScimToken(rawToken: string): Promise<string> {
    const tokenHash = hashSecret(rawToken);

    return await withTenantContext(null, async (tx) => {
      const [tokenRecord] = await tx
        .select()
        .from(scimTokens)
        .where(and(eq(scimTokens.tokenHash, tokenHash), eq(scimTokens.isActive, true)))
        .limit(1);

      if (!tokenRecord) {
        throw new UnauthorizedException('Invalid or expired SCIM Bearer token');
      }

      await tx
        .update(scimTokens)
        .set({ lastUsedAt: new Date() })
        .where(eq(scimTokens.id, tokenRecord.id));

      return tokenRecord.tenantId;
    }, { isSuperAdmin: true });
  }

  /**
   * SCIM 2.0: List Users (RFC 7644)
   */
  async listUsers(tenantId: string, startIndex = 1, count = 50) {
    return await withTenantContext(tenantId, async (tx) => {
      const tenantMemberships = await tx
        .select({
          user: users,
          membership: memberships,
        })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(eq(memberships.tenantId, tenantId))
        .limit(count)
        .offset(startIndex - 1);

      const resources = tenantMemberships.map(({ user, membership }) => ({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        id: user.id,
        userName: user.email,
        name: {
          formatted: user.fullName,
          familyName: user.fullName.split(' ').slice(1).join(' ') || 'User',
          givenName: user.fullName.split(' ')[0] || 'User',
        },
        emails: [{ value: user.email, primary: true }],
        active: membership.isActive,
        roles: [{ value: membership.role, primary: true }],
        meta: {
          resourceType: 'User',
          created: user.createdAt,
          updated: user.updatedAt,
        },
      }));

      return {
        schemas: ['urn:ietf:params:scim:api:messages:2.0:ListResponse'],
        totalResults: resources.length,
        startIndex,
        itemsPerPage: count,
        Resources: resources,
      };
    });
  }

  /**
   * SCIM 2.0: Get User by ID
   */
  async getUser(tenantId: string, userId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [res] = await tx
        .select({
          user: users,
          membership: memberships,
        })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(and(eq(memberships.tenantId, tenantId), eq(users.id, userId)))
        .limit(1);

      if (!res) throw new NotFoundException('User not found in tenant');

      return {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        id: res.user.id,
        userName: res.user.email,
        name: {
          formatted: res.user.fullName,
          givenName: res.user.fullName.split(' ')[0] || 'User',
          familyName: res.user.fullName.split(' ').slice(1).join(' ') || 'User',
        },
        emails: [{ value: res.user.email, primary: true }],
        active: res.membership.isActive,
        roles: [{ value: res.membership.role, primary: true }],
        meta: {
          resourceType: 'User',
          created: res.user.createdAt,
          updated: res.user.updatedAt,
        },
      };
    });
  }

  /**
   * SCIM 2.0: Create User (Provisioning)
   */
  async createUser(tenantId: string, payload: unknown) {
    const dto = ScimUserSchema.parse(payload);
    const fullName = dto.name?.formatted || 
      `${dto.name?.givenName || ''} ${dto.name?.familyName || ''}`.trim() || 
      dto.userName;

    return await withTenantContext(tenantId, async (tx) => {
      let [user] = await tx.select().from(users).where(eq(users.email, dto.userName)).limit(1);

      if (!user) {
        [user] = await tx
          .insert(users)
          .values({
            email: dto.userName,
            fullName,
            passwordHash: 'SCIM_MANAGED_AUTHENTICATION_NO_PASSWORD',
          })
          .returning();
      }

      const role = dto.roles?.[0]?.value || 'recruiter';

      const [membership] = await tx
        .insert(memberships)
        .values({
          tenantId,
          userId: user.id,
          role: role as any,
          isActive: dto.active ?? true,
        })
        .onConflictDoUpdate({
          target: [memberships.tenantId, memberships.userId],
          set: {
            role: role as any,
            isActive: dto.active ?? true,
          },
        })
        .returning();

      // Log SCIM provisioning audit event
      await tx.insert(auditLogs).values({
        tenantId,
        actorId: user.id,
        actorType: 'scim',
        action: 'scim.user.provisioned',
        entityType: 'user',
        entityId: user.id,
        diff: { after: { email: user.email, role, active: membership.isActive } },
      });

      return {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        id: user.id,
        userName: user.email,
        name: {
          formatted: user.fullName,
        },
        emails: [{ value: user.email, primary: true }],
        active: membership.isActive,
        roles: [{ value: membership.role, primary: true }],
        meta: {
          resourceType: 'User',
          created: user.createdAt,
          updated: user.updatedAt,
        },
      };
    });
  }

  /**
   * SCIM 2.0: Update User (PATCH / PUT)
   */
  async updateUser(tenantId: string, userId: string, active?: boolean, role?: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId)))
        .limit(1);

      if (!existing) throw new NotFoundException('User not found in tenant');

      const [updatedMembership] = await tx
        .update(memberships)
        .set({
          isActive: active !== undefined ? active : existing.isActive,
          role: role !== undefined ? (role as any) : existing.role,
        })
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId)))
        .returning();

      const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);

      // Audit log deactivation or update
      await tx.insert(auditLogs).values({
        tenantId,
        actorId: userId,
        actorType: 'scim',
        action: active === false ? 'scim.user.deactivated' : 'scim.user.updated',
        entityType: 'user',
        entityId: userId,
        diff: { after: { active: updatedMembership.isActive, role: updatedMembership.role } },
      });

      return {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        id: user.id,
        userName: user.email,
        name: { formatted: user.fullName },
        active: updatedMembership.isActive,
        roles: [{ value: updatedMembership.role, primary: true }],
      };
    });
  }

  /**
   * SCIM 2.0: Deactivate User (DELETE)
   * Note: We never destroy candidate/recruitment history; we only deactivate membership!
   */
  async deactivateUser(tenantId: string, userId: string) {
    return await this.updateUser(tenantId, userId, false);
  }

  /**
   * SCIM 2.0 Service Provider Configuration
   */
  getServiceProviderConfig() {
    return {
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig'],
      patch: { supported: true },
      bulk: { supported: false },
      filter: { supported: true, maxResults: 100 },
      changePassword: { supported: false },
      sort: { supported: false },
      etag: { supported: false },
      authenticationSchemes: [
        {
          name: 'OAuth Bearer Token',
          description: 'Authentication scheme using the OAuth Bearer Token Standard',
          specUri: 'http://www.rfc-editor.org/info/rfc6750',
          type: 'oauthbearertoken',
          primary: true,
        },
      ],
    };
  }
}
