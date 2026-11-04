import { Controller, Post, Get, Body, Query, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CustomFieldsService } from './custom-fields.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { CreateCustomFieldSchema } from '@hiravo/contracts';

@ApiTags('custom-fields')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/custom-fields')
export class CustomFieldsController {
  constructor(
    @Inject(CustomFieldsService)
    private readonly customFieldsService: CustomFieldsService
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOperation({ summary: 'Define custom field definition' })
  async create(
    @CurrentTenant() tenantId: string,
    @Body() body: unknown
  ) {
    const dto = CreateCustomFieldSchema.parse(body);
    return await this.customFieldsService.create(tenantId, dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'List custom field definitions' })
  async findAll(
    @CurrentTenant() tenantId: string,
    @Query('entityType') entityType?: string
  ) {
    return await this.customFieldsService.findAll(tenantId, entityType);
  }
}
