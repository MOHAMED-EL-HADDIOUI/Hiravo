import { Controller, Get, Post, Delete, Body, Param, UseGuards, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { SSOService } from './sso.service.js';
import { WebhooksService } from './webhooks.service.js';
import { ExternalIntegrationsService } from './external-integrations.service.js';
import { DeveloperPlatformService } from './developer-platform.service.js';
import { ScimService } from './scim.service.js';
import {
  SSOProviderConfigSchema,
  WebhookEndpointCreateSchema,
  ApiKeyCreateSchema,
  ApiClientCreateSchema,
} from '@hiravo/contracts';

@ApiTags('Enterprise Integrations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('api/v1/integrations')
export class IntegrationsController {
  constructor(
    @Inject(SSOService)
    private readonly ssoService: SSOService,
    @Inject(WebhooksService)
    private readonly webhooksService: WebhooksService,
    @Inject(ExternalIntegrationsService)
    private readonly integrationsService: ExternalIntegrationsService,
    @Inject(DeveloperPlatformService)
    private readonly developerService: DeveloperPlatformService,
    @Inject(ScimService)
    private readonly scimService: ScimService
  ) {}

  // --- SSO Configuration ---
  @Get('sso')
  @RequirePermissions(PERMISSIONS.SSO_MANAGE)
  @ApiOperation({ summary: 'Get enterprise SSO configuration for tenant' })
  async getSSO(@CurrentTenant() tenantId: string) {
    return await this.ssoService.getProvider(tenantId);
  }

  @Post('sso')
  @RequirePermissions(PERMISSIONS.SSO_MANAGE)
  @ApiOperation({ summary: 'Configure or update enterprise SSO provider' })
  async configureSSO(@CurrentTenant() tenantId: string, @Body() body: unknown) {
    const dto = SSOProviderConfigSchema.parse(body);
    return await this.ssoService.configureProvider(tenantId, dto);
  }

  // --- Webhooks Management ---
  @Get('webhooks')
  @RequirePermissions(PERMISSIONS.WEBHOOKS_MANAGE)
  @ApiOperation({ summary: 'List registered webhook endpoints' })
  async listWebhooks(@CurrentTenant() tenantId: string) {
    return await this.webhooksService.listEndpoints(tenantId);
  }

  @Post('webhooks')
  @RequirePermissions(PERMISSIONS.WEBHOOKS_MANAGE)
  @ApiOperation({ summary: 'Register a new webhook endpoint' })
  async createWebhook(@CurrentTenant() tenantId: string, @Body() body: unknown) {
    const dto = WebhookEndpointCreateSchema.parse(body);
    return await this.webhooksService.createEndpoint(tenantId, dto, true); // Allow localhost in test/dev
  }

  @Delete('webhooks/:id')
  @RequirePermissions(PERMISSIONS.WEBHOOKS_MANAGE)
  @ApiOperation({ summary: 'Delete a webhook endpoint' })
  async deleteWebhook(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return await this.webhooksService.deleteEndpoint(tenantId, id);
  }

  @Get('webhooks/:id/deliveries')
  @RequirePermissions(PERMISSIONS.WEBHOOKS_MANAGE)
  @ApiOperation({ summary: 'List recent delivery attempts for endpoint' })
  async listDeliveries(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return await this.webhooksService.listDeliveries(tenantId, id);
  }

  // --- Developer Platform (API Clients & Keys) ---
  @Get('api-keys')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  @ApiOperation({ summary: 'List API keys for tenant' })
  async listApiKeys(@CurrentTenant() tenantId: string) {
    return await this.developerService.listApiKeys(tenantId);
  }

  @Post('api-keys')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  @ApiOperation({ summary: 'Create a scoped API key' })
  async createApiKey(
    @CurrentTenant() tenantId: string,
    @Body() body: unknown
  ) {
    const dto = ApiKeyCreateSchema.parse(body);
    return await this.developerService.createApiKey(tenantId, undefined, dto);
  }

  @Delete('api-keys/:id')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  @ApiOperation({ summary: 'Revoke an API key' })
  async revokeApiKey(@CurrentTenant() tenantId: string, @Param('id') id: string) {
    return await this.developerService.revokeApiKey(tenantId, id);
  }

  @Post('api-clients')
  @RequirePermissions(PERMISSIONS.DEVELOPER_MANAGE)
  @ApiOperation({ summary: 'Register an OAuth 2.0 client application' })
  async createApiClient(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = ApiClientCreateSchema.parse(body);
    return await this.developerService.createClient(tenantId, user.sub, dto);
  }

  // --- SCIM Token Generation ---
  @Post('scim/tokens')
  @RequirePermissions(PERMISSIONS.SCIM_MANAGE)
  @ApiOperation({ summary: 'Generate a SCIM 2.0 provisioning token' })
  async generateScimToken(
    @CurrentTenant() tenantId: string,
    @Body('name') name: string
  ) {
    return await this.scimService.generateScimToken(tenantId, name || 'Default SCIM Token');
  }

  // --- External Integrations (HRIS, Calendar, E-Signature, Email) ---
  @Get('connections')
  @RequirePermissions(PERMISSIONS.INTEGRATIONS_MANAGE)
  @ApiOperation({ summary: 'List connected external integrations' })
  async listConnections(@CurrentTenant() tenantId: string) {
    return await this.integrationsService.listConnections(tenantId);
  }

  @Post('connections')
  @RequirePermissions(PERMISSIONS.INTEGRATIONS_MANAGE)
  @ApiOperation({ summary: 'Connect external provider' })
  async connectIntegration(
    @CurrentTenant() tenantId: string,
    @Body() body: { provider: any; category: any; credentials: any; metadata?: any }
  ) {
    return await this.integrationsService.connectIntegration(
      tenantId,
      body.provider,
      body.category,
      body.credentials,
      body.metadata
    );
  }

  @Post('connections/:provider/sync')
  @RequirePermissions(PERMISSIONS.INTEGRATIONS_MANAGE)
  @ApiOperation({ summary: 'Trigger synchronization cycle for integration' })
  async syncIntegration(
    @CurrentTenant() tenantId: string,
    @Param('provider') provider: any
  ) {
    return await this.integrationsService.syncIntegration(tenantId, provider);
  }

  @Delete('connections/:provider')
  @RequirePermissions(PERMISSIONS.INTEGRATIONS_MANAGE)
  @ApiOperation({ summary: 'Disconnect integration and delete credentials' })
  async disconnectIntegration(
    @CurrentTenant() tenantId: string,
    @Param('provider') provider: any
  ) {
    return await this.integrationsService.disconnectIntegration(tenantId, provider);
  }
}
