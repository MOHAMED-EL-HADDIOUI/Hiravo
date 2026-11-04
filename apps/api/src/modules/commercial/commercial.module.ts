import { Module } from '@nestjs/common';
import { PlansService } from './plans.service.js';
import { EntitlementsService } from './entitlements.service.js';
import { UsageMeteringService } from './usage-metering.service.js';
import { SubscriptionsService } from './subscriptions.service.js';
import { TenantProvisioningService } from './tenant-provisioning.service.js';
import { CommercialAnalyticsService } from './commercial-analytics.service.js';
import { CommercialController } from './commercial.controller.js';
import { SuperAdminController } from './super-admin.controller.js';
import { ProvisioningController } from './provisioning.controller.js';

@Module({
  controllers: [CommercialController, SuperAdminController, ProvisioningController],
  providers: [
    PlansService,
    EntitlementsService,
    UsageMeteringService,
    SubscriptionsService,
    TenantProvisioningService,
    CommercialAnalyticsService,
  ],
  exports: [
    PlansService,
    EntitlementsService,
    UsageMeteringService,
    SubscriptionsService,
    TenantProvisioningService,
    CommercialAnalyticsService,
  ],
})
export class CommercialModule {}
