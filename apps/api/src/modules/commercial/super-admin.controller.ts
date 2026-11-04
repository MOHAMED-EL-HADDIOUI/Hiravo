import { Controller, Get, Patch, Param, Body, UseGuards, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { CommercialAnalyticsService } from './commercial-analytics.service.js';

@ApiTags('Super Admin SaaS Console')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@Controller('api/v1/super-admin')
export class SuperAdminController {
  constructor(
    @Inject(CommercialAnalyticsService)
    private readonly analyticsService: CommercialAnalyticsService
  ) {}

  @Get('overview')
  @RequirePermissions(PERMISSIONS.SUPERADMIN_MANAGE)
  @ApiOperation({ summary: 'Platform-wide SaaS commercial overview & MRR' })
  async getOverview() {
    return await this.analyticsService.getPlatformOverview();
  }

  @Patch('tenants/:id/status')
  @RequirePermissions(PERMISSIONS.SUPERADMIN_MANAGE)
  @ApiOperation({ summary: 'Suspend or reactivate tenant' })
  async updateTenantStatus(
    @Param('id') tenantId: string,
    @Body('status') status: 'active' | 'suspended'
  ) {
    return await this.analyticsService.updateTenantStatus(tenantId, status);
  }
}
