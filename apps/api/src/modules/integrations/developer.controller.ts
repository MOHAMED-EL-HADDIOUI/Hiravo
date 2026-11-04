import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Headers,
  Query,
  UnauthorizedException,
  ForbiddenException,
  Response,
  HttpCode,
  Inject,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { DeveloperPlatformService } from './developer-platform.service.js';
import { SSOService } from './sso.service.js';
import { WebhooksService } from './webhooks.service.js';
import { withTenantContext, jobs, candidates } from '@hiravo/db';
import { eq } from 'drizzle-orm';
import type { Response as ExpressResponse } from 'express';

@ApiTags('Developer Platform & SSO Gateway')
@Controller('api/v1')
export class DeveloperController {
  constructor(
    @Inject(DeveloperPlatformService)
    private readonly developerService: DeveloperPlatformService,
    @Inject(SSOService)
    private readonly ssoService: SSOService,
    @Inject(WebhooksService)
    private readonly webhooksService: WebhooksService
  ) {}

  // --- OAuth 2.0 Client Credentials Token Exchange ---
  @Post('developer/oauth/token')
  @ApiOperation({ summary: 'OAuth 2.0 Client Credentials Token Exchange' })
  async tokenExchange(
    @Body('client_id') clientId: string,
    @Body('client_secret') clientSecret: string,
    @Body('scope') scope?: string
  ) {
    if (!clientId || !clientSecret) {
      throw new UnauthorizedException('Missing client_id or client_secret');
    }
    const scopes = scope ? scope.split(' ') : [];
    return await this.developerService.exchangeClientCredentials(clientId, clientSecret, scopes as any);
  }

  // --- Authenticate developer requests via X-API-Key or Bearer token ---
  private async authenticateDeveloperRequest(
    authHeader?: string,
    apiKeyHeader?: string,
    requiredScope?: string
  ): Promise<{ tenantId: string }> {
    let tenantId: string | null = null;
    let scopes: string[] = [];

    if (apiKeyHeader) {
      const res = await this.developerService.validateApiKey(apiKeyHeader);
      tenantId = res.tenantId;
      scopes = res.scopes;
    } else if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.replace('Bearer ', '').trim();
      const jwt = (await import('jsonwebtoken')).default;
      const jwtSecret = process.env.JWT_SECRET || 'hiravo-super-secret-jwt-key-for-dev-and-testing-only!';
      try {
        const decoded = jwt.verify(token, jwtSecret) as any;
        tenantId = decoded.tenantId;
        scopes = decoded.scopes || [];
      } catch {
        throw new UnauthorizedException('Invalid developer bearer token');
      }
    } else {
      throw new UnauthorizedException('Missing API Key (X-API-Key) or Bearer authorization');
    }

    if (requiredScope && !scopes.includes(requiredScope) && !scopes.includes('*')) {
      throw new ForbiddenException(`Missing required developer scope: ${requiredScope}`);
    }

    if (!tenantId) {
      throw new UnauthorizedException('Tenant not identified from API key or token');
    }

    return { tenantId };
  }

  // --- Developer Scoped Endpoints ---
  @Get('developer/jobs')
  @ApiOperation({ summary: 'Developer API: List published jobs' })
  async listJobs(
    @Headers('authorization') authHeader?: string,
    @Headers('x-api-key') apiKeyHeader?: string
  ) {
    const { tenantId } = await this.authenticateDeveloperRequest(authHeader, apiKeyHeader, 'jobs:read');
    return await withTenantContext(tenantId, async (tx) => {
      return await tx.select().from(jobs).where(eq(jobs.tenantId, tenantId)).limit(50);
    });
  }

  @Get('developer/candidates')
  @ApiOperation({ summary: 'Developer API: List candidates' })
  async listCandidates(
    @Headers('authorization') authHeader?: string,
    @Headers('x-api-key') apiKeyHeader?: string
  ) {
    const { tenantId } = await this.authenticateDeveloperRequest(authHeader, apiKeyHeader, 'candidates:read');
    return await withTenantContext(tenantId, async (tx) => {
      const list = await tx.select().from(candidates).where(eq(candidates.tenantId, tenantId)).limit(50);
      return list.map((c) => ({
        id: c.id,
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        location: c.location,
        createdAt: c.createdAt,
      }));
    });
  }

  @Post('developer/webhooks/test')
  @ApiOperation({ summary: 'Developer API: Dispatch test webhook event' })
  async triggerTestWebhook(
    @Body('eventType') eventType: any,
    @Body('data') data: any,
    @Headers('authorization') authHeader?: string,
    @Headers('x-api-key') apiKeyHeader?: string
  ) {
    const { tenantId } = await this.authenticateDeveloperRequest(authHeader, apiKeyHeader, 'webhooks:manage');
    return await this.webhooksService.dispatchEvent(tenantId, eventType || 'job.created', data || { test: true });
  }

  // --- Enterprise SSO Gateway Routes ---
  @Get('sso/saml/:tenantId/metadata')
  @ApiOperation({ summary: 'Get SAML 2.0 SP Metadata XML' })
  getSAMLMetadata(
    @Param('tenantId') tenantId: string,
    @Response() res: ExpressResponse
  ) {
    const xml = this.ssoService.getSAMLMetadata(tenantId, 'http://localhost:3000');
    res.setHeader('Content-Type', 'application/xml');
    res.send(xml);
  }

  @Post('sso/saml/:tenantId/acs')
  @HttpCode(200)
  @ApiOperation({ summary: 'SAML 2.0 Assertion Consumer Service (ACS) endpoint' })
  async handleSAMLACS(
    @Param('tenantId') tenantId: string,
    @Body('SAMLResponse') samlResponse: string
  ) {
    return await this.ssoService.handleSAMLResponse(tenantId, samlResponse);
  }

  @Get('sso/oidc/:tenantId/authorize')
  @ApiOperation({ summary: 'Initiate OIDC Authorization PKCE flow' })
  async initiateOIDC(
    @Param('tenantId') tenantId: string,
    @Query('redirect_uri') redirectUri = 'http://localhost:3000/api/v1/sso/oidc/callback'
  ) {
    return await this.ssoService.initiateOIDC(tenantId, redirectUri);
  }

  @Get('sso/oidc/:tenantId/callback')
  @ApiOperation({ summary: 'Handle OIDC Authorization callback' })
  async handleOIDCCallback(
    @Param('tenantId') tenantId: string,
    @Query('code') code: string,
    @Query('state') state: string,
    @Query('expected_state') expectedState?: string
  ) {
    return await this.ssoService.handleOIDCCallback(tenantId, code, state, expectedState || state);
  }
}
