import {
  Controller,
  Get,
  Query,
  UseGuards,
  UseInterceptors,
  Inject,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { AnalyticsQuerySchema } from '@hiravo/contracts';

@ApiTags('analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/analytics')
export class AnalyticsController {
  constructor(
    @Inject(AnalyticsService)
    private readonly analyticsService: AnalyticsService
  ) {}

  @Get('offers')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get offer conversion, approval velocity, and compensation metrics' })
  async getOfferAnalytics(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string; role: string },
    @Query() query: unknown
  ) {
    const dto = AnalyticsQuerySchema.parse(query || {});
    return await this.analyticsService.getOfferAnalytics(tenantId, user.role, dto);
  }

  @Get('onboarding')
  @RequirePermissions(PERMISSIONS.ANALYTICS_READ)
  @ApiOperation({ summary: 'Get employee onboarding process and checklist completion analytics' })
  async getOnboardingAnalytics(@CurrentTenant() tenantId: string) {
    return await this.analyticsService.getOnboardingAnalytics(tenantId);
  }
}
