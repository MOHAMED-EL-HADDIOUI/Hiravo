import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import argon2 from 'argon2';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { authenticator } from 'otplib';
import qrcode from 'qrcode';
import { eq, and, gt } from 'drizzle-orm';
import { db, withTenantContext } from '@hiravo/db';
import {
  users,
  tenants,
  memberships,
  sessions,
  auditLogs,
} from '@hiravo/db';
import {
  RegisterUserDto,
  LoginDto,
  AuthSessionResponse,
  AuthTokens,
  UserMembershipInfo,
} from '@hiravo/contracts';
import { ROLES, getPermissionsForRole } from '@hiravo/permissions';

@Injectable()
export class IamService {
  private readonly jwtSecret =
    process.env.JWT_SECRET || 'super-secret-hiravo-development-jwt-token-key-min-32-chars-long';

  async register(dto: RegisterUserDto, ipAddress: string, userAgent?: string): Promise<AuthSessionResponse> {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, dto.email))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException('A user with this email address already exists');
    }

    const passwordHash = await argon2.hash(dto.password, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const [newUser] = await db
      .insert(users)
      .values({
        email: dto.email,
        passwordHash,
        fullName: dto.fullName,
        isPlatformSuperAdmin: false,
        isActive: true,
      })
      .returning();

    let activeTenant: UserMembershipInfo | undefined;
    let tokens: AuthTokens | undefined;

    // If tenant creation requested, provision tenant and admin membership
    if (dto.tenantName && dto.tenantSlug) {
      const existingTenant = await db
        .select()
        .from(tenants)
        .where(eq(tenants.slug, dto.tenantSlug))
        .limit(1);

      if (existingTenant.length > 0) {
        throw new ConflictException('A company with this URL slug already exists');
      }

      const [newTenant] = await db
        .insert(tenants)
        .values({
          slug: dto.tenantSlug,
          name: dto.tenantName,
          status: 'active',
        })
        .returning();

      // Grant company_admin membership within the new tenant context
      await withTenantContext(newTenant.id, async (tx) => {
        await tx.insert(memberships).values({
          tenantId: newTenant.id,
          userId: newUser.id,
          role: ROLES.COMPANY_ADMIN,
          isActive: true,
        });

        // Record audit log
        await tx.insert(auditLogs).values({
          tenantId: newTenant.id,
          actorId: newUser.id,
          actorType: 'user',
          action: 'tenant.registered',
          entityType: 'tenant',
          entityId: newTenant.id,
          ipAddress,
          userAgent,
          diff: { after: { name: newTenant.name, slug: newTenant.slug } },
        });
      });

      const session = await this.createSession(newUser.id, newTenant.id, ipAddress, userAgent);
      tokens = session.tokens;
      activeTenant = {
        tenantId: newTenant.id,
        tenantSlug: newTenant.slug,
        tenantName: newTenant.name,
        role: ROLES.COMPANY_ADMIN,
        permissions: [...getPermissionsForRole(ROLES.COMPANY_ADMIN)],
      };
    }

    return {
      user: {
        id: newUser.id,
        email: newUser.email,
        fullName: newUser.fullName,
        avatarUrl: newUser.avatarUrl,
        mfaEnabled: newUser.mfaEnabled,
        isPlatformSuperAdmin: newUser.isPlatformSuperAdmin,
      },
      activeTenant,
      tokens,
    };
  }

  async login(dto: LoginDto, ipAddress: string, userAgent?: string): Promise<AuthSessionResponse> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, dto.email))
      .limit(1);

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedException('Account uses SSO/Passwordless authentication');
    }

    const isValidPassword = await argon2.verify(user.passwordHash, dto.password);
    if (!isValidPassword) {
      throw new UnauthorizedException('Invalid email or password');
    }

    // Handle MFA TOTP if enabled
    if (user.mfaEnabled && user.mfaSecret) {
      if (!dto.totpCode) {
        return {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            mfaEnabled: true,
            isPlatformSuperAdmin: user.isPlatformSuperAdmin,
          },
          mfaRequired: true,
        };
      }

      const isValidTotp = authenticator.verify({
        token: dto.totpCode,
        secret: user.mfaSecret,
      });

      if (!isValidTotp) {
        throw new UnauthorizedException('Invalid 6-digit TOTP authentication code');
      }
    }

    // Retrieve active memberships across tenants using privileged auth context
    const userMemberships = await withTenantContext(
      null,
      async (tx) => {
        return await tx
          .select({
            membership: memberships,
            tenant: tenants,
          })
          .from(memberships)
          .innerJoin(tenants, eq(memberships.tenantId, tenants.id))
          .where(and(eq(memberships.userId, user.id), eq(memberships.isActive, true)));
      },
      { isSuperAdmin: true }
    );

    const availableTenants: UserMembershipInfo[] = userMemberships.map((m) => ({
      tenantId: m.tenant.id,
      tenantSlug: m.tenant.slug,
      tenantName: m.tenant.name,
      role: m.membership.role,
      permissions: [...getPermissionsForRole(m.membership.role)],
    }));

    // If user has exactly one tenant membership, select it automatically
    if (availableTenants.length === 1) {
      const activeTenant = availableTenants[0];
      const session = await this.createSession(user.id, activeTenant.tenantId, ipAddress, userAgent);

      return {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          avatarUrl: user.avatarUrl,
          mfaEnabled: user.mfaEnabled,
          isPlatformSuperAdmin: user.isPlatformSuperAdmin,
        },
        activeTenant,
        availableTenants,
        tokens: session.tokens,
      };
    }

    // Multiple tenants or platform super admin without single active tenant
    const preSelectionToken = jwt.sign(
      {
        sub: user.id,
        email: user.email,
        is_platform_super_admin: user.isPlatformSuperAdmin,
      },
      this.jwtSecret,
      { expiresIn: '15m' }
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        mfaEnabled: user.mfaEnabled,
        isPlatformSuperAdmin: user.isPlatformSuperAdmin,
      },
      availableTenants,
      tokens: {
        accessToken: preSelectionToken,
        refreshToken: '',
        expiresIn: 900,
      },
    };
  }

  async selectTenant(
    userId: string,
    tenantId: string,
    ipAddress: string,
    userAgent?: string
  ): Promise<AuthSessionResponse> {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const [membershipRecord] = await withTenantContext(
      tenantId,
      async (tx) => {
        return await tx
          .select({
            membership: memberships,
            tenant: tenants,
          })
          .from(memberships)
          .innerJoin(tenants, eq(memberships.tenantId, tenants.id))
          .where(
            and(
              eq(memberships.userId, userId),
              eq(memberships.tenantId, tenantId),
              eq(memberships.isActive, true)
            )
          )
          .limit(1);
      }
    );

    if (!membershipRecord && !user.isPlatformSuperAdmin) {
      throw new UnauthorizedException('You do not possess an active membership in this tenant');
    }

    const role = membershipRecord?.membership.role || ROLES.SUPER_ADMIN;
    const permissions = [...getPermissionsForRole(role)];

    const session = await this.createSession(userId, tenantId, ipAddress, userAgent);

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        mfaEnabled: user.mfaEnabled,
        isPlatformSuperAdmin: user.isPlatformSuperAdmin,
      },
      activeTenant: {
        tenantId,
        tenantSlug: membershipRecord?.tenant.slug || 'admin',
        tenantName: membershipRecord?.tenant.name || 'Platform Admin',
        role,
        permissions,
      },
      tokens: session.tokens,
    };
  }

  async refreshToken(refreshTokenStr: string, ipAddress: string, userAgent?: string): Promise<AuthTokens> {
    const hash = crypto.createHash('sha256').update(refreshTokenStr).digest('hex');

    const [activeSession] = await withTenantContext(
      null,
      async (tx) => {
        return await tx
          .select()
          .from(sessions)
          .where(and(eq(sessions.refreshTokenHash, hash), gt(sessions.expiresAt, new Date())))
          .limit(1);
      },
      { isSuperAdmin: true }
    );

    if (!activeSession) {
      throw new UnauthorizedException('Session expired or refresh token invalid');
    }

    // Delete used session token (rotating token model)
    await withTenantContext(activeSession.tenantId, async (tx) => {
      await tx.delete(sessions).where(eq(sessions.id, activeSession.id));
    });

    // Create rotated session
    const newSession = await this.createSession(
      activeSession.userId,
      activeSession.tenantId,
      ipAddress,
      userAgent
    );

    return newSession.tokens;
  }

  async logout(refreshTokenStr: string): Promise<{ success: boolean }> {
    const hash = crypto.createHash('sha256').update(refreshTokenStr).digest('hex');
    await withTenantContext(
      null,
      async (tx) => {
        await tx.delete(sessions).where(eq(sessions.refreshTokenHash, hash));
      },
      { isSuperAdmin: true }
    );
    return { success: true };
  }

  async setupTotp(userId: string): Promise<{ secret: string; qrCodeDataUrl: string }> {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const secret = authenticator.generateSecret();
    const otpauth = authenticator.keyuri(user.email, 'Hiravo ATS', secret);
    const qrCodeDataUrl = await qrcode.toDataURL(otpauth);

    // Save temporary secret to user record
    await db.update(users).set({ mfaSecret: secret }).where(eq(users.id, userId));

    return { secret, qrCodeDataUrl };
  }

  async verifyTotp(userId: string, code: string): Promise<{ success: boolean }> {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user || !user.mfaSecret) {
      throw new BadRequestException('MFA setup was not initiated for this user');
    }

    const isValid = authenticator.verify({
      token: code,
      secret: user.mfaSecret,
    });

    if (!isValid) {
      throw new UnauthorizedException('Invalid 6-digit TOTP authentication code');
    }

    await db.update(users).set({ mfaEnabled: true }).where(eq(users.id, userId));
    return { success: true };
  }

  private async createSession(
    userId: string,
    tenantId: string,
    ipAddress: string,
    userAgent?: string
  ): Promise<{ tokens: AuthTokens }> {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);

    const [membership] = await withTenantContext(
      tenantId,
      async (tx) => {
        return await tx
          .select()
          .from(memberships)
          .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId)))
          .limit(1);
      }
    );

    const role = membership?.role || (user.isPlatformSuperAdmin ? ROLES.SUPER_ADMIN : 'guest');
    const permissions = getPermissionsForRole(role);

    // Generate short-lived JWT (15-min TTL)
    const accessToken = jwt.sign(
      {
        sub: user.id,
        email: user.email,
        tenant_id: tenantId,
        role,
        permissions,
        is_platform_super_admin: user.isPlatformSuperAdmin,
      },
      this.jwtSecret,
      { expiresIn: '15m' }
    );

    // Generate random 64-character refresh token and store SHA-256 hash
    const rawRefreshToken = crypto.randomBytes(32).toString('hex');
    const refreshTokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // 30-day session TTL

    // Store in sessions table under tenant context
    await withTenantContext(tenantId, async (tx) => {
      await tx.insert(sessions).values({
        userId,
        tenantId,
        refreshTokenHash,
        ipAddress: ipAddress || '127.0.0.1',
        userAgent: userAgent || 'Unknown',
        expiresAt,
      });
    });

    return {
      tokens: {
        accessToken,
        refreshToken: rawRefreshToken,
        expiresIn: 900,
      },
    };
  }
}
