import { Controller, Post, Get, Body, Param, UseGuards, UseInterceptors, Inject } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DepartmentsService } from './departments.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RbacGuard } from '../../common/guards/rbac.guard.js';
import { TenantContextInterceptor } from '../../common/interceptors/tenant-context.interceptor.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CurrentTenant } from '../../common/decorators/current-tenant.decorator.js';
import { PERMISSIONS } from '@hiravo/permissions';
import { CreateDepartmentSchema } from '@hiravo/contracts';

@ApiTags('departments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RbacGuard)
@UseInterceptors(TenantContextInterceptor)
@Controller('api/v1/departments')
export class DepartmentsController {
  constructor(
    @Inject(DepartmentsService)
    private readonly departmentsService: DepartmentsService
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiOperation({ summary: 'Create department' })
  async create(
    @CurrentTenant() tenantId: string,
    @Body() body: unknown
  ) {
    const dto = CreateDepartmentSchema.parse(body);
    return await this.departmentsService.create(tenantId, dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'List all departments' })
  async findAll(@CurrentTenant() tenantId: string) {
    return await this.departmentsService.findAll(tenantId);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'Get department by id' })
  async findById(
    @CurrentTenant() tenantId: string,
    @Param('id') id: string
  ) {
    return await this.departmentsService.findById(tenantId, id);
  }
}
