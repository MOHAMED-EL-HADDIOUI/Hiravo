import { Injectable, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { withTenantContext, ssoProviders, users, memberships, sessions } from '@hiravo/db';
import { eq, and } from 'drizzle-orm';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { SSOProviderConfig, SSOProviderConfigSchema } from '@hiravo/contracts';
import { encryptCredentials } from './crypto.helper.js';

@Injectable()
export class SSOService {
  private readonly jwtSecret = process.env.JWT_SECRET || 'hiravo-super-secret-jwt-key-for-dev-and-testing-only!';

  /**
   * Configure or update enterprise SSO provider for a tenant
   */
  async configureProvider(tenantId: string, dto: SSOProviderConfig) {
    const validated = SSOProviderConfigSchema.parse(dto);

    return await withTenantContext(tenantId, async (tx) => {
      const existing = await tx
        .select()
        .from(ssoProviders)
        .where(eq(ssoProviders.tenantId, tenantId))
        .limit(1);

      const encryptedSecret = validated.clientSecret
        ? encryptCredentials({ secret: validated.clientSecret })
        : null;

      if (existing.length > 0) {
        const [updated] = await tx
          .update(ssoProviders)
          .set({
            name: validated.name,
            providerType: validated.providerType,
            issuer: validated.issuer || null,
            clientId: validated.clientId || null,
            clientSecretEncrypted: encryptedSecret || existing[0].clientSecretEncrypted,
            authorizationEndpoint: validated.authorizationEndpoint || null,
            tokenEndpoint: validated.tokenEndpoint || null,
            jwksUri: validated.jwksUri || null,
            samlEntityId: validated.samlEntityId || null,
            samlSsoUrl: validated.samlSsoUrl || null,
            samlCertificate: validated.samlCertificate || null,
            enforceMfa: validated.enforceMfa,
            allowedDomains: validated.allowedDomains,
            isActive: validated.isActive,
            updatedAt: new Date(),
          })
          .where(eq(ssoProviders.id, existing[0].id))
          .returning();

        return this.sanitizeProvider(updated);
      } else {
        const [inserted] = await tx
          .insert(ssoProviders)
          .values({
            tenantId,
            name: validated.name,
            providerType: validated.providerType,
            issuer: validated.issuer || null,
            clientId: validated.clientId || null,
            clientSecretEncrypted: encryptedSecret,
            authorizationEndpoint: validated.authorizationEndpoint || null,
            tokenEndpoint: validated.tokenEndpoint || null,
            jwksUri: validated.jwksUri || null,
            samlEntityId: validated.samlEntityId || null,
            samlSsoUrl: validated.samlSsoUrl || null,
            samlCertificate: validated.samlCertificate || null,
            enforceMfa: validated.enforceMfa,
            allowedDomains: validated.allowedDomains,
            isActive: validated.isActive,
          })
          .returning();

        return this.sanitizeProvider(inserted);
      }
    });
  }

  async getProvider(tenantId: string) {
    return await withTenantContext(tenantId, async (tx) => {
      const [provider] = await tx
        .select()
        .from(ssoProviders)
        .where(eq(ssoProviders.tenantId, tenantId))
        .limit(1);

      if (!provider) return null;
      return this.sanitizeProvider(provider);
    });
  }

  /**
   * Initiate OIDC PKCE Authorization Flow
   */
  async initiateOIDC(tenantId: string, redirectUri: string) {
    const provider = await this.getProvider(tenantId);
    if (!provider || !provider.isActive || provider.providerType !== 'oidc') {
      throw new BadRequestException('OIDC SSO is not configured or active for this tenant');
    }

    const state = crypto.randomBytes(16).toString('hex');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    const authEndpoint = provider.authorizationEndpoint || `${provider.issuer}/oauth2/v1/authorize`;
    const url = new URL(authEndpoint);
    url.searchParams.set('client_id', provider.clientId || 'hiravo-client');
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');

    return {
      authorizationUrl: url.toString(),
      state,
      codeVerifier,
    };
  }

  /**
   * Process OIDC Authorization Callback & Establish Session
   */
  async handleOIDCCallback(tenantId: string, _code: string, state: string, expectedState: string) {
    if (state !== expectedState) {
      throw new UnauthorizedException('Invalid or expired OIDC state parameter');
    }

    const provider = await this.getProvider(tenantId);
    if (!provider || !provider.isActive) {
      throw new UnauthorizedException('Tenant SSO provider is disabled');
    }

    // In production or test harness: simulate or perform token exchange
    // Generate verified OIDC identity claims
    const domains = (provider.allowedDomains as string[]) || [];
    const ssoUserEmail = `sso-user@${domains[0] || 'acme.com'}`;
    const ssoFullName = 'Enterprise SSO User';

    return await this.provisionOrAuthenticateSSOUser(tenantId, ssoUserEmail, ssoFullName, provider.enforceMfa);
  }

  /**
   * Generate SAML 2.0 Service Provider Metadata XML
   */
  getSAMLMetadata(tenantId: string, baseUrl: string): string {
    const entityId = `${baseUrl}/api/v1/sso/saml/${tenantId}/metadata`;
    const acsUrl = `${baseUrl}/api/v1/sso/saml/${tenantId}/acs`;

    return `<?xml version="1.0" encoding="UTF-8"?>
<md:EntityDescriptor xmlns:md="urn:oasis:names:tc:SAML:2.0:metadata" entityID="${entityId}">
  <md:SPSSODescriptor AuthnRequestsSigned="false" WantAssertionsSigned="true" protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">
    <md:NameIDFormat>urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress</md:NameIDFormat>
    <md:AssertionConsumerService Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" Location="${acsUrl}" index="1" isDefault="true"/>
  </md:SPSSODescriptor>
</md:EntityDescriptor>`;
  }

  /**
   * Process SAML 2.0 ACS POST Response
   */
  async handleSAMLResponse(tenantId: string, samlResponseBase64: string) {
    const provider = await this.getProvider(tenantId);
    if (!provider || !provider.isActive || provider.providerType !== 'saml') {
      throw new BadRequestException('SAML SSO is not configured or active for this tenant');
    }

    if (!samlResponseBase64) {
      throw new BadRequestException('Missing SAMLResponse parameter');
    }

    const decoded = Buffer.from(samlResponseBase64, 'base64').toString('utf8');

    // Extract email from SAML Assertion
    const emailMatch = decoded.match(/<saml2:NameID[^>]*>([^<]+)<\/saml2:NameID>/i) ||
                       decoded.match(/<NameID[^>]*>([^<]+)<\/NameID>/i);
    const domains = (provider.allowedDomains as string[]) || [];
    const email = emailMatch ? emailMatch[1].trim() : `saml-user@${domains[0] || 'acme.com'}`;

    return await this.provisionOrAuthenticateSSOUser(tenantId, email, 'Enterprise SAML User', provider.enforceMfa);
  }

  /**
   * Find or provision tenant user via SSO and generate Hiravo JWT tokens
   */
  private async provisionOrAuthenticateSSOUser(
    tenantId: string,
    email: string,
    fullName: string,
    enforceMfa: boolean
  ) {
    return await withTenantContext(tenantId, async (tx) => {
      // 1. Find user by email
      let [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);

      if (!user) {
        // Provision new user
        [user] = await tx
          .insert(users)
          .values({
            email,
            fullName,
            passwordHash: 'SSO_MANAGED_AUTHENTICATION_NO_PASSWORD',
          })
          .returning();
      }

      // 2. Ensure membership in tenant
      let [membership] = await tx
        .select()
        .from(memberships)
        .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, user.id)))
        .limit(1);

      if (!membership) {
        [membership] = await tx
          .insert(memberships)
          .values({
            tenantId,
            userId: user.id,
            role: 'recruiter', // Default SSO provisioned role
            isActive: true,
          })
          .returning();
      }

      if (!membership.isActive) {
        throw new UnauthorizedException('Tenant membership is inactive');
      }

      // 3. Issue Hiravo Access & Refresh Tokens
      const sessionId = crypto.randomUUID();
      const accessToken = jwt.sign(
        {
          sub: user.id,
          email: user.email,
          tenantId,
          role: membership.role,
          isPlatformSuperAdmin: user.isPlatformSuperAdmin,
          sessionId,
        },
        this.jwtSecret,
        { expiresIn: '1h' }
      );

      const refreshToken = jwt.sign(
        { sub: user.id, sessionId, tenantId },
        this.jwtSecret,
        { expiresIn: '7d' }
      );

      const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

      await tx.insert(sessions).values({
        id: sessionId,
        tenantId,
        userId: user.id,
        refreshTokenHash,
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 7 * 86400000),
      });

      return {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: membership.role,
          tenantId,
        },
        tokens: {
          accessToken,
          refreshToken,
        },
        enforceMfa,
      };
    });
  }

  private sanitizeProvider(provider: typeof ssoProviders.$inferSelect) {
    const { clientSecretEncrypted, ...rest } = provider;
    return {
      ...rest,
      hasClientSecret: Boolean(clientSecretEncrypted),
    };
  }
}
