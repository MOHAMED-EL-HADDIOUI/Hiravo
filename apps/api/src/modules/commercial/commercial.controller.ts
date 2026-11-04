import { Controller, Get, Post, Body, UseGuards, HttpCode, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { SubscriptionsService } from './subscriptions.service.js';
import { PlansService } from './plans.service.js';
import { UsageMeteringService } from './usage-metering.service.js';
import { PlanTier, BillingInterval } from '@hiravo/contracts';

@ApiTags('Tenant Billing & Commercialization')
@Controller('api/v1/billing')
export class CommercialController {
  constructor(
    @Inject(SubscriptionsService)
    private readonly subscriptionsService: SubscriptionsService,
    @Inject(PlansService)
    private readonly plansService: PlansService,
    @Inject(UsageMeteringService)
    private readonly usageService: UsageMeteringService
  ) {}

  @Get('plans')
  @ApiOperation({ summary: 'List available SaaS subscription plans' })
  async listPlans() {
    return await this.plansService.listPlans();
  }

  @Get('subscription')
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermissions(PERMISSIONS.SUBSCRIPTIONS_READ)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current tenant subscription & plan' })
  async getSubscription(@CurrentTenant() tenantId: string) {
    return await this.subscriptionsService.getCurrentSubscription(tenantId);
  }

  @Post('change-plan')
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermissions(PERMISSIONS.SUBSCRIPTIONS_MANAGE)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upgrade or change subscription plan' })
  async changePlan(
    @CurrentTenant() tenantId: string,
    @Body('planTier') planTier: PlanTier,
    @Body('billingInterval') interval?: BillingInterval
  ) {
    return await this.subscriptionsService.changePlan(tenantId, planTier, interval);
  }

  @Post('cancel')
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermissions(PERMISSIONS.SUBSCRIPTIONS_MANAGE)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel subscription at end of billing period' })
  async cancelSubscription(@CurrentTenant() tenantId: string) {
    return await this.subscriptionsService.cancelSubscription(tenantId);
  }

  @Get('usage')
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermissions(PERMISSIONS.USAGE_READ)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current monthly usage vs plan quotas' })
  async getUsage(@CurrentTenant() tenantId: string) {
    return await this.usageService.getUsageSummary(tenantId);
  }

  @Get('invoices')
  @UseGuards(JwtAuthGuard, RbacGuard)
  @RequirePermissions(PERMISSIONS.SUBSCRIPTIONS_READ)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List invoices for tenant' })
  async listInvoices(@CurrentTenant() tenantId: string) {
    return await this.subscriptionsService.listInvoices(tenantId);
  }

  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stripe or billing provider webhook listener' })
  async handleWebhook(@Body() event: any) {
    return await this.subscriptionsService.handleBillingWebhook(event);
  }
}
