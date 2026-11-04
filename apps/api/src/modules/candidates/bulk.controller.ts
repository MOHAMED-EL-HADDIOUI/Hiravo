import { Controller, Post, Get, Body, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BulkOperationsService } from './bulk.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { BulkCandidateActionSchema } from '@hiravo/contracts';

@ApiTags('bulk-candidates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/candidates/bulk')
export class BulkOperationsController {
  constructor(
    @Inject(BulkOperationsService)
    private readonly bulkOperationsService: BulkOperationsService
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.CANDIDATES_UPDATE)
  @ApiOperation({ summary: 'Execute bulk action across candidates or applications' })
  async executeBulkAction(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: { sub: string },
    @Body() body: unknown
  ) {
    const dto = BulkCandidateActionSchema.parse(body);
    return await this.bulkOperationsService.executeBulkAction(tenantId, user.sub, dto);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.CANDIDATES_READ)
  @ApiOperation({ summary: 'Get bulk operation execution status and metrics' })
  async getBulkOperation(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.bulkOperationsService.getBulkOperation(tenantId, id);
  }
}
