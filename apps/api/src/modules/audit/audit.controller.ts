import { Controller, Get, Query, UseGuards, Inject } from '@nestjs/common';
import { AuditService } from './audit.service.js';
import { AuditLogQuerySchema } from '@hiravo/contracts';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';

@Controller('api/v1/audit-logs')
@UseGuards(JwtAuthGuard, RbacGuard)
export class AuditController {
  constructor(@Inject(AuditService) private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  async getLogs(
    @CurrentTenant() tenantId: string,
    @Query() query: unknown
  ) {
    const validated = AuditLogQuerySchema.parse(query);
    return await this.auditService.queryLogs(tenantId, validated);
  }
}
