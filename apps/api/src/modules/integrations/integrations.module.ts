import { Module } from '@nestjs/common';
import { SSOService } from './sso.service.js';
import { ScimService } from './scim.service.js';
import { DeveloperPlatformService } from './developer-platform.service.js';
import { WebhooksService } from './webhooks.service.js';
import { ExternalIntegrationsService } from './external-integrations.service.js';
import { IntegrationsController } from './integrations.controller.js';
import { ScimController } from './scim.controller.js';
import { DeveloperController } from './developer.controller.js';

@Module({
  controllers: [IntegrationsController, ScimController, DeveloperController],
  providers: [
    SSOService,
    ScimService,
    DeveloperPlatformService,
    WebhooksService,
    ExternalIntegrationsService,
  ],
  exports: [
    SSOService,
    ScimService,
    DeveloperPlatformService,
    WebhooksService,
    ExternalIntegrationsService,
  ],
})
export class IntegrationsModule {}
